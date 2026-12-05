import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';

interface PlatformMetaResponse {
  ok: boolean;
  name: string;
  version: string;
  environment: string;
  startedAt: string;
  cacheEpoch: number;
  lastCachePurgedAt: string;
  distBuilt: boolean;
  urls: {
    local: string;
    opencodeServe: string;
    dev: string;
    pre: string;
  };
  probes: {
    dev: { url: string; status: number; reachable: boolean; cacheControl?: string | null; error?: string };
    pre: { url: string; status: number; reachable: boolean; cacheControl?: string | null; error?: string };
  };
  assets: {
    icons: string[];
    ogBanner: string;
    screenshots: Array<{ title: string; url: string; kind: 'desktop' | 'mobile' }>;
  };
}

interface PlatformGuideShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalTab = 'overview' | 'guide' | 'gallery' | 'sync';

export const PlatformGuideShowcaseModal: React.FC<PlatformGuideShowcaseModalProps> = ({ isOpen, onClose }) => {
  const [tab, setTab] = useState<ModalTab>('overview');
  const [meta, setMeta] = useState<PlatformMetaResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [purging, setPurging] = useState(false);
  const [purgeNotice, setPurgeNotice] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadMeta = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/platform/meta', { cache: 'no-store' });
      if (r.ok) {
        setMeta((await r.json()) as PlatformMetaResponse);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadMeta();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard blocked
    }
  };

  const handlePurgeCaches = async () => {
    setPurging(true);
    setPurgeNotice(null);
    try {
      await fetch('/api/cache/purge', { method: 'POST', cache: 'no-store' });
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((reg) => reg.update()));
      }
      await loadMeta();
      setPurgeNotice('تم تصفير كاش المتصفح والخادم وتحديث Service Worker بنجاح.');
    } catch {
      setPurgeNotice('تعذر إتمام تصفير بعض طبقات الكاش.');
    } finally {
      setPurging(false);
    }
  };

  const urlRows = meta
    ? [
        { key: 'dev', label: 'بيئة التطوير (Dev)', url: meta.urls.dev, probe: meta.probes.dev },
        { key: 'pre', label: 'بيئة النشر المشتركة (Pre / Deploy)', url: meta.urls.pre, probe: meta.probes.pre },
        { key: 'local', label: 'الخادم المحلي (Port 3000)', url: meta.urls.local, probe: { status: 200, reachable: true } },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="شعار مداد الرحمن"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg border border-emerald-500/30 object-cover shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                مداد الرحمن — النبذة، كتيب الاستخدام، ومركز النشر
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {meta ? `الإصدار ${meta.version} · حالة حزمة dist: ${meta.distBuilt ? 'جاهزة' : 'قيد التطوير'}` : 'تحميل بيانات المنصة...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1420] overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'overview', label: 'نبذة المنصة والروابط', icon: Sparkles },
              { id: 'guide', label: 'كتيب الاستخدام', icon: BookOpen },
              { id: 'gallery', label: 'الأيقونات والشاشات', icon: ImageIcon },
              { id: 'sync', label: 'المزامنة وتصفير الكاش', icon: RefreshCw },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-2">
                <h3 className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-300">
                  ما هي منصة «مداد الرحمن»؟
                </h3>
                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  منصة عربية متكاملة تجمع بين خدمة القرآن الكريم والسنة النبوية (المصاحف، القراءات العشر، تلوين التجويد، مواقيت الصلاة، البث المباشر للحرمين الشريفين، والموسوعة الفقهية والأذكار والمسبحة) وبين منظومة الذكاء الاصطناعي المتقدمة (محادثة Gemini بـ 13 أداة + 32 أداة شرعية، الاستوديو الصوتي المباشر، ووكيل OpenCode المحلي بـ 58 أداة مع جسر الجهاز والتطبيقات المتصلة وشريط الأذونات المباشر).
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { title: '13 + 32 أداة', sub: 'أدوات Gemini والقرآن والسنة' },
                  { title: '58 أداة OpenCode', sub: 'ملفات + طرفية + جهاز + MCP' },
                  { title: 'بث الحرمين HLS', sub: 'قناتا القرآن والسنة مباشرتان' },
                  { title: 'PWA جاهز للتثبيت', sub: 'أيقونات HD ودعم العمل دون اتصال' },
                ].map((stat) => (
                  <div
                    key={stat.title}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2.5"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{stat.title}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{stat.sub}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">روابط المنصة والبيئات المباشرة</h4>
                  <button
                    type="button"
                    onClick={() => void loadMeta()}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                    <span>فحص الروابط الآن</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {urlRows.map((row) => {
                    const is404 = row.probe?.status === 404;
                    const isReachable = row.probe?.reachable;
                    return (
                      <div
                        key={row.key}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">{row.label}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                isReachable
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : is404
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {isReachable
                                ? `نشط (HTTP ${row.probe.status})`
                                : is404
                                ? 'HTTP 404 — ينتظر Publish/Share في AI Studio'
                                : `HTTP ${row.probe?.status || '---'}`}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate" dir="ltr">
                            {row.url}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopy(row.key, row.url)}
                            className="inline-flex items-center gap-1 px-2 h-6.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                          >
                            {copiedKey === row.key ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === row.key ? 'نُسخ' : 'نسخ'}</span>
                          </button>
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 h-6.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>فتح</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'guide' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                {
                  title: '1. محادثة Gemini والأدوات',
                  items: [
                    'تفعيل أو تعطيل الأدوات الـ 13 وأدوات القرآن والسنة من الشريط.',
                    'تعمل أدوات web_search وfetch تلقائياً حتى عند تعطيل الأدوات الـ 13.',
                    'حفظ كل جلسة تلقائياً في السجلات مع البحث والحذف المؤكد.',
                  ],
                },
                {
                  title: '2. القرآن والمواقيت والبث المباشر',
                  items: [
                    'زر تلوين التجويد لتلوين أحكام التجويد بالمعيار اللوني الدقيق.',
                    'تبديل المصاحف والروايات والقراءات العشر وأبرز الخطوط القرآنية.',
                    'قارئ m3u8 مدمج لقناتي القرآن والسنة + زر «اسأل المساعد عما أقرأ».',
                  ],
                },
                {
                  title: '3. الموسوعة الفقهية والأذكار',
                  items: [
                    'تصفح كتب الحديث المعتمدة والموسوعة الفقهية والأدعية والأذكار.',
                    'مسبحة رقمية متطورة تحفظ الذكر والعداد تلقائياً.',
                    'مساعد سياقي يرى المبحث المعروض أمامك ويشرحه بضغطة زر.',
                  ],
                },
                {
                  title: '4. OpenCode و58 أداة + الأذونات',
                  items: [
                    'بث SSE حي للتفكير والخطوات وكل أداة تُنفذ لحظياً.',
                    'شريط الأذونات (سماح / دائماً / رفض) يحفظ قاعدة السماح الدائم فوراً.',
                    'الوصول لجهاز المستخدم (الحافظة، الموقع، الإشعارات، الملفات) وربط تطبيقات HTTP وMCP.',
                  ],
                },
              ].map((sec) => (
                <div
                  key={sec.title}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 p-3 space-y-2"
                >
                  <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-300">{sec.title}</h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
                    {sec.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {tab === 'gallery' && (
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">حزمة الأيقونات الاحترافية المولدة</h4>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                  {[
                    { src: '/icon.svg', label: 'SVG شعار' },
                    { src: '/pwa-192x192.png', label: 'PWA 192px' },
                    { src: '/pwa-512x512.png', label: 'PWA 512px' },
                    { src: '/pwa-maskable-512x512.png', label: 'Maskable' },
                    { src: '/apple-touch-icon.png', label: 'iOS 180px' },
                    { src: '/favicon-32x32.png', label: 'Favicon' },
                  ].map((ic) => (
                    <div
                      key={ic.src}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-2 flex flex-col items-center gap-1.5"
                    >
                      <img
                        src={ic.src}
                        alt={ic.label}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300">{ic.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">بطاقة المشاركة الاجتماعية (OpenGraph 1200×630)</h4>
                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800">
                  <img
                    src="/og-banner.jpg"
                    alt="بطاقة المشاركة الاجتماعية لمنصة مداد الرحمن"
                    referrerPolicy="no-referrer"
                    className="w-full h-44 sm:h-52 object-cover"
                  />
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">لقطات الشاشة عالية الدقة والحقيقية</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(meta?.assets.screenshots || []).map((sc) => (
                    <div
                      key={sc.url}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden flex flex-col"
                    >
                      <img
                        src={sc.url}
                        alt={sc.title}
                        referrerPolicy="no-referrer"
                        className={`w-full ${sc.kind === 'mobile' ? 'h-56 object-contain bg-slate-950' : 'h-36 object-cover'}`}
                      />
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border-t border-slate-200 dark:border-slate-800">
                        {sc.title}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'sync' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-500" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">حالة المزامنة بين dev و pre</span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    Epoch #{meta?.cacheEpoch ?? '---'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  يتم فرض ترويسة <code className="px-1 rounded bg-slate-200 dark:bg-slate-800">Cache-Control: no-store</code> على جميع مسارات HTML والـ Service Worker والـ API لضمان عدم بقاء نسخ قديمة. عند الضغط على الزر أدناه يتم مسح Cache Storage في المتصفح وإصدار حقبة كاش جديدة على الخادم.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handlePurgeCaches()}
                    disabled={purging}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{purging ? 'جارٍ تصفير الكاش...' : 'تصفير الكاش ومزامنة البيئات'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إعادة تحميل الصفحة</span>
                  </button>
                </div>
                {purgeNotice && (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-md px-2.5 py-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{purgeNotice}</span>
                  </div>
                )}
              </div>

              {meta && !meta.probes.pre.reachable && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <div className="font-bold">تنبيه بخصوص رابط النشر المشترك (pre):</div>
                  <p>
                    رابط <span className="font-mono" dir="ltr">{meta.urls.pre}</span> يُرجع حالياً <span className="font-mono">HTTP {meta.probes.pre.status}</span> من خادم Cloud Run لأنه يتطلب ضغط زر <strong>Share / Publish</strong> في أعلى واجهة Google AI Studio لدفع حزمة <span className="font-mono">dist/</span> المبنية حديثاً إلى بيئة النشر المشتركة.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
