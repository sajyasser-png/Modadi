import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { IslamicApiClient } from '../services/islamicWorkspaceService';

export interface LiveTvChannelInfo {
  id: string;
  name: string;
  shortName: string;
  city: string;
  url: string;
  backupUrl: string;
  activeUrl: string;
  type: 'tv';
  verified: boolean;
  status: number;
  latencyMs: number;
}

interface HaramainLivePlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialChannelId?: string;
}

const PROXIABLE_HOSTS = new Set([
  'cdn-globecast.akamaized.net',
  'media2.streambrothers.com',
  'live.kwikmotion.com',
  'win.holol.com',
]);

function canUseHlsProxy(streamUrl: string): boolean {
  try {
    const u = new URL(streamUrl);
    return u.protocol === 'https:' && PROXIABLE_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function HaramainLivePlayerModal({
  isOpen,
  onClose,
  initialChannelId,
}: HaramainLivePlayerModalProps) {
  const [channels, setChannels] = useState<LiveTvChannelInfo[]>([]);
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [selectedChannelId, setSelectedChannelId] = useState<string>(initialChannelId || 'quran_makkah');
  const [customM3u8Url, setCustomM3u8Url] = useState('');
  const [activeStreamUrl, setActiveStreamUrl] = useState<string>('');
  const [activeStreamLabel, setActiveStreamLabel] = useState<string>('قناة القرآن الكريم — مكة المكرمة');

  const [useProxy, setUseProxy] = useState(false);
  const [playerStatus, setPlayerStatus] = useState<'loading' | 'playing' | 'paused' | 'error'>('loading');
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [levels, setLevels] = useState<Array<{ index: number; height: number; bitrate: number }>>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [miniMode, setMiniMode] = useState(false);
  const [pipActive, setPipActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Fetch verified Haramain streams when opened
  useEffect(() => {
    if (!isOpen) return;
    setLoadingChannels(true);
    setErrorDetail(null);
    IslamicApiClient.fetchLiveTv()
      .then((res) => {
        const list = res.channels || [];
        setChannels(list);
        const preferred =
          list.find((c) => c.id === (initialChannelId || selectedChannelId)) || list[0];
        if (preferred) {
          setSelectedChannelId(preferred.id);
          setActiveStreamUrl(preferred.activeUrl || preferred.url);
          setActiveStreamLabel(preferred.name);
        }
      })
      .catch((err) => {
        // Resilient verified fallback if /live-tv check is momentarily slow
        const fallbackList: LiveTvChannelInfo[] = [
          {
            id: 'quran_makkah',
            name: 'قناة القرآن الكريم المباشرة — مكة المكرمة',
            shortName: 'القرآن الكريم (مكة)',
            city: 'مكة المكرمة',
            url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_quran/hls_roku/index.m3u8',
            backupUrl: 'https://media2.streambrothers.com:1936/8122/8122/playlist.m3u8',
            activeUrl: 'https://cdn-globecast.akamaized.net/live/eds/saudi_quran/hls_roku/index.m3u8',
            type: 'tv',
            verified: true,
            status: 200,
            latencyMs: 0,
          },
          {
            id: 'sunnah_madinah',
            name: 'قناة السنة النبوية المباشرة — المدينة المنورة',
            shortName: 'السنة النبوية (المدينة)',
            city: 'المدينة المنورة',
            url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
            backupUrl: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
            activeUrl: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
            type: 'tv',
            verified: true,
            status: 200,
            latencyMs: 0,
          },
        ];
        setChannels(fallbackList);
        const pick = fallbackList.find((c) => c.id === (initialChannelId || 'quran_makkah')) || fallbackList[0];
        setSelectedChannelId(pick.id);
        setActiveStreamUrl(pick.url);
        setActiveStreamLabel(pick.name);
        setErrorDetail(err instanceof Error ? err.message : null);
      })
      .finally(() => setLoadingChannels(false));
  }, [isOpen, initialChannelId]);

  useEffect(() => {
    if (!isOpen) {
      setMiniMode(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !miniMode) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, miniMode, onClose]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onEnterPiP = () => setPipActive(true);
    const onLeavePiP = () => setPipActive(false);
    v.addEventListener('enterpictureinpicture', onEnterPiP);
    v.addEventListener('leavepictureinpicture', onLeavePiP);
    return () => {
      v.removeEventListener('enterpictureinpicture', onEnterPiP);
      v.removeEventListener('leavepictureinpicture', onLeavePiP);
    };
  }, [isOpen]);

  // Attach hls.js or native HLS to <video>
  useEffect(() => {
    if (!isOpen || !activeStreamUrl || !videoRef.current) return;

    const video = videoRef.current;
    const targetSrc =
      useProxy && canUseHlsProxy(activeStreamUrl)
        ? `/api/islamic/hls-proxy?url=${encodeURIComponent(activeStreamUrl)}`
        : activeStreamUrl;

    setPlayerStatus('loading');
    setErrorDetail(null);
    setLevels([]);
    setCurrentLevel(-1);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        setLevels(
          (data.levels || []).map((lvl, index) => ({
            index,
            height: lvl.height || 0,
            bitrate: lvl.bitrate || 0,
          })),
        );
        video.volume = volume;
        video.muted = muted;
        video
          .play()
          .then(() => setPlayerStatus('playing'))
          .catch(() => setPlayerStatus('paused'));
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            if (!useProxy && canUseHlsProxy(activeStreamUrl)) {
              setUseProxy(true);
              return;
            }
            const currentChan = channels.find((c) => c.id === selectedChannelId);
            if (currentChan && currentChan.backupUrl && currentChan.backupUrl !== activeStreamUrl) {
              setActiveStreamUrl(currentChan.backupUrl);
              return;
            }
            setPlayerStatus('error');
            setErrorDetail('تعذر تحميل البث المباشر حالياً (خطأ شبكة في مصدر البث).');
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setPlayerStatus('error');
            setErrorDetail('تعذر تشغيل هذا الرابط بصيغة m3u8.');
          }
        }
      });

      hls.loadSource(targetSrc);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = targetSrc;
      video.volume = volume;
      video.muted = muted;
      const onMeta = () => {
        video
          .play()
          .then(() => setPlayerStatus('playing'))
          .catch(() => setPlayerStatus('paused'));
      };
      video.addEventListener('loadedmetadata', onMeta, { once: true });
    } else {
      setPlayerStatus('error');
      setErrorDetail('المتصفح الحالي لا يدعم تشغيل بث HLS / m3u8.');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [isOpen, activeStreamUrl, useProxy, reloadNonce]);

  // Sync mute & volume without reloading stream
  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.muted = muted;
    videoRef.current.volume = volume;
  }, [muted, volume]);

  if (!isOpen) return null;

  const handleSelectChannel = (ch: LiveTvChannelInfo) => {
    setSelectedChannelId(ch.id);
    setUseProxy(false);
    setActiveStreamUrl(ch.activeUrl || ch.url);
    setActiveStreamLabel(ch.name);
  };

  const handlePlayCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customM3u8Url.trim();
    if (!cleaned) return;
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
      setErrorDetail('يرجى إدخال رابط بث يبدأ بـ https:// أو http://');
      return;
    }
    setSelectedChannelId('custom');
    setUseProxy(false);
    setActiveStreamUrl(cleaned);
    setActiveStreamLabel('بث مخصص (m3u8)');
  };

  const handleTogglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play()
        .then(() => setPlayerStatus('playing'))
        .catch(() => undefined);
    } else {
      v.pause();
      setPlayerStatus('paused');
    }
  };

  const handleLevelChange = (lvlIdx: number) => {
    setCurrentLevel(lvlIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = lvlIdx;
    }
  };

  const handleFullscreen = () => {
    const el = containerRef.current || videoRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      el.requestFullscreen?.().catch(() => undefined);
    }
  };

  const handleTogglePiP = async () => {
    const v = videoRef.current;
    if (!v || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      // ignore unsupported PiP state
    }
  };

  const activeChan = channels.find((c) => c.id === selectedChannelId);
  const supportsPiP = typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  return (
    <div
      className={
        miniMode
          ? 'fixed bottom-4 left-4 z-50 w-80 sm:w-96 pointer-events-auto'
          : 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4'
      }
      onMouseDown={(e) => {
        if (!miniMode && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={
          miniMode
            ? 'w-full rounded-xl border border-emerald-500/40 bg-[#0B101B] text-white shadow-2xl flex flex-col overflow-hidden'
            : 'w-full max-w-4xl max-h-[92vh] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B101B] shadow-2xl flex flex-col overflow-hidden'
        }
      >
        {/* Header */}
        <div
          className={`px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
            miniMode
              ? 'border-slate-800 bg-[#0D131F]'
              : 'px-4 py-2.5 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Tv className="w-4 h-4 text-emerald-500 shrink-0" />
            <h2
              className={`text-xs font-bold truncate ${
                miniMode ? 'text-white' : 'sm:text-sm text-slate-900 dark:text-white'
              }`}
            >
              {miniMode ? activeStreamLabel : 'البث المباشر للحرمين الشريفين (قارئ m3u8)'}
            </h2>
            {playerStatus === 'playing' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-500 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                <span>مباشر</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMiniMode((m) => !m)}
              className={`w-7 h-7 inline-flex items-center justify-center rounded-md border cursor-pointer ${
                miniMode
                  ? 'border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
              title={miniMode ? 'توسيع المشغّل' : 'تصغير بالزاوية أثناء القراءة'}
              aria-label={miniMode ? 'توسيع المشغّل' : 'تصغير المشغّل'}
            >
              {miniMode ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`w-7 h-7 inline-flex items-center justify-center rounded-md border cursor-pointer ${
                miniMode
                  ? 'border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800'
                  : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body (Hidden paddings in miniMode to stay compact) */}
        <div className={miniMode ? 'p-0 space-y-0' : 'flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3'}>
          {/* Verified Channel Switcher */}
          {miniMode ? (
            channels.length > 0 && (
              <div className="px-2 py-1.5 bg-[#090E18] border-b border-slate-800 flex items-center gap-1 overflow-x-auto no-scrollbar">
                {channels.map((ch) => {
                  const active = selectedChannelId === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSelectChannel(ch)}
                      className={`px-2 py-1 rounded text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {ch.shortName || ch.city}
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {loadingChannels && channels.length === 0 ? (
              <div className="sm:col-span-3 p-3 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
                <span>جاري فحص روابط البث المباشر...</span>
              </div>
            ) : (
              channels.map((ch) => {
                const active = selectedChannelId === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleSelectChannel(ch)}
                    className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'border-emerald-600 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-emerald-500/50 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold truncate">{ch.shortName || ch.name}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                        <span>{ch.city}</span>
                        <span>·</span>
                        {ch.verified ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>متصل {ch.latencyMs > 0 ? `(${ch.latencyMs}ms)` : ''}</span>
                          </span>
                        ) : (
                          <span className="text-amber-600">احتياطي</span>
                        )}
                      </div>
                    </div>
                    <Radio className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
                  </button>
                );
              })
            )}
            </div>
          )}

          {/* HLS Video Frame + Custom Controls */}
          <div
            ref={containerRef}
            className={
              miniMode
                ? 'bg-black flex flex-col'
                : 'rounded-xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-black flex flex-col'
            }
          >
            <div className="relative aspect-video w-full bg-black flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                controls
                onPlay={() => setPlayerStatus('playing')}
                onPause={() => setPlayerStatus('paused')}
                className="w-full h-full object-contain bg-black"
              />

              {playerStatus === 'loading' && (
                <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-2 text-white pointer-events-none">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                  <span className="text-xs">جاري الاتصال بالبث المباشر ({activeStreamLabel})...</span>
                </div>
              )}

              {playerStatus === 'error' && errorDetail && (
                <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center gap-3 p-4 text-center text-white">
                  <AlertCircle className="w-7 h-7 text-amber-400" />
                  <p className="text-xs max-w-md text-slate-200">{errorDetail}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      إعادة المحاولة
                    </button>
                    {canUseHlsProxy(activeStreamUrl) && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseProxy((p) => !p);
                          setReloadNonce((n) => n + 1);
                        }}
                        className="h-7 px-3 rounded-md border border-slate-600 hover:bg-slate-800 text-xs cursor-pointer"
                      >
                        {useProxy ? 'التحويل للبث المباشر' : 'تشغيل عبر وكيل المنصة'}
                      </button>
                    )}
                    {activeChan?.backupUrl && activeChan.backupUrl !== activeStreamUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveStreamUrl(activeChan.backupUrl);
                          setUseProxy(false);
                        }}
                        className="h-7 px-3 rounded-md border border-amber-500/50 text-amber-300 text-xs cursor-pointer"
                      >
                        تجربة الرابط الاحتياطي
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Slim Player Control Bar */}
            <div className="px-3 py-2 bg-[#0D131F] text-slate-200 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  {playerStatus === 'playing' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playerStatus === 'playing' ? 'إيقاف' : 'تشغيل'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  title={muted ? 'إلغاء الكتم' : 'كتم الصوت'}
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5 text-amber-400" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
                </button>

                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    setMuted(false);
                    setVolume(Number(e.target.value));
                  }}
                  className="w-16 accent-emerald-500 cursor-pointer"
                  aria-label="مستوى الصوت"
                />

                <span className="hidden sm:inline text-slate-400 truncate max-w-[200px]">
                  {activeStreamLabel}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {levels.length > 0 && (
                  <div className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-700 bg-slate-900">
                    <SlidersHorizontal className="w-3 h-3 text-emerald-400" />
                    <select
                      value={currentLevel}
                      onChange={(e) => handleLevelChange(Number(e.target.value))}
                      className="bg-transparent text-[11px] outline-none cursor-pointer"
                      aria-label="جودة البث"
                    >
                      <option value={-1} className="bg-slate-900">جودة: تلقائي</option>
                      {levels.map((lvl) => (
                        <option key={lvl.index} value={lvl.index} className="bg-slate-900">
                          {lvl.height ? `${lvl.height}p` : `${Math.round(lvl.bitrate / 1000)}kbps`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {canUseHlsProxy(activeStreamUrl) && (
                  <button
                    type="button"
                    onClick={() => setUseProxy((p) => !p)}
                    className={`inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] cursor-pointer ${
                      useProxy
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                    title="استخدام وكيل المنصة المحلي عند الحاجة"
                  >
                    <Shield className="w-3 h-3" />
                    <span>{useProxy ? 'وكيل مفعّل' : 'مباشر'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  title="إعادة تحميل البث"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                {supportsPiP && (
                  <button
                    type="button"
                    onClick={() => void handleTogglePiP()}
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-md border cursor-pointer ${
                      pipActive
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 hover:bg-slate-800'
                    }`}
                    title="صورة داخل صورة (PiP)"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFullscreen}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-700 hover:bg-slate-800 cursor-pointer"
                  title="ملء الشاشة"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Custom m3u8 Stream Input */}
          {!miniMode && (
            <form onSubmit={handlePlayCustomUrl} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="url"
                value={customM3u8Url}
                onChange={(e) => setCustomM3u8Url(e.target.value)}
                placeholder="أو ألصق أي رابط بث m3u8 خارجي لتشغيله داخل القارئ (https://.../index.m3u8)"
                className="flex-1 min-w-[220px] h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                dir="ltr"
              />
              <button
                type="submit"
                disabled={!customM3u8Url.trim()}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>تشغيل الرابط</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
