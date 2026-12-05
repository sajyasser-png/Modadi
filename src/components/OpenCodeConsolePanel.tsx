import { useEffect, useState } from 'react';
import {
  Activity,
  AppWindow,
  Bot,
  Brain,
  Check,
  CheckCheck,
  FolderSearch,
  Loader2,
  MessageSquareCode,
  Play,
  Send,
  Share2,
  ShieldAlert,
  Terminal as TerminalIcon,
  Wrench,
  X,
} from 'lucide-react';
import {
  callOpenCodeStream,
  executeTool,
  fetchEvents,
  fetchSessions,
  runTerminalCommand,
  subscribeOpenCodeEventsStream,
  type AgentRole,
  type AlwaysPermissionRule,
  type ChatMessage,
  type OpenCodeEventRecord,
  type OpenCodePermissionRequest,
  type OpenCodeSession,
  type OpenCodeTodo,
  type OpenCodeToolPart,
} from '../services/aiService';
import { handleIncomingDeviceBridgeCall } from '../services/deviceBridgeClient';
import { OpenCodeAppsAndToolsPanel } from './OpenCodeAppsAndToolsPanel';
import { OpenCodePermissionsBanner } from './OpenCodePermissionsBanner';
import { OpenCodeSharedSpacePanel } from './OpenCodeSharedSpacePanel';
import { RichMediaPreview } from './RichMediaPreview';

type ConsoleSubTab = 'chat' | 'apps_tools' | 'agents' | 'shared' | 'terminal' | 'events';

interface OpenCodeConsolePanelProps {
  selectedModel: string;
  selectedAgent: AgentRole;
  permissions: OpenCodePermissionRequest[];
  alwaysRules?: AlwaysPermissionRule[];
  requireToolApproval: boolean;
  onSelectAgent: (agent: AgentRole) => void;
  onToggleApprovalMode: (val: boolean) => void;
  onResolvePermission: (id: string, decision: 'approved' | 'always' | 'denied') => void;
  onRemoveAlwaysRule?: (ruleId: string) => void;
  onPermissionRequested?: (perm: OpenCodePermissionRequest) => void;
}

export function OpenCodeConsolePanel({
  selectedModel,
  selectedAgent,
  permissions,
  alwaysRules = [],
  requireToolApproval,
  onSelectAgent,
  onToggleApprovalMode,
  onResolvePermission,
  onRemoveAlwaysRule,
  onPermissionRequested,
}: OpenCodeConsolePanelProps) {
  const [subTab, setSubTab] = useState<ConsoleSubTab>('chat');
  const [sessions, setSessions] = useState<OpenCodeSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [todos, setTodos] = useState<OpenCodeTodo[]>([
    { id: 't1', content: 'فتح المنصة محلياً على المنفذ 3000', status: 'completed', priority: 'high' },
    { id: 't2', content: 'ربط خادم OpenCode المحلي على 127.0.0.1:4096', status: 'completed', priority: 'high' },
    { id: 't3', content: 'تفعيل بث SSE الحي والأدوات وجسر الجهاز والتطبيقات', status: 'completed', priority: 'high' },
  ]);
  const [promptInput, setPromptInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Terminal state
  const [termCommand, setTermCommand] = useState('node -v && ls -la');
  const [termHistory, setTermHistory] = useState<Array<{ cmd: string; output: string }>>([]);
  const [termRunning, setTermRunning] = useState(false);

  // Quick tool test state
  const [toolPath, setToolPath] = useState('package.json');
  const [toolOutput, setToolOutput] = useState('');

  // Live SSE Events state
  const [events, setEvents] = useState<OpenCodeEventRecord[]>([]);
  const [sseConnected, setSseConnected] = useState(false);

  useEffect(() => {
    fetchSessions().then(setSessions).catch(() => undefined);
    fetchEvents().then(setEvents).catch(() => undefined);
  }, [subTab]);

  // Real-time SSE events bus subscription
  useEffect(() => {
    const unsub = subscribeOpenCodeEventsStream({
      onInit: (initData) => {
        setSseConnected(true);
        if (initData.events.length > 0) setEvents(initData.events);
      },
      onEventRecord: (rec) => {
        setSseConnected(true);
        setEvents((prev) => [rec, ...prev.filter((e) => e.id !== rec.id)].slice(0, 120));
      },
    });
    return unsub;
  }, []);

  const upsertToolPart = (existing: OpenCodeToolPart[] | undefined, next: OpenCodeToolPart): OpenCodeToolPart[] => {
    const arr = existing ? [...existing] : [];
    const idx = arr.findIndex((p) => p.id === next.id);
    if (idx >= 0) {
      arr[idx] = next;
      return arr;
    }
    return [...arr, next];
  };

  const handleConsoleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim() || streaming) return;
    setStreamError(null);
    setLiveStatus('بدء البث المباشر SSE...');

    const userMsg: ChatMessage = {
      id: `con-u-${Date.now()}`,
      role: 'user',
      content: promptInput.trim(),
      model: selectedModel,
      agent: selectedAgent,
      createdAt: new Date().toISOString(),
    };
    const astId = `con-a-${Date.now()}`;
    const astMsg: ChatMessage = {
      id: astId,
      role: 'assistant',
      content: '',
      thinking: '',
      model: selectedModel,
      agent: selectedAgent,
      parts: [],
      createdAt: new Date().toISOString(),
    };

    const next = [...messages, userMsg];
    setMessages([...next, astMsg]);
    setPromptInput('');
    setStreaming(true);

    try {
      await callOpenCodeStream(
        {
          sessionId: activeSessionId,
          agent: selectedAgent,
          model: selectedModel,
          messages: next.map((m) => ({ role: m.role, content: m.content })),
          enableWebSearch: true,
          enableDeepThinking: true,
          enableTools: true,
        },
        {
          onMeta: (m) => setActiveSessionId(m.sessionId),
          onStep: (st) => setLiveStatus(`الخطوة ${st.step}: ${st.label}`),
          onThinkingDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === astId ? { ...m, thinking: (m.thinking || '') + delta } : m)),
            );
          },
          onTextDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === astId ? { ...m, content: m.content + delta } : m)),
            );
          },
          onPermission: (perm) => {
            onPermissionRequested?.(perm);
            setLiveStatus(`مطلوب إذن المستخدم (${perm.tool})...`);
          },
          onDeviceCall: (call) => {
            setLiveStatus(`تنفيذ أداة الجهاز: ${call.tool}...`);
            void handleIncomingDeviceBridgeCall(call);
          },
          onEvent: (evt) => {
            if (evt.todos) setTodos(evt.todos);
            if (evt.part) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === astId ? { ...m, parts: upsertToolPart(m.parts, evt.part!) } : m,
                ),
              );
            }
          },
          onError: (msg) => setStreamError(msg),
          onDone: (payload) => {
            if (payload.sessionId) setActiveSessionId(payload.sessionId);
            if (payload.todos) setTodos(payload.todos);
            if (payload.message) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === astId
                    ? {
                        ...m,
                        content: payload.message?.content || m.content,
                        thinking: payload.message?.thinking || m.thinking,
                        parts: payload.message?.parts?.length ? payload.message.parts : m.parts,
                      }
                    : m,
                ),
              );
            }
          },
        },
      );
    } finally {
      setStreaming(false);
      setLiveStatus(null);
    }
  };

  const handleRunTerminal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termCommand.trim() || termRunning) return;
    setTermRunning(true);
    try {
      const res = await runTerminalCommand(termCommand.trim(), !requireToolApproval, activeSessionId);
      const outText = res.requiresPermission
        ? `[صلاحية مطلوبة] ${res.part?.output || 'يرجى الموافقة من شريط الصلاحيات أعلاه.'}`
        : res.output || res.error || '';
      setTermHistory((prev) => [...prev, { cmd: termCommand.trim(), output: outText }]);
    } finally {
      setTermRunning(false);
    }
  };

  const handleQuickRead = async () => {
    const part = await executeTool('read', { path: toolPath }, activeSessionId);
    setToolOutput(part.output || '');
  };

  const subTabs: Array<{ id: ConsoleSubTab; label: string; icon: typeof MessageSquareCode }> = [
    { id: 'chat', label: 'المحادثة والجلسات', icon: MessageSquareCode },
    { id: 'apps_tools', label: 'الأدوات والتطبيقات والجهاز', icon: AppWindow },
    { id: 'agents', label: 'الوكلاء والمهام', icon: Bot },
    { id: 'shared', label: 'المساحة المشتركة', icon: Share2 },
    { id: 'terminal', label: 'الطرفية المحلية', icon: TerminalIcon },
    { id: 'events', label: 'سجل الأحداث (SSE)', icon: Activity },
  ];

  const pendingPermsMap = new Map(
    permissions.filter((p) => p.status === 'pending').map((p) => [p.id, p]),
  );

  return (
    <div className="space-y-3">
      <OpenCodePermissionsBanner
        permissions={permissions}
        alwaysRules={alwaysRules}
        requireToolApproval={requireToolApproval}
        onToggleApprovalMode={onToggleApprovalMode}
        onResolve={onResolvePermission}
        onRemoveAlwaysRule={onRemoveAlwaysRule}
      />

      {/* Console Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-2.5 py-1.5">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 overflow-x-auto no-scrollbar">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono px-1" dir="ltr">
          <span className={sseConnected ? 'text-emerald-500' : 'text-slate-400'}>● SSE</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-600 dark:text-emerald-400">{selectedModel}</span>
          <span aria-hidden="true">·</span>
          <span>@{selectedAgent}</span>
        </div>
      </div>

      {/* Sub-Tab 1: Chat / Session */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">الجلسات</h3>
              <button
                type="button"
                onClick={() => {
                  setActiveSessionId(undefined);
                  setMessages([]);
                }}
                className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                + جديدة
              </button>
            </div>
            <div className="space-y-1.5 max-h-96 overflow-y-auto">
              {sessions.length === 0 ? (
                <p className="text-[11px] text-slate-500">لا توجد جلسات بعد.</p>
              ) : (
                sessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveSessionId(s.id);
                      setMessages(s.messages);
                      setTodos(s.todos);
                    }}
                    className={`w-full p-2 rounded-lg border text-right transition-colors cursor-pointer ${
                      activeSessionId === s.id
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {s.title}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate" dir="ltr">
                      {s.model} · {s.agent}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-9 flex flex-col h-[540px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            {liveStatus && (
              <div className="px-3 py-1 bg-emerald-500/10 border-b border-emerald-500/20 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                <span>{liveStatus}</span>
              </div>
            )}
            {streamError && (
              <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-xs text-amber-700 dark:text-amber-300">
                {streamError}
              </div>
            )}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {messages.length === 0 ? (
                <div className="py-12 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    كونسول OpenCode المباشر (SSE + Thinking + All Tools)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                    {selectedModel} · @{selectedAgent}
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-lg border space-y-2 ${
                      m.role === 'user'
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D131F]'
                    }`}
                  >
                    <div className="text-[11px] font-mono text-slate-500" dir="ltr">
                      {m.role} · {m.model}
                    </div>

                    {m.thinking && (
                      <div className="p-2 rounded border border-sky-500/25 bg-sky-500/5 text-[11px] text-sky-900 dark:text-sky-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                        <div className="flex items-center gap-1 font-semibold mb-1 text-sky-600 dark:text-sky-400">
                          <Brain className="w-3 h-3" />
                          <span>Thinking / Thought:</span>
                        </div>
                        {m.thinking}
                      </div>
                    )}

                    {m.parts && m.parts.length > 0 && (
                      <div className="space-y-1.5">
                        {m.parts.map((part) => {
                          const pendingPerm = part.permissionId ? pendingPermsMap.get(part.permissionId) : undefined;
                          return (
                            <div
                              key={part.id}
                              className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-mono space-y-1"
                              dir="ltr"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                  {part.status === 'running' ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : part.status === 'waiting_permission' ? (
                                    <ShieldAlert className="w-3 h-3 text-amber-500" />
                                  ) : (
                                    <Wrench className="w-3 h-3" />
                                  )}
                                  {part.tool}
                                </span>
                                <span className="text-[10px] text-slate-500">
                                  {part.status}
                                  {typeof part.durationMs === 'number' ? ` · ${part.durationMs}ms` : ''}
                                </span>
                              </div>
                              {pendingPerm && (
                                <div className="flex items-center gap-1.5 py-1" dir="rtl">
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(pendingPerm.id, 'approved')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded bg-emerald-600 text-white text-[10px] cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" /> سماح
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(pendingPerm.id, 'always')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded bg-sky-600 text-white text-[10px] cursor-pointer"
                                  >
                                    <CheckCheck className="w-3 h-3" /> دائماً
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(pendingPerm.id, 'denied')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded border border-red-400 text-red-600 dark:text-red-300 text-[10px] cursor-pointer"
                                  >
                                    <X className="w-3 h-3" /> رفض
                                  </button>
                                </div>
                              )}
                              {part.output && (
                                <pre className="text-[10px] text-slate-700 dark:text-slate-300 overflow-x-auto max-h-32 whitespace-pre-wrap">
                                  {part.output}
                                </pre>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <RichMediaPreview content={m.content || (streaming ? '...' : '')} />
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleConsoleSend} className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="أمر الكونسول..."
                className="flex-1 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={streaming || !promptInput.trim()}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Send className="w-3 h-3" />
                <span>تنفيذ</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Expanded Tools, Device Access & Connected Apps */}
      {subTab === 'apps_tools' && (
        <OpenCodeAppsAndToolsPanel
          onUsePromptTemplate={(prompt) => {
            setPromptInput(prompt);
            setSubTab('chat');
          }}
        />
      )}

      {/* Sub-Tab 3: Agents / Todos & Tools */}
      {subTab === 'agents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">الوكيل النشط</h3>
            <div className="grid grid-cols-2 gap-2">
              {(['build', 'plan', 'explore', 'general'] as AgentRole[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => onSelectAgent(role)}
                  className={`p-2.5 rounded-lg border text-right transition-colors cursor-pointer ${
                    selectedAgent === role
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-mono font-bold" dir="ltr">
                    @{role}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {role === 'build' && 'بناء وتعديل'}
                    {role === 'plan' && 'تخطيط وتحليل'}
                    {role === 'explore' && 'استكشاف'}
                    {role === 'general' && 'عام'}
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">مهام الجلسة</h4>
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {todos.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-[11px]"
                  >
                    <span className="text-slate-800 dark:text-slate-200 truncate">{t.content}</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 shrink-0" dir="ltr">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <FolderSearch className="w-4 h-4 text-emerald-500" />
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">فحص ملفات المشروع</h3>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={toolPath}
                onChange={(e) => setToolPath(e.target.value)}
                dir="ltr"
                className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleQuickRead}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>قراءة</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 font-mono text-[11px] overflow-auto h-72"
            >
              {toolOutput || 'اضغط «قراءة» لاستعراض محتوى الملف.'}
            </pre>
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Shared Space */}
      {subTab === 'shared' && <OpenCodeSharedSpacePanel selectedModel={selectedModel} />}

      {/* Sub-Tab 5: Local Terminal */}
      {subTab === 'terminal' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>الطرفية المحلية</span>
            <span className="font-mono" dir="ltr">
              cwd: /app/applet
            </span>
          </div>
          <div className="p-3 h-80 overflow-y-auto space-y-2.5 font-mono text-xs" dir="ltr">
            {termHistory.length === 0 ? (
              <div className="text-slate-500">Ready. Execute local commands in project workspace.</div>
            ) : (
              termHistory.map((item, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="text-emerald-400">$ {item.cmd}</div>
                  <pre className="whitespace-pre-wrap text-slate-200">{item.output}</pre>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleRunTerminal} className="p-2.5 border-t border-slate-800 flex items-center gap-2" dir="ltr">
            <span className="text-emerald-400 font-mono text-xs">$</span>
            <input
              type="text"
              value={termCommand}
              onChange={(e) => setTermCommand(e.target.value)}
              className="flex-1 bg-transparent text-xs font-mono text-slate-100 focus:outline-none"
              placeholder="ls -la"
            />
            <button
              type="submit"
              disabled={termRunning}
              className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium cursor-pointer"
            >
              {termRunning ? 'Running...' : 'Run'}
            </button>
          </form>
        </div>
      )}

      {/* Sub-Tab 6: Live SSE Events */}
      {subTab === 'events' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              سجل الأحداث المباشر (SSE Live Stream)
            </h3>
            <button
              type="button"
              onClick={() => fetchEvents().then(setEvents)}
              className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              تحديث
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto">
            {events.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-500">لا توجد أحداث.</div>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 shrink-0" dir="ltr">
                      {ev.type}
                    </span>
                    <span className="text-slate-700 dark:text-slate-300 truncate">{ev.summary}</span>
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums shrink-0" dir="ltr">
                    {new Date(ev.timestamp).toLocaleTimeString('ar-EG')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
