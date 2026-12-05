import { useEffect, useState } from 'react';
import { BookOpen, Eye, EyeOff, Link2, Monitor, Moon, Settings, Sun } from 'lucide-react';
import {
  connectLocalServer,
  deleteAlwaysPermission,
  fetchOpenCodeModels,
  fetchPermissions,
  fetchRuntimeStatus,
  isForbiddenGeminiModel,
  LOCAL_STORAGE_AGENT_KEY,
  LOCAL_STORAGE_MODEL_KEY,
  resolvePermissionRequest,
  subscribeOpenCodeEventsStream,
  syncSettingsToServer,
  type AgentRole,
  type AlwaysPermissionRule,
  type DeviceBridgeCallEvent,
  type OpenCodeModelInfo,
  type OpenCodePermissionRequest,
  type RuntimeStatus,
} from './services/aiService';
import { handleIncomingDeviceBridgeCall } from './services/deviceBridgeClient';
import { AdvancedSettingsModal } from './components/AdvancedSettingsModal';
import { GeminiToolsChatView } from './components/GeminiToolsChatView';
import { LiveStudioView } from './components/LiveStudioView';
import { LocalContainerView } from './components/LocalContainerView';
import { MidadChatView } from './components/MidadChatView';
import { ModelSelectorBar } from './components/ModelSelectorBar';
import { OpenCodeConsolePanel } from './components/OpenCodeConsolePanel';
import { OpenCodeSharedSpacePanel } from './components/OpenCodeSharedSpacePanel';
import { QuranMushafWorkspaceView } from './components/QuranMushafWorkspaceView';
import { IslamicEncyclopediaWorshipView } from './components/IslamicEncyclopediaWorshipView';
import { PlatformGuideShowcaseModal } from './components/PlatformGuideShowcaseModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';

type PrimaryTab = 'gemini-chat' | 'quran' | 'islamic-hub' | 'midad' | 'live' | 'console' | 'shared' | 'local';
export type ThemePreference = 'system' | 'light' | 'dark';
export type FontPreference = 'system' | 'editorial';

export default function App() {
  const [activeTab, setActiveTab] = useState<PrimaryTab>('gemini-chat');
  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem('midad_theme_preference');
      if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'system';
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    try {
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const [fontPreference, setFontPreference] = useState<FontPreference>(() => {
    try {
      const saved = localStorage.getItem('midad_font_preference');
      if (saved === 'editorial' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'system';
  });

  const darkMode = themePreference === 'system' ? systemPrefersDark : themePreference === 'dark';

  const [focusMode, setFocusMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [geminiSettingsVersion, setGeminiSettingsVersion] = useState(0);
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [models, setModels] = useState<OpenCodeModelInfo[]>([]);
  const [modelsSource, setModelsSource] = useState('live-local-4096');
  const [refreshingModels, setRefreshingModels] = useState(false);

  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_MODEL_KEY);
      if (saved && !isForbiddenGeminiModel(saved)) return saved;
    } catch {
      // ignore
    }
    return 'big-pickle';
  });

  const [selectedAgent, setSelectedAgent] = useState<AgentRole>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_AGENT_KEY) as AgentRole | null;
      if (saved && ['build', 'plan', 'explore', 'general'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'build';
  });

  const [permissions, setPermissions] = useState<OpenCodePermissionRequest[]>([]);
  const [alwaysRules, setAlwaysRules] = useState<AlwaysPermissionRule[]>([]);
  const [requireToolApproval, setRequireToolApproval] = useState(true);
  const [connectingLocal, setConnectingLocal] = useState(false);
  const [connectMessage, setConnectMessage] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    setSystemPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem('midad_theme_preference', themePreference);
    } catch {
      // ignore
    }
  }, [darkMode, themePreference]);

  useEffect(() => {
    document.documentElement.dataset.fontMode = fontPreference;
    try {
      localStorage.setItem('midad_font_preference', fontPreference);
    } catch {
      // ignore
    }
  }, [fontPreference]);

  const loadInitialData = async () => {
    try {
      const [rtStatus, modelPayload, permsPayload] = await Promise.all([
        fetchRuntimeStatus(),
        fetchOpenCodeModels(false),
        fetchPermissions(),
      ]);
      setStatus(rtStatus);
      setModels(modelPayload.models);
      setModelsSource(modelPayload.source);
      setPermissions(permsPayload.permissions);
      setAlwaysRules(permsPayload.alwaysRules);
      setRequireToolApproval(rtStatus.settings.requireToolApproval);

      const storedModel = (() => {
        try {
          return localStorage.getItem(LOCAL_STORAGE_MODEL_KEY);
        } catch {
          return null;
        }
      })();
      const nextModel =
        storedModel && !isForbiddenGeminiModel(storedModel)
          ? storedModel
          : !isForbiddenGeminiModel(rtStatus.settings.selectedModel)
          ? rtStatus.settings.selectedModel
          : modelPayload.selectedModel;
      setSelectedModel(nextModel);
    } catch {
      // initial load fallback handled gracefully
    }
  };

  useEffect(() => {
    loadInitialData();
    const retryTimer = window.setTimeout(() => {
      void fetchRuntimeStatus().then((st) => {
        setStatus((prev) => {
          if (st.localServeAlive && !prev?.localServeAlive) {
            void fetchOpenCodeModels(false).then((mdl) => {
              setModels(mdl.models);
              setModelsSource(mdl.source);
            });
          }
          return st;
        });
      }).catch(() => undefined);
    }, 3500);
    const unsub = subscribeOpenCodeEventsStream({
      onInit: (initData) => {
        setPermissions(initData.permissions);
        setAlwaysRules(initData.alwaysRules);
      },
      onPermissionChange: () => {
        void fetchPermissions().then((res) => {
          setPermissions(res.permissions);
          setAlwaysRules(res.alwaysRules);
        });
      },
      onEventRecord: (rec) => {
        if (rec.type === 'device.call_requested' && rec.payload && typeof rec.payload === 'object') {
          void handleIncomingDeviceBridgeCall(rec.payload as DeviceBridgeCallEvent);
        } else if (
          rec.type === 'opencode.managed_cli_started' ||
          rec.type === 'opencode.connected' ||
          rec.type === 'opencode.reconnected'
        ) {
          void loadInitialData();
        }
      },
    });
    return () => {
      window.clearTimeout(retryTimer);
      unsub();
    };
  }, []);

  const handleRefreshModels = async () => {
    setRefreshingModels(true);
    try {
      const payload = await fetchOpenCodeModels(true);
      setModels(payload.models);
      setModelsSource(payload.source);
      const st = await fetchRuntimeStatus();
      setStatus(st);
    } finally {
      setRefreshingModels(false);
    }
  };

  const handleSelectModel = async (modelId: string) => {
    if (isForbiddenGeminiModel(modelId)) return;
    setSelectedModel(modelId);
    try {
      localStorage.setItem(LOCAL_STORAGE_MODEL_KEY, modelId);
      await syncSettingsToServer({ selectedModel: modelId });
      const st = await fetchRuntimeStatus();
      setStatus(st);
    } catch {
      // ignore sync error
    }
  };

  const handleSelectAgent = async (agent: AgentRole) => {
    setSelectedAgent(agent);
    try {
      localStorage.setItem(LOCAL_STORAGE_AGENT_KEY, agent);
      await syncSettingsToServer({ agent });
    } catch {
      // ignore
    }
  };

  const handleToggleApproval = async (val: boolean) => {
    setRequireToolApproval(val);
    try {
      await syncSettingsToServer({ requireToolApproval: val });
    } catch {
      // ignore
    }
  };

  const handleResolvePermission = async (id: string, decision: 'approved' | 'always' | 'denied') => {
    const res = await resolvePermissionRequest(id, decision);
    if (res.alwaysRules) setAlwaysRules(res.alwaysRules);
    const updated = await fetchPermissions();
    setPermissions(updated.permissions);
    setAlwaysRules(updated.alwaysRules);
  };

  const handleRemoveAlwaysRule = async (ruleId: string) => {
    const nextRules = await deleteAlwaysPermission(ruleId);
    setAlwaysRules(nextRules);
  };

  const handlePermissionRequested = (perm: OpenCodePermissionRequest) => {
    setPermissions((prev) => {
      const idx = prev.findIndex((p) => p.id === perm.id);
      if (idx >= 0) {
        const clone = [...prev];
        clone[idx] = perm;
        return clone;
      }
      return [perm, ...prev];
    });
  };

  const handleConnectLocal = async (url = 'http://127.0.0.1:4096') => {
    setConnectingLocal(true);
    setConnectMessage(null);
    try {
      const res = await connectLocalServer(url);
      if (res.ok) {
        setConnectMessage(`تم الربط بنجاح مع ${res.serverUrl} (${res.modelsCount ?? models.length} نموذجاً).`);
        const [st, mdl] = await Promise.all([fetchRuntimeStatus(), fetchOpenCodeModels(true)]);
        setStatus(st);
        setModels(mdl.models);
        setModelsSource(mdl.source);
      } else {
        setConnectMessage(res.error || 'تعذر الربط بالخادم المحلي.');
      }
    } finally {
      setConnectingLocal(false);
    }
  };

  const pendingPermCount = permissions.filter((p) => p.status === 'pending').length;

  const navItems: Array<{ id: PrimaryTab; label: string; badge?: number }> = [
    { id: 'gemini-chat', label: 'محادثة Gemini' },
    { id: 'quran', label: 'القرآن والمواقيت' },
    { id: 'islamic-hub', label: 'الموسوعة والأذكار' },
    { id: 'midad', label: 'OpenCode', badge: pendingPermCount > 0 ? pendingPermCount : undefined },
    { id: 'live', label: 'الصوت المباشر' },
    { id: 'console', label: 'الكونسول', badge: pendingPermCount > 0 ? pendingPermCount : undefined },
    { id: 'shared', label: 'المشتركة' },
    { id: 'local', label: 'الحاوية 4096' },
  ];

  const isLocalConnected = Boolean(status?.localServeAlive);

  const cycleThemePreference = () => {
    setThemePreference((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };

  return (
    <div className="h-screen w-screen bg-slate-50 dark:bg-[#070A0F] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden transition-colors relative">
      {/* Exit Focus Mode Button */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          className="fixed top-2 left-2 z-50 inline-flex items-center justify-center w-6.5 h-6.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/80 text-emerald-600 dark:text-emerald-400 hover:border-emerald-500/60 shadow-sm transition-all cursor-pointer"
          title="إنهاء وضع التركيز"
          aria-label="إنهاء وضع التركيز"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Compact Single-Line Top Header */}
      {!focusMode && (
        <header className="h-10 border-b border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-md shrink-0 z-30 transition-colors">
          <div className="w-full h-full px-2.5 sm:px-3.5 flex items-center justify-between gap-2">
            {/* Brand + Scrollable Single-Line Nav */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveTab('gemini-chat')}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
              >
                <img
                  src="/icon.svg"
                  alt="مداد الرحمن"
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-md shrink-0"
                />
                <span>مداد الرحمن</span>
              </button>

              <nav className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={`px-2 h-6.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-emerald-600/12 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {item.label}
                      {item.badge ? (
                        <span className="mr-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                          ({item.badge})
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Compact Right Utility Controls */}
            <div className="flex items-center gap-1 shrink-0">
              <ModelSelectorBar
                models={models}
                selectedModel={selectedModel}
                modelsSource={modelsSource}
                refreshing={refreshingModels}
                onSelectModel={handleSelectModel}
                onRefreshModels={handleRefreshModels}
              />

              <button
                type="button"
                onClick={() => handleConnectLocal('http://127.0.0.1:4096')}
                disabled={connectingLocal}
                title={isLocalConnected ? 'خادم 4096 متصل' : 'ربط خادم OpenCode المحلي 4096'}
                className={`hidden md:inline-flex items-center gap-1 h-6.5 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${
                  isLocalConnected
                    ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                <Link2 className="w-3 h-3" />
                <span>{connectingLocal ? 'ربط...' : isLocalConnected ? '4096' : 'ربط 4096'}</span>
              </button>

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer shrink-0"
                title="نبذة المنصة، كتيب الاستخدام، الروابط وتصفير الكاش"
                aria-label="نبذة المنصة وكتيب الاستخدام"
              >
                <BookOpen className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                title="الإعدادات"
                aria-label="الإعدادات"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={cycleThemePreference}
                className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                aria-label="تبديل المظهر"
                title={
                  themePreference === 'system'
                    ? 'المظهر: تلقائي (حسب الجهاز)'
                    : themePreference === 'light'
                    ? 'المظهر: فاتح'
                    : 'المظهر: داكن'
                }
              >
                {themePreference === 'system' ? (
                  <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : themePreference === 'light' ? (
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-slate-300" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setFocusMode(true)}
                className="inline-flex items-center justify-center w-6.5 h-6.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer shrink-0"
                title="وضع التركيز"
                aria-label="وضع التركيز"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {activeTab === 'gemini-chat' && (
          <GeminiToolsChatView settingsVersion={geminiSettingsVersion} focusMode={focusMode} />
        )}

        {activeTab === 'quran' && <QuranMushafWorkspaceView settingsVersion={geminiSettingsVersion} />}

        {activeTab === 'islamic-hub' && <IslamicEncyclopediaWorshipView settingsVersion={geminiSettingsVersion} />}

        {activeTab === 'midad' && (
          <MidadChatView
            selectedModel={selectedModel}
            selectedAgent={selectedAgent}
            localServerUrl={status?.configuredServerUrl || status?.localServerUrl || 'http://127.0.0.1:4096'}
            focusMode={focusMode}
            permissions={permissions}
            alwaysRules={alwaysRules}
            requireToolApproval={requireToolApproval}
            onToggleApprovalMode={handleToggleApproval}
            onResolvePermission={handleResolvePermission}
            onRemoveAlwaysRule={handleRemoveAlwaysRule}
            onPermissionRequested={handlePermissionRequested}
          />
        )}

        {activeTab === 'live' && <LiveStudioView settingsVersion={geminiSettingsVersion} />}

        {activeTab === 'console' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 w-full max-w-[1440px] mx-auto space-y-3">
            <OpenCodeConsolePanel
              selectedModel={selectedModel}
              selectedAgent={selectedAgent}
              permissions={permissions}
              alwaysRules={alwaysRules}
              requireToolApproval={requireToolApproval}
              onSelectAgent={handleSelectAgent}
              onToggleApprovalMode={handleToggleApproval}
              onResolvePermission={handleResolvePermission}
              onRemoveAlwaysRule={handleRemoveAlwaysRule}
              onPermissionRequested={handlePermissionRequested}
            />
          </div>
        )}

        {activeTab === 'shared' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 w-full max-w-[1440px] mx-auto space-y-3">
            <OpenCodeSharedSpacePanel selectedModel={selectedModel} />
          </div>
        )}

        {activeTab === 'local' && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-4 w-full max-w-[1440px] mx-auto space-y-3">
            <LocalContainerView
              status={status}
              connecting={connectingLocal}
              connectMessage={connectMessage}
              onConnectLocal={handleConnectLocal}
            />
          </div>
        )}
      </main>

      <AdvancedSettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        selectedModel={selectedModel}
        models={models}
        onSelectModel={handleSelectModel}
        selectedAgent={selectedAgent}
        onSelectAgent={handleSelectAgent}
        themePreference={themePreference}
        onChangeThemePreference={setThemePreference}
        fontPreference={fontPreference}
        onChangeFontPreference={setFontPreference}
        requireToolApproval={requireToolApproval}
        onToggleApprovalMode={handleToggleApproval}
        localServerUrl={status?.configuredServerUrl || status?.localServerUrl || 'http://127.0.0.1:4096'}
        localServeAlive={Boolean(status?.localServeAlive)}
        connectingLocal={connectingLocal}
        onConnectLocal={handleConnectLocal}
        runtimeSettings={status?.settings}
        onGeminiSettingsSaved={() => setGeminiSettingsVersion((v) => v + 1)}
      />

      <PlatformGuideShowcaseModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
      <OfflineIndicator />
    </div>
  );
}
