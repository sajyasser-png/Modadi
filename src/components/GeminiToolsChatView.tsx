import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Music,
  Paperclip,
  Plus,
  Scale,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  fetchAllGeminiProviderModels,
  fetchGeminiSettings,
  type ProviderGeminiModel,
} from '../services/geminiSettingsService';
import {
  GEMINI_FALLBACK_TOOLS_CATALOG,
  GEMINI_TOOLS_CATALOG,
  ISLAMIC_TOOLS_CATALOG,
  streamGeminiAllToolsChat,
  type GeminiAttachment,
  type GeminiChatArtifact,
  type GeminiToolKey,
  type GeminiToolsChatMessage,
  type IslamicToolGroup,
  type IslamicToolKey,
  type RawSseLogItem,
} from '../services/geminiToolsChatService';
import { speakWithGeminiTts, stopGeminiAudio } from '../services/geminiTtsService';
import { upsertChatLog, type ConversationLogRecord } from '../services/chatLogsService';
import { ConversationLogsDrawer } from './ConversationLogsDrawer';
import { RichMediaPreview } from './RichMediaPreview';

interface GeminiToolsChatViewProps {
  settingsVersion?: number;
  focusMode?: boolean;
}

const DEFAULT_ENABLED_TOOLS: Record<GeminiToolKey, boolean> = {
  googleSearch: true,
  urlContext: true,
  codeExecution: true,
  googleMaps: true,
  generateImage: true,
  generateMusic: true,
  generateVideo: true,
  synthesizeSpeech: true,
  embedContent: true,
  calibratedDecision: true,
  deepResearch: true,
  antigravityAgent: true,
  workspaceTools: true,
};

const ISLAMIC_TOOLS_STORAGE_KEY = 'midad_islamic_tools_enabled';

const DEFAULT_ISLAMIC_TOOLS: Record<IslamicToolKey, boolean> = {
  quranSurahAyah: false,
  quranSearch: false,
  quranWordMorphology: false,
  quranTafsir: false,
  quranTranslations: false,
  quranQiraat: false,
  quranAudio: false,
  quranMetadata: false,
  quranAsbabNuzul: false,
  quranTajweed: false,
  quranTadabbur: false,
  quranMushafPages: false,
  hadithCollections: false,
  hadithSearch: false,
  hadeethEnc: false,
  hadithCatalog: false,
  hadithSanadTakhrij: false,
  islamhouseLibrary: false,
  islamicSirahHistory: false,
  islamicFiqhAqidah: false,
  arabicIslamicLexicon: false,
  islamicLiveChannels: false,
  hisnAlmuslim: false,
  quranicPropheticDuas: false,
  prayerTimes: false,
  qiblaHijri: false,
  asmaAlHusna: false,
  islamicZakatMawarith: false,
};

export function GeminiToolsChatView({ settingsVersion = 0, focusMode = false }: GeminiToolsChatViewProps) {
  const [messages, setMessages] = useState<GeminiToolsChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [selectedModel, setSelectedModel] = useState('gemini-4-hydrogen');
  const [thinkingLevel, setThinkingLevel] = useState<'auto' | 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH'>('auto');
  const [availableModels, setAvailableModels] = useState<ProviderGeminiModel[]>([]);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);

  const [enabledTools, setEnabledTools] = useState<Record<GeminiToolKey, boolean>>(DEFAULT_ENABLED_TOOLS);
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [enabledIslamicTools, setEnabledIslamicTools] = useState<Record<IslamicToolKey, boolean>>(() => {
    try {
      const saved = localStorage.getItem(ISLAMIC_TOOLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<Record<IslamicToolKey, boolean>>;
        return { ...DEFAULT_ISLAMIC_TOOLS, ...parsed };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_ISLAMIC_TOOLS;
  });
  const [islamicDrawerOpen, setIslamicDrawerOpen] = useState(false);
  const [ssePanelOpen, setSsePanelOpen] = useState(false);
  const [sseLogs, setSseLogs] = useState<RawSseLogItem[]>([]);
  const [sseState, setSseState] = useState<'idle' | 'streaming' | 'completed' | 'error'>('idle');

  const [attachments, setAttachments] = useState<GeminiAttachment[]>([]);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | undefined>(undefined);
  const [locLoading, setLocLoading] = useState(false);

  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [readingId, setReadingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeLogId, setActiveLogId] = useState<string | undefined>(undefined);
  const [logsOpen, setLogsOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSigRef = useRef<string>('');

  useEffect(() => {
    fetchGeminiSettings()
      .then((res) => {
        setServerConfigured(res.configured);
        if (res.settings?.taskExecutionModel) {
          setSelectedModel(res.settings.taskExecutionModel);
        }
      })
      .catch(() => undefined);

    fetchAllGeminiProviderModels()
      .then((cat) => {
        setAvailableModels(cat.models);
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
  }, [messages.length, sseLogs.length]);

  useEffect(() => {
    if (streaming || messages.length === 0) return;
    const hasReply = messages.some((m) => m.role === 'assistant' && (m.content.trim() || (m.artifacts?.length ?? 0) > 0));
    if (!hasReply) return;

    const last = messages[messages.length - 1];
    const logId = activeLogId || `gemini-${Date.now()}`;
    const sig = `${logId}:${messages.length}:${last?.content?.length ?? 0}:${last?.usage?.totalTokens ?? 0}:${last?.toolInvocations?.length ?? 0}:${last?.artifacts?.length ?? 0}`;
    if (sig === lastSavedSigRef.current) return;
    lastSavedSigRef.current = sig;
    if (!activeLogId) setActiveLogId(logId);

    void upsertChatLog({
      id: logId,
      workspace: 'gemini-chat',
      model: selectedModel,
      messages,
    }).catch(() => undefined);
  }, [streaming, messages, activeLogId, selectedModel]);

  const handleRestoreLog = (log: ConversationLogRecord) => {
    stopGeminiAudio();
    setReadingId(null);
    setActiveLogId(log.id);
    if (log.model) setSelectedModel(log.model);
    const restored: GeminiToolsChatMessage[] = log.messages.map((m) => ({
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
      codeBlocks: m.codeBlocks,
      grounding: m.grounding,
      artifacts: m.artifacts?.map((a) => ({
        id: a.id,
        kind: (a.kind as GeminiChatArtifact['kind']) || 'research',
        title: a.title,
        mimeType: a.mimeType,
        dataUrl: a.dataUrl,
        text: a.text,
        meta: a.meta,
      })),
      usage: m.usage,
      createdAt: m.createdAt,
    }));
    lastSavedSigRef.current = '';
    setMessages(restored);
  };

  const selectableChatModels = useMemo(() => {
    const eligible = availableModels.filter(
      (m) =>
        m.category === 'text' ||
        m.category === 'gemma_robotics' ||
        m.id.includes('antigravity') ||
        m.id.includes('deep-research'),
    );
    if (!eligible.some((m) => m.id === selectedModel)) {
      return [
        {
          id: selectedModel,
          rawName: `models/${selectedModel}`,
          displayName: selectedModel,
          description: '',
          category: 'text' as const,
          subCategory: 'الحالي',
          supportedActions: [],
        },
        ...eligible,
      ];
    }
    return eligible;
  }, [availableModels, selectedModel]);

  const activeToolsCount = useMemo(
    () => Object.values(enabledTools).filter(Boolean).length,
    [enabledTools],
  );

  const activeIslamicCount = useMemo(
    () => Object.values(enabledIslamicTools).filter(Boolean).length,
    [enabledIslamicTools],
  );

  useEffect(() => {
    try {
      localStorage.setItem(ISLAMIC_TOOLS_STORAGE_KEY, JSON.stringify(enabledIslamicTools));
    } catch {
      // ignore storage errors
    }
  }, [enabledIslamicTools]);

  const activeFallbackTools = useMemo(() => {
    const allDisabled = activeToolsCount === 0;
    return GEMINI_FALLBACK_TOOLS_CATALOG.filter((item) => {
      if (allDisabled) return true;
      if ((item.name === 'web_search' || item.name === 'get_current_time') && !enabledTools.googleSearch) return true;
      if (item.name === 'fetch' && !enabledTools.urlContext) return true;
      if (
        (item.name === 'read_file' ||
          item.name === 'list_files' ||
          item.name === 'grep_search' ||
          item.name === 'shared_space') &&
        !enabledTools.workspaceTools
      ) {
        return true;
      }
      if (item.name === 'calculate' && !enabledTools.codeExecution) return true;
      return false;
    });
  }, [activeToolsCount, enabledTools]);

  const handleToggleAllTools = (val: boolean) => {
    const next = { ...enabledTools };
    for (const item of GEMINI_TOOLS_CATALOG) {
      next[item.key] = val;
    }
    setEnabledTools(next);
  };

  const handleToggleAllIslamicTools = (val: boolean) => {
    const next = { ...enabledIslamicTools };
    for (const item of ISLAMIC_TOOLS_CATALOG) {
      next[item.key] = val;
    }
    setEnabledIslamicTools(next);
  };

  const handleToggleIslamicGroup = (group: IslamicToolGroup) => {
    const groupItems = ISLAMIC_TOOLS_CATALOG.filter((i) => i.group === group);
    const allGroupActive = groupItems.every((i) => enabledIslamicTools[i.key]);
    const next = { ...enabledIslamicTools };
    for (const item of groupItems) {
      next[item.key] = !allGroupActive;
    }
    setEnabledIslamicTools(next);
  };

  const handlePickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const nextAtts: GeminiAttachment[] = [];
    for (const file of files.slice(0, 4)) {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result || '');
          const comma = res.indexOf(',');
          resolve(comma >= 0 ? res.slice(comma + 1) : res);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      nextAtts.push({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: base64,
      });
    }
    setAttachments((prev) => [...prev, ...nextAtts].slice(0, 4));
    e.target.value = '';
  };

  const handleRequestLocation = () => {
    if (userLocation) {
      setUserLocation(undefined);
      return;
    }
    if (!navigator.geolocation) {
      setErrorBanner('المتصفح لا يدعم تحديد الموقع الجغرافي.');
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        });
        setLocLoading(false);
      },
      () => {
        setErrorBanner('تعذر الوصول للموقع الجغرافي. يمكنك الاستمرار بكتابة اسم المدينة مباشرة.');
        setLocLoading(false);
      },
      { timeout: 8000 },
    );
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setSseState('idle');
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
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

  const handleSend = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const prompt = (overridePrompt ?? input).trim();
    if ((!prompt && attachments.length === 0) || streaming) return;

    setErrorBanner(null);
    const currentAttachments = [...attachments];
    const userMsg: GeminiToolsChatMessage = {
      id: `gu-${Date.now()}`,
      role: 'user',
      content: prompt || 'حلّل الملفات المرفقة.',
      model: selectedModel,
      attachments: currentAttachments,
      createdAt: new Date().toISOString(),
    };

    const assistantId = `ga-${Date.now()}`;
    const placeholderAssistant: GeminiToolsChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: '',
      model: selectedModel,
      toolInvocations: [],
      codeBlocks: [],
      artifacts: [],
      grounding: { webSources: [], searchQueries: [], urlContexts: [], mapPlaces: [] },
      createdAt: new Date().toISOString(),
    };

    const history = [...messages, userMsg];
    setMessages([...history, placeholderAssistant]);
    if (!overridePrompt) setInput('');
    setAttachments([]);
    setStreaming(true);
    setSseState('streaming');
    setSseLogs([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamGeminiAllToolsChat(
        {
          model: selectedModel,
          thinkingLevel,
          enabledTools,
          enabledIslamicTools,
          userLocation,
          messages: history.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments,
          })),
        },
        {
          onRawSseEvent: (log) => {
            setSseLogs((prev) => [...prev.slice(-119), log]);
          },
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
          onCodeExecution: (block) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, codeBlocks: [...(m.codeBlocks || []), block] } : m,
              ),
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
                const exists = list.some((t) => t.callId === res.callId);
                const updated = exists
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
          onGrounding: (grounding) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const cur = m.grounding || { webSources: [], searchQueries: [], urlContexts: [], mapPlaces: [] };
                const webMap = new Map(cur.webSources.map((w) => [w.uri, w]));
                for (const w of grounding.webSources || []) webMap.set(w.uri, w);
                const mapMap = new Map(cur.mapPlaces.map((p) => [p.uri, p]));
                for (const p of grounding.mapPlaces || []) mapMap.set(p.uri, p);
                const qSet = new Set([...cur.searchQueries, ...(grounding.searchQueries || [])]);
                return {
                  ...m,
                  grounding: {
                    webSources: Array.from(webMap.values()),
                    searchQueries: Array.from(qSet),
                    urlContexts: [...cur.urlContexts, ...(grounding.urlContexts || [])],
                    mapPlaces: Array.from(mapMap.values()),
                  },
                };
              }),
            );
          },
          onArtifact: (artifact) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, artifacts: [...(m.artifacts || []), artifact] } : m,
              ),
            );
          },
          onUsage: (usage) => {
            setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, usage } : m)));
          },
          onError: (err) => {
            setErrorBanner(err.message);
            setSseState('error');
          },
          onDone: (summary) => {
            setSseState((cur) => (cur === 'error' ? 'error' : 'completed'));
            if (summary.usage) {
              setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, usage: summary.usage } : m)));
            }
          },
        },
        controller.signal,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorBanner(err instanceof Error ? err.message : 'تعذر إتمام البث عبر SSE.');
        setSseState('error');
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const starterPrompts = [
    {
      title: 'بحث الويب + حساب Python',
      desc: 'يجلب أحدث البيانات ويحسب النتائج برمجياً',
      prompt: 'ابحث في الويب عن أحدث عدد سكان لمدينة الرياض ثم احسب عبر Python النسبة المئوية للنمو خلال آخر 5 سنوات.',
      icon: Globe,
    },
    {
      title: 'استكشاف الخرائط',
      desc: 'استدعاء خرائط Google للأماكن والتقييمات',
      prompt: 'ابحث عبر خرائط Google عن أفضل 4 مقاهي هادئة للدراسة في جدة مع روابطها.',
      icon: MapPin,
    },
    {
      title: 'توليد صورة إبداعية',
      desc: 'إنشاء عمل بصري فوري وعرضه',
      prompt: 'ولّد صورة معمارية عصرية لمكتبة عربية زجاجية وقت الغروب بنسبة 16:9.',
      icon: ImageIcon,
    },
    {
      title: 'تقييم القرارات والتضمين',
      desc: 'قياس التشابه الدلالي وتقييم القرار المعاير',
      prompt: 'قِس التشابه الدلالي عبر التضمين بين "الذكاء الاصطناعي التوليدي" و"نماذج اللغة الكبيرة"، ثم قيّم عبر أداة القرارات هل يناسب هذا المجال المبتدئين.',
      icon: Scale,
    },
    {
      title: 'تأليف موسيقى وصوت',
      desc: 'توليد مقطع موسيقي قصير مع نطق صوتي',
      prompt: 'ألّف مقطوعة موسيقية هادئة قصيرة بالعود والبيانو لمدة 30 ثانية.',
      icon: Music,
    },
    {
      title: 'فحص ملفات المشروع',
      desc: 'قراءة هيكل الشيفرة مباشرة',
      prompt: 'افحص ملف package.json في المشروع ولخّص أبرز المكتبات المثبتة وإصدار @google/genai.',
      icon: FileCode2,
    },
  ];

  const renderArtifact = (art: GeminiChatArtifact) => {
    if (art.kind === 'image' && art.dataUrl) {
      return (
        <div
          key={art.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 overflow-hidden"
        >
          <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 text-[11px]">
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{art.title}</span>
            <a
              href={art.dataUrl}
              download={`gemini-image-${Date.now()}.png`}
              className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تنزيل</span>
            </a>
          </div>
          <div className="p-2 flex justify-center bg-slate-100/60 dark:bg-black/30">
            <img
              src={art.dataUrl}
              alt={art.title}
              referrerPolicy="no-referrer"
              className="max-h-96 rounded-lg object-contain"
            />
          </div>
          {art.text && <p className="px-3 py-2 text-xs text-slate-600 dark:text-slate-300">{art.text}</p>}
        </div>
      );
    }

    if (art.kind === 'audio' && art.dataUrl) {
      return (
        <div
          key={art.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-emerald-500" />
              <span>{art.title}</span>
            </span>
            <a
              href={art.dataUrl}
              download={`gemini-audio-${Date.now()}.wav`}
              className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              <Download className="w-3 h-3" />
              <span>حفظ</span>
            </a>
          </div>
          <audio controls src={art.dataUrl} className="w-full h-9" />
          {art.text && (
            <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap pt-1 border-t border-slate-200/70 dark:border-slate-800">
              {art.text}
            </p>
          )}
        </div>
      );
    }

    if (art.kind === 'video' && art.dataUrl) {
      return (
        <div
          key={art.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 overflow-hidden"
        >
          <div className="px-3 py-2 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-emerald-500" />
              <span>{art.title}</span>
            </span>
          </div>
          <video controls src={art.dataUrl} className="w-full max-h-96 bg-black" />
        </div>
      );
    }

    if (art.kind === 'decision' && art.meta?.answer) {
      const ans = art.meta.answer as Record<string, any>;
      return (
        <div
          key={art.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2 text-xs"
        >
          <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-emerald-500" />
            <span>{art.title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums font-mono" dir="ltr">
            <span>type: {ans.type}</span>
            {typeof ans.noul === 'number' && <span>P(true): {(ans.noul * 100).toFixed(1)}%</span>}
            {ans.choice && <span>choice: {ans.choice}</span>}
            {typeof ans.score === 'number' && <span>score: {ans.score.toFixed(2)}</span>}
            {typeof ans.confidence === 'number' && <span>confidence: {(ans.confidence * 100).toFixed(1)}%</span>}
          </div>
        </div>
      );
    }

    if (art.kind === 'embedding' && art.meta) {
      const meta = art.meta;
      return (
        <div
          key={art.id}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-1.5 text-xs"
        >
          <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-emerald-500" />
            <span>{art.title}</span>
          </div>
          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums" dir="ltr">
            dimensions: {String(meta.dimensions ?? 0)}
            {typeof meta.similarity === 'number' ? ` · cosine_similarity: ${(meta.similarity * 100).toFixed(2)}%` : ''}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full bg-slate-50 dark:bg-[#070A0F] text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* Slim Workspace Control Strip */}
      {!focusMode && (
        <div className="border-b border-slate-200/90 dark:border-slate-800/90 bg-white/85 dark:bg-[#0B0F17]/85 px-3 sm:px-4 py-1.5 shrink-0">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] text-slate-800 dark:text-slate-100 max-w-[200px]"
                  dir="ltr"
                  aria-label="نموذج محادثة Gemini"
                >
                  {selectableChatModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                </select>
              </div>

              <select
                value={thinkingLevel}
                onChange={(e) => setThinkingLevel(e.target.value as any)}
                className="h-6.5 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 shrink-0"
                aria-label="مستوى التفكير"
              >
                <option value="auto">تفكير: تلقائي</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="XHIGH">XHIGH</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen((v) => !v);
                  setIslamicDrawerOpen(false);
                }}
                className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  toolsDrawerOpen
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Wrench className="w-3 h-3 text-emerald-500" />
                <span className="tabular-nums">الأدوات ({activeToolsCount}/{GEMINI_TOOLS_CATALOG.length})</span>
                {toolsDrawerOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setIslamicDrawerOpen((v) => !v);
                  setToolsDrawerOpen(false);
                }}
                className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  islamicDrawerOpen || activeIslamicCount > 0
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="قسم أدوات القرآن والسنة"
              >
                <BookOpen className="w-3 h-3 text-emerald-500" />
                <span className="tabular-nums">القرآن والسنة ({activeIslamicCount}/{ISLAMIC_TOOLS_CATALOG.length})</span>
                {islamicDrawerOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={handleRequestLocation}
                disabled={locLoading}
                className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  userLocation
                    ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="مشاركة الموقع الجغرافي"
              >
                <MapPin className="w-3 h-3" />
                <span>{locLoading ? 'جاري...' : userLocation ? 'الموقع مفعّل' : 'الموقع'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopGeminiAudio();
                    setReadingId(null);
                    setActiveLogId(undefined);
                    lastSavedSigRef.current = '';
                    setMessages([]);
                    setSseLogs([]);
                    setSseState('idle');
                  }}
                  className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  title="بدء محادثة جديدة"
                >
                  <Plus className="w-3 h-3 text-emerald-500" />
                  <span>جديد</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                title="سجلات المحادثات المحفوظة"
              >
                <History className="w-3 h-3 text-emerald-500" />
                <span>السجلات</span>
              </button>

              <button
                type="button"
                onClick={() => setSsePanelOpen((v) => !v)}
                className={`inline-flex items-center gap-1 h-6.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  ssePanelOpen || sseState === 'streaming'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Activity className="w-3 h-3" />
                <span>SSE</span>
                <span className="font-mono tabular-nums opacity-80">· {sseLogs.length}</span>
              </button>
            </div>
          </div>

          {/* Expandable All-Tools Matrix */}
          {toolsDrawerOpen && (
            <div className="max-w-6xl mx-auto mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700 dark:text-slate-200">أدوات Gemini:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleAllTools(true)}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    تفعيل الكل
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAllTools(false)}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
                  >
                    إلغاء الكل
                  </button>
                </div>
              </div>
              <div className="max-h-[36vh] overflow-y-auto pl-1 space-y-1.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5">
                  {GEMINI_TOOLS_CATALOG.map((tool) => {
                    const active = enabledTools[tool.key];
                    return (
                      <button
                        key={tool.key}
                        type="button"
                        onClick={() => setEnabledTools((prev) => ({ ...prev, [tool.key]: !prev[tool.key] }))}
                        title={tool.description}
                        className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md border text-right text-[11px] transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span className="truncate font-medium">{tool.label}</span>
                        {active && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {activeFallbackTools.length > 0 && (
                  <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {activeToolsCount === 0 ? 'الوضع القياسي نشط:' : 'الأدوات القياسية:'}
                    </span>
                    {activeFallbackTools.map((fb) => (
                      <span
                        key={fb.name}
                        title={fb.description}
                        className="px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono"
                        dir="ltr"
                      >
                        {fb.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Dedicated Quran & Sunnah Open-Source Tools Section */}
          {islamicDrawerOpen && (
            <div className="max-w-6xl mx-auto mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    أدوات القرآن والسنة:
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleAllIslamicTools(true)}
                    className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                  >
                    تفعيل الكل ({ISLAMIC_TOOLS_CATALOG.length})
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <button
                    type="button"
                    onClick={() => handleToggleAllIslamicTools(false)}
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:underline cursor-pointer"
                  >
                    تعطيل الكل
                  </button>
                </div>
              </div>

              <div className="max-h-[44vh] overflow-y-auto space-y-2.5 pl-1">
                {(
                  [
                    { group: 'quran' as const, title: 'القرآن الكريم وعلومه' },
                    { group: 'sunnah' as const, title: 'السنة النبوية والحديث' },
                    { group: 'library' as const, title: 'المكتبة والفقه والسيرة' },
                    { group: 'utilities' as const, title: 'الأذكار والمواقيت والفرائض' },
                  ] as const
                ).map((section) => {
                  const items = ISLAMIC_TOOLS_CATALOG.filter((i) => i.group === section.group);
                  const enabledInGroup = items.filter((i) => enabledIslamicTools[i.key]).length;
                  return (
                    <div key={section.group} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          {section.title} ({enabledInGroup}/{items.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleIslamicGroup(section.group)}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer shrink-0"
                        >
                          {enabledInGroup === items.length ? 'إلغاء القسم' : 'تفعيل القسم'}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5">
                        {items.map((tool) => {
                          const active = enabledIslamicTools[tool.key];
                          return (
                            <button
                              key={tool.key}
                              type="button"
                              onClick={() =>
                                setEnabledIslamicTools((prev) => ({ ...prev, [tool.key]: !prev[tool.key] }))
                              }
                              title={tool.description}
                              className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border text-right transition-colors cursor-pointer ${
                                active
                                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100'
                                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold truncate">{tool.label}</div>
                                <div className="text-[9px] font-mono opacity-70 truncate" dir="ltr">
                                  {tool.source}
                                </div>
                              </div>
                              {active && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Alerts */}
      {serverConfigured === false && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 shrink-0">
          مفتاح <span className="font-mono" dir="ltr">GEMINI_API_KEY</span> غير مضبوط على الخادم. يرجى إضافته في لوحة <span className="font-semibold">Settings &gt; Secrets</span> لتشغيل الأدوات والبث الحي.
        </div>
      )}
      {errorBanner && (
        <div className="px-4 py-1.5 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/20 text-xs text-amber-800 dark:text-amber-300 shrink-0 flex items-center justify-between gap-2">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="inline-flex items-center justify-center w-6 h-6 rounded-md hover:bg-amber-200/60 dark:hover:bg-amber-500/20 cursor-pointer shrink-0"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split: Chat Viewport + Optional Live SSE Stream Inspector */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Chat Column */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-3.5">
            <div className="max-w-4xl mx-auto space-y-3">
              {messages.length === 0 ? (
                <div className="py-6 sm:py-8 space-y-5 text-center">
                  <div className="space-y-1.5 max-w-xl mx-auto">
                    <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                      محادثة Gemini
                    </h1>
                    <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">{selectedModel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {activeToolsCount === 0
                          ? `الوضع القياسي (${activeFallbackTools.length})`
                          : `${activeToolsCount} أداة مفعّلة`}
                        {activeIslamicCount > 0 ? ` · ${activeIslamicCount} أداة إسلامية` : ''}
                      </span>
                    </div>
                  </div>

                  {activeIslamicCount > 0 && (
                    <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-center gap-1.5">
                      {[
                        'فسّر لي آية الكرسي من ابن كثير والسعدي مع إعرابها والقراءات',
                        'ابحث عن حديث "إنما الأعمال بالنيات" مع شرحه ودرجته من HadeethEnc',
                        'هات أذكار الصباح من حصن المسلم ومواقيت الصلاة اليوم في مكة المكرمة',
                      ].map((qPrompt) => (
                        <button
                          key={qPrompt}
                          type="button"
                          onClick={() => handleSend(undefined, qPrompt)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-[11px] font-medium text-emerald-800 dark:text-emerald-200 transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3 shrink-0" />
                          <span>{qPrompt}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-right">
                    {starterPrompts.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => handleSend(undefined, item.prompt)}
                          className="group p-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D131F] hover:border-emerald-500/50 hover:bg-emerald-50/30 dark:hover:bg-emerald-500/5 transition-all duration-150 cursor-pointer text-right space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 truncate">
                              {item.title}
                            </span>
                            <Icon className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-500 shrink-0" />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{item.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const isSpeaking = readingId === msg.id;
                  const isLastAssistant = !isUser && msg.id === messages[messages.length - 1]?.id;

                  return (
                    <article
                      key={msg.id}
                      className={`w-full py-2.5 px-3.5 sm:px-4 rounded-xl border transition-colors space-y-2 ${
                        isUser
                          ? 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/[0.06]'
                          : 'border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#0D131F]'
                      }`}
                    >
                      {/* Message Header */}
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800/60">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs min-w-0">
                          <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1">
                            {!isUser && <Bot className="w-3.5 h-3.5 text-emerald-500" />}
                            <span>{isUser ? 'أنت' : 'Gemini'}</span>
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                          <span className="font-mono text-emerald-600 dark:text-emerald-400 text-[11px] truncate" dir="ltr">
                            {msg.model || selectedModel}
                          </span>
                          {msg.usage?.durationMs && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums font-mono" dir="ltr">
                                {(msg.usage.durationMs / 1000).toFixed(2)}s
                              </span>
                            </>
                          )}
                          {typeof msg.usage?.totalTokens === 'number' && msg.usage.totalTokens > 0 && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {msg.usage.totalTokens} توكن
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.content, msg.id)}
                            className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                            title="نسخ"
                            aria-label="نسخ النص"
                          >
                            {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>

                          {!isUser && msg.content && (
                            <button
                              type="button"
                              onClick={() => handleReadAloud(msg.content, msg.id)}
                              className={`inline-flex items-center justify-center w-6.5 h-6.5 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                                isSpeaking
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                              }`}
                              title={isSpeaking ? 'إيقاف القراءة' : 'استماع'}
                            >
                              {isSpeaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* User Attachments */}
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.attachments.map((att, idx) => (
                            <span
                              key={`${att.name}-${idx}`}
                              className="text-[10px] font-mono text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-900 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700"
                              dir="ltr"
                            >
                              {att.name} ({att.mimeType})
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Reasoning Stream */}
                      {msg.thinking && (
                        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedThinking((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                            }
                            className="w-full flex items-center justify-between px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <Brain className="w-3 h-3 text-emerald-500" />
                              <span>مسار التفكير</span>
                            </span>
                            {expandedThinking[msg.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                          {expandedThinking[msg.id] && (
                            <div className="max-h-48 overflow-y-auto px-2.5 pb-2 text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-wrap border-t border-slate-200/80 dark:border-slate-800 pt-1.5">
                              {msg.thinking}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Live Tool Calls Timeline */}
                      {msg.toolInvocations && msg.toolInvocations.length > 0 && (
                        <div className="space-y-1">
                          {msg.toolInvocations.map((t) => (
                            <div
                              key={t.callId}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 text-[11px] flex flex-wrap items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {t.status === 'running' ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-emerald-500 shrink-0" />
                                ) : t.status === 'error' ? (
                                  <X className="w-3 h-3 text-red-500 shrink-0" />
                                ) : (
                                  <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                                )}
                                <span className="font-semibold text-slate-800 dark:text-slate-200">{t.label}</span>
                                <span className="font-mono text-[10px] text-slate-500" dir="ltr">({t.name})</span>
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                                {t.summary || (t.status === 'running' ? 'جاري التنفيذ...' : '')}
                                {typeof t.durationMs === 'number' ? ` · ${t.durationMs}ms` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Python Code Execution Blocks */}
                      {msg.codeBlocks && msg.codeBlocks.length > 0 && (
                        <div className="space-y-1.5">
                          {msg.codeBlocks.map((cb, idx) => (
                            <div
                              key={idx}
                              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 p-2.5 text-[11px] font-mono overflow-x-auto max-h-60 overflow-y-auto"
                              dir="ltr"
                            >
                              <div className="flex items-center gap-1.5 text-emerald-400 mb-1 text-[10px]">
                                <Code2 className="w-3 h-3" />
                                <span>{cb.phase === 'code' ? `${cb.language || 'PYTHON'} Code` : `Output (${cb.outcome || 'OK'})`}</span>
                              </div>
                              <pre className="whitespace-pre-wrap">{cb.code || cb.output}</pre>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Generated Rich Artifacts */}
                      {msg.artifacts && msg.artifacts.length > 0 && (
                        <div className="space-y-2">
                          {msg.artifacts.map((art) => renderArtifact(art))}
                        </div>
                      )}

                      {/* Response Markdown Content */}
                      {msg.content ? (
                        <div className="relative">
                          <RichMediaPreview content={msg.content} />
                          {streaming && isLastAssistant && (
                            <span className="inline-block w-1.5 h-4 bg-emerald-500 dark:bg-emerald-400 animate-pulse ml-1 align-middle rounded-xs" />
                          )}
                        </div>
                      ) : (
                        streaming && isLastAssistant && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                            <span>جاري المعالجة...</span>
                          </div>
                        )
                      )}

                      {/* Grounding Citations & Map Links */}
                      {msg.grounding &&
                        (msg.grounding.webSources.length > 0 ||
                          msg.grounding.mapPlaces.length > 0 ||
                          msg.grounding.urlContexts.length > 0) && (
                          <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 space-y-2 text-[11px]">
                            {msg.grounding.webSources.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <Compass className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>مصادر Google Search</span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {msg.grounding.webSources.map((src) => (
                                    <a
                                      key={src.uri}
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 hover:underline bg-slate-100 dark:bg-slate-800/80 px-2 py-1 rounded-md"
                                    >
                                      <span className="truncate max-w-[220px]">{src.title}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.grounding.urlContexts.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <Globe className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>الروابط التي تم جلبها (fetch / URL Context)</span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {Array.from(new Map(msg.grounding.urlContexts.map((u) => [u.url, u])).values()).map((u) => (
                                    <a
                                      key={u.url}
                                      href={u.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 hover:underline bg-slate-100 dark:bg-slate-800/80 px-2 py-1 rounded-md font-mono text-[10px]"
                                      dir="ltr"
                                    >
                                      <span className="truncate max-w-[240px]">{u.url}</span>
                                      <span className="opacity-70">({u.status})</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.grounding.mapPlaces.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>روابط خرائط Google</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {msg.grounding.mapPlaces.map((pl) => (
                                    <a
                                      key={pl.uri}
                                      href={pl.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50 dark:bg-slate-900 flex flex-col gap-0.5"
                                    >
                                      <span className="font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                                        <span>{pl.title}</span>
                                        <ExternalLink className="w-3 h-3 shrink-0" />
                                      </span>
                                      {pl.snippet && <span className="text-[10px] text-slate-500 line-clamp-2">{pl.snippet}</span>}
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                    </article>
                  );
                })
              )}
              <div ref={scrollEndRef} />
            </div>
          </div>

          {/* Unified Multimodal Composer */}
          <div className="px-3 sm:px-5 pb-2.5 pt-1 shrink-0 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-[#070A0F] dark:via-[#070A0F]">
            <form
              onSubmit={(e) => handleSend(e)}
              className="max-w-4xl mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] shadow-sm focus-within:border-emerald-500/60 focus-within:ring-2 focus-within:ring-emerald-500/15 transition-all"
            >
              {attachments.length > 0 && (
                <div className="px-3 pt-2 flex flex-wrap gap-1.5">
                  {attachments.map((att, idx) => (
                    <span
                      key={`${att.name}-${idx}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[10px] font-mono"
                      dir="ltr"
                    >
                      <span className="truncate max-w-[140px]">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label="إزالة المرفق"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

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
                placeholder="اكتب طلبك..."
                className="w-full px-3.5 pt-2.5 pb-1.5 bg-transparent text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none max-h-24"
              />

              <div className="px-2.5 pb-2 pt-1 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800/70">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,audio/*,video/*,.pdf,.txt,.md,.json,.ts,.tsx,.py"
                    onChange={handlePickFiles}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer font-medium"
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>إرفاق</span>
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
                        setSseLogs([]);
                        setSseState('idle');
                      }}
                      className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/5 cursor-pointer"
                      title="تفريغ الشاشة (محادثة جديدة)"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {streaming ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold transition-all cursor-pointer"
                  >
                    <Square className="w-3 h-3" />
                    <span>إيقاف</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && attachments.length === 0}
                    className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[11px] font-semibold shadow-2xs transition-all cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>إرسال</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Collapsible Live SSE Stream Inspector Drawer */}
        {ssePanelOpen && (
          <aside className="w-72 lg:w-80 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] flex flex-col shrink-0 overflow-hidden">
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                <span>سجل SSE</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="font-mono text-slate-500 tabular-nums" dir="ltr">
                  {sseState}
                </span>
                <button
                  type="button"
                  onClick={() => setSsePanelOpen(false)}
                  className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="إغلاق لوحة SSE"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5 font-mono text-[10px]" dir="ltr">
              {sseLogs.length === 0 ? (
                <div className="py-8 text-center text-slate-400 font-sans text-xs" dir="rtl">
                  أرسل رسالة لمتابعة أحداث البث الحي.
                </div>
              ) : (
                sseLogs.map((item, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className="p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        #{item.id} · {item.event}
                      </span>
                      <span className="tabular-nums">{item.timestamp}</span>
                    </div>
                    <div className="text-slate-700 dark:text-slate-300 break-all line-clamp-2">
                      {item.preview}
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      <ConversationLogsDrawer
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        defaultWorkspace="gemini-chat"
        activeLogId={activeLogId}
        onRestoreLog={handleRestoreLog}
      />
    </div>
  );
}
