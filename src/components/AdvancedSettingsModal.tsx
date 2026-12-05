import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Monitor,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { FontPreference, ThemePreference } from '../App';
import type { AgentRole, OpenCodeModelInfo, RuntimeStatus } from '../services/aiService';
import { syncSettingsToServer } from '../services/aiService';
import {
  clearGeminiApiKey,
  DEFAULT_GEMINI_TASK_SETTINGS,
  fetchAllGeminiProviderModels,
  fetchGeminiSettings,
  resetGeminiSettings,
  saveGeminiApiKey,
  saveGeminiSettings,
  testGeminiTaskModel,
  type GeminiApiKeyStatus,
  type GeminiModelCategory,
  type GeminiTaskSettings,
  type ProviderGeminiModel,
  type ProviderVoiceInfo,
} from '../services/geminiSettingsService';
import { GEMINI_TTS_VOICES } from '../services/geminiTtsService';

type SettingsTab = 'general' | 'gemini' | 'opencode' | 'agents' | 'limits';
type ProviderCategoryFilter = 'all' | GeminiModelCategory;

interface AdvancedSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedModel: string;
  models: OpenCodeModelInfo[];
  onSelectModel: (modelId: string) => void;
  selectedAgent: AgentRole;
  onSelectAgent: (agent: AgentRole) => void;
  themePreference: ThemePreference;
  onChangeThemePreference: (pref: ThemePreference) => void;
  fontPreference: FontPreference;
  onChangeFontPreference: (pref: FontPreference) => void;
  requireToolApproval: boolean;
  onToggleApprovalMode: (val: boolean) => void;
  localServerUrl: string;
  localServeAlive: boolean;
  connectingLocal: boolean;
  onConnectLocal: (url?: string) => Promise<void> | void;
  runtimeSettings?: RuntimeStatus['settings'];
  onGeminiSettingsSaved?: (settings: GeminiTaskSettings) => void;
}

const CATEGORY_META: Record<GeminiModelCategory, { title: string; emptyText: string }> = {
  audio: {
    title: 'النماذج الصوتية (Live و TTS)',
    emptyText: 'لا توجد نماذج صوتية.',
  },
  text: {
    title: 'نماذج النصوص والمنطق (Gemini)',
    emptyText: 'لا توجد نماذج نصوص.',
  },
  gemma_robotics: {
    title: 'نماذج Gemma و Robotics',
    emptyText: 'لا توجد نماذج Gemma أو Robotics.',
  },
  multimodal_other: {
    title: 'الوسائط المتعددة ومعرّفات أخرى',
    emptyText: 'لا توجد معرفات أخرى.',
  },
};

export function AdvancedSettingsModal({
  isOpen,
  onClose,
  selectedModel,
  models,
  onSelectModel,
  selectedAgent,
  onSelectAgent,
  themePreference,
  onChangeThemePreference,
  fontPreference,
  onChangeFontPreference,
  requireToolApproval,
  onToggleApprovalMode,
  localServerUrl,
  localServeAlive,
  connectingLocal,
  onConnectLocal,
  runtimeSettings,
  onGeminiSettingsSaved,
}: AdvancedSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [openCodeUrl, setOpenCodeUrl] = useState(localServerUrl || 'http://127.0.0.1:4096');
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [enableDeepThinking, setEnableDeepThinking] = useState(true);
  const [enableTools, setEnableTools] = useState(true);
  const [subAgentAuto, setSubAgentAuto] = useState(true);
  const [infiniteTimeout, setInfiniteTimeout] = useState(true);
  const [maxPayloadMb, setMaxPayloadMb] = useState('250');

  // Gemini Provider State
  const [geminiSettings, setGeminiSettings] = useState<GeminiTaskSettings>(DEFAULT_GEMINI_TASK_SETTINGS);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [keyStatus, setKeyStatus] = useState<GeminiApiKeyStatus | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingApiKey, setSavingApiKey] = useState(false);
  const [confirmClearKey, setConfirmClearKey] = useState(false);
  const [apiKeyNotice, setApiKeyNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [providerModels, setProviderModels] = useState<ProviderGeminiModel[]>([]);
  const [providerVoices, setProviderVoices] = useState<ProviderVoiceInfo[]>(
    GEMINI_TTS_VOICES.map((v) => ({ id: v, displayName: v })),
  );
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ProviderCategoryFilter>('all');
  const [modelSearch, setModelSearch] = useState('');

  // Model Tester State
  const [testPrompt, setTestPrompt] = useState('عرّف بنفسك بجملة عربية قصيرة ومفيدة.');
  const [testingModel, setTestingModel] = useState(false);
  const [testResult, setTestResult] = useState<{ model: string; text: string } | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Save/Feedback State
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadProviderCatalog = async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const catalog = await fetchAllGeminiProviderModels();
      setProviderModels(catalog.models);
      if (catalog.voices.length > 0) {
        setProviderVoices(catalog.voices);
      }
      setGeminiSettings(catalog.settings);
      setGeminiConfigured(true);
      setFetchedAt(catalog.fetchedAt);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'تعذر جلب نماذج المزوّد.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    setStatusNotice(null);
    setApiKeyNotice(null);
    setConfirmClearKey(false);
    setApiKeyInput('');
    setShowApiKey(false);
    setTestResult(null);
    setTestError(null);
    setOpenCodeUrl(localServerUrl || 'http://127.0.0.1:4096');

    if (runtimeSettings) {
      setEnableWebSearch(runtimeSettings.enableWebSearch);
      setEnableDeepThinking(runtimeSettings.enableDeepThinking);
      setEnableTools(runtimeSettings.enableTools);
    }

    try {
      const savedUrl = localStorage.getItem('midad_opencode_url');
      if (savedUrl) setOpenCodeUrl(savedUrl);
      const savedSub = localStorage.getItem('midad_subagent_auto');
      if (savedSub !== null) setSubAgentAuto(savedSub === 'true');
      const savedTimeout = localStorage.getItem('midad_infinite_timeout');
      if (savedTimeout !== null) setInfiniteTimeout(savedTimeout === 'true');
      const savedPayload = localStorage.getItem('midad_max_payload_mb');
      if (savedPayload) setMaxPayloadMb(savedPayload);
    } catch {
      // ignore localStorage read errors
    }

    fetchGeminiSettings()
      .then((res) => {
        setGeminiConfigured(res.configured);
        setKeyStatus(res.keyStatus || null);
        setGeminiSettings(res.settings);
      })
      .catch(() => undefined);

    loadProviderCatalog();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const filteredProviderModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return providerModels.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.subCategory.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [providerModels, categoryFilter, modelSearch]);

  const groupedProviderModels = useMemo(() => {
    const groups: Record<GeminiModelCategory, ProviderGeminiModel[]> = {
      audio: [],
      text: [],
      gemma_robotics: [],
      multimodal_other: [],
    };
    for (const m of filteredProviderModels) {
      groups[m.category].push(m);
    }
    return groups;
  }, [filteredProviderModels]);

  const totalCounts = useMemo(
    () => ({
      total: providerModels.length,
      audio: providerModels.filter((m) => m.category === 'audio').length,
      text: providerModels.filter((m) => m.category === 'text').length,
      gemma_robotics: providerModels.filter((m) => m.category === 'gemma_robotics').length,
      multimodal_other: providerModels.filter((m) => m.category === 'multimodal_other').length,
    }),
    [providerModels],
  );

  const audioOnlyModels = useMemo(
    () => providerModels.filter((m) => m.category === 'audio'),
    [providerModels],
  );

  if (!isOpen) return null;

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusNotice(null);
    try {
      localStorage.setItem('midad_opencode_url', openCodeUrl);
      localStorage.setItem('midad_subagent_auto', String(subAgentAuto));
      localStorage.setItem('midad_infinite_timeout', String(infiniteTimeout));
      localStorage.setItem('midad_max_payload_mb', maxPayloadMb);

      const [savedGemini] = await Promise.all([
        saveGeminiSettings(geminiSettings),
        syncSettingsToServer({
          serverUrl: openCodeUrl,
          enableWebSearch,
          enableDeepThinking,
          enableTools,
          requireToolApproval,
        }),
      ]);

      setGeminiSettings(savedGemini);
      onGeminiSettingsSaved?.(savedGemini);
      setStatusNotice({ type: 'success', text: 'تم حفظ وتطبيق كافة الإعدادات بنجاح.' });
      setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    setStatusNotice(null);
    try {
      const reset = await resetGeminiSettings();
      setGeminiSettings(reset);
      setOpenCodeUrl('http://127.0.0.1:4096');
      setEnableWebSearch(true);
      setEnableDeepThinking(true);
      setEnableTools(true);
      setSubAgentAuto(true);
      setInfiniteTimeout(true);
      setMaxPayloadMb('250');
      onGeminiSettingsSaved?.(reset);
      setStatusNotice({ type: 'success', text: 'تمت استعادة الإعدادات الافتراضية.' });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إعادة التعيين.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestSelectedTaskModel = async () => {
    setTestingModel(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await testGeminiTaskModel(geminiSettings.taskExecutionModel, testPrompt);
      setTestResult(res);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'فشل اختبار النموذج.');
    } finally {
      setTestingModel(false);
    }
  };

  const handleActivateApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setApiKeyNotice({ type: 'error', text: 'يرجى إدخال مفتاح Gemini API أولاً.' });
      return;
    }
    setSavingApiKey(true);
    setApiKeyNotice(null);
    setConfirmClearKey(false);
    try {
      const res = await saveGeminiApiKey(trimmed);
      setGeminiConfigured(res.configured);
      setKeyStatus(res.keyStatus);
      setApiKeyInput('');
      setShowApiKey(false);
      setApiKeyNotice({
        type: 'success',
        text: 'تم التحقق من المفتاح وتفعيله فوراً على جميع أقسام المنصة.',
      });
      await loadProviderCatalog();
      onGeminiSettingsSaved?.(geminiSettings);
    } catch (err) {
      setApiKeyNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر اعتماد مفتاح Gemini API.',
      });
    } finally {
      setSavingApiKey(false);
    }
  };

  const handleRemoveCustomApiKey = async () => {
    setSavingApiKey(true);
    setApiKeyNotice(null);
    setConfirmClearKey(false);
    try {
      const res = await clearGeminiApiKey();
      setGeminiConfigured(res.configured);
      setKeyStatus(res.keyStatus);
      setApiKeyNotice({
        type: 'success',
        text: res.configured
          ? 'تمت إزالة المفتاح المخصص والعودة إلى مفتاح الخادم الافتراضي.'
          : 'تمت إزالة المفتاح المخصص.',
      });
      if (res.configured) {
        await loadProviderCatalog();
      } else {
        setProviderModels([]);
      }
      onGeminiSettingsSaved?.(geminiSettings);
    } catch (err) {
      setApiKeyNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إزالة المفتاح.',
      });
    } finally {
      setSavingApiKey(false);
    }
  };

  const assignModelToSlot = (model: ProviderGeminiModel) => {
    const lower = model.id.toLowerCase();
    if (lower.includes('live-translate')) {
      setGeminiSettings((s) => ({ ...s, liveTranslateModel: model.id }));
      setStatusNotice({ type: 'success', text: `تم تعيين ${model.id} للترجمة الصوتية الفورية.` });
    } else if (lower.includes('live')) {
      setGeminiSettings((s) => ({ ...s, liveChatModel: model.id }));
      setStatusNotice({ type: 'success', text: `تم تعيين ${model.id} للمحادثة الصوتية المباشرة.` });
    } else if (lower.includes('tts')) {
      setGeminiSettings((s) => ({ ...s, ttsPrimaryModel: model.id }));
      setStatusNotice({ type: 'success', text: `تم تعيين ${model.id} كقارئ صوتي أساسي (TTS).` });
    } else {
      setGeminiSettings((s) => ({ ...s, taskExecutionModel: model.id }));
      setStatusNotice({ type: 'success', text: `تم تعيين ${model.id} كنموذج تنفيذ المهام العام.` });
    }
  };

  const navTabs: Array<{ id: SettingsTab; label: string; icon: typeof Settings }> = [
    { id: 'general', label: 'الإعدادات العامة', icon: Settings },
    { id: 'gemini', label: 'نماذج Gemini', icon: Sparkles },
    { id: 'opencode', label: 'خادم OpenCode', icon: Database },
    { id: 'agents', label: 'الوكلاء والأدوات', icon: Cpu },
    { id: 'limits', label: 'الأداء والحدود', icon: Zap },
  ];

  const categoriesToRender: GeminiModelCategory[] =
    categoryFilter === 'all'
      ? ['audio', 'text', 'gemma_robotics', 'multimodal_other']
      : [categoryFilter];

  const ensureModelInOptions = (currentId: string, list: ProviderGeminiModel[]) => {
    if (!currentId || list.some((m) => m.id === currentId)) return list;
    return [
      {
        id: currentId,
        rawName: `models/${currentId}`,
        displayName: currentId,
        description: '',
        category: 'text' as GeminiModelCategory,
        subCategory: 'الحالي',
        supportedActions: [],
      },
      ...list,
    ];
  };

  const allTaskModelOptions = ensureModelInOptions(geminiSettings.taskExecutionModel, providerModels);
  const audioModelOptions = ensureModelInOptions(
    geminiSettings.ttsPrimaryModel,
    audioOnlyModels.length > 0 ? audioOnlyModels : providerModels,
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-4xl h-[86vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Top Modal Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-[#0B101B]">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
              مركز الإعدادات والنماذج
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
            aria-label="إغلاق"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Body: Sidebar + Scrollable Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Compact Navigation Sidebar */}
          <aside className="md:w-48 border-b md:border-b-0 md:border-l border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0E1422] p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0 no-scrollbar">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-right transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-800/90 text-emerald-700 dark:text-emerald-300 border border-slate-200 dark:border-slate-700 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/60 dark:hover:bg-slate-800/40 border border-transparent'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                  <span className="text-xs">{tab.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Tab Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 text-xs">
            {/* TAB 1: GENERAL SETTINGS */}
            {activeTab === 'general' && (
              <div className="space-y-3.5">
                {/* Device Theme & Font + Active Model */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">المظهر</span>
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      {([
                        { id: 'system', label: 'تلقائي', icon: Monitor },
                        { id: 'light', label: 'فاتح', icon: Sun },
                        { id: 'dark', label: 'داكن', icon: Moon },
                      ] as const).map((item) => {
                        const Icon = item.icon;
                        const active = themePreference === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onChangeThemePreference(item.id)}
                            className={`inline-flex items-center gap-1 h-6.5 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                              active
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                            <span>{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5 text-emerald-500" />
                      <span>الخط (النظام والدردشات)</span>
                    </span>
                    <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => onChangeFontPreference('system')}
                        className={`h-6.5 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          fontPreference === 'system'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        خط الجهاز تلقائياً
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeFontPreference('editorial')}
                        className={`h-6.5 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                          fontPreference === 'editorial'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Cairo
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">نموذج OpenCode النشط</label>
                      <select
                        value={selectedModel}
                        onChange={(e) => onSelectModel(e.target.value)}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id} ({m.provider})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">الخادم المحلي</label>
                      <div className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex items-center justify-between font-mono text-[11px]" dir="ltr">
                        <span className="text-slate-700 dark:text-slate-300 truncate">{localServerUrl}</span>
                        <span className={localServeAlive ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-amber-600 dark:text-amber-400'}>
                          {localServeAlive ? 'Active' : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Runtime Gemini API Key Card in General */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                      <span>مفتاح Gemini API</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      {keyStatus?.configured ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>
                            {keyStatus.source === 'custom' ? 'مفعل (مخصص)' : 'مفعل (افتراضي)'}
                            {keyStatus.maskedKey ? ` · ${keyStatus.maskedKey}` : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                          <AlertCircle className="w-3 h-3" />
                          <span>غير مضبوط</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="relative flex-1 min-w-[200px]">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleActivateApiKey();
                          }
                        }}
                        placeholder="ألصق مفتاح Gemini API (AIza...) لتفعيله فوراً"
                        className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        dir="ltr"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="absolute left-2 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showApiKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                      >
                        {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleActivateApiKey()}
                      disabled={savingApiKey || !apiKeyInput.trim()}
                      className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <Check className="w-3 h-3" />
                      <span>{savingApiKey ? 'جاري التحقق...' : 'اعتماد وتفعيل'}</span>
                    </button>

                    {keyStatus?.source === 'custom' && !confirmClearKey && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearKey(true)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-[11px] font-medium transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>إزالة</span>
                      </button>
                    )}

                    {keyStatus?.source === 'custom' && confirmClearKey && (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRemoveCustomApiKey()}
                          disabled={savingApiKey}
                          className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          تأكيد الإزالة
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearKey(false)}
                          className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[11px] cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}
                  </div>

                  {apiKeyNotice && (
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium ${
                        apiKeyNotice.type === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {apiKeyNotice.text}
                    </div>
                  )}
                </div>

                {/* Gemini Quick Summary */}
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>نماذج Gemini والصوتيات</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('gemini')}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>كل النماذج ({totalCounts.total})</span>
                    </button>
                  </div>

                  {/* Separated Summary Grid: Audio Models vs Other Task Models */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Audio Models Quick Assignment */}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
                          <span>النماذج الصوتية ({totalCounts.audio})</span>
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">Live &amp; TTS</span>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">قارئ TTS الأساسي</span>
                          <select
                            value={geminiSettings.ttsPrimaryModel}
                            onChange={(e) => setGeminiSettings((s) => ({ ...s, ttsPrimaryModel: e.target.value }))}
                            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] max-w-[190px]"
                            dir="ltr"
                          >
                            {audioModelOptions.map((m) => (
                              <option key={m.id} value={m.id}>{m.id}</option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">المحادثة الحية</span>
                          <select
                            value={geminiSettings.liveChatModel}
                            onChange={(e) => setGeminiSettings((s) => ({ ...s, liveChatModel: e.target.value }))}
                            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] max-w-[190px]"
                            dir="ltr"
                          >
                            {audioModelOptions.map((m) => (
                              <option key={m.id} value={m.id}>{m.id}</option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">الترجمة الفورية</span>
                          <select
                            value={geminiSettings.liveTranslateModel}
                            onChange={(e) => setGeminiSettings((s) => ({ ...s, liveTranslateModel: e.target.value }))}
                            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] max-w-[190px]"
                            dir="ltr"
                          >
                            {audioModelOptions.map((m) => (
                              <option key={m.id} value={m.id}>{m.id}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* All Other Provider Models for Task Execution (Gemini / Gemma / Robotics) */}
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Bot className="w-3.5 h-3.5 text-emerald-500" />
                          <span>خانة نماذج تنفيذ المهام (Gemini · Gemma · Robotics)</span>
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] text-slate-500 dark:text-slate-400">
                          النموذج الافتراضي لتنفيذ المهام (كل معرفات المزوّد متاحة)
                        </label>
                        <select
                          value={geminiSettings.taskExecutionModel}
                          onChange={(e) => setGeminiSettings((s) => ({ ...s, taskExecutionModel: e.target.value }))}
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                          dir="ltr"
                        >
                          <optgroup label={`النماذج الصوتية (${groupedProviderModels.audio.length})`}>
                            {providerModels
                              .filter((m) => m.category === 'audio')
                              .map((m) => (
                                <option key={m.id} value={m.id}>{m.id}</option>
                              ))}
                          </optgroup>
                          <optgroup label={`نصوص Gemini (${totalCounts.text})`}>
                            {providerModels
                              .filter((m) => m.category === 'text')
                              .map((m) => (
                                <option key={m.id} value={m.id}>{m.id}</option>
                              ))}
                          </optgroup>
                          <optgroup label={`Gemma و Robotics (${totalCounts.gemma_robotics})`}>
                            {providerModels
                              .filter((m) => m.category === 'gemma_robotics')
                              .map((m) => (
                                <option key={m.id} value={m.id}>{m.id}</option>
                              ))}
                          </optgroup>
                          <optgroup label={`الوسائط والأخرى (${totalCounts.multimodal_other})`}>
                            {providerModels
                              .filter((m) => m.category === 'multimodal_other')
                              .map((m) => (
                                <option key={m.id} value={m.id}>{m.id}</option>
                              ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>نصوص: {totalCounts.text}</span>
                        <span aria-hidden="true">·</span>
                        <span>Gemma/Robotics: {totalCounts.gemma_robotics}</span>
                        <span aria-hidden="true">·</span>
                        <span>أخرى: {totalCounts.multimodal_other}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: DEDICATED GEMINI PROVIDER MODELS & TASK ASSIGNMENT */}
            {activeTab === 'gemini' && (
              <div className="space-y-4">
                {/* Runtime API Key Card */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                      <span>إدارة مفتاح Gemini API (تفعيل فوري دون إعادة تشغيل)</span>
                    </div>
                    {keyStatus?.configured ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {keyStatus.source === 'custom' ? 'مخصص نشط' : 'مضبوط من الخادم'}
                          {keyStatus.maskedKey ? ` (${keyStatus.maskedKey})` : ''}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>بانتظار إدخال مفتاح صالح</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[220px]">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleActivateApiKey();
                          }
                        }}
                        placeholder="أدخل مفتاح Gemini API الجديد (AIza...)"
                        className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        dir="ltr"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKey((v) => !v)}
                        className="absolute left-2.5 top-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        aria-label={showApiKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                      >
                        {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleActivateApiKey()}
                      disabled={savingApiKey || !apiKeyInput.trim()}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{savingApiKey ? 'جاري الاختبار والتفعيل...' : 'اعتماد وتفعيل المفتاح'}</span>
                    </button>

                    {keyStatus?.source === 'custom' && !confirmClearKey && (
                      <button
                        type="button"
                        onClick={() => setConfirmClearKey(true)}
                        className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-medium transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>إزالة المفتاح المخصص</span>
                      </button>
                    )}

                    {keyStatus?.source === 'custom' && confirmClearKey && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRemoveCustomApiKey()}
                          disabled={savingApiKey}
                          className="h-9 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          تأكيد الإزالة
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearKey(false)}
                          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}
                  </div>

                  {apiKeyNotice && (
                    <div
                      className={`p-2.5 rounded-lg border text-[11px] font-medium ${
                        apiKeyNotice.type === 'success'
                          ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300'
                      }`}
                    >
                      {apiKeyNotice.text}
                    </div>
                  )}
                </div>

                {geminiConfigured === false && (
                  <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300">
                    لا يوجد مفتاح <span className="font-mono" dir="ltr">GEMINI_API_KEY</span> مفعل حالياً — أدخل مفتاحك أعلاه لتشغيل جميع النماذج والأدوات فوراً.
                  </div>
                )}

                {/* Task & Audio Slot Assignment Card */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      تعيين النماذج والصوتيات
                    </h3>
                    <button
                      type="button"
                      onClick={loadProviderCatalog}
                      disabled={loadingCatalog}
                      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingCatalog ? 'animate-spin text-emerald-500' : ''}`} />
                      <span>{loadingCatalog ? 'جلب...' : 'تحديث النماذج'}</span>
                    </button>
                  </div>

                  {/* Audio vs Task Execution Assignment Grids */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        نموذج تنفيذ المهام العام (كل النماذج: Gemini / Gemma / Robotics)
                      </label>
                      <select
                        value={geminiSettings.taskExecutionModel}
                        onChange={(e) => setGeminiSettings((s) => ({ ...s, taskExecutionModel: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {allTaskModelOptions.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id} — {m.subCategory}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        نموذج القراءة الصوتية الأساسي (TTS Primary)
                      </label>
                      <select
                        value={geminiSettings.ttsPrimaryModel}
                        onChange={(e) => setGeminiSettings((s) => ({ ...s, ttsPrimaryModel: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {audioModelOptions.map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        نموذج القراءة البديل (TTS Fallback)
                      </label>
                      <select
                        value={geminiSettings.ttsFallbackModel}
                        onChange={(e) => setGeminiSettings((s) => ({ ...s, ttsFallbackModel: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {ensureModelInOptions(geminiSettings.ttsFallbackModel, audioModelOptions).map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        نموذج المحادثة الصوتية الحية (Live Chat)
                      </label>
                      <select
                        value={geminiSettings.liveChatModel}
                        onChange={(e) => setGeminiSettings((s) => ({ ...s, liveChatModel: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {ensureModelInOptions(geminiSettings.liveChatModel, audioModelOptions).map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        نموذج الترجمة الفورية (Live Translate)
                      </label>
                      <select
                        value={geminiSettings.liveTranslateModel}
                        onChange={(e) => setGeminiSettings((s) => ({ ...s, liveTranslateModel: e.target.value }))}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                        dir="ltr"
                      >
                        {ensureModelInOptions(geminiSettings.liveTranslateModel, audioModelOptions).map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="font-semibold text-slate-700 dark:text-slate-300">صوت TTS</label>
                        <select
                          value={geminiSettings.ttsVoice}
                          onChange={(e) => setGeminiSettings((s) => ({ ...s, ttsVoice: e.target.value }))}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                          dir="ltr"
                        >
                          {providerVoices.map((v) => (
                            <option key={v.id} value={v.id}>{v.displayName}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="font-semibold text-slate-700 dark:text-slate-300">صوت Live Chat</label>
                        <select
                          value={geminiSettings.liveChatVoice}
                          onChange={(e) => setGeminiSettings((s) => ({ ...s, liveChatVoice: e.target.value }))}
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                          dir="ltr"
                        >
                          {providerVoices.map((v) => (
                            <option key={v.id} value={v.id}>{v.displayName}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Quick Live Task Model Test */}
                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={testPrompt}
                        onChange={(e) => setTestPrompt(e.target.value)}
                        placeholder="أدخل نص اختبار لنموذج تنفيذ المهام المختار..."
                        className="flex-1 min-w-[200px] h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={handleTestSelectedTaskModel}
                        disabled={testingModel}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        <span>{testingModel ? 'جاري الاختبار...' : `اختبار (${geminiSettings.taskExecutionModel})`}</span>
                      </button>
                    </div>
                    {testError && (
                      <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
                        {testError}
                      </div>
                    )}
                    {testResult && (
                      <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-200 space-y-1">
                        <div className="font-mono text-[10px] opacity-80" dir="ltr">{testResult.model}</div>
                        <p className="whitespace-pre-wrap">{testResult.text}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Full Categorized Provider Model Explorer (No Exclusions) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        جميع معرفات النماذج من المزوّد (مقسمة دون استثناء)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        إجمالي المستدعى: {totalCounts.total} نموذجاً {fetchedAt ? `· آخر تحديث ${new Date(fetchedAt).toLocaleTimeString('ar-EG')}` : ''}
                      </p>
                    </div>

                    <div className="relative w-full sm:w-64">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5" />
                      <input
                        type="text"
                        value={modelSearch}
                        onChange={(e) => setModelSearch(e.target.value)}
                        placeholder="ابحث (gemini / gemma / robotics / live)..."
                        className="w-full h-8 pr-8 pl-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Category Filter Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
                    {[
                      { id: 'all' as const, label: `الكل (${totalCounts.total})` },
                      { id: 'audio' as const, label: `النماذج الصوتية (${totalCounts.audio})` },
                      { id: 'text' as const, label: `نصوص Gemini (${totalCounts.text})` },
                      { id: 'gemma_robotics' as const, label: `Gemma و Robotics (${totalCounts.gemma_robotics})` },
                      { id: 'multimodal_other' as const, label: `الوسائط وأخرى (${totalCounts.multimodal_other})` },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategoryFilter(cat.id)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          categoryFilter === cat.id
                            ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {catalogError && (
                    <div className="p-3 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 text-xs text-red-700 dark:text-red-300">
                      {catalogError}
                    </div>
                  )}

                  {loadingCatalog && providerModels.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      جاري استدعاء كافة معرفات النماذج من المزوّد...
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {categoriesToRender.map((catKey) => {
                        const list = groupedProviderModels[catKey];
                        const meta = CATEGORY_META[catKey];
                        return (
                          <section
                            key={catKey}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden"
                          >
                            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 flex items-center justify-between gap-2">
                              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                                {meta.title} ({list.length})
                              </h4>
                            </div>

                            {list.length === 0 ? (
                              <div className="p-3 text-center text-[11px] text-slate-500">{meta.emptyText}</div>
                            ) : (
                              <div className="divide-y divide-slate-100 dark:divide-slate-800/70 max-h-72 overflow-y-auto">
                                {list.map((m) => {
                                  const isAssigned =
                                    geminiSettings.taskExecutionModel === m.id ||
                                    geminiSettings.ttsPrimaryModel === m.id ||
                                    geminiSettings.liveChatModel === m.id ||
                                    geminiSettings.liveTranslateModel === m.id;
                                  return (
                                    <div
                                      key={m.id}
                                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                                    >
                                      <div className="min-w-0 space-y-0.5 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono font-semibold text-xs text-slate-900 dark:text-slate-100" dir="ltr">
                                            {m.id}
                                          </span>
                                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                            · {m.subCategory}
                                          </span>
                                          {m.inputTokenLimit && (
                                            <span className="text-[10px] font-mono text-slate-400 tabular-nums" dir="ltr">
                                              · in:{m.inputTokenLimit.toLocaleString('en-US')}
                                            </span>
                                          )}
                                        </div>
                                        {m.description && (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                            {m.description}
                                          </p>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {isAssigned && (
                                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 ml-1">
                                            <Check className="w-3 h-3" />
                                            <span>مُعيّن</span>
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => assignModelToSlot(m)}
                                          className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                                        >
                                          {catKey === 'audio' ? 'تعيين للصوت' : 'تعيين للمهام'}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: OPENCODE SERVER */}
            {activeTab === 'opencode' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">الربط بخادم OpenCode المحلي</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={openCodeUrl}
                      onChange={(e) => setOpenCodeUrl(e.target.value)}
                      placeholder="http://127.0.0.1:4096"
                      className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => onConnectLocal(openCodeUrl)}
                      disabled={connectingLocal}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{connectingLocal ? 'جاري الربط...' : 'اختبار وإعادة الربط'}</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                      <span>طلب الموافقة اليدوية قبل تنفيذ أدوات الطرفية والكتابة</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      إيقاف هذا الخيار يسمح بتنفيذ أوامر OpenCode مباشرة دون نافذة اعتماد لكل أمر.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={requireToolApproval}
                    onChange={(e) => onToggleApprovalMode(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                  />
                </div>
              </div>
            )}

            {/* TAB 4: AGENTS & CAPABILITIES */}
            {activeTab === 'agents' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">دور الوكيل الافتراضي (Agent Role)</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(['build', 'plan', 'explore', 'general'] as AgentRole[]).map((role) => {
                      const active = selectedAgent === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => onSelectAgent(role)}
                          className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                            active
                              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="font-mono font-bold text-xs" dir="ltr">@{role}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {role === 'build' && 'بناء وتعديل الملفات'}
                            {role === 'plan' && 'تخطيط وهندسة'}
                            {role === 'explore' && 'استكشاف الشيفرة'}
                            {role === 'general' && 'مهام عامة متنوعة'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] divide-y divide-slate-100 dark:divide-slate-800">
                  {[
                    {
                      title: 'تفعيل الوكلاء الفرعيين تلقائياً (Sub-Agents)',
                      desc: 'تقسيم المهام المعقدة وتوزيعها على وكلاء متخصصين.',
                      checked: subAgentAuto,
                      onChange: setSubAgentAuto,
                    },
                    {
                      title: 'تفعيل بحث الويب في المهام',
                      desc: 'السماح باسترجاع معلومات حديثة من الشبكة عند الحاجة.',
                      checked: enableWebSearch,
                      onChange: setEnableWebSearch,
                    },
                    {
                      title: 'تفعيل مسار التفكير العميق',
                      desc: 'عرض خطوات الاستدلال قبل النتيجة النهائية.',
                      checked: enableDeepThinking,
                      onChange: setEnableDeepThinking,
                    },
                    {
                      title: 'تفعيل الأدوات المحلية (Read / Grep / Write / Bash)',
                      desc: 'تمكين الوصول المنظم إلى ملفات مساحة العمل.',
                      checked: enableTools,
                      onChange: setEnableTools,
                    },
                  ].map((item) => (
                    <label key={item.title} className="p-4 flex items-center justify-between gap-4 cursor-pointer">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{item.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 5: LIMITS & PERFORMANCE */}
            {activeTab === 'limits' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">تنفيذ غير محدود زمنياً (Infinite Execution)</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      السماح للنماذج بإكمال المهام الطويلة دون قطع الاتصال (Timeout = 0).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={infiniteTimeout}
                    onChange={(e) => setInfiniteTimeout(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 space-y-2">
                  <label className="font-semibold text-slate-700 dark:text-slate-300">
                    الحد الأقصى لحجم الحمولة (Payload Limit MB)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={1024}
                    value={maxPayloadMb}
                    onChange={(e) => setMaxPayloadMb(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    dir="ltr"
                  />
                </div>
              </div>
            )}

            {statusNotice && (
              <div
                className={`p-3 rounded-xl border text-center font-semibold ${
                  statusNotice.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-300'
                }`}
              >
                {statusNotice.text}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1422] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-[11px] transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3 h-3" />
            <span>استعادة الافتراضي</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-[11px] transition-colors"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving}
              className="inline-flex items-center gap-1 h-7 px-3.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold cursor-pointer text-[11px] transition-all active:scale-[0.98]"
            >
              <Save className="w-3 h-3" />
              <span>{saving ? 'جاري الحفظ...' : 'حفظ وتطبيق'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
