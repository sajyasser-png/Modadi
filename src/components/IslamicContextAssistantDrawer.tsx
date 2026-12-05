import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  History,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { fetchGeminiSettings } from '../services/geminiSettingsService';
import {
  ISLAMIC_TOOLS_CATALOG,
  streamGeminiAllToolsChat,
  type GeminiToolKey,
  type GeminiToolsChatMessage,
  type IslamicToolKey,
} from '../services/geminiToolsChatService';
import { upsertChatLog, type ConversationLogRecord } from '../services/chatLogsService';
import { speakWithGeminiTts, stopGeminiAudio } from '../services/geminiTtsService';
import { ConversationLogsDrawer } from './ConversationLogsDrawer';
import { RichMediaPreview } from './RichMediaPreview';

interface IslamicContextAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceType: 'quran-assistant' | 'sunnah-assistant';
  contextTitle: string;
  contextSummary: string;
  systemPromptContext: string;
  suggestedPrompts: string[];
  preferredIslamicTools?: Partial<Record<IslamicToolKey, boolean>>;
  settingsVersion?: number;
}

const ALL_GEMINI_TOOLS_OFF: Record<GeminiToolKey, boolean> = {
  googleSearch: false,
  urlContext: false,
  codeExecution: false,
  googleMaps: false,
  generateImage: false,
  generateMusic: false,
  generateVideo: false,
  synthesizeSpeech: false,
  embedContent: false,
  calibratedDecision: false,
  deepResearch: false,
  antigravityAgent: false,
  workspaceTools: false,
};

function buildAllIslamicToolsMap(overrides?: Partial<Record<IslamicToolKey, boolean>>): Record<IslamicToolKey, boolean> {
  const base = {} as Record<IslamicToolKey, boolean>;
  for (const t of ISLAMIC_TOOLS_CATALOG) {
    base[t.key] = true;
  }
  return { ...base, ...(overrides || {}) };
}

export function IslamicContextAssistantDrawer({
  isOpen,
  onClose,
  workspaceType,
  contextTitle,
  contextSummary,
  systemPromptContext,
  suggestedPrompts,
  preferredIslamicTools,
  settingsVersion = 0,
}: IslamicContextAssistantDrawerProps) {
  const [messages, setMessages] = useState<GeminiToolsChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [showFullContext, setShowFullContext] = useState(false);
  const [activeLogId, setActiveLogId] = useState<string | undefined>(undefined);
  const [logsOpen, setLogsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSigRef = useRef<string>('');

  const enabledIslamicTools = useMemo(
    () => buildAllIslamicToolsMap(preferredIslamicTools),
    [preferredIslamicTools],
  );

  useEffect(() => {
    fetchGeminiSettings()
      .then((res) => {
        if (res.settings?.taskExecutionModel) {
          setSelectedModel(res.settings.taskExecutionModel);
        }
      })
      .catch(() => undefined);
  }, [settingsVersion]);

  useEffect(() => {
    return () => {
      stopGeminiAudio();
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isOpen]);

  // Auto-save turns into persistent logs
  useEffect(() => {
    if (streaming || messages.length === 0) return;
    const hasReply = messages.some((m) => m.role === 'assistant' && m.content.trim().length > 0);
    if (!hasReply) return;

    const last = messages[messages.length - 1];
    const logId = activeLogId || `${workspaceType}-${Date.now()}`;
    const sig = `${logId}:${messages.length}:${last?.content?.length ?? 0}:${last?.usage?.totalTokens ?? 0}`;
    if (sig === lastSavedSigRef.current) return;
    lastSavedSigRef.current = sig;
    if (!activeLogId) setActiveLogId(logId);

    void upsertChatLog({
      id: logId,
      workspace: workspaceType,
      contextLabel: contextTitle,
      model: selectedModel,
      messages,
    }).catch(() => undefined);
  }, [streaming, messages, activeLogId, workspaceType, contextTitle, selectedModel]);

  if (!isOpen) return null;

  const handleSend = async (overridePrompt?: string) => {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || streaming) return;

    setErrorBanner(null);
    const userMsg: GeminiToolsChatMessage = {
      id: `iu-${Date.now()}`,
      role: 'user',
      content: prompt,
      model: selectedModel,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `ia-${Date.now()}`;
    const placeholder: GeminiToolsChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: '',
      model: selectedModel,
      toolInvocations: [],
      grounding: { webSources: [], searchQueries: [], urlContexts: [], mapPlaces: [] },
      createdAt: new Date().toISOString(),
    };

    const history = [...messages, userMsg];
    setMessages([...history, placeholder]);
    if (!overridePrompt) setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const systemInstruction = [
      'أنت المساعد الذكي المتخصص للقرآن الكريم والسنة النبوية داخل منصة «مداد الرحمن».',
      'لديك رؤية مباشرة وفورية لكل ما يفتحه المستخدم الآن على شاشته (السورة/الآية/الرواية/التجويد/التفسير أو التسبيح/الحديث/الكتاب/الأذكار/الزكاة/المواريث).',
      'أجب بدقة علمية وموثوقية عالية، مستنداً إلى أدوات القرآن والسنة المفعّلة للتحقق وتوثيق التخريج والتفسير والتجويد، وربط الإجابة مباشرة بما يراه المستخدم أمامه دون إطالة زائدة.',
      '',
      '=== ما يراه المستخدم الآن على الشاشة ===',
      systemPromptContext,
    ].join('\n');

    try {
      await streamGeminiAllToolsChat(
        {
          model: selectedModel,
          thinkingLevel: 'auto',
          systemInstruction,
          enabledTools: ALL_GEMINI_TOOLS_OFF,
          enabledIslamicTools,
          messages: history.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        },
        {
          onThoughtDelta: (text) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, thinking: (m.thinking || '') + text } : m)),
            );
          },
          onTextDelta: (text) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + text } : m)),
            );
          },
          onToolCall: (call) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolInvocations: [
                        ...(m.toolInvocations || []),
                        {
                          callId: call.callId,
                          name: call.name,
                          label: call.label,
                          args: call.args,
                          status: 'running',
                        },
                      ],
                    }
                  : m,
              ),
            );
          },
          onToolResult: (res) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const list = m.toolInvocations || [];
                const updated = list.some((t) => t.callId === res.callId)
                  ? list.map((t) =>
                      t.callId === res.callId
                        ? { ...t, status: res.status, durationMs: res.durationMs, summary: res.summary }
                        : t,
                    )
                  : [
                      ...list,
                      {
                        callId: res.callId,
                        name: res.name,
                        label: res.label,
                        args: {},
                        status: res.status,
                        durationMs: res.durationMs,
                        summary: res.summary,
                      },
                    ];
                return { ...m, toolInvocations: updated };
              }),
            );
          },
          onUsage: (usage) => {
            setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, usage } : m)));
          },
          onError: (err) => {
            setErrorBanner(err.message);
          },
          onDone: (summary) => {
            if (summary.usage) {
              setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, usage: summary.usage } : m)));
            }
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : 'تعذر الاتصال بالمساعد.');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRestoreLog = (log: ConversationLogRecord) => {
    stopGeminiAudio();
    setReadingId(null);
    setActiveLogId(log.id);
    lastSavedSigRef.current = '';
    setMessages(
      log.messages.map((m) => ({
        id: m.id,
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
        thinking: m.thinking,
        model: m.model || log.model,
        toolInvocations: m.toolInvocations?.map((t) => ({
          callId: t.callId,
          name: t.name,
          label: t.label,
          args: t.args || {},
          status: t.status,
          durationMs: t.durationMs,
          summary: t.summary,
        })),
        usage: m.usage,
        createdAt: m.createdAt,
      })),
    );
  };

  const handleReadAloud = async (text: string, id: string) => {
    if (readingId === id) {
      stopGeminiAudio();
      setReadingId(null);
      return;
    }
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

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/45 dark:bg-black/70 backdrop-blur-xs flex justify-end"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-xl h-full bg-white dark:bg-[#0B101B] border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-[#0B101B] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                  {workspaceType === 'quran-assistant' ? 'مساعد القرآن والتجويد الذكي' : 'مساعد السنة والفقه الذكي'}
                </h3>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopGeminiAudio();
                    setReadingId(null);
                    setActiveLogId(undefined);
                    lastSavedSigRef.current = '';
                    setMessages([]);
                  }}
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                  title="سؤال جديد"
                >
                  <Plus className="w-3 h-3 text-emerald-500" />
                  <span>جديد</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                title="سجلات المساعد"
              >
                <History className="w-3 h-3 text-emerald-500" />
                <span>السجلات</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Live Screen Context Card */}
          <div className="px-3.5 py-2 border-b border-emerald-500/20 bg-emerald-500/[0.06] shrink-0 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300 min-w-0">
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">يرى المساعد الآن: {contextTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowFullContext((v) => !v)}
                className="text-[10px] text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer shrink-0"
              >
                {showFullContext ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}
              </button>
            </div>
            <p className="text-[11px] text-slate-700 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {contextSummary}
            </p>
            {showFullContext && (
              <pre className="mt-1 p-2 rounded-md border border-emerald-500/20 bg-white/80 dark:bg-slate-950/70 text-[10px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-36 overflow-y-auto font-sans">
                {systemPromptContext}
              </pre>
            )}
          </div>

          {errorBanner && (
            <div className="px-3.5 py-2 bg-red-50 dark:bg-red-500/10 border-b border-red-200 dark:border-red-500/30 text-[11px] text-red-700 dark:text-red-300 flex items-center justify-between gap-2 shrink-0">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages Viewport */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5 bg-slate-50/40 dark:bg-[#070A0F]">
            {messages.length === 0 ? (
              <div className="py-4 space-y-3">
                <div className="text-center space-y-1">
                  <BookOpen className="w-6 h-6 mx-auto text-emerald-600 dark:text-emerald-400" />
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    اسأل عما أمامك مباشرة
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    تم ربط المساعد تلقائياً بالسياق الحالي وبجميع أدوات القرآن والسنة.
                  </p>
                </div>

                <div className="space-y-1.5">
                  {suggestedPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void handleSend(p)}
                      className="w-full text-right p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] hover:border-emerald-500/60 hover:bg-emerald-500/[0.04] text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isSpeaking = readingId === msg.id;
                return (
                  <article
                    key={msg.id}
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      isUser
                        ? 'border-emerald-500/25 bg-emerald-50/80 dark:bg-emerald-500/[0.07]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800/70 text-[11px]">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {isUser ? 'أنت' : 'المساعد الشرعي الذكي'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(msg.content || '');
                            setCopiedId(msg.id);
                            setTimeout(() => setCopiedId(null), 1300);
                          }}
                          className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                          title="نسخ"
                        >
                          {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        </button>
                        {!isUser && msg.content && (
                          <button
                            type="button"
                            onClick={() => void handleReadAloud(msg.content, msg.id)}
                            className="w-6 h-6 inline-flex items-center justify-center rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-500 cursor-pointer"
                            title={isSpeaking ? 'إيقاف الصوت' : 'قراءة صوتية'}
                          >
                            {isSpeaking ? <VolumeX className="w-3 h-3 text-emerald-500" /> : <Volume2 className="w-3 h-3" />}
                          </button>
                        )}
                      </div>
                    </div>

                    {msg.thinking && (
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedThinking((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }
                          className="w-full px-2.5 py-1 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400 cursor-pointer"
                        >
                          <span>خطوات التحقق والاستنباط</span>
                          {expandedThinking[msg.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                        {expandedThinking[msg.id] && (
                          <div className="px-2.5 pb-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-40 overflow-y-auto">
                            {msg.thinking}
                          </div>
                        )}
                      </div>
                    )}

                    {msg.toolInvocations && msg.toolInvocations.length > 0 && (
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        {msg.toolInvocations.map((t) => (
                          <span
                            key={t.callId}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                          >
                            {t.status === 'running' ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin text-emerald-500" />
                            ) : (
                              <Wrench className="w-2.5 h-2.5 text-emerald-500" />
                            )}
                            <span>{t.label}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.content ? (
                      <RichMediaPreview content={msg.content} />
                    ) : (
                      streaming && <div className="text-[11px] text-slate-500">جاري البحث والتحليل...</div>
                    )}
                  </article>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] flex items-end gap-2 shrink-0"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="اسأل عن الآية، الحكم، التجويد، الحديث، أو الحساب الظاهر أمامك..."
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500 resize-none max-h-24"
            />

            {streaming ? (
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setStreaming(false);
                }}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                <Square className="w-3 h-3" />
                <span>إيقاف</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer shrink-0"
              >
                <Send className="w-3 h-3" />
                <span>اسأل</span>
              </button>
            )}
          </form>
        </div>
      </div>

      <ConversationLogsDrawer
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        defaultWorkspace="islamic-assistant"
        activeLogId={activeLogId}
        onRestoreLog={handleRestoreLog}
      />
    </>
  );
}
