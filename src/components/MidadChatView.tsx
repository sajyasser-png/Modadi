import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  Brain,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileCode2,
  FolderKanban,
  Globe,
  History,
  Laptop,
  Loader2,
  Paperclip,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  callOpenCodeStream,
  uploadWorkspaceFile,
  type AgentRole,
  type AlwaysPermissionRule,
  type ChatMessage,
  type OpenCodePermissionRequest,
  type OpenCodeToolPart,
} from '../services/aiService';
import { handleIncomingDeviceBridgeCall } from '../services/deviceBridgeClient';
import { speakWithGeminiTts, stopGeminiAudio } from '../services/geminiTtsService';
import { upsertChatLog, type ConversationLogRecord } from '../services/chatLogsService';
import { ConversationLogsDrawer } from './ConversationLogsDrawer';
import { OpenCodeAppsAndToolsPanel } from './OpenCodeAppsAndToolsPanel';
import { OpenCodePermissionsBanner } from './OpenCodePermissionsBanner';
import { RichMediaPreview } from './RichMediaPreview';

interface MidadChatViewProps {
  selectedModel: string;
  selectedAgent: AgentRole;
  localServerUrl: string;
  onSessionUpdate?: (sessionId: string) => void;
  focusMode?: boolean;
  permissions?: OpenCodePermissionRequest[];
  alwaysRules?: AlwaysPermissionRule[];
  requireToolApproval?: boolean;
  onToggleApprovalMode?: (val: boolean) => void;
  onResolvePermission?: (id: string, decision: 'approved' | 'always' | 'denied') => void;
  onRemoveAlwaysRule?: (ruleId: string) => void;
  onPermissionRequested?: (perm: OpenCodePermissionRequest) => void;
}

export function MidadChatView({
  selectedModel,
  selectedAgent,
  localServerUrl,
  onSessionUpdate,
  focusMode = false,
  permissions = [],
  alwaysRules = [],
  requireToolApproval = true,
  onToggleApprovalMode,
  onResolvePermission,
  onRemoveAlwaysRule,
  onPermissionRequested,
}: MidadChatViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [liveStepLabel, setLiveStepLabel] = useState<string | null>(null);
  const [liveDeviceNote, setLiveDeviceNote] = useState<string | null>(null);
  const [enableDeepThinking, setEnableDeepThinking] = useState(true);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [enableTools, setEnableTools] = useState(true);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [uploadedInfo, setUploadedInfo] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [activeLogId, setActiveLogId] = useState<string | undefined>(undefined);
  const [logsOpen, setLogsOpen] = useState(false);
  const [appsToolsOpen, setAppsToolsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSigRef = useRef<string>('');

  useEffect(() => {
    return () => {
      stopGeminiAudio();
    };
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, permissions.length]);

  useEffect(() => {
    if (streaming || messages.length === 0) return;
    const hasReply = messages.some((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!hasReply) return;

    const last = messages[messages.length - 1];
    const logId = activeLogId || `midad-${Date.now()}`;
    const sig = `${logId}:${messages.length}:${last?.content?.length ?? 0}:${last?.parts?.length ?? 0}`;
    if (sig === lastSavedSigRef.current) return;
    lastSavedSigRef.current = sig;
    if (!activeLogId) setActiveLogId(logId);

    void upsertChatLog({
      id: logId,
      workspace: 'midad',
      model: selectedModel,
      agent: selectedAgent,
      messages,
    }).catch(() => undefined);
  }, [streaming, messages, activeLogId, selectedModel, selectedAgent]);

  const handleRestoreLog = (log: ConversationLogRecord) => {
    stopGeminiAudio();
    setReadingId(null);
    setActiveLogId(log.id);
    setSessionId(undefined);
    const restored: ChatMessage[] = log.messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      thinking: m.thinking,
      model: m.model || log.model,
      agent: (m.agent as AgentRole) || selectedAgent,
      parts: m.parts?.map((p) => ({
        id: p.id,
        tool: String(p.tool || 'read'),
        status: (p.status as OpenCodeToolPart['status']) || 'completed',
        input: p.input || {},
        output: p.output,
        startedAt: m.createdAt,
      })),
      sources: m.sources,
      createdAt: m.createdAt,
    }));
    lastSavedSigRef.current = '';
    setMessages(restored);
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadWorkspaceFile(file);
      setUploadedInfo(`تم رفع الملف إلى: ${res.path}`);
      setInput((prev) => `${prev ? prev + '\n' : ''}راجع الملف المرفوع: ${res.path}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'تعذر رفع الملف.');
    } finally {
      e.target.value = '';
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setLiveStepLabel(null);
    setLiveDeviceNote(null);
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleShare = async (text: string, id: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'محادثة مداد الرحمن', text });
      } catch {
        // ignore share abort
      }
    } else {
      handleCopy(text, id);
    }
  };

  const handleReadAloud = async (text: string, id: string) => {
    if (readingId === id) {
      stopGeminiAudio();
      setReadingId(null);
      return;
    }
    setErrorBanner(null);
    setReadingId(id);
    await speakWithGeminiTts(text, {
      onStart: () => setReadingId(id),
      onEnd: () => setReadingId(null),
      onError: (msg) => {
        setReadingId(null);
        setErrorBanner(msg);
      },
    });
  };

  const upsertToolPartInMessage = (existingParts: OpenCodeToolPart[] | undefined, nextPart: OpenCodeToolPart): OpenCodeToolPart[] => {
    const arr = existingParts ? [...existingParts] : [];
    const idx = arr.findIndex((p) => p.id === nextPart.id);
    if (idx >= 0) {
      arr[idx] = nextPart;
      return arr;
    }
    return [...arr, nextPart];
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const prompt = input.trim();
    if (!prompt || streaming) return;

    setErrorBanner(null);
    setUploadedInfo(null);
    setLiveStepLabel('بدء الاتصال وبث الأحداث...');
    setLiveDeviceNote(null);

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: prompt,
      model: selectedModel,
      agent: selectedAgent,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `ast-${Date.now()}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: '',
      model: selectedModel,
      agent: selectedAgent,
      parts: [],
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderAssistant]);
    setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await callOpenCodeStream(
        {
          sessionId,
          agent: selectedAgent,
          model: selectedModel,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          enableWebSearch,
          enableDeepThinking,
          enableTools,
        },
        {
          onMeta: (meta) => {
            setSessionId(meta.sessionId);
            onSessionUpdate?.(meta.sessionId);
          },
          onStep: (stepInfo) => {
            setLiveStepLabel(`الخطوة ${stepInfo.step}: ${stepInfo.label}`);
          },
          onThinkingDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, thinking: (m.thinking || '') + delta } : m)),
            );
          },
          onTextDelta: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + delta } : m)),
            );
          },
          onSources: (sources) => {
            setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, sources } : m)));
          },
          onPermission: (perm) => {
            onPermissionRequested?.(perm);
            setLiveStepLabel(`بانتظار قرارك في شريط الأذونات (${perm.tool})...`);
          },
          onDeviceCall: (call) => {
            setLiveDeviceNote(`تنفيذ أداة الجهاز: ${call.tool}...`);
            void handleIncomingDeviceBridgeCall(call).finally(() => {
              setLiveDeviceNote(null);
            });
          },
          onEvent: (evt) => {
            if (evt.part) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, parts: upsertToolPartInMessage(m.parts, evt.part!) }
                    : m,
                ),
              );
            }
          },
          onError: (msg) => {
            setErrorBanner(msg);
          },
          onDone: (payload) => {
            if (payload.sessionId) {
              setSessionId(payload.sessionId);
              onSessionUpdate?.(payload.sessionId);
            }
            if (payload.message) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: payload.message?.content || m.content,
                        thinking: payload.message?.thinking || m.thinking,
                        parts: payload.message?.parts?.length ? payload.message.parts : m.parts,
                        sources: payload.message?.sources?.length ? payload.message.sources : m.sources,
                      }
                    : m,
                ),
              );
            }
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : 'فشل الاتصال بالخادم.');
      }
    } finally {
      setStreaming(false);
      setLiveStepLabel(null);
      setLiveDeviceNote(null);
      abortRef.current = null;
    }
  };

  const quickCommands = [
    { title: 'فحص الحالة والأدوات', desc: 'حالة الخادم والأدوات', cmd: '/status', icon: Activity },
    { title: 'قراءة ملف', desc: 'استعراض package.json', cmd: '/read package.json', icon: FileCode2 },
    { title: 'فحص جهازك الآن', desc: 'استخدام Device Bridge', cmd: 'افحص مواصفات جهازي والشبكة ومعلومات النظام الحالية.', icon: Laptop },
    { title: 'التطبيقات المتصلة', desc: 'استعراض app_list_connections', cmd: '/apps', icon: AppWindow },
  ];

  const pendingPermissionsMap = new Map(
    permissions.filter((p) => p.status === 'pending').map((p) => [p.id, p]),
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full bg-slate-50 dark:bg-[#070A0F] text-slate-900 dark:text-slate-100 overflow-hidden relative transition-colors">
      {/* Visible Real-Time Permission Banner */}
      {onToggleApprovalMode && onResolvePermission && (
        <div className="shrink-0 z-20">
          <OpenCodePermissionsBanner
            compact
            permissions={permissions}
            alwaysRules={alwaysRules}
            requireToolApproval={requireToolApproval}
            onToggleApprovalMode={onToggleApprovalMode}
            onResolve={onResolvePermission}
            onRemoveAlwaysRule={onRemoveAlwaysRule}
          />
        </div>
      )}

      {/* Slim Contextual Alerts */}
      {errorBanner && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 shrink-0 flex items-center justify-between gap-2">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="inline-flex items-center justify-center w-6 h-6 rounded-md hover:bg-amber-200/60 dark:hover:bg-amber-500/20 cursor-pointer shrink-0 transition-colors"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {uploadedInfo && (
        <div className="px-4 py-1 bg-emerald-50 dark:bg-emerald-500/10 border-b border-emerald-200 dark:border-emerald-500/20 text-xs text-emerald-700 dark:text-emerald-300 font-mono shrink-0 flex items-center justify-between gap-2" dir="ltr">
          <span className="truncate">{uploadedInfo}</span>
          <button
            type="button"
            onClick={() => setUploadedInfo(null)}
            className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-emerald-200/60 dark:hover:bg-emerald-500/20 cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Live SSE Step / Device Bridge Telemetry Bar */}
      {(streaming || liveDeviceNote) && (
        <div className="px-4 py-1 border-b border-emerald-500/20 bg-emerald-50/70 dark:bg-emerald-950/20 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            <span className="truncate">{liveDeviceNote || liveStepLabel || 'جاري البث المباشر SSE...'}</span>
          </div>
          <span className="font-mono text-[10px] opacity-80 shrink-0" dir="ltr">
            {selectedModel}
          </span>
        </div>
      )}

      {/* Messages Viewport */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-3.5">
        <div className="max-w-4xl mx-auto space-y-3">
          {messages.length === 0 ? (
            <div className="py-6 sm:py-10 space-y-5 text-center">
              <div className="space-y-1.5 max-w-xl mx-auto">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  OpenCode Local Workspace
                </h1>
                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">{selectedModel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono" dir="ltr">@{selectedAgent}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums" dir="ltr">{localServerUrl}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-right">
                {quickCommands.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => setInput(item.cmd)}
                      className="group p-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D131F] hover:border-emerald-500/50 hover:bg-emerald-50/30 dark:hover:bg-emerald-500/5 transition-colors cursor-pointer text-right space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                          {item.title}
                        </span>
                        <Icon className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-500 shrink-0" />
                      </div>
                      <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate" dir="ltr">
                        {item.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            messages.map((msg, msgIdx) => {
              const isUser = msg.role === 'user';
              const isSpeaking = readingId === msg.id;
              const isLastMsg = msgIdx === messages.length - 1;
              const isThinkingOpen =
                expandedThinking[msg.id] !== undefined
                  ? expandedThinking[msg.id]
                  : Boolean(streaming && isLastMsg && msg.thinking && !msg.content);

              return (
                <article
                  key={msg.id}
                  className={`w-full py-2.5 px-3.5 rounded-xl border transition-colors ${
                    isUser
                      ? 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/[0.06]'
                      : 'border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D131F]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800/60">
                    <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                      <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {isUser ? 'أنت' : 'مداد الرحمن · OpenCode'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 truncate" dir="ltr">
                        {msg.model || selectedModel}
                      </span>
                    </div>

                    {/* Message Actions */}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.content, msg.id)}
                        className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="نسخ"
                        aria-label="نسخ النص"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShare(msg.content, msg.id)}
                        className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="مشاركة"
                        aria-label="مشاركة النص"
                      >
                        <Share2 className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleReadAloud(msg.content, msg.id)}
                        className={`inline-flex items-center gap-1 h-6.5 px-1.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          isSpeaking
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                        title={isSpeaking ? 'إيقاف القراءة' : 'استماع'}
                      >
                        {isSpeaking ? (
                          <>
                            <VolumeX className="w-3 h-3" />
                            <span>إيقاف</span>
                          </>
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Live Thinking / Thought Block */}
                  {msg.thinking && (
                    <div className="mb-2 rounded-lg border border-sky-500/25 bg-sky-50/70 dark:bg-sky-950/20 overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedThinking((prev) => ({ ...prev, [msg.id]: !isThinkingOpen }))
                        }
                        className="w-full flex items-center justify-between px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5">
                          <Brain className={`w-3.5 h-3.5 ${streaming && isLastMsg && !msg.content ? 'animate-pulse' : ''}`} />
                          <span>مسار التفكير والاستدلال (Thought / Thinking)</span>
                          <span className="text-[10px] font-mono opacity-75 tabular-nums" dir="ltr">
                            ({msg.thinking.length} chars)
                          </span>
                        </div>
                        {isThinkingOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {isThinkingOpen && (
                        <div className="px-3 pb-2.5 pt-1.5 text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap border-t border-sky-500/20 max-h-60 overflow-y-auto leading-relaxed">
                          {msg.thinking}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Built-in Tool Parts Live Cards */}
                  {msg.parts && msg.parts.length > 0 && (
                    <div className="space-y-1.5 mb-2.5">
                      {msg.parts.map((part) => {
                        const isPartOpen = expandedTools[part.id] ?? (part.status !== 'completed' || (part.output?.length ?? 0) < 400);
                        const matchingPending = part.permissionId ? pendingPermissionsMap.get(part.permissionId) : undefined;
                        return (
                          <div
                            key={part.id}
                            className={`rounded-lg border overflow-hidden transition-colors ${
                              part.status === 'waiting_permission'
                                ? 'border-amber-400/70 dark:border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30'
                                : part.status === 'error'
                                ? 'border-red-300 dark:border-red-500/40 bg-red-50/60 dark:bg-red-950/20'
                                : part.status === 'running'
                                ? 'border-emerald-400/60 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/75'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedTools((prev) => ({ ...prev, [part.id]: !isPartOpen }))}
                              className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {part.status === 'running' ? (
                                  <Loader2 className="w-3.5 h-3.5 text-emerald-500 animate-spin shrink-0" />
                                ) : part.status === 'waiting_permission' ? (
                                  <ShieldAlert className="w-3.5 h-3.5 text-amber-500 animate-pulse shrink-0" />
                                ) : (
                                  <Wrench className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                )}
                                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                                  {part.tool}
                                </span>
                                {part.label && part.label !== part.tool && (
                                  <span className="text-slate-600 dark:text-slate-300 truncate hidden sm:inline">
                                    · {part.label}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]" dir="ltr">
                                {typeof part.durationMs === 'number' && (
                                  <span className="text-slate-500 tabular-nums">{part.durationMs}ms</span>
                                )}
                                <span
                                  className={
                                    part.status === 'completed'
                                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                      : part.status === 'waiting_permission'
                                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                      : part.status === 'error'
                                      ? 'text-red-600 dark:text-red-400 font-semibold'
                                      : 'text-sky-600 dark:text-sky-400 font-semibold'
                                  }
                                >
                                  {part.status}
                                </span>
                                {isPartOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </div>
                            </button>

                            {/* Inline Permission Actions right inside tool card if waiting */}
                            {matchingPending && onResolvePermission && (
                              <div className="px-2.5 py-1.5 border-t border-amber-300/60 dark:border-amber-500/30 flex flex-wrap items-center justify-between gap-2 bg-amber-100/60 dark:bg-amber-900/20">
                                <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                  مطلوب إذنك للمتابعة:
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(matchingPending.id, 'approved')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>سماح</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(matchingPending.id, 'always')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
                                  >
                                    <CheckCheck className="w-3 h-3" />
                                    <span>دائماً</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onResolvePermission(matchingPending.id, 'denied')}
                                    className="inline-flex items-center gap-1 h-6 px-2 rounded border border-red-400/50 text-red-700 dark:text-red-300 text-[10px] font-semibold cursor-pointer hover:bg-red-500/10"
                                  >
                                    <X className="w-3 h-3" />
                                    <span>رفض</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {isPartOpen && (
                              <div className="px-2.5 pb-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-1.5 font-mono text-[10px]" dir="ltr">
                                {Object.keys(part.input || {}).length > 0 && (
                                  <pre className="text-slate-600 dark:text-slate-400 overflow-x-auto whitespace-pre-wrap break-all">
                                    input: {JSON.stringify(part.input)}
                                  </pre>
                                )}
                                {part.output && (
                                  <pre className="p-2 rounded bg-slate-950/95 text-slate-200 overflow-x-auto max-h-48 whitespace-pre-wrap">
                                    {part.output}
                                  </pre>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.content ? (
                    <div className="relative">
                      <RichMediaPreview content={msg.content} />
                      {streaming && msg.role === 'assistant' && isLastMsg && (
                        <span className="inline-block w-1.5 h-3.5 bg-emerald-500 dark:bg-emerald-400 animate-pulse ml-1 align-middle rounded-xs" />
                      )}
                    </div>
                  ) : (
                    streaming && msg.role === 'assistant' && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {msg.thinking
                          ? 'جاري تحليل الاستجابة...'
                          : msg.parts && msg.parts.length > 0
                          ? 'جاري تنفيذ الأدوات المدمجة...'
                          : 'جاري التوليد...'}
                      </p>
                    )
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-slate-500">المصادر:</span>
                      {msg.sources.slice(0, 6).map((src, idx) => (
                        <a
                          key={`${src.url}-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                        >
                          <span className="truncate max-w-[180px]">{src.title}</span>
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Cohesive Unified Bottom Composer */}
      <div className="px-3 sm:px-5 pb-2.5 pt-1 shrink-0 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-[#070A0F] dark:via-[#070A0F]">
        <form
          onSubmit={handleSend}
          className="max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] shadow-sm focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-all"
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="اكتب رسالتك أو اطلب استخدام أدوات المشروع والجهاز والتطبيقات..."
            className="w-full px-3.5 pt-2.5 pb-1.5 bg-transparent text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none max-h-28 overflow-y-auto"
          />

          <div className="px-2.5 pb-2 pt-1 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 dark:border-slate-800/70">
            {!focusMode ? (
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setEnableDeepThinking((v) => !v)}
                  className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    enableDeepThinking
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <Brain className="w-3 h-3" />
                  <span>تفكير عميق</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnableWebSearch((v) => !v)}
                  className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    enableWebSearch
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <Globe className="w-3 h-3" />
                  <span>بحث الويب</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEnableTools((v) => !v)}
                  className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    enableTools
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 border border-transparent'
                  }`}
                >
                  <Wrench className="w-3 h-3" />
                  <span>الأدوات</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAppsToolsOpen(true)}
                  className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors cursor-pointer text-[11px] font-medium whitespace-nowrap shrink-0"
                >
                  <AppWindow className="w-3 h-3" />
                  <span>الأدوات والجهاز والتطبيقات</span>
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                {selectedModel}
              </div>
            )}

            <div className="flex items-center gap-1 shrink-0 mr-auto">
              <input ref={fileInputRef} type="file" onChange={handleFilePick} className="hidden" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-[11px] font-medium"
                title="إرفاق ملف"
              >
                <Paperclip className="w-3 h-3" />
                <span className="hidden sm:inline">إرفاق</span>
              </button>

              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-[11px] font-medium"
                title="سجلات المحادثات"
              >
                <History className="w-3 h-3 text-emerald-500" />
                <span className="hidden sm:inline">السجلات</span>
              </button>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopGeminiAudio();
                    setReadingId(null);
                    setActiveLogId(undefined);
                    lastSavedSigRef.current = '';
                    setMessages([]);
                    setSessionId(undefined);
                  }}
                  className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:border-red-500/30 hover:bg-red-500/5 transition-colors cursor-pointer"
                  title="تفريغ الشاشة (محادثة جديدة)"
                  aria-label="محادثة جديدة"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}

              {streaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold transition-all active:scale-[0.98] cursor-pointer shrink-0"
                >
                  <Square className="w-3 h-3" />
                  <span>إيقاف</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:hover:bg-emerald-600 text-white text-[11px] font-semibold transition-all active:scale-[0.98] cursor-pointer shrink-0"
                >
                  <Send className="w-3 h-3" />
                  <span>إرسال</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Connected Apps, Device Bridge & Expanded Tools Modal */}
      {appsToolsOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-5xl max-h-[88vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <AppWindow className="w-4 h-4 text-violet-500" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  أدوات OpenCode المدمجة، الوصول للجهاز، والتطبيقات المتصلة
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAppsToolsOpen(false)}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3.5">
              <OpenCodeAppsAndToolsPanel
                onUsePromptTemplate={(promptText) => {
                  setInput(promptText);
                  setAppsToolsOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      <ConversationLogsDrawer
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        defaultWorkspace="midad"
        activeLogId={activeLogId}
        onRestoreLog={handleRestoreLog}
      />
    </div>
  );
}
