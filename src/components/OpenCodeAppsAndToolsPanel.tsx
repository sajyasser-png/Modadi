import { useEffect, useState } from 'react';
import {
  Activity,
  AppWindow,
  BookOpen,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Globe,
  Laptop,
  Play,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  deleteConnectedApp,
  executeTool,
  fetchConnectedApps,
  fetchToolsCatalog,
  saveConnectedApp,
  testConnectedApp,
  type ConnectedAppAuthType,
  type ConnectedAppCategory,
  type ConnectedAppRecord,
  type ExpandedToolCatalogItem,
} from '../services/aiService';
import { probeBrowserDeviceSnapshot } from '../services/deviceBridgeClient';

interface OpenCodeAppsAndToolsPanelProps {
  onUsePromptTemplate?: (prompt: string) => void;
}

type PanelSection = 'tools' | 'device' | 'apps';

const CATEGORY_LABELS: Record<string, string> = {
  all: 'الكل',
  workspace: 'ملفات المشروع',
  git_diagnostics: 'Git والفحص',
  shell_system: 'النظام والطرفية',
  web: 'الويب والبحث',
  device: 'جهاز المستخدم',
  apps: 'التطبيقات وMCP',
  planning: 'المهام والمساحة',
  islamic: 'القرآن والسنة',
};

export function OpenCodeAppsAndToolsPanel({ onUsePromptTemplate }: OpenCodeAppsAndToolsPanelProps) {
  const [section, setSection] = useState<PanelSection>('tools');
  const [tools, setTools] = useState<ExpandedToolCatalogItem[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [toolSearch, setToolSearch] = useState('');
  const [toolTestResult, setToolTestResult] = useState<string | null>(null);
  const [runningTool, setRunningTool] = useState<string | null>(null);

  // Device bridge state
  const [deviceInfo, setDeviceInfo] = useState<Record<string, unknown> | null>(null);
  const [probingDevice, setProbingDevice] = useState(false);

  // Connected Apps state
  const [apps, setApps] = useState<ConnectedAppRecord[]>([]);
  const [appName, setAppName] = useState('');
  const [appCategory, setAppCategory] = useState<ConnectedAppCategory>('local');
  const [appBaseUrl, setAppBaseUrl] = useState('');
  const [appMcpPath, setAppMcpPath] = useState('');
  const [appHealthPath, setAppHealthPath] = useState('');
  const [appAuthType, setAppAuthType] = useState<ConnectedAppAuthType>('none');
  const [appHeaderName, setAppHeaderName] = useState('X-API-Key');
  const [appToken, setAppToken] = useState('');
  const [appScheme, setAppScheme] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [savingApp, setSavingApp] = useState(false);
  const [testingAppId, setTestingAppId] = useState<string | null>(null);
  const [appFeedback, setAppFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadAll = async () => {
    const [cat, appsList] = await Promise.all([fetchToolsCatalog(), fetchConnectedApps()]);
    setTools(cat);
    setApps(appsList);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleProbeDevice = async () => {
    setProbingDevice(true);
    try {
      const snap = await probeBrowserDeviceSnapshot();
      setDeviceInfo(snap);
    } finally {
      setProbingDevice(false);
    }
  };

  useEffect(() => {
    if (section === 'device' && !deviceInfo) {
      void handleProbeDevice();
    }
  }, [section, deviceInfo]);

  const handleQuickRunTool = async (toolName: string) => {
    setRunningTool(toolName);
    setToolTestResult(null);
    try {
      const sampleInputs: Record<string, Record<string, unknown>> = {
        system_metrics: {},
        git: { action: 'status' },
        diagnostics: {},
        app_list_connections: {},
        todoread: {},
        shared_space: { action: 'read' },
        list_dir: { path: '.', depth: 1 },
      };
      const part = await executeTool(toolName, sampleInputs[toolName] || {});
      setToolTestResult(`[${toolName} · ${part.status}]\n${part.output || ''}`);
    } catch (err) {
      setToolTestResult(err instanceof Error ? err.message : 'تعذر تشغيل الأداة.');
    } finally {
      setRunningTool(null);
    }
  };

  const handleSaveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appName.trim() || !appBaseUrl.trim()) return;
    setSavingApp(true);
    setAppFeedback(null);
    try {
      const res = await saveConnectedApp({
        name: appName.trim(),
        category: appCategory,
        baseUrl: appBaseUrl.trim(),
        mcpEndpointPath: appMcpPath.trim() || undefined,
        healthPath: appHealthPath.trim() || undefined,
        authType: appAuthType,
        authHeaderName: appHeaderName.trim() || undefined,
        token: appToken.trim() || undefined,
        deepLinkScheme: appScheme.trim() || undefined,
        description: appDescription.trim() || undefined,
        enabled: true,
      });
      if (res.ok && res.apps) {
        setApps(res.apps);
        setAppName('');
        setAppBaseUrl('');
        setAppMcpPath('');
        setAppHealthPath('');
        setAppToken('');
        setAppScheme('');
        setAppDescription('');
        setAppFeedback({ ok: true, text: `تم ربط التطبيق «${res.app?.name}» وحفظ بياناته بأمان على الخادم.` });
      } else {
        setAppFeedback({ ok: false, text: res.error || 'تعذر حفظ التطبيق.' });
      }
    } finally {
      setSavingApp(false);
    }
  };

  const handleToggleApp = async (app: ConnectedAppRecord) => {
    const res = await saveConnectedApp({
      id: app.id,
      name: app.name,
      baseUrl: app.baseUrl,
      enabled: !app.enabled,
    });
    if (res.ok && res.apps) setApps(res.apps);
  };

  const handleDeleteApp = async (id: string) => {
    const next = await deleteConnectedApp(id);
    setApps(next);
  };

  const handleTestApp = async (id: string) => {
    setTestingAppId(id);
    setAppFeedback(null);
    try {
      const res = await testConnectedApp(id);
      await loadAll();
      setAppFeedback({
        ok: Boolean(res.ok),
        text: res.summary || res.error || 'اكتمل الاختبار.',
      });
    } finally {
      setTestingAppId(null);
    }
  };

  const applyTemplate = (tpl: {
    name: string;
    category: ConnectedAppCategory;
    baseUrl: string;
    mcpPath?: string;
    healthPath?: string;
    authType: ConnectedAppAuthType;
    scheme?: string;
    desc: string;
  }) => {
    setAppName(tpl.name);
    setAppCategory(tpl.category);
    setAppBaseUrl(tpl.baseUrl);
    setAppMcpPath(tpl.mcpPath || '');
    setAppHealthPath(tpl.healthPath || '');
    setAppAuthType(tpl.authType);
    setAppScheme(tpl.scheme || '');
    setAppDescription(tpl.desc);
  };

  const filteredTools = tools.filter((t) => {
    const catOk = categoryFilter === 'all' || t.category === categoryFilter;
    const q = toolSearch.trim().toLowerCase();
    const qOk =
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.titleAr.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q);
    return catOk && qOk;
  });

  const testableSet = new Set([
    'system_metrics',
    'git',
    'diagnostics',
    'app_list_connections',
    'todoread',
    'shared_space',
    'list_dir',
  ]);

  return (
    <div className="space-y-3">
      {/* Header Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3 py-2">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setSection('tools')}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              section === 'tools'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5 text-emerald-500" />
            <span>الأدوات المدمجة ({tools.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('device')}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              section === 'device'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Laptop className="w-3.5 h-3.5 text-sky-500" />
            <span>الوصول للجهاز</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('apps')}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              section === 'apps'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <AppWindow className="w-3.5 h-3.5 text-violet-500" />
            <span>التطبيقات المتصلة & MCP ({apps.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          <span>تحديث</span>
        </button>
      </div>

      {/* SECTION 1: EXPANDED TOOLS CATALOG */}
      {section === 'tools' && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={toolSearch}
                  onChange={(e) => setToolSearch(e.target.value)}
                  placeholder="ابحث في الأدوات (git, device, app, quran, bash...)"
                  className="w-full h-8 pr-8 pl-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCategoryFilter(key)}
                    className={`h-7 px-2 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      categoryFilter === key
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {toolTestResult && (
              <pre
                dir="ltr"
                className="p-2.5 rounded-lg border border-emerald-500/30 bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-40"
              >
                {toolTestResult}
              </pre>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[420px] overflow-y-auto pr-0.5">
              {filteredTools.map((tool) => (
                <div
                  key={tool.name}
                  className="p-2.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0D131F] flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 truncate" dir="ltr">
                        {tool.name}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tool.requiresPermission ? 'يتطلب إذن 🔒' : 'فوري'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {tool.titleAr}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                      {tool.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {CATEGORY_LABELS[tool.category] || tool.category}
                    </span>
                    <div className="flex items-center gap-1">
                      {testableSet.has(tool.name) && (
                        <button
                          type="button"
                          disabled={runningTool === tool.name}
                          onClick={() => void handleQuickRunTool(tool.name)}
                          className="inline-flex items-center gap-1 h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-medium cursor-pointer disabled:opacity-50"
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span>{runningTool === tool.name ? '...' : 'اختبار'}</span>
                        </button>
                      )}
                      {onUsePromptTemplate && (
                        <button
                          type="button"
                          onClick={() =>
                            onUsePromptTemplate(`استخدم أداة ${tool.name} الآن واعرض النتيجة الكاملة.`)
                          }
                          className="h-6 px-2 rounded border border-slate-200 dark:border-slate-700 text-[10px] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          إدراج للمحادثة
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: USER DEVICE BRIDGE */}
      {section === 'device' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-sky-500" />
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  بصمة وقدرات جهازك المتصل حالياً
                </h3>
              </div>
              <button
                type="button"
                onClick={() => void handleProbeDevice()}
                disabled={probingDevice}
                className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                {probingDevice ? 'جارٍ الفحص...' : 'إعادة الفحص'}
              </button>
            </div>

            <pre
              dir="ltr"
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-sky-200 font-mono text-[11px] overflow-auto max-h-72"
            >
              {deviceInfo ? JSON.stringify(deviceInfo, null, 2) : 'جارٍ قراءة قدرات الجهاز...'}
            </pre>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              أدوات الوصول المباشر لجهاز المستخدم (مع شريط الأذونات)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                {
                  name: 'device_system_info',
                  title: 'فحص نظام وعتاد الجهاز',
                  prompt: 'افحص مواصفات جهازي والشاشة والشبكة عبر device_system_info وsystem_metrics.',
                },
                {
                  name: 'device_clipboard',
                  title: 'قراءة أو نسخ الحافظة',
                  prompt: 'اقرأ نص الحافظة من جهازي عبر device_clipboard.',
                },
                {
                  name: 'device_pick_files',
                  title: 'قراءة ملف من جهازك',
                  prompt: 'افتح منتقي الملفات عبر device_pick_files لقراءة ملف من جهازي وتحليله.',
                },
                {
                  name: 'device_download_file',
                  title: 'تصدير وتنزيل ملف لجهازك',
                  prompt: 'أنشئ ملخصاً للمشروع ونزّله إلى جهازي بصيغة Markdown عبر device_download_file.',
                },
                {
                  name: 'device_location',
                  title: 'الموقع الجغرافي (GPS)',
                  prompt: 'احصل على إحداثيات موقعي الجغرافي عبر device_location واحسب اتجاه القبلة ومواقيت الصلاة.',
                },
                {
                  name: 'device_notify',
                  title: 'إرسال إشعار لسطح المكتب',
                  prompt: 'أرسل إشعاراً إلى جهازي عبر device_notify يفيد بجاهزية النظام.',
                },
                {
                  name: 'device_capture_snapshot',
                  title: 'لقطة للشاشة أو الكاميرا',
                  prompt: 'التقط لقطة واحدة للشاشة عبر device_capture_snapshot وتحقق من أبعادها.',
                },
                {
                  name: 'device_open_url',
                  title: 'فتح رابط أو تطبيق محلي',
                  prompt: 'اعرض التطبيقات المتصلة عبر app_list_connections.',
                },
              ].map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => onUsePromptTemplate?.(item.prompt)}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] hover:border-sky-500/50 text-right transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{item.title}</div>
                  <div className="text-[10px] font-mono text-sky-600 dark:text-sky-400" dir="ltr">
                    {item.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: CONNECTED APPS & MCP */}
      {section === 'apps' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Add / Connect Form */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-violet-500" />
                <span>ربط تطبيق أو خادم MCP جديد</span>
              </h3>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1">
              {[
                {
                  label: 'MCP محلي',
                  tpl: {
                    name: 'Local MCP Server',
                    category: 'mcp' as ConnectedAppCategory,
                    baseUrl: 'http://127.0.0.1:8080',
                    mcpPath: '/mcp',
                    authType: 'none' as ConnectedAppAuthType,
                    desc: 'خادم أدوات Model Context Protocol محلي',
                  },
                },
                {
                  label: 'n8n / Webhook',
                  tpl: {
                    name: 'n8n Automation',
                    category: 'automation' as ConnectedAppCategory,
                    baseUrl: 'http://127.0.0.1:5678',
                    healthPath: '/healthz',
                    authType: 'api_key' as ConnectedAppAuthType,
                    desc: 'ربط تدفقات الأتمتة وWebhooks',
                  },
                },
                {
                  label: 'GitHub API',
                  tpl: {
                    name: 'GitHub REST',
                    category: 'dev' as ConnectedAppCategory,
                    baseUrl: 'https://api.github.com',
                    healthPath: '/zen',
                    authType: 'bearer' as ConnectedAppAuthType,
                    desc: 'الوصول للمستودعات والقضايا عبر Token',
                  },
                },
                {
                  label: 'Slack / Telegram',
                  tpl: {
                    name: 'Messaging Bot',
                    category: 'messaging' as ConnectedAppCategory,
                    baseUrl: 'https://slack.com/api',
                    healthPath: '/api.test',
                    authType: 'bearer' as ConnectedAppAuthType,
                    scheme: 'slack://open',
                    desc: 'إرسال رسائل وإشعارات عبر التطبيق',
                  },
                },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => applyTemplate(p.tpl)}
                  className="h-6 px-2 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:bg-violet-500/10 hover:border-violet-500/40 cursor-pointer"
                >
                  + {p.label}
                </button>
              ))}
            </div>

            {appFeedback && (
              <div
                className={`p-2 rounded-lg border text-[11px] flex items-center gap-1.5 ${
                  appFeedback.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                }`}
              >
                {appFeedback.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{appFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveApp} className="space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">اسم التطبيق</label>
                  <input
                    type="text"
                    required
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="مثال: n8n أو VSCode MCP"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">الفئة</label>
                  <select
                    value={appCategory}
                    onChange={(e) => setAppCategory(e.target.value as ConnectedAppCategory)}
                    className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="local">تطبيق محلي (Local)</option>
                    <option value="mcp">خادم MCP (JSON-RPC)</option>
                    <option value="automation">أتمتة / Webhook</option>
                    <option value="dev">أدوات برمجية (Git/CI)</option>
                    <option value="messaging">مراسلة وإشعارات</option>
                    <option value="custom">مخصص (Custom)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">الرابط الأساسي (Base URL)</label>
                <input
                  type="url"
                  required
                  dir="ltr"
                  value={appBaseUrl}
                  onChange={(e) => setAppBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8080 أو https://api.example.com"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">مسار MCP (اختياري)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={appMcpPath}
                    onChange={(e) => setAppMcpPath(e.target.value)}
                    placeholder="/mcp"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">مسار الفحص (اختياري)</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={appHealthPath}
                    onChange={(e) => setAppHealthPath(e.target.value)}
                    placeholder="/health"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">نوع المصادقة</label>
                  <select
                    value={appAuthType}
                    onChange={(e) => setAppAuthType(e.target.value as ConnectedAppAuthType)}
                    className="w-full h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="none">بدون رمز (None)</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key">API Key Header</option>
                    <option value="basic">Basic Auth</option>
                  </select>
                </div>
                {appAuthType === 'api_key' ? (
                  <div>
                    <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">اسم الترويسة</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={appHeaderName}
                      onChange={(e) => setAppHeaderName(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">بروتوكول الفتح (اختياري)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={appScheme}
                      onChange={(e) => setAppScheme(e.target.value)}
                      placeholder="vscode:// أو slack://"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {appAuthType !== 'none' && (
                <div>
                  <label className="block text-[11px] text-slate-600 dark:text-slate-400 mb-0.5">
                    مفتاح أو رمز المصادقة (يُحفظ سرياً على الخادم)
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={appToken}
                    onChange={(e) => setAppToken(e.target.value)}
                    placeholder="sk-... / ghp_... / xoxb-..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={savingApp || !appName.trim() || !appBaseUrl.trim()}
                className="w-full h-8 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {savingApp ? 'جاري الحفظ...' : 'حفظ وربط التطبيق'}
              </button>
            </form>
          </div>

          {/* Connected Apps List */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-500" />
                <span>التطبيقات المتاحة للنماذج ({apps.length})</span>
              </h3>
            </div>

            {apps.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  لا توجد تطبيقات متصلة بعد. أضف أي خدمة محلية أو Webhook أو خادم MCP من النموذج المجاور لتتمكن النماذج من التفاعل معها مباشرة.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                {apps.map((app) => (
                  <div
                    key={app.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{app.name}</span>
                          <span className="text-[10px] font-mono text-violet-600 dark:text-violet-400" dir="ltr">
                            {app.category}
                          </span>
                          {app.lastStatus === 'online' && (
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">· متصل</span>
                          )}
                          {app.lastStatus === 'error' && (
                            <span className="text-[10px] text-red-600 dark:text-red-400 font-medium">· خطأ اتصال</span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                          {app.baseUrl}
                          {app.maskedToken ? ` · token:${app.maskedToken}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleTestApp(app.id)}
                          disabled={testingAppId === app.id}
                          className="inline-flex items-center gap-1 h-6.5 px-2 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Activity className="w-3 h-3 text-emerald-500" />
                          <span>{testingAppId === app.id ? '...' : 'اختبار'}</span>
                        </button>

                        {onUsePromptTemplate && (
                          <button
                            type="button"
                            onClick={() =>
                              onUsePromptTemplate(
                                app.category === 'mcp' || app.mcpEndpointPath
                                  ? `استكشف الأدوات المتاحة في التطبيق "${app.name}" (id: ${app.id}) عبر app_mcp_call.`
                                  : `اتصل بالتطبيق "${app.name}" (id: ${app.id}) عبر app_http_call واستعرض حالته.`,
                              )
                            }
                            className="inline-flex items-center gap-1 h-6.5 px-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-medium cursor-pointer"
                          >
                            <Terminal className="w-3 h-3" />
                            <span>استخدام</span>
                          </button>
                        )}

                        {app.deepLinkScheme && (
                          <a
                            href={app.deepLinkScheme}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center w-6.5 h-6.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="تشغيل التطبيق"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleToggleApp(app)}
                          className={`h-6.5 px-2 rounded text-[10px] font-medium cursor-pointer border ${
                            app.enabled
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          {app.enabled ? 'مفعّل' : 'معطّل'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteApp(app.id)}
                          className="inline-flex items-center justify-center w-6.5 h-6.5 rounded border border-red-300/60 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                          title="حذف التطبيق"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    {app.lastStatusMessage && (
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400" dir="ltr">
                        {app.lastTestedAt ? `${new Date(app.lastTestedAt).toLocaleTimeString('ar-EG')} · ` : ''}
                        {app.lastStatusMessage}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
