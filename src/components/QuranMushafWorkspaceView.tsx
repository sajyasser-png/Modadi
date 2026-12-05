import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Gauge,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Radio,
  Repeat,
  Search,
  Sparkles,
  Tv,
  Type as TypeIcon,
  Volume2,
  X,
} from 'lucide-react';
import {
  EVERYAYAH_RECITERS,
  IslamicApiClient,
  MUSHAF_RIWAYAT_CATALOG,
  parseTajweedHtmlTokens,
  QURAN_FONTS_CATALOG,
  TAJWEED_RULES_LEGEND,
  TEN_QIRAAT_IMAMS,
  type AyahStudyResponse,
  type MP3Radio,
  type MP3Reciter,
  type PrayerDashboardResponse,
  type QuranChapter,
  type QuranReadResponse,
  type QuranVerse,
} from '../services/islamicWorkspaceService';
import { HaramainLivePlayerModal } from './HaramainLivePlayerModal';
import { IslamicContextAssistantDrawer } from './IslamicContextAssistantDrawer';

type ReaderViewMode = 'mushaf' | 'ayah' | 'image';
type NavMode = 'surah' | 'page' | 'juz';
type StudyTab = 'tafsir' | 'qiraat' | 'irab' | 'prayer';
type PaperTheme = 'parchment' | 'crisp' | 'sepia' | 'emerald';

const PAPER_THEME_CLASSES: Record<PaperTheme, { label: string; canvas: string; sheet: string }> = {
  parchment: {
    label: 'رقّ تراثي',
    canvas: 'bg-[#FAF6EE] dark:bg-[#0A0F19]',
    sheet: 'bg-[#FCF9F2] dark:bg-[#0E1522] border-stone-300/70 dark:border-slate-800/90',
  },
  crisp: {
    label: 'ورق ناصع',
    canvas: 'bg-slate-100 dark:bg-[#070B12]',
    sheet: 'bg-white dark:bg-[#0B111C] border-slate-200 dark:border-slate-800',
  },
  sepia: {
    label: 'سيبيا مريح',
    canvas: 'bg-[#EFE6D2] dark:bg-[#12100C]',
    sheet: 'bg-[#F5EEDC] dark:bg-[#181510] border-amber-900/20 dark:border-amber-900/30',
  },
  emerald: {
    label: 'ليلي زمردي',
    canvas: 'bg-[#EDF5F1] dark:bg-[#06120E]',
    sheet: 'bg-[#F6FBF8] dark:bg-[#091A14] border-emerald-900/15 dark:border-emerald-900/40',
  },
};

const PRESET_CITIES = [
  { label: 'مكة المكرمة', city: 'Makkah', country: 'SA' },
  { label: 'المدينة المنورة', city: 'Madinah', country: 'SA' },
  { label: 'الرياض', city: 'Riyadh', country: 'SA' },
  { label: 'القاهرة', city: 'Cairo', country: 'EG' },
  { label: 'القدس الشريف', city: 'Jerusalem', country: 'PS' },
  { label: 'إسطنبول', city: 'Istanbul', country: 'TR' },
  { label: 'الرباط', city: 'Rabat', country: 'MA' },
  { label: 'بغداد', city: 'Baghdad', country: 'IQ' },
  { label: 'عمان', city: 'Amman', country: 'JO' },
  { label: 'لندن', city: 'London', country: 'GB' },
];

const PRAYER_NAMES_AR: Array<{ key: string; label: string }> = [
  { key: 'Fajr', label: 'الفجر' },
  { key: 'Sunrise', label: 'الشروق' },
  { key: 'Dhuhr', label: 'الظهر' },
  { key: 'Asr', label: 'العصر' },
  { key: 'Maghrib', label: 'المغرب' },
  { key: 'Isha', label: 'العشاء' },
];

function formatArabicNumeral(n: number): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

function cleanTimeStr(raw?: string): string {
  if (!raw) return '--:--';
  return raw.split(' ')[0].trim();
}

function computeNextPrayer(timings?: Record<string, string>): { label: string; time: string; remaining: string } | null {
  if (!timings) return null;
  const now = new Date();
  const nowSecs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const candidates = PRAYER_NAMES_AR.filter((p) => p.key !== 'Sunrise');

  for (const p of candidates) {
    const t = cleanTimeStr(timings[p.key]);
    const [hh, mm] = t.split(':').map(Number);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
    const pSecs = hh * 3600 + mm * 60;
    if (pSecs > nowSecs) {
      const diff = pSecs - nowSecs;
      const h = Math.floor(diff / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;
      return {
        label: p.label,
        time: t,
        remaining: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
      };
    }
  }
  const fajr = cleanTimeStr(timings.Fajr);
  const [fh, fm] = fajr.split(':').map(Number);
  if (Number.isFinite(fh) && Number.isFinite(fm)) {
    const diff = 24 * 3600 - nowSecs + fh * 3600 + fm * 60;
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    const s = diff % 60;
    return {
      label: 'الفجر',
      time: fajr,
      remaining: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    };
  }
  return null;
}

export function QuranMushafWorkspaceView({ settingsVersion = 0 }: { settingsVersion?: number }) {
  // Catalog & Reading State
  const [chapters, setChapters] = useState<QuranChapter[]>([]);
  const [navMode, setNavMode] = useState<NavMode>('page');
  const [surah, setSurah] = useState<number>(() => Number(localStorage.getItem('midad_quran_surah') || 1));
  const [page, setPage] = useState<number>(() => Number(localStorage.getItem('midad_quran_page') || 1));
  const [juz, setJuz] = useState<number>(1);
  const [riwaya, setRiwaya] = useState<string>(() => localStorage.getItem('midad_quran_riwaya') || 'hafs');
  const [fontId, setFontId] = useState<string>(() => localStorage.getItem('midad_quran_font') || 'hafs18');
  const [fontSize, setFontSize] = useState<number>(() => Number(localStorage.getItem('midad_quran_fontsize') || 28));
  const [tajweedEnabled, setTajweedEnabled] = useState<boolean>(() => localStorage.getItem('midad_quran_tajweed') !== '0');
  const [showTajweedLegend, setShowTajweedLegend] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<ReaderViewMode>('mushaf');
  const [paperTheme, setPaperTheme] = useState<PaperTheme>(() => (localStorage.getItem('midad_quran_paper') as PaperTheme) || 'parchment');
  const [studyPanelOpen, setStudyPanelOpen] = useState<boolean>(true);
  const [hifzMode, setHifzMode] = useState<boolean>(false);
  const [revealedVerses, setRevealedVerses] = useState<Record<string, boolean>>({});
  const [khatmahOpen, setKhatmahOpen] = useState<boolean>(false);
  const [khatmahPages, setKhatmahPages] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('midad_khatmah_pages');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [readData, setReadData] = useState<QuranReadResponse | null>(null);
  const [loadingRead, setLoadingRead] = useState(true);
  const [readError, setReadError] = useState<string | null>(null);

  // Selected Ayah Study State
  const [selectedAyah, setSelectedAyah] = useState<{ surah: number; ayah: number }>({ surah: 1, ayah: 1 });
  const [studyTab, setStudyTab] = useState<StudyTab>('tafsir');
  const [selectedTafsirSlug, setSelectedTafsirSlug] = useState('ar-tafsir-ibn-kathir');
  const [studyData, setStudyData] = useState<AyahStudyResponse | null>(null);
  const [loadingStudy, setLoadingStudy] = useState(false);

  // Quran Search & Bookmarks
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ surah: number; surahName: string; ayah: number; text: string }>>([]);
  const [searchingQuran, setSearchingQuran] = useState(false);
  const [bookmark, setBookmark] = useState<{ surah: number; page: number; ayah: number; label: string } | null>(() => {
    try {
      const raw = localStorage.getItem('midad_quran_bookmark');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Audio Recitation & Radios State
  const [reciterFolder, setReciterFolder] = useState('Alafasy_128kbps');
  const [playingVerseKey, setPlayingVerseKey] = useState<string | null>(null);
  const [autoAdvanceAyah, setAutoAdvanceAyah] = useState(true);
  const [repeatTarget, setRepeatTarget] = useState<number>(1);
  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    const saved = Number(localStorage.getItem('midad_quran_speed') || 1);
    return [0.75, 1, 1.25, 1.5].includes(saved) ? saved : 1;
  });
  const [copiedVerseKey, setCopiedVerseKey] = useState<string | null>(null);
  const repeatCountRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [recitersModalOpen, setRecitersModalOpen] = useState(false);
  const [mp3Reciters, setMp3Reciters] = useState<MP3Reciter[]>([]);
  const [mp3Radios, setMp3Radios] = useState<MP3Radio[]>([]);
  const [mp3LiveTv, setMp3LiveTv] = useState<Array<{ id: number; channelKey?: string; name: string; url: string }>>([]);
  const [reciterSearch, setReciterSearch] = useState('');
  const [activeFullReciter, setActiveFullReciter] = useState<{ name: string; moshafName: string; server: string } | null>(null);
  const [activeRadio, setActiveRadio] = useState<MP3Radio | null>(null);
  const [livePlayerOpen, setLivePlayerOpen] = useState(false);
  const [livePlayerChannelId, setLivePlayerChannelId] = useState<string>('quran_makkah');
  const [assistantOpen, setAssistantOpen] = useState(false);

  // Prayer Times & Qibla State
  const [prayerCity, setPrayerCity] = useState(() => localStorage.getItem('midad_prayer_city') || 'Makkah');
  const [prayerCountry, setPrayerCountry] = useState(() => localStorage.getItem('midad_prayer_country') || 'SA');
  const [customCityInput, setCustomCityInput] = useState('');
  const [customCountryInput, setCustomCountryInput] = useState('');
  const [prayerCoords, setPrayerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [prayerMethod, setPrayerMethod] = useState(4);
  const [prayerSchool, setPrayerSchool] = useState(0);
  const [prayerData, setPrayerData] = useState<PrayerDashboardResponse | null>(null);
  const [loadingPrayer, setLoadingPrayer] = useState(false);
  const [showMonthlyCalendar, setShowMonthlyCalendar] = useState(false);
  const [tick, setTick] = useState(0);

  // Persist user reading preferences
  useEffect(() => {
    try {
      localStorage.setItem('midad_quran_surah', String(surah));
      localStorage.setItem('midad_quran_page', String(page));
      localStorage.setItem('midad_quran_riwaya', riwaya);
      localStorage.setItem('midad_quran_font', fontId);
      localStorage.setItem('midad_quran_fontsize', String(fontSize));
      localStorage.setItem('midad_quran_tajweed', tajweedEnabled ? '1' : '0');
      localStorage.setItem('midad_quran_paper', paperTheme);
      localStorage.setItem('midad_khatmah_pages', JSON.stringify(khatmahPages));
      localStorage.setItem('midad_quran_speed', String(playbackRate));
    } catch {
      // ignore
    }
  }, [surah, page, riwaya, fontId, fontSize, tajweedEnabled, paperTheme, khatmahPages, playbackRate]);

  // Keep HTMLAudioElement playbackRate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Smoothly scroll the playing verse into view during continuous recitation
  useEffect(() => {
    if (!playingVerseKey) return;
    const el = document.querySelector(`[data-verse-key="${playingVerseKey}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [playingVerseKey]);

  // Countdown tick for prayer timings
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // Load 114 surahs on mount
  useEffect(() => {
    IslamicApiClient.fetchSurahs()
      .then((res) => setChapters(res.chapters || []))
      .catch(() => {});
  }, []);

  // Fetch Quran verses when navigation / riwaya changes
  useEffect(() => {
    let active = true;
    setLoadingRead(true);
    setReadError(null);
    IslamicApiClient.readQuran({ mode: navMode, surah, page, juz, riwaya, reciterFolder })
      .then((data) => {
        if (!active) return;
        setReadData(data);
        if (data.verses[0]) {
          setSelectedAyah((prev) =>
            prev.surah === data.verses[0].surah && data.verses.some((v) => v.ayah === prev.ayah)
              ? prev
              : { surah: data.verses[0].surah, ayah: data.verses[0].ayah },
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setReadError(err instanceof Error ? err.message : 'تعذر تحميل الصفحة.');
      })
      .finally(() => {
        if (active) setLoadingRead(false);
      });
    return () => {
      active = false;
    };
  }, [navMode, surah, page, juz, riwaya, reciterFolder]);

  // Fetch Study Data (Tafsir, 10 Qira'at, I'rab/Gharib) when selected ayah or tafsir changes
  useEffect(() => {
    if (studyTab === 'prayer') return;
    let active = true;
    setLoadingStudy(true);
    IslamicApiClient.fetchAyahStudy(selectedAyah.surah, selectedAyah.ayah, selectedTafsirSlug)
      .then((data) => {
        if (active) setStudyData(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStudy(false);
      });
    return () => {
      active = false;
    };
  }, [selectedAyah.surah, selectedAyah.ayah, selectedTafsirSlug, studyTab]);

  // Load Prayer Times when Prayer tab is active or settings change
  useEffect(() => {
    let active = true;
    setLoadingPrayer(true);
    IslamicApiClient.fetchPrayer({
      ...(prayerCoords ? { latitude: prayerCoords.lat, longitude: prayerCoords.lng } : { city: prayerCity, country: prayerCountry }),
      method: prayerMethod,
      school: prayerSchool,
    })
      .then((data) => {
        if (active) setPrayerData(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPrayer(false);
      });
    return () => {
      active = false;
    };
  }, [prayerCity, prayerCountry, prayerCoords, prayerMethod, prayerSchool]);

  const handleRiwayaChange = (newRiwaya: string) => {
    setRiwaya(newRiwaya);
    const meta = MUSHAF_RIWAYAT_CATALOG.find((r) => r.id === newRiwaya);
    if (meta?.defaultFont) {
      setFontId(meta.defaultFont);
    }
    // Note: Quran.com colorized Tajweed follows Hafs Uthmani script. Keep toggle respecting user preference.
  };

  const handlePlayVerse = (verse: QuranVerse) => {
    if (playingVerseKey === verse.verseKey) {
      audioRef.current?.pause();
      setPlayingVerseKey(null);
      repeatCountRef.current = 0;
      return;
    }
    setActiveRadio(null);
    repeatCountRef.current = 0;
    setPlayingVerseKey(verse.verseKey);
    setSelectedAyah({ surah: verse.surah, ayah: verse.ayah });
    if (audioRef.current) {
      audioRef.current.src = verse.audioUrl;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => setPlayingVerseKey(null));
    }
  };

  const handleAudioEnded = () => {
    if (!playingVerseKey || !readData?.verses) {
      setPlayingVerseKey(null);
      return;
    }
    // Check repeat target for Hifz memorization (0 = infinite repeat)
    repeatCountRef.current += 1;
    if (repeatTarget === 0 || repeatCountRef.current < repeatTarget) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.playbackRate = playbackRate;
        audioRef.current.play().catch(() => setPlayingVerseKey(null));
      }
      return;
    }
    repeatCountRef.current = 0;
    if (!autoAdvanceAyah) {
      setPlayingVerseKey(null);
      return;
    }
    const idx = readData.verses.findIndex((v) => v.verseKey === playingVerseKey);
    if (idx >= 0 && idx + 1 < readData.verses.length) {
      const next = readData.verses[idx + 1];
      setPlayingVerseKey(next.verseKey);
      setSelectedAyah({ surah: next.surah, ayah: next.ayah });
      if (audioRef.current) {
        audioRef.current.src = next.audioUrl;
        audioRef.current.playbackRate = playbackRate;
        audioRef.current.play().catch(() => setPlayingVerseKey(null));
      }
    } else {
      setPlayingVerseKey(null);
    }
  };

  const handleOpenRecitersModal = async () => {
    setRecitersModalOpen(true);
    if (mp3Reciters.length === 0) {
      try {
        const [rec, rad] = await Promise.all([IslamicApiClient.fetchReciters(), IslamicApiClient.fetchRadios()]);
        setMp3Reciters(rec.reciters || []);
        setMp3Radios(rad.radios || []);
        setMp3LiveTv(rad.liveTv || []);
      } catch {
        // ignore
      }
    }
  };

  const handlePlayFullSurahReciter = (reciterName: string, moshafName: string, serverUrl: string, targetSurah: number) => {
    const cleanServer = serverUrl.endsWith('/') ? serverUrl : `${serverUrl}/`;
    const file = `${String(targetSurah).padStart(3, '0')}.mp3`;
    setActiveRadio(null);
    setPlayingVerseKey(null);
    setActiveFullReciter({ name: reciterName, moshafName, server: cleanServer });
    if (audioRef.current) {
      audioRef.current.src = `${cleanServer}${file}`;
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(() => {});
    }
  };

  const handlePlayRadio = (radio: MP3Radio) => {
    setPlayingVerseKey(null);
    setActiveFullReciter(null);
    setActiveRadio(radio);
    if (audioRef.current) {
      audioRef.current.src = radio.url;
      audioRef.current.play().catch(() => {});
    }
  };

  const handleSearchQuran = async () => {
    if (!searchQuery.trim()) return;
    setSearchingQuran(true);
    try {
      const res = await IslamicApiClient.searchQuran(searchQuery.trim());
      setSearchResults(res.matches || []);
    } finally {
      setSearchingQuran(false);
    }
  };

  const handleSaveBookmark = () => {
    const activeSurahNum = readData?.surah || surah;
    const ch = chapters.find((c) => c.id === activeSurahNum);
    const nextBm = {
      surah: activeSurahNum,
      page: readData?.page || page,
      ayah: selectedAyah.ayah,
      label: `${ch?.name_arabic || `سورة ${activeSurahNum}`} · ص ${readData?.page || page}`,
    };
    setBookmark(nextBm);
    try {
      localStorage.setItem('midad_quran_bookmark', JSON.stringify(nextBm));
    } catch {
      // ignore
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPrayerCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPrayerCity('موقعي الحالي (GPS)');
      },
      () => {},
    );
  };

  const currentChapter = chapters.find((c) => c.id === (readData?.surah || surah));
  const nextPrayerInfo = useMemo(() => computeNextPrayer(prayerData?.daily?.timings), [prayerData, tick]);
  const filteredMp3Reciters = useMemo(() => {
    if (!reciterSearch.trim()) return mp3Reciters;
    const q = reciterSearch.trim();
    return mp3Reciters.filter((r) => r.name.includes(q));
  }, [mp3Reciters, reciterSearch]);

  const activeSurahForAudio = readData?.surah || surah;
  const tajweedActiveOnCanvas = tajweedEnabled && (riwaya === 'hafs' || riwaya === 'hafs_smart' || riwaya === 'tajweed' || riwaya === 'simple');
  const selectedVerseObj = useMemo(
    () => readData?.verses.find((v) => v.surah === selectedAyah.surah && v.ayah === selectedAyah.ayah) || null,
    [readData, selectedAyah],
  );
  const selectedAyahTajweedRules = useMemo(() => {
    if (!selectedVerseObj?.tajweedHtml) return [];
    return parseTajweedHtmlTokens(selectedVerseObj.tajweedHtml).filter((t) => Boolean(t.ruleClass));
  }, [selectedVerseObj]);

  const handleCopyVerse = (v: QuranVerse) => {
    const surahTitle = v.surahName || currentChapter?.name_arabic || `سورة ${v.surah}`;
    const formatted = `﴿${v.text}﴾ [${surahTitle}: ${v.ayah}]`;
    navigator.clipboard?.writeText(formatted);
    setCopiedVerseKey(v.verseKey);
    window.setTimeout(() => {
      setCopiedVerseKey((cur) => (cur === v.verseKey ? null : cur));
    }, 1500);
  };

  const toggleKhatmahPage = (pg: number) => {
    setKhatmahPages((prev) =>
      prev.includes(pg) ? prev.filter((x) => x !== pg) : [...prev, pg].sort((a, b) => a - b),
    );
  };

  const quranAssistantContext = useMemo(() => {
    const surahName = currentChapter?.name_arabic || `سورة ${readData?.surah || surah}`;
    const riwayaLabel = MUSHAF_RIWAYAT_CATALOG.find((r) => r.id === riwaya)?.label || riwaya;
    const activePage = readData?.page || page;
    const activeJuz = readData?.juz || juz;
    const ayahText = selectedVerseObj?.text || readData?.verses?.[0]?.text || '';
    const tajweedSummary = selectedAyahTajweedRules
      .map((r) => `${r.text} (${r.labelAr || r.ruleClass})`)
      .slice(0, 12)
      .join('، ');
    const tafsirSnippet = studyData?.selectedTafsir?.text ? studyData.selectedTafsir.text.slice(0, 500) : '';
    const irabSnippet = studyData?.irabText ? studyData.irabText.slice(0, 350) : '';
    const visibleVersesPreview = (readData?.verses || [])
      .slice(0, 8)
      .map((v) => `(${v.surah}:${v.ayah}) ${v.text}`)
      .join('\n');

    const title = `${surahName} · آية ${selectedAyah.ayah} · ص ${activePage}`;
    const summary = ayahText
      ? `${title} (${riwayaLabel}): «${ayahText.slice(0, 140)}${ayahText.length > 140 ? '...' : ''}»`
      : `${title} (${riwayaLabel}) — الجزء ${activeJuz}`;

    const fullContext = [
      `الموضع الحالي: ${surahName} — صفحة ${activePage}/604 — الجزء ${activeJuz}/30`,
      `الوضع: ${navMode === 'page' ? 'قراءة بالصفحة' : navMode === 'surah' ? 'سورة كاملة' : 'قراءة بالجزء'} | العرض: ${viewMode} | الرواية: ${riwayaLabel}`,
      `تلوين التجويد: ${tajweedEnabled ? 'مفعل' : 'موقوف'} | وضع التحفيظ: ${hifzMode ? 'مفعل' : 'موقوف'}`,
      `الآية المحددة (${selectedAyah.surah}:${selectedAyah.ayah}): ${ayahText || 'غير محددة'}`,
      tajweedSummary ? `أحكام التجويد المرصودة في الآية: ${tajweedSummary}` : '',
      `التبويب الدراسي المفتوح: ${studyTab} (${selectedTafsirSlug})`,
      tafsirSnippet ? `مقتطف التفسير المعروض: ${tafsirSnippet}` : '',
      irabSnippet ? `الإعراب المعروض: ${irabSnippet}` : '',
      prayerData?.daily
        ? `المواقيت (${prayerCity}): الفجر ${cleanTimeStr(prayerData.daily.timings.Fajr)} · الظهر ${cleanTimeStr(prayerData.daily.timings.Dhuhr)} · العصر ${cleanTimeStr(prayerData.daily.timings.Asr)} · المغرب ${cleanTimeStr(prayerData.daily.timings.Maghrib)} · العشاء ${cleanTimeStr(prayerData.daily.timings.Isha)} | القبلة: ${prayerData.qibla?.direction?.toFixed(1) ?? '--'}°`
        : '',
      visibleVersesPreview ? `\nالآيات الظاهرة في الصفحة:\n${visibleVersesPreview}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const prompts = [
      `اشرح الآية (${selectedAyah.surah}:${selectedAyah.ayah}) تفسيراً وتدبراً وربطاً بالسياق`,
      `بيّن أحكام التجويد ومخارج الحروف في الآية (${selectedAyah.surah}:${selectedAyah.ayah}) خطوة بخطوة`,
      `أعرب الآية (${selectedAyah.surah}:${selectedAyah.ayah}) وبين غريب ألفاظها وسبب نزولها`,
      `قارن القراءات المتواترة في هذه الآية مع رواية ${riwayaLabel}`,
    ];

    return { title, summary, fullContext, prompts };
  }, [
    currentChapter,
    readData,
    surah,
    page,
    juz,
    riwaya,
    navMode,
    viewMode,
    tajweedEnabled,
    hifzMode,
    selectedAyah,
    selectedVerseObj,
    selectedAyahTajweedRules,
    studyTab,
    selectedTafsirSlug,
    studyData,
    prayerData,
    prayerCity,
  ]);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-stone-50 dark:bg-[#070B12] text-stone-900 dark:text-stone-100">
      <audio
        ref={audioRef}
        onEnded={handleAudioEnded}
        onLoadedMetadata={() => {
          if (audioRef.current) audioRef.current.playbackRate = playbackRate;
        }}
        className="hidden"
      />

      {/* Top Mushaf Control Studio Bar */}
      <div className="border-b border-stone-200 dark:border-slate-800/90 bg-white/95 dark:bg-[#0B101A]/95 px-3 sm:px-4 py-1.5 shrink-0 space-y-1.5">
        {/* Row 1: Navigation + View Switcher + Study Tools */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-md border border-stone-200 dark:border-slate-800 bg-stone-100/80 dark:bg-slate-900 p-0.5">
              {(
                [
                  { id: 'page', label: 'الصفحات' },
                  { id: 'surah', label: 'السورة' },
                  { id: 'juz', label: 'الجزء' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setNavMode(m.id)}
                  className={`px-2 h-6 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    navMode === m.id
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-stone-600 dark:text-slate-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {navMode === 'surah' && (
              <select
                value={surah}
                onChange={(e) => setSurah(Number(e.target.value))}
                className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] font-semibold text-stone-800 dark:text-slate-100 outline-none focus:border-emerald-500"
              >
                {chapters.length > 0
                  ? chapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.id}. {c.name_arabic} ({c.verses_count})
                      </option>
                    ))
                  : Array.from({ length: 114 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        سورة {n}
                      </option>
                    ))}
              </select>
            )}

            {navMode === 'page' && (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-stone-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  title="الصفحة السابقة"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <div className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px]">
                  <span className="text-stone-500 dark:text-slate-400">ص</span>
                  <input
                    type="number"
                    min={1}
                    max={604}
                    value={page}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val >= 1 && val <= 604) setPage(val);
                    }}
                    className="w-10 bg-transparent text-center font-mono font-semibold outline-none tabular-nums"
                  />
                  <span className="text-stone-400 dark:text-slate-500 font-mono">/ 604</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(604, p + 1))}
                  disabled={page >= 604}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-stone-100 dark:hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  title="الصفحة التالية"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <select
                  value={currentChapter?.id || surah}
                  onChange={(e) => {
                    const target = chapters.find((c) => c.id === Number(e.target.value));
                    if (target?.pages?.[0]) {
                      setPage(target.pages[0]);
                    } else {
                      setNavMode('surah');
                      setSurah(Number(e.target.value));
                    }
                  }}
                  className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] text-stone-700 dark:text-slate-200 outline-none hidden md:block"
                  title="انتقل إلى بداية السورة"
                >
                  {chapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id}. {c.name_arabic}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {navMode === 'juz' && (
              <select
                value={juz}
                onChange={(e) => setJuz(Number(e.target.value))}
                className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] font-semibold outline-none"
              >
                {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                  <option key={j} value={j}>
                    الجزء {formatArabicNumeral(j)} ({j})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex rounded-md border border-stone-200 dark:border-slate-700/80 bg-stone-100/70 dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('mushaf')}
                className={`px-2 h-6 rounded text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'mushaf' ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs' : 'text-stone-500 dark:text-slate-400'
                }`}
                title="عرض المصحف المتصل"
              >
                <BookOpen className="w-3 h-3" />
                <span className="hidden xl:inline">متصل</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ayah')}
                className={`px-2 h-6 rounded text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'ayah' ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs' : 'text-stone-500 dark:text-slate-400'
                }`}
                title="عرض الآيات مفصلة"
              >
                <Layers className="w-3 h-3" />
                <span className="hidden xl:inline">مفصل</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('image')}
                className={`px-2 h-6 rounded text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 ${
                  viewMode === 'image' ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-2xs' : 'text-stone-500 dark:text-slate-400'
                }`}
                title="صفحة المصحف المصورة 1-604"
              >
                <ImageIcon className="w-3 h-3" />
                <span className="hidden xl:inline">مصور</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md border cursor-pointer ${
                searchOpen
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-emerald-500/50'
              }`}
              title="بحث في القرآن"
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleSaveBookmark}
              className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-amber-500/60 text-[11px] cursor-pointer"
              title="حفظ موضع القراءة"
            >
              <Bookmark className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <span className="hidden xl:inline">حفظ</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHifzMode((v) => !v);
                setRevealedVerses({});
              }}
              className={`h-7 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                hifzMode
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold'
                  : 'border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300'
              }`}
              title="وضع التحفيظ والتسميع"
            >
              {hifzMode ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span className="hidden xl:inline">التحفيظ</span>
            </button>

            <button
              type="button"
              onClick={() => setKhatmahOpen((v) => !v)}
              className={`h-7 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-medium cursor-pointer tabular-nums ${
                khatmahOpen
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-300'
              }`}
              title="متتبع الختمة (604 صفحة)"
            >
              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>{khatmahPages.length}/604</span>
            </button>

            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
              title="اسأل المساعد الذكي عما تراه الآن"
            >
              <Sparkles className="w-3 h-3" />
              <span>اسأل المساعد</span>
            </button>

            <button
              type="button"
              onClick={() => setStudyPanelOpen((v) => !v)}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-emerald-500/50 cursor-pointer"
              title={studyPanelOpen ? 'توسيع المصحف' : 'إظهار لوحة الدراسة'}
            >
              {studyPanelOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Row 2: Riwaya, Mushaf Font, Tajweed Toggle & Paper Theme */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-200/70 dark:border-slate-800/70 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={riwaya}
              onChange={(e) => handleRiwayaChange(e.target.value)}
              className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] font-medium outline-none focus:border-emerald-500 max-w-[195px]"
              title="الرواية أو المصحف"
            >
              {MUSHAF_RIWAYAT_CATALOG.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900">
              <TypeIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <select
                value={fontId}
                onChange={(e) => setFontId(e.target.value)}
                className="bg-transparent text-[11px] font-medium outline-none max-w-[165px]"
                title="خط المصحف"
              >
                {QURAN_FONTS_CATALOG.map((f) => (
                  <option key={f.id} value={f.id} className="bg-white dark:bg-slate-900">
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden sm:inline-flex items-center gap-0.5 h-7 px-1.5 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px]">
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(18, s - 2))}
                className="px-1 font-bold hover:text-emerald-600 cursor-pointer"
                title="تصغير الخط"
              >
                -
              </button>
              <span className="font-mono text-[10px] tabular-nums w-6 text-center">{fontSize}</span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(48, s + 2))}
                className="px-1 font-bold hover:text-emerald-600 cursor-pointer"
                title="تكبير الخط"
              >
                +
              </button>
            </div>

            <select
              value={paperTheme}
              onChange={(e) => setPaperTheme(e.target.value as PaperTheme)}
              className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-[11px] outline-none hidden md:block"
              title="لون الورق"
            >
              {Object.entries(PAPER_THEME_CLASSES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setTajweedEnabled((prev) => !prev);
                if (!tajweedEnabled && riwaya !== 'hafs' && riwaya !== 'hafs_smart' && riwaya !== 'simple') {
                  setRiwaya('hafs');
                }
              }}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                tajweedEnabled
                  ? 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-stone-700 dark:text-slate-300 border-stone-200 dark:border-slate-700 hover:border-emerald-500/60'
              }`}
              title="تلوين أحكام التجويد"
            >
              <Palette className="w-3 h-3" />
              <span>التجويد: {tajweedEnabled ? 'مفعّل' : 'موقوف'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTajweedLegend((v) => !v)}
              className={`h-7 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                showTajweedLegend
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-stone-600 dark:text-slate-400'
              }`}
              title="دليل ألوان التجويد"
            >
              الألوان
            </button>
          </div>
        </div>

        {/* Interactive Tajweed Legend Strip */}
        {(showTajweedLegend || tajweedActiveOnCanvas) && showTajweedLegend && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-stone-200/80 dark:border-slate-800 text-[11px]">
            <span className="font-semibold text-stone-700 dark:text-slate-300">أحكام التجويد:</span>
            {TAJWEED_RULES_LEGEND.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1 text-stone-700 dark:text-slate-300">
                <span
                  className="w-2 h-2 rounded-full inline-block shrink-0"
                  style={{ backgroundColor: item.lightHex }}
                />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
        )}

        {/* Quick Quran Search Bar */}
        {searchOpen && (
          <div className="pt-1.5 border-t border-stone-200/80 dark:border-slate-800 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearchQuran();
                }}
                placeholder="ابحث في القرآن..."
                className="flex-1 h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={handleSearchQuran}
                disabled={searchingQuran}
                className="h-7 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {searchingQuran ? 'جاري...' : 'بحث'}
              </button>
              {bookmark && (
                <button
                  type="button"
                  onClick={() => {
                    setNavMode('page');
                    setPage(bookmark.page);
                    setSelectedAyah({ surah: bookmark.surah, ayah: bookmark.ayah });
                    setSearchOpen(false);
                  }}
                  className="h-7 px-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-[11px] cursor-pointer"
                >
                  متابعة: {bookmark.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-stone-400 hover:text-stone-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="max-h-44 overflow-y-auto divide-y divide-stone-200 dark:divide-slate-800 rounded-md border border-stone-200 dark:border-slate-800 bg-stone-50 dark:bg-slate-950/80">
                {searchResults.map((m, idx) => (
                  <button
                    key={`${m.surah}:${m.ayah}:${idx}`}
                    type="button"
                    onClick={() => {
                      setNavMode('surah');
                      setSurah(m.surah);
                      setSelectedAyah({ surah: m.surah, ayah: m.ayah });
                      setSearchOpen(false);
                    }}
                    className="w-full text-right px-2.5 py-1.5 hover:bg-emerald-500/10 transition-colors cursor-pointer flex items-baseline justify-between gap-3"
                  >
                    <span className="text-xs text-stone-800 dark:text-slate-200">{m.text}</span>
                    <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 shrink-0">
                      {m.surahName} · {m.surah}:{m.ayah}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Khatmah 604-Page Progress Bar Popover */}
        {khatmahOpen && (
          <div className="pt-1.5 border-t border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-bold text-emerald-700 dark:text-emerald-400">الختمة:</span>
              <div className="w-36 h-1.5 rounded-full bg-stone-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${Math.min(100, (khatmahPages.length / 604) * 100)}%` }}
                />
              </div>
              <span className="font-mono tabular-nums">
                {khatmahPages.length}/604 ({((khatmahPages.length / 604) * 100).toFixed(1)}%)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleKhatmahPage(readData?.page || page)}
                className={`h-6.5 px-2.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  khatmahPages.includes(readData?.page || page)
                    ? 'bg-emerald-700 text-white'
                    : 'border border-emerald-600/40 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {khatmahPages.includes(readData?.page || page)
                  ? `✓ ص ${readData?.page || page}`
                  : `إنجاز ص ${readData?.page || page}`}
              </button>
              {khatmahPages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setKhatmahPages([])}
                  className="h-6.5 px-2 rounded-md border border-stone-200 dark:border-slate-700 hover:text-rose-500 cursor-pointer"
                >
                  تصفير
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace: Mushaf Reading Canvas + Scholarly Study & Prayer Panel */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* LEFT/CENTER: Archival Mushaf Canvas + Audio Bar */}
        <div
          className={`${
            studyPanelOpen ? 'lg:col-span-7 xl:col-span-8 border-b lg:border-b-0 lg:border-l' : 'lg:col-span-12'
          } min-h-0 flex flex-col border-stone-200 dark:border-slate-800/90`}
        >
          {/* Metadata Sub-Header (Zero-pill clean editorial strip) */}
          <div className="px-3 py-1.5 border-b border-stone-200/80 dark:border-slate-800/80 bg-[#F7F3EA] dark:bg-[#0D131F] flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-600 dark:text-slate-400 shrink-0">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="text-stone-900 dark:text-stone-100 font-bold">
                {currentChapter?.name_arabic || `سورة ${readData?.surah || surah}`}
              </span>
              <span>·</span>
              <span>الجزء {formatArabicNumeral(readData?.juz || 1)}</span>
              <span>·</span>
              <span>ص {formatArabicNumeral(readData?.page || page)}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{MUSHAF_RIWAYAT_CATALOG.find((r) => r.id === riwaya)?.label}</span>
              {tajweedActiveOnCanvas && (
                <>
                  <span>·</span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">تجويد</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span>
                الآية: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{selectedAyah.surah}:{selectedAyah.ayah}</strong>
              </span>
              {selectedVerseObj && (
                <button
                  type="button"
                  onClick={() => handleCopyVerse(selectedVerseObj)}
                  className="inline-flex items-center gap-1 h-6 px-2 rounded border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-[10px] font-medium text-stone-700 dark:text-slate-300 cursor-pointer"
                  title="نسخ الآية مع الشاهد"
                >
                  {copiedVerseKey === selectedVerseObj.verseKey ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span className="text-emerald-700 dark:text-emerald-400">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>نسخ الآية</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Mushaf Page */}
          <div className={`flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 transition-colors ${PAPER_THEME_CLASSES[paperTheme].canvas}`}>
            {loadingRead ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-stone-500 dark:text-slate-400 py-14">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                <span className="text-xs">جاري التحميل...</span>
              </div>
            ) : readError ? (
              <div className="max-w-lg mx-auto my-8 p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs text-center">
                {readError}
              </div>
            ) : viewMode === 'image' && readData?.pageImageUrl ? (
              <div className="max-w-2xl mx-auto flex flex-col items-center gap-3">
                <div className="w-full rounded-xl border border-stone-300/80 dark:border-slate-700 bg-white p-2 sm:p-3 shadow-sm">
                  <img
                    src={readData.pageImageUrl}
                    alt={`صفحة المصحف ${readData.page}`}
                    className="w-full h-auto rounded-lg mx-auto"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNavMode('page');
                      setPage(Math.max(1, (readData.page || page) - 1));
                    }}
                    className="px-3 h-7 rounded-md border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    السابقة
                  </button>
                  <span className="text-xs font-mono tabular-nums">{readData.page} / 604</span>
                  <button
                    type="button"
                    onClick={() => {
                      setNavMode('page');
                      setPage(Math.min(604, (readData.page || page) + 1));
                    }}
                    className="px-3 h-7 rounded-md border border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold cursor-pointer"
                  >
                    التالية
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`max-w-4xl mx-auto rounded-xl border p-4 sm:p-6 shadow-sm transition-colors ${PAPER_THEME_CLASSES[paperTheme].sheet} ${
                  tajweedActiveOnCanvas ? 'tajweed-enabled' : ''
                }`}
              >
                {/* Ornamental Surah Header when viewing start of a surah */}
                {readData?.verses[0]?.ayah === 1 && (
                  <div className="mb-4 text-center space-y-2 pb-3 border-b border-stone-200/80 dark:border-slate-800/80">
                    <div className="inline-block px-6 py-1.5 rounded-lg border border-amber-700/30 dark:border-amber-500/30 bg-amber-500/5">
                      <h2 className="text-lg sm:text-xl font-bold text-stone-900 dark:text-amber-100">
                        {readData.verses[0].surahName}
                      </h2>
                    </div>
                    {readData.verses[0].surah !== 1 && readData.verses[0].surah !== 9 && (
                      <div
                        className="text-xl sm:text-2xl text-stone-800 dark:text-stone-100 pt-0.5"
                        style={{ fontFamily: `"${fontId}", "Amiri Quran", serif` }}
                      >
                        بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                      </div>
                    )}
                  </div>
                )}

                {viewMode === 'mushaf' ? (
                  <div
                    dir="rtl"
                    className="text-justify leading-[2.35] text-stone-900 dark:text-[#EFEAE0] select-text"
                    style={{
                      fontFamily: `"${fontId}", "Amiri Quran", "Scheherazade New", serif`,
                      fontSize: `${fontSize}px`,
                    }}
                  >
                    {readData?.verses.map((v, idx) => {
                      const prev = idx > 0 ? readData.verses[idx - 1] : null;
                      const showMidPageSurahHeader = prev && prev.surah !== v.surah;
                      const isSelected = selectedAyah.surah === v.surah && selectedAyah.ayah === v.ayah;
                      const isPlaying = playingVerseKey === v.verseKey;
                      const tokens = tajweedActiveOnCanvas ? parseTajweedHtmlTokens(v.tajweedHtml) : null;

                      return (
                        <span key={v.verseKey}>
                          {showMidPageSurahHeader && (
                            <span className="block my-5 py-2 text-center border-y border-amber-700/25 dark:border-amber-500/25 bg-amber-500/5 rounded-lg">
                              <span className="block text-lg font-bold font-sans text-stone-900 dark:text-amber-100">
                                {v.surahName}
                              </span>
                              {v.surah !== 9 && (
                                <span className="block text-xl mt-1">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</span>
                              )}
                            </span>
                          )}
                          <span
                            data-verse-key={v.verseKey}
                            onClick={() => {
                              setSelectedAyah({ surah: v.surah, ayah: v.ayah });
                              if (hifzMode) {
                                setRevealedVerses((prev) => ({ ...prev, [v.verseKey]: !prev[v.verseKey] }));
                              }
                            }}
                            onDoubleClick={() => handlePlayVerse(v)}
                            title={hifzMode ? 'انقر لكشف أو إخفاء الآية للتسميع' : 'انقر لاختيار الآية للدراسة، أو انقر مرتين للاستماع'}
                            className={`cursor-pointer rounded px-0.5 transition-all ${
                              isPlaying
                                ? 'bg-emerald-500/20 dark:bg-emerald-500/25 ring-1 ring-emerald-500/40'
                                : isSelected
                                ? 'bg-amber-500/15 dark:bg-amber-400/15'
                                : 'hover:bg-stone-200/60 dark:hover:bg-slate-800/70'
                            } ${hifzMode && !revealedVerses[v.verseKey] ? 'blur-[6px] select-none hover:blur-[2px]' : ''}`}
                          >
                            {tokens && tokens.length > 0
                              ? tokens.map((tk, ti) =>
                                  tk.ruleClass ? (
                                    <span key={ti} className={tk.ruleClass} title={tk.labelAr}>
                                      {tk.text}
                                    </span>
                                  ) : (
                                    <span key={ti}>{tk.text}</span>
                                  ),
                                )
                              : v.text}{' '}
                            <span
                              className="inline-flex items-center justify-center mx-1 text-[0.78em] text-amber-700 dark:text-amber-400 font-normal select-none"
                              aria-label={`آية ${v.ayah}`}
                            >
                              ﴿{formatArabicNumeral(v.ayah)}﴾
                            </span>{' '}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  /* Detailed Ayah-by-Ayah View */
                  <div className="divide-y divide-stone-200/80 dark:divide-slate-800/80">
                    {readData?.verses.map((v) => {
                      const isSelected = selectedAyah.surah === v.surah && selectedAyah.ayah === v.ayah;
                      const isPlaying = playingVerseKey === v.verseKey;
                      const tokens = tajweedActiveOnCanvas ? parseTajweedHtmlTokens(v.tajweedHtml) : null;
                      return (
                        <div
                          key={v.verseKey}
                          data-verse-key={v.verseKey}
                          onClick={() => setSelectedAyah({ surah: v.surah, ayah: v.ayah })}
                          className={`py-3.5 px-2.5 rounded-lg transition-colors cursor-pointer ${
                            isSelected ? 'bg-emerald-500/8 dark:bg-emerald-500/10' : 'hover:bg-stone-100/70 dark:hover:bg-slate-900/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2 text-[11px] text-stone-500 dark:text-slate-400">
                            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                              {v.surahName} · {v.verseKey} · ص {v.pageNumber}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyVerse(v);
                                }}
                                className="inline-flex items-center gap-1 px-2 h-6 rounded-md border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 cursor-pointer"
                                title="نسخ الآية مع اسم السورة والرقم"
                              >
                                {copiedVerseKey === v.verseKey ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 text-stone-500 dark:text-slate-400" />
                                )}
                                <span>{copiedVerseKey === v.verseKey ? 'نُسخت' : 'نسخ'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlayVerse(v);
                                }}
                                className="inline-flex items-center gap-1 px-2 h-6 rounded-md border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 cursor-pointer"
                              >
                                {isPlaying ? <Pause className="w-3 h-3 text-emerald-600" /> : <Play className="w-3 h-3 text-emerald-600" />}
                                <span>{isPlaying ? 'إيقاف' : 'استماع'}</span>
                              </button>
                            </div>
                          </div>
                          <p
                            dir="rtl"
                            className="leading-[2.2] text-stone-900 dark:text-[#EFEAE0]"
                            style={{
                              fontFamily: `"${fontId}", "Amiri Quran", serif`,
                              fontSize: `${fontSize}px`,
                            }}
                          >
                            {tokens && tokens.length > 0
                              ? tokens.map((tk, ti) =>
                                  tk.ruleClass ? (
                                    <span key={ti} className={tk.ruleClass} title={tk.labelAr}>
                                      {tk.text}
                                    </span>
                                  ) : (
                                    <span key={ti}>{tk.text}</span>
                                  ),
                                )
                              : v.text}{' '}
                            <span className="text-amber-700 dark:text-amber-400 text-[0.78em]">
                              ﴿{formatArabicNumeral(v.ayah)}﴾
                            </span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Recitation & Radio Bar */}
          <div className="px-3 py-1.5 border-t border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0B101A] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <Headphones className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <select
                value={reciterFolder}
                onChange={(e) => setReciterFolder(e.target.value)}
                className="h-6.5 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] outline-none"
                title="قارئ الآيات"
              >
                {EVERYAYAH_RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              {readData?.verses[0] && (
                <button
                  type="button"
                  onClick={() => {
                    const target =
                      readData.verses.find((v) => v.surah === selectedAyah.surah && v.ayah === selectedAyah.ayah) ||
                      readData.verses[0];
                    handlePlayVerse(target);
                  }}
                  className="inline-flex items-center gap-1 h-6.5 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  {playingVerseKey ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>{playingVerseKey ? 'إيقاف' : 'تلاوة'}</span>
                </button>
              )}

              <label className="inline-flex items-center gap-1 text-[11px] text-stone-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAdvanceAyah}
                  onChange={(e) => setAutoAdvanceAyah(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>متصلة</span>
              </label>

              <div className="inline-flex items-center gap-1 h-6.5 px-1.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px]">
                <Repeat className="w-3 h-3 text-emerald-600" />
                <select
                  value={repeatTarget}
                  onChange={(e) => {
                    setRepeatTarget(Number(e.target.value));
                    repeatCountRef.current = 0;
                  }}
                  className="bg-transparent outline-none font-mono"
                  title="تكرار الآية"
                >
                  <option value={1}>1×</option>
                  <option value={3}>3×</option>
                  <option value={5}>5×</option>
                  <option value={0}>∞</option>
                </select>
              </div>

              <div className="inline-flex items-center gap-1 h-6.5 px-1.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px]">
                <Gauge className="w-3 h-3 text-emerald-600" />
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="bg-transparent outline-none font-mono"
                  title="سرعة التلاوة"
                >
                  <option value={0.75}>0.75×</option>
                  <option value={1}>1×</option>
                  <option value={1.25}>1.25×</option>
                  <option value={1.5}>1.5×</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {(activeFullReciter || activeRadio) && (
                <div className="inline-flex items-center gap-1.5 px-2 h-6.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px]">
                  <Volume2 className="w-3 h-3 shrink-0" />
                  <span className="truncate max-w-[160px]">
                    {activeRadio ? activeRadio.name : `${activeFullReciter?.name} (${activeFullReciter?.moshafName})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setActiveRadio(null);
                      setActiveFullReciter(null);
                    }}
                    className="hover:text-rose-500 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setLivePlayerChannelId('quran_makkah');
                  setLivePlayerOpen(true);
                }}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 text-[11px] font-semibold cursor-pointer"
                title="مشاهدة بث الحرمين الشريفين (m3u8)"
              >
                <Tv className="w-3 h-3" />
                <span>بث الحرمين مباشر</span>
              </button>

              <button
                type="button"
                onClick={handleOpenRecitersModal}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 hover:border-emerald-500/60 text-[11px] font-medium cursor-pointer"
              >
                <Radio className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>القراء والإذاعات</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT (5 cols): Scholarly Study Drawer (Tafsir / 10 Qira'at / Morphology & I'rab / Prayer Times & Qibla) */}
        {studyPanelOpen && (
          <div className="lg:col-span-5 xl:col-span-4 min-h-0 flex flex-col bg-white dark:bg-[#0B101A]">
          {/* Panel Tab Strip */}
          <div className="grid grid-cols-4 border-b border-stone-200 dark:border-slate-800 shrink-0 bg-stone-50/70 dark:bg-slate-900/50">
            {(
              [
                { id: 'tafsir', label: 'التفسير', icon: BookOpen },
                { id: 'qiraat', label: 'القراءات', icon: Sparkles },
                { id: 'irab', label: 'الإعراب', icon: Layers },
                { id: 'prayer', label: 'المواقيت', icon: Clock },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = studyTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStudyTab(t.id)}
                  className={`py-2 px-1 text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-600 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#0B101A]'
                      : 'border-transparent text-stone-500 dark:text-slate-400 hover:text-stone-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Panel Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-xs">
            {studyTab !== 'prayer' && loadingStudy && (
              <div className="flex items-center justify-center gap-2 py-10 text-stone-500 dark:text-slate-400 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>جاري التحميل...</span>
              </div>
            )}

            {/* TAB 1: TAFSIR + ASBAB AL-NUZUL + TADABBUR */}
            {studyTab === 'tafsir' && !loadingStudy && studyData && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-stone-600 dark:text-slate-400 block">
                    التفسير ({studyData.tafsirCatalog.length || 55}+):
                  </label>
                  <select
                    value={selectedTafsirSlug}
                    onChange={(e) => setSelectedTafsirSlug(e.target.value)}
                    className="w-full h-7.5 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs font-semibold outline-none focus:border-emerald-500"
                  >
                    {studyData.tafsirCatalog.length > 0 ? (
                      studyData.tafsirCatalog.map((t) => (
                        <option key={t.slug} value={t.slug}>
                          {t.name}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="ar-tafsir-ibn-kathir">تفسير ابن كثير</option>
                        <option value="ar-tafsir-al-muyassar">التفسير الميسر</option>
                        <option value="ar-tafsir-al-tabari">تفسير الطبري</option>
                        <option value="ar-tafseer-al-saddi">تفسير السعدي</option>
                        <option value="ar-tafsir-al-qurtubi">تفسير القرطبي</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 bg-stone-50/80 dark:bg-slate-900/50 space-y-2">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    التفسير المختار ({studyData.reference})
                  </div>
                  <p className="text-sm leading-relaxed text-stone-800 dark:text-slate-200 whitespace-pre-line">
                    {studyData.selectedTafsir.text || 'لا يوجد نص مسجل لهذه الآية في هذا التفسير.'}
                  </p>
                </div>

                {studyData.comparativeTafsirs.muyassar && (
                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-bold text-stone-700 dark:text-slate-300">التفسير الميسر</div>
                    <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300">
                      {studyData.comparativeTafsirs.muyassar}
                    </p>
                  </div>
                )}

                {(studyData.asbabWahidi || studyData.durrManthur) && (
                  <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                    <div className="text-xs font-bold text-amber-800 dark:text-amber-300">أسباب النزول (الواحدي والدر المنثور)</div>
                    {studyData.asbabWahidi && (
                      <p className="text-xs leading-relaxed text-stone-800 dark:text-slate-200 whitespace-pre-line">
                        {studyData.asbabWahidi}
                      </p>
                    )}
                    {studyData.durrManthur && (
                      <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300 whitespace-pre-line border-t border-amber-500/20 pt-2">
                        {studyData.durrManthur.slice(0, 1200)}
                      </p>
                    )}
                  </div>
                )}

                {studyData.tadabburWaAmal && (
                  <div className="p-3.5 rounded-xl border border-emerald-500/25 bg-emerald-500/5 space-y-1.5">
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">التدبر والعمل</div>
                    <p className="text-xs leading-relaxed text-stone-800 dark:text-slate-200 whitespace-pre-line">
                      {studyData.tadabburWaAmal}
                    </p>
                  </div>
                )}

                {studyData.translations && studyData.translations.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-stone-800 dark:text-slate-200">
                      ترجمات معاني الآية ({studyData.reference})
                    </div>
                    <div className="divide-y divide-stone-200/70 dark:divide-slate-800 space-y-2">
                      {studyData.translations.map((tr, i) => (
                        <div key={i} className="pt-2 first:pt-0 space-y-0.5">
                          <div className="text-[10px] font-mono uppercase text-emerald-700 dark:text-emerald-400">
                            {tr.language} · {tr.name}
                          </div>
                          <p dir={tr.language === 'ur' ? 'rtl' : 'ltr'} className="text-xs leading-relaxed text-stone-700 dark:text-slate-300">
                            {tr.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: TEN QIRA'AT & RIWAYAT COMPARISON */}
            {studyTab === 'qiraat' && !loadingStudy && studyData && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    مقارنة الروايات المتواترة للآية {studyData.reference}
                  </div>
                  <div className="divide-y divide-stone-200 dark:divide-slate-800 rounded-xl border border-stone-200 dark:border-slate-800 overflow-hidden">
                    {studyData.riwayatComparison.length > 0 ? (
                      studyData.riwayatComparison.map((item) => (
                        <div key={item.edition} className="p-3 bg-stone-50/50 dark:bg-slate-900/40 space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <span>{item.riwaya}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const match = MUSHAF_RIWAYAT_CATALOG.find((m) => item.edition.includes(m.id));
                                if (match) handleRiwayaChange(match.id);
                              }}
                              className="text-stone-500 hover:text-emerald-600 underline cursor-pointer"
                            >
                              تطبيق المصحف
                            </button>
                          </div>
                          <p
                            className="text-lg leading-loose text-stone-900 dark:text-stone-100"
                            style={{ fontFamily: '"Amiri Quran", "Scheherazade New", serif' }}
                          >
                            {item.text}
                          </p>
                        </div>
                      ))
                    ) : (
                      <div className="p-3 text-xs text-stone-500">جاري تحميل نصوص الروايات...</div>
                    )}
                  </div>
                </div>

                {studyData.qiraatBooks.alNashr && (
                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                      النشر في القراءات العشر (الإمام ابن الجزري)
                    </div>
                    <p className="text-xs leading-relaxed text-stone-800 dark:text-slate-200 whitespace-pre-line">
                      {studyData.qiraatBooks.alNashr}
                    </p>
                  </div>
                )}

                {studyData.qiraatBooks.mawsooat && (
                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-xs font-bold text-stone-700 dark:text-slate-300">
                      الموسوعة القرآنية في القراءات العشر
                    </div>
                    <p className="text-xs leading-relaxed text-stone-800 dark:text-slate-200 whitespace-pre-line">
                      {studyData.qiraatBooks.mawsooat}
                    </p>
                  </div>
                )}

                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-stone-700 dark:text-slate-300">أئمة القراءات العشر المتواترة</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {TEN_QIRAAT_IMAMS.map((q) => (
                      <div key={q.id} className="p-2 rounded-lg bg-stone-50 dark:bg-slate-900 border border-stone-200/70 dark:border-slate-800">
                        <div className="font-bold text-stone-900 dark:text-white">{q.id}. {q.imam}</div>
                        <div className="text-stone-500 dark:text-slate-400">{q.rawiyan} · {q.city}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: MORPHOLOGY, I'RAB & GHARIB */}
            {studyTab === 'irab' && !loadingStudy && studyData && (
              <div className="space-y-4">
                {studyData.words.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      التفكيك اللفظي لكلمات الآية ({studyData.reference})
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {studyData.words.map((w) => (
                        <div
                          key={w.position}
                          className="p-2.5 rounded-lg border border-stone-200 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/50 space-y-0.5"
                        >
                          <div
                            className="text-lg text-stone-900 dark:text-white"
                            style={{ fontFamily: `"${fontId}", "Amiri Quran", serif` }}
                          >
                            {w.uthmani}
                          </div>
                          {w.translation && (
                            <div className="text-[11px] text-emerald-700 dark:text-emerald-400">{w.translation}</div>
                          )}
                          {w.transliteration && (
                            <div className="text-[10px] font-mono text-stone-400">{w.transliteration}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-xs font-bold text-stone-800 dark:text-slate-200">إعراب القرآن الكريم</div>
                  <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300 whitespace-pre-line">
                    {studyData.irabText || 'لا يتوفر إعراب مفصل لهذه الآية في المصدر المحدد.'}
                  </p>
                </div>

                {selectedAyahTajweedRules.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-2 tajweed-enabled">
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      تفصيل أحكام التجويد في الآية ({selectedAyahTajweedRules.length} حكماً)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                      {selectedAyahTajweedRules.map((tk, i) => (
                        <div
                          key={i}
                          className="px-2.5 py-1.5 rounded-lg bg-stone-50 dark:bg-slate-900/60 border border-stone-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                        >
                          <span className="text-[11px] text-stone-600 dark:text-slate-300">{tk.labelAr}</span>
                          <span
                            className={`text-lg font-bold ${tk.ruleClass || ''}`}
                            style={{ fontFamily: `"${fontId}", "Amiri Quran", serif` }}
                          >
                            {tk.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-xs font-bold text-amber-800 dark:text-amber-300">غريب القرآن (السراج في بيان غريب القرآن)</div>
                  <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300 whitespace-pre-line">
                    {studyData.gharibText || 'كل مفردات الآية واضحة الدلالة أو غير مدرجة في مختصر الغريب.'}
                  </p>
                </div>
              </div>
            )}

            {/* TAB 4: PRAYER TIMES, QIBLA & HIJRI CALENDAR */}
            {studyTab === 'prayer' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={PRESET_CITIES.some((c) => c.city === prayerCity) ? prayerCity : 'custom'}
                      onChange={(e) => {
                        const chosen = PRESET_CITIES.find((c) => c.city === e.target.value);
                        if (chosen) {
                          setPrayerCoords(null);
                          setPrayerCity(chosen.city);
                          setPrayerCountry(chosen.country);
                          localStorage.setItem('midad_prayer_city', chosen.city);
                          localStorage.setItem('midad_prayer_country', chosen.country);
                        }
                      }}
                      className="flex-1 h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] font-semibold outline-none"
                    >
                      {PRESET_CITIES.map((c) => (
                        <option key={c.city} value={c.city}>
                          {c.label}
                        </option>
                      ))}
                      {!PRESET_CITIES.some((c) => c.city === prayerCity) && <option value="custom">{prayerCity}</option>}
                    </select>

                    <button
                      type="button"
                      onClick={handleUseBrowserGps}
                      className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-500 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      title="GPS"
                    >
                      <MapPin className="w-3 h-3 text-emerald-600" />
                      <span>موقعي</span>
                    </button>
                  </div>

                  {/* Custom City / Country Form */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={customCityInput}
                      onChange={(e) => setCustomCityInput(e.target.value)}
                      placeholder="مدينة (Dubai)..."
                      className="flex-1 h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] outline-none"
                    />
                    <input
                      type="text"
                      value={customCountryInput}
                      onChange={(e) => setCustomCountryInput(e.target.value)}
                      placeholder="الدولة"
                      className="w-16 h-7 px-1.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] outline-none text-center"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!customCityInput.trim()) return;
                        setPrayerCoords(null);
                        setPrayerCity(customCityInput.trim());
                        if (customCountryInput.trim()) setPrayerCountry(customCountryInput.trim());
                      }}
                      className="h-7 px-2.5 rounded-md bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      تطبيق
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={prayerMethod}
                      onChange={(e) => setPrayerMethod(Number(e.target.value))}
                      className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] outline-none"
                      title="طريقة الحساب"
                    >
                      <option value={4}>أم القرى — مكة</option>
                      <option value={3}>رابطة العالم</option>
                      <option value={5}>المصرية للمساحة</option>
                      <option value={2}>ISNA</option>
                      <option value={1}>كراتشي</option>
                      <option value={13}>تركيا</option>
                      <option value={8}>دول الخليج</option>
                    </select>
                    <select
                      value={prayerSchool}
                      onChange={(e) => setPrayerSchool(Number(e.target.value))}
                      className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-[11px] outline-none"
                      title="مذهب العصر"
                    >
                      <option value={0}>العصر: الجمهور</option>
                      <option value={1}>العصر: الحنفي</option>
                    </select>
                  </div>
                </div>

                {loadingPrayer ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-stone-500">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                    <span>جاري الحساب...</span>
                  </div>
                ) : (
                  prayerData?.daily && (
                    <>
                      {/* Next Prayer Countdown Banner */}
                      {nextPrayerInfo && (
                        <div className="p-3 rounded-xl border border-emerald-600/30 bg-emerald-600/10 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">
                              القادمة: <strong>{nextPrayerInfo.label}</strong> ({nextPrayerInfo.time})
                            </div>
                            <div className="text-[11px] text-stone-600 dark:text-slate-400 mt-0.5">
                              {prayerData.daily.date.hijri.weekday.ar} {prayerData.daily.date.hijri.day}{' '}
                              {prayerData.daily.date.hijri.month.ar} {prayerData.daily.date.hijri.year} هـ
                            </div>
                          </div>
                          <div className="text-lg font-mono font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {nextPrayerInfo.remaining}
                          </div>
                        </div>
                      )}

                      {/* 6 Daily Timings */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {PRAYER_NAMES_AR.map((p) => (
                          <div
                            key={p.key}
                            className={`p-3 rounded-xl border transition-colors ${
                              nextPrayerInfo?.label === p.label
                                ? 'border-emerald-500/60 bg-emerald-500/8'
                                : 'border-stone-200 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/50'
                            }`}
                          >
                            <div className="text-[11px] text-stone-500 dark:text-slate-400">{p.label}</div>
                            <div className="text-base font-mono font-bold text-stone-900 dark:text-white tabular-nums mt-0.5">
                              {cleanTimeStr(prayerData.daily?.timings?.[p.key])}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Qibla Compass & Next Hijri Holiday */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="p-3 rounded-xl border border-stone-200 dark:border-slate-800 flex items-center gap-3">
                          <div className="relative w-12 h-12 rounded-full border border-stone-300 dark:border-slate-700 flex items-center justify-center shrink-0">
                            <Compass
                              className="w-6 h-6 text-emerald-600 dark:text-emerald-400 transition-transform"
                              style={{ transform: `rotate(${prayerData.qibla?.direction || 0}deg)` }}
                            />
                          </div>
                          <div>
                            <div className="text-[11px] text-stone-500 dark:text-slate-400">اتجاه القبلة</div>
                            <div className="text-sm font-mono font-bold tabular-nums">
                              {prayerData.qibla ? `${prayerData.qibla.direction.toFixed(1)}°` : '--'}
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded-xl border border-stone-200 dark:border-slate-800">
                          <div className="text-[11px] text-stone-500 dark:text-slate-400">المناسبة الهجرية القادمة</div>
                          <div className="text-xs font-bold text-amber-700 dark:text-amber-300 mt-0.5 truncate">
                            {prayerData.nextHoliday?.hijri?.holidays?.join(' · ') || '—'}
                          </div>
                          <div className="text-[10px] font-mono text-stone-400 mt-0.5">
                            {prayerData.nextHoliday?.hijri?.date || ''}
                          </div>
                        </div>
                      </div>

                      {/* Toggle Monthly Prayer Calendar */}
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setShowMonthlyCalendar((v) => !v)}
                          className="w-full h-8 rounded-lg border border-stone-200 dark:border-slate-700 text-xs font-semibold hover:border-emerald-500 cursor-pointer"
                        >
                          {showMonthlyCalendar ? 'إخفاء تقويم الشهر الكامل' : 'عرض تقويم مواقيت الشهر الكامل'}
                        </button>

                        {showMonthlyCalendar && prayerData.calendar.length > 0 && (
                          <div className="max-h-60 overflow-auto rounded-xl border border-stone-200 dark:border-slate-800 text-[11px]">
                            <table className="w-full text-right font-mono tabular-nums">
                              <thead className="bg-stone-100 dark:bg-slate-900 sticky top-0 font-sans">
                                <tr>
                                  <th className="p-1.5">اليوم</th>
                                  <th className="p-1.5">فجر</th>
                                  <th className="p-1.5">ظهر</th>
                                  <th className="p-1.5">عصر</th>
                                  <th className="p-1.5">مغرب</th>
                                  <th className="p-1.5">عشاء</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-200/70 dark:divide-slate-800">
                                {prayerData.calendar.map((d, i) => (
                                  <tr key={i} className="hover:bg-stone-50 dark:hover:bg-slate-900/40">
                                    <td className="p-1.5 font-sans">
                                      {d.date.hijri.day} {d.date.hijri.month.ar}
                                    </td>
                                    <td className="p-1.5">{cleanTimeStr(d.timings.Fajr)}</td>
                                    <td className="p-1.5">{cleanTimeStr(d.timings.Dhuhr)}</td>
                                    <td className="p-1.5">{cleanTimeStr(d.timings.Asr)}</td>
                                    <td className="p-1.5">{cleanTimeStr(d.timings.Maghrib)}</td>
                                    <td className="p-1.5">{cleanTimeStr(d.timings.Isha)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  )
                )}
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {/* Modal: 230+ MP3Quran Reciters, Live Haramain TV & Quran Radios */}
      {recitersModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0D131F] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-3.5 py-2.5 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="font-bold text-xs sm:text-sm">القراء والإذاعات</div>
              <button
                type="button"
                onClick={() => setRecitersModalOpen(false)}
                className="w-6.5 h-6.5 inline-flex items-center justify-center rounded-md hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3.5 overflow-y-auto space-y-3.5 flex-1">
              {mp3LiveTv.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    البث المباشر للحرمين (مشغّل داخلي m3u8)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mp3LiveTv.map((tv) => (
                      <button
                        key={tv.id}
                        type="button"
                        onClick={() => {
                          setRecitersModalOpen(false);
                          setLivePlayerChannelId(
                            tv.channelKey || (tv.name.includes('السنة') ? 'sunnah_madinah' : 'quran_makkah'),
                          );
                          setLivePlayerOpen(true);
                        }}
                        className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 hover:border-amber-500 text-xs text-right flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-bold">{tv.name}</span>
                        <Tv className="w-4 h-4 text-amber-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Quran Radios */}
              {mp3Radios.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    الإذاعات ({mp3Radios.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pl-1">
                    {mp3Radios.slice(0, 24).map((rad) => (
                      <button
                        key={rad.id}
                        type="button"
                        onClick={() => {
                          handlePlayRadio(rad);
                          setRecitersModalOpen(false);
                        }}
                        className="p-2 rounded-lg border border-stone-200 dark:border-slate-800 hover:border-emerald-500 text-right text-xs flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate font-medium">{rad.name}</span>
                        <Radio className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Full Surah Reciters */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">تلاوة سورة {activeSurahForAudio}</span>
                  <input
                    type="text"
                    value={reciterSearch}
                    onChange={(e) => setReciterSearch(e.target.value)}
                    placeholder="ابحث باسم القارئ..."
                    className="h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none w-48"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-stone-200 dark:divide-slate-800 rounded-xl border border-stone-200 dark:border-slate-800">
                  {filteredMp3Reciters.slice(0, 50).map((r) => (
                    <div key={r.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-stone-900 dark:text-white">{r.name}</span>
                      <div className="flex flex-wrap gap-1">
                        {r.moshaf.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              handlePlayFullSurahReciter(r.name, m.name, m.server, activeSurahForAudio);
                              setRecitersModalOpen(false);
                            }}
                            className="px-2 h-6.5 rounded-md border border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer text-[11px]"
                          >
                            {m.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <HaramainLivePlayerModal
        isOpen={livePlayerOpen}
        onClose={() => setLivePlayerOpen(false)}
        initialChannelId={livePlayerChannelId}
      />

      <IslamicContextAssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        workspaceType="quran-assistant"
        contextTitle={quranAssistantContext.title}
        contextSummary={quranAssistantContext.summary}
        systemPromptContext={quranAssistantContext.fullContext}
        suggestedPrompts={quranAssistantContext.prompts}
        settingsVersion={settingsVersion}
      />
    </div>
  );
}
