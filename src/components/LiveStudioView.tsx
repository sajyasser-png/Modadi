import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  History,
  Languages,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchGeminiLiveStatus,
  startGeminiLiveSession,
  type LiveMode,
  type LiveSessionHandle,
  type LiveSessionState,
} from '../services/geminiLiveAudio';
import { GEMINI_TTS_VOICES } from '../services/geminiTtsService';
import { upsertChatLog, type ConversationLogRecord } from '../services/chatLogsService';
import { ConversationLogsDrawer } from './ConversationLogsDrawer';

interface TranscriptEntry {
  id: string;
  role: 'user' | 'model';
  text: string;
}

const TARGET_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'الإنجليزية (English)' },
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'fr', label: 'الفرنسية (Français)' },
  { code: 'es', label: 'الإسبانية (Español)' },
  { code: 'de', label: 'الألمانية (Deutsch)' },
  { code: 'tr', label: 'التركية (Türkçe)' },
  { code: 'ja', label: 'اليابانية (日本語)' },
  { code: 'zh', label: 'الصينية (中文)' },
  { code: 'ko', label: 'الكورية (한국어)' },
  { code: 'ur', label: 'الأردية (اردو)' },
  { code: 'it', label: 'الإيطالية (Italiano)' },
  { code: 'pt', label: 'البرتغالية (Português)' },
  { code: 'ru', label: 'الروسية (Русский)' },
];

export function LiveStudioView({ settingsVersion = 0 }: { settingsVersion?: number }) {
  const [mode, setMode] = useState<LiveMode>('translate');
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [translateVoice, setTranslateVoice] = useState<string>('mirror');
  const [chatVoice, setChatVoice] = useState<string>('Zephyr');
  const [liveModels, setLiveModels] = useState<{ chat: string; translate: string }>({
    chat: 'gemini-4-live',
    translate: 'gemini-4-live-translate',
  });

  const [sessionState, setSessionState] = useState<LiveSessionState>('idle');
  const [muted, setMuted] = useState(false);
  const [modelSpeaking, setModelSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [cameraOn, setCameraOn] = useState(false);
  const [textMessage, setTextMessage] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [entries, setEntries] = useState<TranscriptEntry[]>([]);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [pendingClearConfirm, setPendingClearConfirm] = useState(false);

  const sessionRef = useRef<LiveSessionHandle | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchGeminiLiveStatus()
      .then((res) => {
        setConfigured(res.configured);
        if (res.models) {
          setLiveModels({
            chat: res.models.chat || 'gemini-4-live',
            translate: res.models.translate || 'gemini-4-live-translate',
          });
        }
        const maybeSettings = (res as { settings?: { liveChatVoice?: string; liveTranslateVoice?: string } }).settings;
        if (maybeSettings?.liveChatVoice) {
          setChatVoice(maybeSettings.liveChatVoice);
        }
        if (maybeSettings?.liveTranslateVoice) {
          setTranslateVoice(maybeSettings.liveTranslateVoice);
        }
      })
      .catch(() => setConfigured(null));
  }, [settingsVersion]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries]);

  const stopCamera = () => {
    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (cameraStreamRef.current) {
      for (const track of cameraStreamRef.current.getTracks()) {
        track.stop();
      }
      cameraStreamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraOn(false);
  };

  const stopLive = () => {
    stopCamera();
    sessionRef.current?.stop();
    sessionRef.current = null;
    setMuted(false);
    setModelSpeaking(false);
    setAudioLevel(0);
    setSessionState('idle');
  };

  useEffect(() => {
    return () => {
      stopCamera();
      sessionRef.current?.stop();
    };
  }, []);

  const buildLiveLogId = () => `live-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const persistLiveEntries = async (
    items: TranscriptEntry[],
    targetLogId: string,
    targetMode: LiveMode = mode,
  ) => {
    if (items.length === 0) return;
    const modelId = targetMode === 'translate' ? liveModels.translate : liveModels.chat;
    const ctx =
      targetMode === 'translate'
        ? `ترجمة فورية (${targetLanguage})`
        : 'محادثة صوتية مباشرة';
    const firstUser = items.find((e) => e.role === 'user')?.text?.trim() || items[0]?.text?.trim() || '';
    const title = firstUser
      ? `${targetMode === 'translate' ? 'ترجمة: ' : 'صوت: '}${firstUser.split('\n')[0].slice(0, 60)}`
      : ctx;
    const nowIso = new Date().toISOString();
    await upsertChatLog({
      id: targetLogId,
      workspace: 'live-studio',
      title,
      model: modelId,
      contextLabel: ctx,
      messages: items.map((it) => ({
        id: it.id,
        role: it.role === 'user' ? 'user' : 'assistant',
        content: it.text,
        createdAt: nowIso,
      })),
    });
  };

  // Auto-save live session transcript whenever entries update
  useEffect(() => {
    if (entries.length === 0) return;
    const id = activeLogId || buildLiveLogId();
    if (!activeLogId) setActiveLogId(id);
    const timer = window.setTimeout(() => {
      void persistLiveEntries(entries, id, mode).catch(() => undefined);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [entries, mode, targetLanguage]);

  const appendTranscript = (role: 'user' | 'model', chunk: string) => {
    const clean = chunk;
    if (!clean) return;
    setEntries((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [...prev.slice(0, -1), { ...last, text: `${last.text}${clean}` }];
      }
      return [...prev, { id: `${role}-${Date.now()}-${Math.random()}`, role, text: clean }];
    });
  };

  const handleModeSwitch = (nextMode: LiveMode) => {
    if (nextMode === mode) return;
    if (sessionState !== 'idle') {
      stopLive();
    }
    if (entries.length > 0 && activeLogId) {
      void persistLiveEntries(entries, activeLogId, mode).catch(() => undefined);
    }
    setErrorBanner(null);
    setPendingClearConfirm(false);
    setActiveLogId(null);
    setEntries([]);
    setMode(nextMode);
  };

  const handleNewSession = () => {
    if (sessionState !== 'idle') stopLive();
    if (entries.length > 0 && activeLogId) {
      void persistLiveEntries(entries, activeLogId, mode).catch(() => undefined);
    }
    setPendingClearConfirm(false);
    setActiveLogId(null);
    setEntries([]);
  };

  const handleRestoreLog = (log: ConversationLogRecord) => {
    if (sessionState !== 'idle') stopLive();
    if (log.contextLabel?.includes('ترجمة')) {
      setMode('translate');
    } else if (log.contextLabel?.includes('صوتية')) {
      setMode('chat');
    }
    setActiveLogId(log.id);
    setPendingClearConfirm(false);
    setEntries(
      (log.messages || []).map((m) => ({
        id: m.id,
        role: m.role === 'user' ? 'user' : 'model',
        text: m.content || '',
      })),
    );
  };

  const handleStart = async () => {
    if (sessionState === 'connecting' || sessionState === 'active') {
      stopLive();
      return;
    }

    setErrorBanner(null);
    setMuted(false);

    try {
      const handle = await startGeminiLiveSession({
        mode,
        targetLanguage,
        voiceName: mode === 'translate' ? translateVoice : chatVoice,
        onStateChange: (next) => setSessionState(next),
        onInputTranscript: (txt) => appendTranscript('user', txt),
        onOutputTranscript: (txt) => appendTranscript('model', txt),
        onSpeakingChange: (speaking) => setModelSpeaking(speaking),
        onAudioLevel: (lvl) => setAudioLevel(lvl),
        onError: (msg) => {
          setErrorBanner(msg);
          stopCamera();
          sessionRef.current = null;
        },
      });
      sessionRef.current = handle;
    } catch {
      sessionRef.current = null;
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    sessionRef.current?.setMuted(next);
  };

  const handleToggleCamera = async () => {
    if (mode !== 'chat') return;
    if (cameraOn) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorBanner('المتصفح لا يدعم الوصول إلى الكاميرا.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      });
      cameraStreamRef.current = stream;
      setCameraOn(true);

      window.setTimeout(() => {
        if (videoElRef.current) {
          videoElRef.current.srcObject = stream;
          videoElRef.current.play().catch(() => undefined);
        }
      }, 40);

      const canvas = document.createElement('canvas');
      videoTimerRef.current = window.setInterval(() => {
        const video = videoElRef.current;
        if (!video || !sessionRef.current || video.readyState < 2) return;
        const w = 480;
        const h = Math.max(270, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          sessionRef.current.sendVideoFrame(base64);
        }
      }, 1000);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'تعذر تشغيل الكاميرا.');
      stopCamera();
    }
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const txt = textMessage.trim();
    if (!txt || mode !== 'chat' || sessionState !== 'active' || !sessionRef.current) return;
    sessionRef.current.sendText(txt);
    appendTranscript('user', txt);
    setTextMessage('');
  };

  const activeModelId = mode === 'translate' ? liveModels.translate : liveModels.chat;
  const isActive = sessionState === 'active';
  const isConnecting = sessionState === 'connecting';

  return (
    <div className="flex-1 min-h-0 w-full bg-slate-50 dark:bg-[#070A0F] text-slate-900 dark:text-slate-100 overflow-y-auto px-3 sm:px-5 py-3 transition-colors">
      <div className="max-w-4xl mx-auto space-y-3">
        {/* Top Mode Switcher + Model Info */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] px-3 py-2">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => handleModeSwitch('translate')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'translate'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>الترجمة الفورية</span>
            </button>

            <button
              type="button"
              onClick={() => handleModeSwitch('chat')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'chat'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>محادثة صوتية</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold" dir="ltr">
              {activeModelId}
            </span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isActive ? 'متصل' : isConnecting ? 'اتصال...' : 'جاهز'}
            </span>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={handleNewSession}
                className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="حفظ الجلسة الحالية وبدء جلسة جديدة"
              >
                <Plus className="w-3 h-3" />
                <span>جديد</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setLogsOpen(true)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
              title="استعراض سجلات المحادثات الصوتية"
            >
              <History className="w-3 h-3" />
              <span>السجلات</span>
            </button>
          </div>
        </div>

        {/* Missing Key / Error Alert */}
        {configured === false && (
          <div className="px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
            مفتاح <span className="font-mono" dir="ltr">GEMINI_API_KEY</span> غير مضبوط في الخادم.
          </div>
        )}

        {errorBanner && (
          <div className="px-3 py-2 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="inline-flex items-center justify-center w-6 h-6 rounded-md hover:bg-red-200/50 dark:hover:bg-red-500/20 cursor-pointer shrink-0"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Controls & Live Voice Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {mode === 'translate' ? 'الترجمة الفورية (صوت إلى صوت)' : 'المحادثة الصوتية المباشرة'}
            </h2>

            {/* Mode Options */}
            <div className="flex flex-wrap items-center gap-1.5">
              {mode === 'translate' ? (
                <>
                  <select
                    value={targetLanguage}
                    disabled={isActive || isConnecting}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    aria-label="لغة الترجمة"
                    className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 disabled:opacity-60 cursor-pointer"
                  >
                    {TARGET_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        إلى: {lang.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={translateVoice}
                    disabled={isActive || isConnecting}
                    onChange={(e) => setTranslateVoice(e.target.value)}
                    aria-label="صوت الترجمة"
                    className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 disabled:opacity-60 cursor-pointer"
                  >
                    <option value="mirror">صوت المتحدث</option>
                    {GEMINI_TTS_VOICES.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <select
                  value={chatVoice}
                  disabled={isActive || isConnecting}
                  onChange={(e) => setChatVoice(e.target.value)}
                  aria-label="صوت المساعد"
                  className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  {GEMINI_TTS_VOICES.map((v) => (
                    <option key={v} value={v}>
                      الصوت: {v}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Central Action Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleStart}
                disabled={isConnecting}
                className={`inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-xs font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-60 ${
                  isActive
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {isActive ? <PhoneOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>
                  {isConnecting
                    ? 'جاري الاتصال...'
                    : isActive
                    ? 'إيقاف'
                    : mode === 'translate'
                    ? 'بدء الترجمة'
                    : 'بدء المحادثة'}
                </span>
              </button>

              {isActive && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                    muted
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{muted ? 'مكتوم' : 'كتم'}</span>
                </button>
              )}

              {mode === 'chat' && isActive && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                    cameraOn
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {cameraOn ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{cameraOn ? 'إيقاف' : 'كاميرا'}</span>
                </button>
              )}
            </div>

            {/* Real Mic Level & Speaker State */}
            <div className="flex items-center gap-2.5 min-w-[140px] flex-1 sm:flex-initial justify-end">
              {modelSpeaking && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>يتحدث</span>
                </span>
              )}
              <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden" title="مستوى الميكروفون">
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-75 rounded-full"
                  style={{ width: `${Math.round(audioLevel * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Optional Live Multimodal Camera Preview */}
          {mode === 'chat' && cameraOn && (
            <div className="flex items-center gap-3 p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
              <video
                ref={videoElRef}
                muted
                playsInline
                className="w-28 h-20 rounded-md object-cover bg-slate-950 border border-slate-300 dark:border-slate-700"
              />
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                البث المرئي مفعّل (<span className="font-mono" dir="ltr">gemini-4-live</span>)
              </span>
            </div>
          )}
        </div>

        {/* Live Transcript Feed */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden">
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {mode === 'translate' ? 'سجل الترجمة' : 'سجل المحادثة'}
            </span>
            {entries.length > 0 && !pendingClearConfirm && (
              <button
                type="button"
                onClick={() => setPendingClearConfirm(true)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-red-500 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>مسح</span>
              </button>
            )}
          </div>

          {pendingClearConfirm && (
            <div className="px-3.5 py-2 border-b border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-red-800 dark:text-red-200">
                <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                <span>تأكيد مسح النص المعروض من الجلسة الحالية؟</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPendingClearConfirm(false)}
                  className="h-6.5 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntries([]);
                    setActiveLogId(null);
                    setPendingClearConfirm(false);
                  }}
                  className="h-6.5 px-2.5 rounded bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
                >
                  تأكيد المسح
                </button>
              </div>
            </div>
          )}

          <div className="h-72 overflow-y-auto p-3 space-y-2">
            {entries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center">
                {isActive ? 'تحدث الآن...' : 'اضغط بدء وامنح إذن الميكروفون'}
              </div>
            ) : (
              entries.map((item) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-lg border text-xs leading-relaxed ${
                    item.role === 'user'
                      ? 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/[0.06] text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                    {item.role === 'user' ? 'أنت' : mode === 'translate' ? 'الترجمة' : 'Gemini 4 Live'}
                  </div>
                  <p className="whitespace-pre-wrap">{item.text}</p>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Optional Quick Text Input during Gemini 4 Live Chat */}
          {mode === 'chat' && (
            <form onSubmit={handleSendText} className="p-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-slate-50/60 dark:bg-slate-900/40">
              <input
                type="text"
                value={textMessage}
                disabled={!isActive}
                onChange={(e) => setTextMessage(e.target.value)}
                placeholder={isActive ? 'أرسل نصاً...' : 'ابدأ المحادثة أولاً...'}
                className="flex-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={!isActive || !textMessage.trim()}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Send className="w-3 h-3" />
                <span>إرسال</span>
              </button>
            </form>
          )}
        </div>
      </div>

      <ConversationLogsDrawer
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        defaultWorkspace="live-studio"
        onRestoreLog={handleRestoreLog}
        activeLogId={activeLogId || undefined}
      />
    </div>
  );
}
