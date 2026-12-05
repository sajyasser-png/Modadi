import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  HeartHandshake,
  Library,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Sparkles,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  HADITH_BOOKS_CATALOG,
  IslamicApiClient,
  SUNNAH_TASBIH_PRESETS,
  type AdhkarSection,
  type AsmaName,
  type HisnChapter,
  type IslamHouseCategory,
  type IslamHouseItem,
} from '../services/islamicWorkspaceService';
import { HaramainLivePlayerModal } from './HaramainLivePlayerModal';
import { IslamicContextAssistantDrawer } from './IslamicContextAssistantDrawer';

type HubSection = 'tasbih' | 'library' | 'hadith' | 'azkar' | 'asma_faraid';

interface CustomDhikr {
  id: string;
  text: string;
  virtue: string;
  defaultTarget: number;
}

function playSoftBeadClick() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.045);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.055);
    setTimeout(() => ctx.close().catch(() => {}), 120);
  } catch {
    // ignore audio block
  }
}

export function IslamicEncyclopediaWorshipView({ settingsVersion = 0 }: { settingsVersion?: number }) {
  const [section, setSection] = useState<HubSection>('tasbih');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [livePlayerOpen, setLivePlayerOpen] = useState(false);

  // --- SECTION A: TASBIH & DHIKR STATE ---
  const [customDhikrs, setCustomDhikrs] = useState<CustomDhikr[]>(() => {
    try {
      const raw = localStorage.getItem('midad_custom_dhikrs');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const allDhikrs = useMemo(() => [...SUNNAH_TASBIH_PRESETS, ...customDhikrs], [customDhikrs]);
  const [selectedDhikrId, setSelectedDhikrId] = useState<string>('subhanallah');
  const [tasbihCounts, setTasbihCounts] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('midad_tasbih_counts');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [lifetimeTotal, setLifetimeTotal] = useState<number>(() => Number(localStorage.getItem('midad_tasbih_lifetime') || 0));
  const [todayTotal, setTodayTotal] = useState<number>(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const savedDate = localStorage.getItem('midad_tasbih_date');
    return savedDate === todayKey ? Number(localStorage.getItem('midad_tasbih_today') || 0) : 0;
  });
  const [target, setTarget] = useState<number>(33);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [newDhikrText, setNewDhikrText] = useState('');
  const [newDhikrTarget, setNewDhikrTarget] = useState(33);
  const [afterPrayerMode, setAfterPrayerMode] = useState(false);
  const [afterPrayerStep, setAfterPrayerStep] = useState(0);
  const [afterPrayerStepCount, setAfterPrayerStepCount] = useState(0);
  const [afterPrayerDone, setAfterPrayerDone] = useState(false);

  // --- SECTION B: ISLAMHOUSE LIBRARY & FIQH ---
  const [libType, setLibType] = useState<string>('books');
  const [libCategories, setLibCategories] = useState<IslamHouseCategory[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number>(0);
  const [subCategories, setSubCategories] = useState<any[]>([]);
  const [libSearch, setLibSearch] = useState('');
  const [libPage, setLibPage] = useState(1);
  const [libPagesTotal, setLibPagesTotal] = useState(1);
  const [libTotalItems, setLibTotalItems] = useState(0);
  const [libItems, setLibItems] = useState<IslamHouseItem[]>([]);
  const [loadingLib, setLoadingLib] = useState(false);
  const [activeLibItem, setActiveLibItem] = useState<IslamHouseItem | null>(null);
  const [loadingItemDetail, setLoadingItemDetail] = useState(false);
  const [savedLibraryItems, setSavedLibraryItems] = useState<IslamHouseItem[]>(() => {
    try {
      const raw = localStorage.getItem('midad_saved_library');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [showSavedLibraryOnly, setShowSavedLibraryOnly] = useState(false);

  // --- SECTION C: HADITH COLLECTIONS & HADEETHENC ---
  const [hadithMode, setHadithMode] = useState<'collections' | 'hadeethenc'>('collections');
  const [hadithBook, setHadithBook] = useState('nawawi');
  const [hadithSectionNum, setHadithSectionNum] = useState(1);
  const [hadithSearchQuery, setHadithSearchQuery] = useState('');
  const [hadithList, setHadithList] = useState<any[]>([]);
  const [hadithMeta, setHadithMeta] = useState<any>(null);
  const [loadingHadith, setLoadingHadith] = useState(false);
  const [encCats, setEncCats] = useState<any[]>([]);
  const [encCatId, setEncCatId] = useState<number>(1);
  const [encList, setEncList] = useState<any[]>([]);
  const [encDetail, setEncDetail] = useState<any | null>(null);

  // --- SECTION D: HISN AL-MUSLIM, AUDIO ADHKAR & RABBANA DUAS ---
  const [azkarTab, setAzkarTab] = useState<'adhkar' | 'hisn' | 'rabbana'>('adhkar');
  const [azkarQuery, setAzkarQuery] = useState('');
  const [hisnList, setHisnList] = useState<HisnChapter[]>([]);
  const [adhkarList, setAdhkarList] = useState<AdhkarSection[]>([]);
  const [rabbanaList, setRabbanaList] = useState<Array<{ surah: number; surahName: string; ayah: number; text: string }>>([]);
  const [loadingAzkar, setLoadingAzkar] = useState(false);
  const [dhikrStepCounts, setDhikrStepCounts] = useState<Record<string, number>>({});
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);
  const azkarAudioRef = useRef<HTMLAudioElement | null>(null);

  // --- SECTION E: ASMA AL-HUSNA + ZAKAT + INHERITANCE + HIJRI CONVERTER ---
  const [toolSubTab, setToolSubTab] = useState<'asma' | 'zakat' | 'inheritance' | 'hijri_convert'>('asma');
  const [asmaList, setAsmaList] = useState<AsmaName[]>([]);
  const [asmaFilter, setAsmaFilter] = useState('');
  const [convertMode, setConvertMode] = useState<'gToH' | 'hToG'>('gToH');
  const [convertDateInput, setConvertDateInput] = useState<string>(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  });
  const [convertLoading, setConvertLoading] = useState(false);
  const [convertResult, setConvertResult] = useState<any | null>(null);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [zakatForm, setZakatForm] = useState({
    cashAmount: 50000,
    goldGrams: 0,
    silverGrams: 0,
    tradeInventory: 0,
    investmentsValue: 0,
    debtsOwed: 0,
    goldPricePerGram: 320,
    silverPricePerGram: 4,
    nisabStandard: 'gold',
  });
  const [zakatResult, setZakatResult] = useState<any | null>(null);
  const [inheritForm, setInheritForm] = useState({
    estateAmount: 120000,
    spouse: 'wife',
    sons: 1,
    daughters: 2,
    fatherAlive: true,
    motherAlive: true,
    fullBrothers: 0,
    fullSisters: 0,
  });
  const [inheritResult, setInheritResult] = useState<any | null>(null);

  // Sync Tasbih to localStorage
  useEffect(() => {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      localStorage.setItem('midad_tasbih_counts', JSON.stringify(tasbihCounts));
      localStorage.setItem('midad_tasbih_lifetime', String(lifetimeTotal));
      localStorage.setItem('midad_tasbih_date', todayKey);
      localStorage.setItem('midad_tasbih_today', String(todayTotal));
      localStorage.setItem('midad_custom_dhikrs', JSON.stringify(customDhikrs));
    } catch {
      // ignore
    }
  }, [tasbihCounts, lifetimeTotal, todayTotal, customDhikrs]);

  useEffect(() => {
    try {
      localStorage.setItem('midad_saved_library', JSON.stringify(savedLibraryItems));
    } catch {
      // ignore
    }
  }, [savedLibraryItems]);

  const AFTER_PRAYER_SEQUENCE = useMemo(
    () => [
      { id: 'subhanallah', label: 'سبحان الله', target: 33 },
      { id: 'alhamdulillah', label: 'الحمد لله', target: 33 },
      { id: 'allahuakbar', label: 'الله أكبر', target: 33 },
      { id: 'tahlil', label: 'تمام المائة (التهليل)', target: 1 },
    ],
    [],
  );

  const activeDhikr = allDhikrs.find((d) => d.id === selectedDhikrId) || allDhikrs[0];
  const currentCount = afterPrayerMode ? afterPrayerStepCount : tasbihCounts[activeDhikr.id] || 0;

  const startAfterPrayerSequence = () => {
    setAfterPrayerMode(true);
    setAfterPrayerStep(0);
    setAfterPrayerStepCount(0);
    setAfterPrayerDone(false);
    setSelectedDhikrId('subhanallah');
    setTarget(33);
  };

  const stopAfterPrayerSequence = () => {
    setAfterPrayerMode(false);
    setAfterPrayerDone(false);
  };

  const handleTapTasbih = useCallback(() => {
    if (soundEnabled) playSoftBeadClick();
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(15);
    }

    if (afterPrayerMode) {
      if (afterPrayerDone) {
        setAfterPrayerStep(0);
        setAfterPrayerStepCount(1);
        setAfterPrayerDone(false);
        setSelectedDhikrId('subhanallah');
        setTarget(33);
      } else {
        const stepObj = AFTER_PRAYER_SEQUENCE[afterPrayerStep] || AFTER_PRAYER_SEQUENCE[0];
        const nextVal = afterPrayerStepCount + 1;
        setTasbihCounts((prev) => ({
          ...prev,
          [stepObj.id]: (prev[stepObj.id] || 0) + 1,
        }));
        if (nextVal >= stepObj.target) {
          if (afterPrayerStep < AFTER_PRAYER_SEQUENCE.length - 1) {
            const nextStep = afterPrayerStep + 1;
            setAfterPrayerStep(nextStep);
            setAfterPrayerStepCount(0);
            setSelectedDhikrId(AFTER_PRAYER_SEQUENCE[nextStep].id);
            setTarget(AFTER_PRAYER_SEQUENCE[nextStep].target);
          } else {
            setAfterPrayerStepCount(nextVal);
            setAfterPrayerDone(true);
          }
        } else {
          setAfterPrayerStepCount(nextVal);
        }
      }
      setTodayTotal((t) => t + 1);
      setLifetimeTotal((l) => l + 1);
      return;
    }

    setTasbihCounts((prev) => ({
      ...prev,
      [activeDhikr.id]: (prev[activeDhikr.id] || 0) + 1,
    }));
    setTodayTotal((t) => t + 1);
    setLifetimeTotal((l) => l + 1);
  }, [soundEnabled, afterPrayerMode, afterPrayerDone, afterPrayerStep, afterPrayerStepCount, AFTER_PRAYER_SEQUENCE, activeDhikr.id]);

  // Keyboard Spacebar shortcut for Tasbih
  useEffect(() => {
    if (section !== 'tasbih') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const activeTag = (document.activeElement?.tagName || '').toUpperCase();
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(activeTag)) return;
      e.preventDefault();
      handleTapTasbih();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [section, handleTapTasbih]);

  const handleResetCurrentDhikr = () => {
    if (afterPrayerMode) {
      setAfterPrayerStep(0);
      setAfterPrayerStepCount(0);
      setAfterPrayerDone(false);
      setSelectedDhikrId('subhanallah');
      setTarget(33);
      return;
    }
    setTasbihCounts((prev) => ({ ...prev, [activeDhikr.id]: 0 }));
  };

  const handleAddCustomDhikr = () => {
    const clean = newDhikrText.trim();
    if (!clean) return;
    const id = `custom_${Date.now()}`;
    setCustomDhikrs((prev) => [
      ...prev,
      { id, text: clean, virtue: 'ذكر مخصص', defaultTarget: Math.max(1, newDhikrTarget) },
    ]);
    setAfterPrayerMode(false);
    setSelectedDhikrId(id);
    setTarget(Math.max(1, newDhikrTarget));
    setNewDhikrText('');
  };

  const toggleSaveLibraryItem = (item: IslamHouseItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSavedLibraryItems((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      return exists ? prev.filter((x) => x.id !== item.id) : [item, ...prev];
    });
  };

  // Load IslamHouse Categories & Items when entering Library section
  useEffect(() => {
    if (section !== 'library') return;
    if (libCategories.length === 0) {
      IslamicApiClient.fetchLibraryCategories()
        .then((res) => setLibCategories(res.categories || []))
        .catch(() => {});
    }
  }, [section, libCategories.length]);

  useEffect(() => {
    if (section !== 'library') return;
    let active = true;
    setLoadingLib(true);
    IslamicApiClient.fetchLibraryList({
      type: libType,
      categoryId: selectedCategoryId || undefined,
      page: libPage,
      q: libSearch.trim() || undefined,
    })
      .then((res) => {
        if (!active) return;
        setLibItems(res.items || []);
        setLibPagesTotal(res.pagesNumber || 1);
        setLibTotalItems(res.totalItems || 0);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingLib(false);
      });
    return () => {
      active = false;
    };
  }, [section, libType, selectedCategoryId, libPage, libSearch]);

  const handleSelectLibCategory = async (sourceId: number) => {
    setSelectedCategoryId(sourceId);
    setLibPage(1);
    if (sourceId > 0) {
      IslamicApiClient.fetchLibrarySubcategories(sourceId)
        .then((res) => setSubCategories(res.subcategories || []))
        .catch(() => setSubCategories([]));
    } else {
      setSubCategories([]);
    }
  };

  const handleOpenLibItem = async (item: IslamHouseItem) => {
    setActiveLibItem(item);
    setLoadingItemDetail(true);
    try {
      const detail = await IslamicApiClient.fetchLibraryItem(item.id);
      if (detail.item) setActiveLibItem(detail.item);
    } catch {
      // keep summary item
    } finally {
      setLoadingItemDetail(false);
    }
  };

  // Load Hadith Collections or HadeethEnc
  useEffect(() => {
    if (section !== 'hadith') return;
    if (hadithMode === 'collections' && !hadithSearchQuery.trim()) {
      let active = true;
      setLoadingHadith(true);
      IslamicApiClient.fetchHadithCollection(hadithBook, hadithSectionNum)
        .then((res) => {
          if (!active) return;
          setHadithList(res.hadiths || []);
          setHadithMeta(res.metadata || null);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingHadith(false);
        });
      return () => {
        active = false;
      };
    } else if (hadithMode === 'hadeethenc') {
      if (encCats.length === 0) {
        IslamicApiClient.fetchHadeethEncCats()
          .then((res) => setEncCats(res.categories || []))
          .catch(() => {});
      }
      setLoadingHadith(true);
      IslamicApiClient.fetchHadeethEncList(encCatId, 1)
        .then((res) => setEncList(res.data || []))
        .catch(() => {})
        .finally(() => setLoadingHadith(false));
    }
  }, [section, hadithMode, hadithBook, hadithSectionNum, encCatId]);

  const handleSearchHadith = async () => {
    if (!hadithSearchQuery.trim()) return;
    setHadithMode('collections');
    setLoadingHadith(true);
    try {
      const res = await IslamicApiClient.searchHadith(hadithSearchQuery.trim(), `${hadithBook},bukhari,muslim,nawawi`);
      setHadithList(res.matches || []);
      setHadithMeta({ name: `نتائج البحث: ${hadithSearchQuery}` });
    } finally {
      setLoadingHadith(false);
    }
  };

  // Load Azkar & Hisn al-Muslim
  useEffect(() => {
    if (section !== 'azkar') return;
    if (hisnList.length > 0 && adhkarList.length > 0 && !azkarQuery.trim()) return;
    let active = true;
    setLoadingAzkar(true);
    IslamicApiClient.fetchAzkar('all', azkarQuery.trim())
      .then((res) => {
        if (!active) return;
        setHisnList(res.hisn || []);
        setAdhkarList(res.adhkar || []);
        setRabbanaList(res.rabbana || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingAzkar(false);
      });
    return () => {
      active = false;
    };
  }, [section, azkarQuery]);

  // Load Asma Al-Husna
  useEffect(() => {
    if (section === 'asma_faraid' && asmaList.length === 0) {
      IslamicApiClient.fetchAsma()
        .then((res) => setAsmaList(res.names || []))
        .catch(() => {});
    }
  }, [section, asmaList.length]);

  const handlePlayAzkarAudio = (url?: string) => {
    if (!url) return;
    if (playingAudioUrl === url) {
      azkarAudioRef.current?.pause();
      setPlayingAudioUrl(null);
      return;
    }
    setPlayingAudioUrl(url);
    if (azkarAudioRef.current) {
      azkarAudioRef.current.src = url;
      azkarAudioRef.current.play().catch(() => setPlayingAudioUrl(null));
    }
  };

  const progressRatio = target > 0 ? Math.min(1, (currentCount % target || (currentCount > 0 && currentCount % target === 0 ? target : 0)) / target) : 0;
  const ringCircumference = 2 * Math.PI * 76;
  const ringOffset = ringCircumference * (1 - progressRatio);
  const completedCycles = target > 0 ? Math.floor(currentCount / target) : 0;

  const priorityCategories = useMemo(() => {
    const keywords = ['فقه', 'عقيد', 'سير', 'حديث', 'قرآن', 'أخلاق', 'رقائق', 'عباد', 'معامل', 'فتاو', 'أصول'];
    const matched = libCategories.filter((c) => keywords.some((k) => c.title.includes(k)));
    return matched.length > 0 ? matched : libCategories.slice(0, 30);
  }, [libCategories]);

  const filteredAsma = useMemo(() => {
    if (!asmaFilter.trim()) return asmaList;
    const q = asmaFilter.trim().toLowerCase();
    return asmaList.filter(
      (n) =>
        n.name.includes(asmaFilter.trim()) ||
        n.transliteration.toLowerCase().includes(q) ||
        String(n.en?.meaning || '').toLowerCase().includes(q),
    );
  }, [asmaList, asmaFilter]);

  const sunnahAssistantContext = useMemo(() => {
    if (section === 'tasbih') {
      const title = `السبحة والذكر · ${activeDhikr.text.slice(0, 32)}`;
      const summary = `الذكر النشط: «${activeDhikr.text}» — العداد: ${currentCount}/${target} (اليوم: ${todayTotal})`;
      const fullContext = [
        'القسم النشط: السبحة والذكر',
        `الذكر المختار: ${activeDhikr.text}`,
        `الفضل الوارد: ${activeDhikr.virtue}`,
        `العداد الحالي للذكر: ${currentCount} من هدف ${target} (مجموع اليوم: ${todayTotal}، الإجمالي العام: ${lifetimeTotal})`,
        afterPrayerMode
          ? `وضع تسبيح دبر الصلاة مفعّل (الخطوة ${afterPrayerStep + 1}/4، عداد الخطوة: ${afterPrayerStepCount})`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        title,
        summary,
        fullContext,
        prompts: [
          `ما فضل وصحّة الذكر المعروض أمامي: «${activeDhikr.text}»؟`,
          'رتّب لي أذكار دبر الصلوات الخمس كاملة من السنة الصحيحة',
          'اقترح لي ورد ذكر يومي متوازن مع شروحه النبوية',
        ],
      };
    }

    if (section === 'library') {
      const catLabel = libCategories.find((c) => c.source_id === selectedCategoryId)?.title || 'كل التصنيفات';
      const title = activeLibItem ? `المكتبة: ${activeLibItem.title}` : `المكتبة الفقهية · ${catLabel}`;
      const summary = activeLibItem
        ? `${activeLibItem.title} — ${activeLibItem.description?.slice(0, 120) || 'مرجع مفتوح'}`
        : `النوع: ${libType} | التصنيف: ${catLabel} | البحث: "${libSearch || '—'}" (${libItems.length} عنصر ظاهر)`;
      const visibleTitles = libItems
        .slice(0, 6)
        .map((it) => `- ${it.title}${it.prepared_by?.[0]?.title ? ` (${it.prepared_by[0].title})` : ''}`)
        .join('\n');
      const fullContext = [
        `القسم النشط: المكتبة الإسلامية والفقهية (${libType})`,
        `التصنيف: ${catLabel} | عبارة البحث: ${libSearch || 'لا يوجد'}`,
        activeLibItem
          ? `الكتاب/الفتوى المفتوحة:\nالعنوان: ${activeLibItem.title}\nالمؤلف: ${(activeLibItem.prepared_by || []).map((p) => p.title).join('، ') || 'غير محدد'}\nالوصف: ${activeLibItem.full_description || activeLibItem.description || ''}`
          : '',
        visibleTitles ? `عناوين ظاهرة أمام المستخدم:\n${visibleTitles}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        title,
        summary,
        fullContext,
        prompts: activeLibItem
          ? [
              `لخّص موضوع وأبرز محاور كتاب «${activeLibItem.title}»`,
              `ما الكتب والمراجع التكميلية الموصى بها بجانب «${activeLibItem.title}»؟`,
              'أجبني في مسألة فقهية متعلقة بهذا الباب مع الدليل',
            ]
          : [
              `رشّح لي أفضل الكتب الموثوقة في تصنيف ${catLabel}`,
              'لخّص الفروق بين المذاهب الأربعة في أبرز مسائل هذا الباب',
              'ابحث لي في IslamHouse عن شروح صوتية أو كتب ميسرة في العقيدة والفقه',
            ],
      };
    }

    if (section === 'hadith') {
      const bookLabel = HADITH_BOOKS_CATALOG.find((b) => b.id === hadithBook)?.label || hadithBook;
      const title =
        hadithMode === 'hadeethenc' && encDetail
          ? `HadeethEnc · ${encDetail.title || 'حديث مشروح'}`
          : `دواوين السنة · ${bookLabel}`;
      const topHadiths = (hadithList || [])
        .slice(0, 4)
        .map((h: any, idx: number) => `${idx + 1}. #${h.hadithnumber || ''}: ${String(h.text || h.arabic || '').slice(0, 200)}`)
        .join('\n');
      const summary =
        hadithMode === 'hadeethenc' && encDetail
          ? String(encDetail.hadeeth || encDetail.title || '').slice(0, 140)
          : `${bookLabel} (باب ${hadithSectionNum}) — بحث: "${hadithSearchQuery || '—'}"`;
      const fullContext = [
        `القسم النشط: دواوين السنة (${hadithMode === 'hadeethenc' ? 'موسوعة HadeethEnc' : bookLabel})`,
        `الباب/القسم: ${hadithSectionNum} | البحث: ${hadithSearchQuery || '—'}`,
        encDetail
          ? `الحديث المشروح المفتوح:\nالنص: ${encDetail.hadeeth}\nالدرجة: ${encDetail.grade || ''}\nالشرح: ${encDetail.explanation || ''}`
          : '',
        topHadiths ? `أول الأحاديث الظاهرة:\n${topHadiths}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        title,
        summary,
        fullContext,
        prompts: [
          'خرّج أول حديث ظاهر أمامي وبين درجته وشرح غريبه وفوائده',
          'اذكر شروح العلماء واختلاف الروايات لهذا الحديث في الصحيحين والسنن',
          'ما الدروس التربوية والفقهية المستنبطة من هذا الباب؟',
        ],
      };
    }

    if (section === 'azkar') {
      const tabLabel = azkarTab === 'hisn' ? 'حصن المسلم' : azkarTab === 'rabbana' ? 'أدعية ربنا' : 'موسوعة الأذكار';
      const title = `الأذكار والأدعية · ${tabLabel}`;
      const sampleItems =
        azkarTab === 'rabbana'
          ? rabbanaList.slice(0, 5).map((r) => `(${r.surahName} ${r.ayah}): ${r.text}`).join('\n')
          : azkarTab === 'hisn'
          ? hisnList.slice(0, 3).map((h) => `${h.title}: ${h.items?.[0]?.text || ''}`).join('\n')
          : adhkarList.slice(0, 3).map((a) => `${a.category}: ${a.items?.[0]?.text || ''}`).join('\n');
      return {
        title,
        summary: `${tabLabel} ${azkarQuery ? `· تصفية: "${azkarQuery}"` : ''}`,
        fullContext: `القسم النشط: ${tabLabel}\nالبحث: ${azkarQuery || '—'}\nعينة ظاهرة:\n${sampleItems}`,
        prompts: [
          'اشرح معاني وفوائد الأذكار الظاهرة أمامي حالياً',
          'تحقق من تخريج ودرجة صحة هذه الأذكار في السنة',
          'رتب لي أذكار الصباح والمساء بأصح الأسانيد',
        ],
      };
    }

    const toolLabel =
      toolSubTab === 'zakat'
        ? 'حاسبة الزكاة'
        : toolSubTab === 'inheritance'
        ? 'حاسبة المواريث (الفرائض)'
        : toolSubTab === 'hijri_convert'
        ? 'محول الهجري والميلادي'
        : 'أسماء الله الحسنى';
    return {
      title: `الأسماء والفرائض · ${toolLabel}`,
      summary: `${toolLabel} ${asmaFilter ? `· بحث: ${asmaFilter}` : ''}`,
      fullContext: [
        `القسم النشط: ${toolLabel}`,
        toolSubTab === 'zakat'
          ? `مدخلات الزكاة: نقد=${zakatForm.cashAmount}، ذهب=${zakatForm.goldGrams}غ، فضة=${zakatForm.silverGrams}غ، ديون=${zakatForm.debtsOwed}\nالنتيجة: ${zakatResult ? JSON.stringify(zakatResult) : 'لم يُحسب بعد'}`
          : '',
        toolSubTab === 'inheritance'
          ? `مدخلات التركة: المبلغ=${inheritForm.estateAmount}، الزوجية=${inheritForm.spouse}، الأبناء=${inheritForm.sons}، البنات=${inheritForm.daughters}\nالنتيجة: ${inheritResult ? JSON.stringify(inheritResult) : 'لم يُحسب بعد'}`
          : '',
        toolSubTab === 'hijri_convert'
          ? `التحويل (${convertMode}): التاريخ المدخل=${convertDateInput}\nالنتيجة: ${convertResult ? JSON.stringify(convertResult) : '—'}`
          : '',
        toolSubTab === 'asma'
          ? `الأسماء المعروضة (${filteredAsma.length}): ${filteredAsma.slice(0, 8).map((n) => `${n.number}.${n.name}`).join('، ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      prompts: [
        toolSubTab === 'zakat'
          ? 'راجع مدخلات الزكاة ونتيجتها أمامي وبين الضوابط الشرعية للنصاب'
          : toolSubTab === 'inheritance'
          ? 'اشرح تأصيل المسألة الفرضية وأنصبة الورثة الظاهرة أمامي بالتفصيل'
          : 'اشرح لي معاني الأسماء الحسنى الظاهرة وآثارها الإيمانية',
        'اذكر الأدلة من القرآن والسنة على هذه المسألة',
      ],
    };
  }, [
    section,
    activeDhikr,
    currentCount,
    target,
    todayTotal,
    lifetimeTotal,
    afterPrayerMode,
    afterPrayerStep,
    afterPrayerStepCount,
    libType,
    libCategories,
    selectedCategoryId,
    libSearch,
    libItems,
    activeLibItem,
    hadithMode,
    hadithBook,
    hadithSectionNum,
    hadithSearchQuery,
    hadithList,
    encDetail,
    azkarTab,
    azkarQuery,
    hisnList,
    adhkarList,
    rabbanaList,
    toolSubTab,
    asmaFilter,
    filteredAsma,
    zakatForm,
    zakatResult,
    inheritForm,
    inheritResult,
    convertMode,
    convertDateInput,
    convertResult,
  ]);

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-stone-50 dark:bg-[#070B12] text-stone-900 dark:text-stone-100 overflow-hidden">
      <audio ref={azkarAudioRef} onEnded={() => setPlayingAudioUrl(null)} className="hidden" />

      {/* Left Sub-Navigation Rail */}
      <aside className="md:w-48 border-b md:border-b-0 md:border-l border-stone-200 dark:border-slate-800/90 bg-white dark:bg-[#0B101A] p-2 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0">
        {(
          [
            { id: 'tasbih', label: 'السبحة والذكر', icon: Sparkles },
            { id: 'library', label: 'المكتبة الفقهية', icon: Library },
            { id: 'hadith', label: 'دواوين السنة', icon: ScrollText },
            { id: 'azkar', label: 'الأذكار والأدعية', icon: HeartHandshake },
            { id: 'asma_faraid', label: 'الأسماء والفرائض', icon: Calculator },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-right transition-all cursor-pointer shrink-0 ${
                active
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-100' : 'text-emerald-600 dark:text-emerald-400'}`} />
              <span className="text-xs font-semibold whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}

        <div className="md:mt-auto md:pt-2 md:border-t border-stone-200 dark:border-slate-800 flex md:flex-col gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setAssistantOpen(true)}
            className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer shrink-0 transition-colors"
            title="اسأل المساعد الذكي عما يظهر أمامك الآن"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">اسأل المساعد</span>
          </button>

          <button
            type="button"
            onClick={() => setLivePlayerOpen(true)}
            className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer shrink-0 transition-colors"
            title="مشاهدة قناة القرآن والسنة مباشر (m3u8)"
          >
            <Tv className="w-3.5 h-3.5 shrink-0" />
            <span className="whitespace-nowrap">الحرمين مباشر</span>
          </button>
        </div>
      </aside>

      {/* Main Section Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
        {/* ================= 1. TASBIH & DHIKR STUDIO ================= */}
        {section === 'tasbih' && (
          <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Precision Counter Instrument */}
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 flex flex-col items-center justify-between gap-3.5">
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-slate-400">
                <div className="flex items-center gap-2.5 tabular-nums">
                  <span>
                    اليوم: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{todayTotal}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    الإجمالي: <strong className="text-stone-900 dark:text-white font-mono">{lifetimeTotal}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => (afterPrayerMode ? stopAfterPrayerSequence() : startAfterPrayerSequence())}
                    className={`h-6.5 px-2 rounded-md border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      afterPrayerMode
                        ? 'bg-emerald-700 text-white border-emerald-600'
                        : 'border-stone-200 dark:border-slate-700 hover:border-emerald-500'
                    }`}
                    title="تسبيح دبر الصلاة المكتوبة"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{afterPrayerMode ? 'إيقاف (١٠٠)' : 'بعد الصلاة (١٠٠)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    className="h-6.5 px-2 rounded-md border border-stone-200 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer hover:border-emerald-500"
                    title="صوت النقر"
                  >
                    {soundEnabled ? <Volume2 className="w-3 h-3 text-emerald-600" /> : <VolumeX className="w-3 h-3" />}
                    <span>{soundEnabled ? 'صوت' : 'صامت'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCurrentDhikr}
                    className="h-6.5 px-2 rounded-md border border-stone-200 dark:border-slate-700 inline-flex items-center gap-1 cursor-pointer hover:border-rose-500 hover:text-rose-500"
                    title="تصفير العداد"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>تصفير</span>
                  </button>
                </div>
              </div>

              {afterPrayerMode && (
                <div className="w-full flex flex-wrap items-center justify-center gap-1 text-[11px]">
                  {AFTER_PRAYER_SEQUENCE.map((st, idx) => {
                    const completed = afterPrayerDone || idx < afterPrayerStep;
                    const activeStep = !afterPrayerDone && idx === afterPrayerStep;
                    return (
                      <div
                        key={st.id}
                        className={`px-2 py-0.5 rounded-md border font-semibold transition-colors ${
                          completed
                            ? 'bg-emerald-700 text-white border-emerald-600'
                            : activeStep
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-stone-200 dark:border-slate-800 text-stone-400'
                        }`}
                      >
                        {st.label} ({st.target})
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Active Dhikr Text */}
              <div className="text-center space-y-1 max-w-lg">
                <p
                  className="text-xl sm:text-2xl font-bold leading-relaxed text-stone-900 dark:text-amber-50"
                  style={{ fontFamily: '"Amiri", "Scheherazade New", serif' }}
                >
                  {activeDhikr.text}
                </p>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  {afterPrayerDone
                    ? 'تمت مائة تسبيح بعد الصلاة (اضغط للبدء من جديد)'
                    : activeDhikr.virtue}
                </p>
              </div>

              {/* Radial Interactive Ring Button */}
              <button
                type="button"
                onClick={handleTapTasbih}
                className="relative w-44 h-44 rounded-full flex items-center justify-center group cursor-pointer active:scale-[0.97] transition-transform select-none focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                aria-label="اضغط للتسبيح"
              >
                <svg className="w-44 h-44 -rotate-90" viewBox="0 0 180 180">
                  <circle
                    cx="90"
                    cy="90"
                    r="76"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    className="text-stone-200 dark:text-slate-800"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r="76"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={target > 0 ? ringOffset : 0}
                    className="text-emerald-600 dark:text-emerald-400 transition-all duration-200"
                  />
                </svg>
                <div className="absolute inset-3.5 rounded-full border border-stone-200/80 dark:border-slate-700/70 bg-stone-50/90 dark:bg-slate-900/90 flex flex-col items-center justify-center shadow-inner group-hover:border-emerald-500/50">
                  <span className="text-4xl font-mono font-bold text-stone-900 dark:text-white tabular-nums">
                    {currentCount}
                  </span>
                  <span className="text-[11px] text-stone-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                    {afterPrayerMode
                      ? afterPrayerDone
                        ? '١٠٠/١٠٠'
                        : `${afterPrayerStep + 1}/4 · ${target}`
                      : target > 0
                      ? `${target} · دورات ${completedCycles}`
                      : '∞'}
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                    اضغط أو Space
                  </span>
                </div>
              </button>

              {/* Target Selector */}
              <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
                <span className="text-stone-500 dark:text-slate-400 ml-1">الهدف:</span>
                {[33, 99, 100, 1000, 0].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setAfterPrayerMode(false);
                      setTarget(val);
                    }}
                    className={`px-2.5 h-6.5 rounded-md font-mono font-semibold border cursor-pointer transition-colors ${
                      target === val && !afterPrayerMode
                        ? 'bg-emerald-700 text-white border-emerald-600'
                        : 'border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-stone-700 dark:text-slate-300'
                    }`}
                  >
                    {val === 0 ? '∞' : val}
                  </button>
                ))}
              </div>
            </div>

            {/* Curated Dhikr Library & Custom Creator */}
            <div className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3.5 flex flex-col gap-3">
              <div className="text-xs font-bold text-stone-900 dark:text-white">أذكار التسبيح والاستغفار</div>

              <div className="space-y-1 max-h-[330px] overflow-y-auto pl-1">
                {allDhikrs.map((d) => {
                  const count = tasbihCounts[d.id] || 0;
                  const active = d.id === activeDhikr.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setAfterPrayerMode(false);
                        setSelectedDhikrId(d.id);
                        setTarget(d.defaultTarget);
                      }}
                      className={`w-full text-right p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                        active
                          ? 'border-emerald-500/70 bg-emerald-500/10'
                          : 'border-stone-200/80 dark:border-slate-800 hover:bg-stone-50 dark:hover:bg-slate-900/50'
                      }`}
                    >
                      <span className="text-xs font-semibold leading-snug text-stone-800 dark:text-slate-200">
                        {d.text}
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Add Custom Dhikr */}
              <div className="pt-2.5 border-t border-stone-200 dark:border-slate-800 space-y-1.5">
                <div className="text-[11px] font-semibold text-stone-600 dark:text-slate-400">إضافة ذكر:</div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newDhikrText}
                    onChange={(e) => setNewDhikrText(e.target.value)}
                    placeholder="أدخل الذكر..."
                    className="flex-1 h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    value={newDhikrTarget}
                    onChange={(e) => setNewDhikrTarget(Number(e.target.value) || 33)}
                    className="w-14 h-7 px-1.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs text-center font-mono outline-none"
                    title="الهدف"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomDhikr}
                    className="h-7 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= 2. ISLAMHOUSE BOOKS & FIQH ENCYCLOPEDIA ================= */}
        {section === 'library' && (
          <div className="max-w-6xl mx-auto space-y-3">
            <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold">المكتبة الفقهية (IslamHouse)</h2>
                <input
                  type="text"
                  value={libSearch}
                  onChange={(e) => {
                    setLibSearch(e.target.value);
                    setLibPage(1);
                  }}
                  placeholder="ابحث في العناوين والمؤلفين..."
                  className="h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none w-52"
                />
              </div>

              {/* Type Tabs + Saved Bookmarks */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'books', label: 'الكتب' },
                      { id: 'fatwa', label: 'الفتاوى' },
                      { id: 'articles', label: 'المقالات' },
                      { id: 'khotab', label: 'الخطب' },
                      { id: 'audios', label: 'الصوتيات' },
                      { id: 'videos', label: 'المرئيات' },
                      { id: 'showall', label: 'الكل' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setShowSavedLibraryOnly(false);
                        setLibType(t.id);
                        setLibPage(1);
                      }}
                      className={`px-2.5 h-6.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        libType === t.id && !showSavedLibraryOnly
                          ? 'bg-emerald-700 text-white'
                          : 'border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowSavedLibraryOnly((s) => !s)}
                  className={`px-2.5 h-6.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 border cursor-pointer transition-colors ${
                    showSavedLibraryOnly
                      ? 'bg-amber-600 text-white border-amber-500'
                      : 'border-stone-200 dark:border-slate-700 text-stone-700 dark:text-slate-300 hover:border-amber-500'
                  }`}
                >
                  <Bookmark className="w-3 h-3" />
                  <span>المحفوظات ({savedLibraryItems.length})</span>
                </button>
              </div>

              {/* Quick Topic Pills & Category Selector */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    { kw: '', label: 'الكل' },
                    { kw: 'فقه', label: 'الفقه' },
                    { kw: 'عقيد', label: 'العقيدة' },
                    { kw: 'سير', label: 'السيرة' },
                    { kw: 'حديث', label: 'الحديث' },
                    { kw: 'قرآن', label: 'التفسير' },
                  ].map((topic) => (
                    <button
                      key={topic.label}
                      type="button"
                      onClick={() => {
                        setShowSavedLibraryOnly(false);
                        if (!topic.kw) {
                          handleSelectLibCategory(0);
                          return;
                        }
                        const found = libCategories.find((c) => c.title.includes(topic.kw));
                        if (found) handleSelectLibCategory(found.source_id || found.id);
                      }}
                      className="px-2 h-6.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 hover:border-emerald-500 text-stone-700 dark:text-slate-300 font-medium cursor-pointer"
                    >
                      {topic.label}
                    </button>
                  ))}
                </div>

                <select
                  value={selectedCategoryId}
                  onChange={(e) => {
                    setShowSavedLibraryOnly(false);
                    handleSelectLibCategory(Number(e.target.value));
                  }}
                  className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-semibold outline-none max-w-xs"
                >
                  <option value={0}>كافة الأبواب</option>
                  {priorityCategories.map((c) => (
                    <option key={c.id} value={c.source_id || c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>

                {subCategories.length > 0 && (
                  <select
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (val) {
                        setShowSavedLibraryOnly(false);
                        handleSelectLibCategory(val);
                      }
                    }}
                    className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 outline-none max-w-xs"
                  >
                    <option value="">— التفرعات ({subCategories.length}) —</option>
                    {subCategories.map((sc: any) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.title}
                      </option>
                    ))}
                  </select>
                )}

                <span className="text-[11px] text-stone-500 dark:text-slate-400 font-mono mr-auto tabular-nums">
                  {showSavedLibraryOnly
                    ? `${savedLibraryItems.length} محفوظ`
                    : `${libTotalItems} · ص ${libPage}/${libPagesTotal}`}
                </span>
              </div>
            </div>

            {loadingLib && !showSavedLibraryOnly ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>جاري التحميل...</span>
              </div>
            ) : (
              <>
                {showSavedLibraryOnly && savedLibraryItems.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-stone-300 dark:border-slate-700 text-center text-xs text-stone-500">
                    لا توجد مواد محفوظة.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(showSavedLibraryOnly ? savedLibraryItems : libItems).map((it) => {
                      const isSaved = savedLibraryItems.some((s) => s.id === it.id);
                      return (
                        <div
                          key={it.id}
                          onClick={() => handleOpenLibItem(it)}
                          className="p-3 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] hover:border-emerald-500/60 transition-all cursor-pointer flex flex-col justify-between gap-2"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                              <span>{it.type}</span>
                              {it.prepared_by?.[0]?.title && (
                                <span className="text-stone-500 dark:text-slate-400 truncate max-w-[150px]">
                                  {it.prepared_by[0].title}
                                </span>
                              )}
                            </div>
                            <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white leading-snug line-clamp-2">
                              {it.title}
                            </h3>
                            {it.description && (
                              <p className="text-[11px] text-stone-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                                {it.description}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stone-100 dark:border-slate-800/80">
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                              <BookOpen className="w-3 h-3" />
                              <span>التفاصيل والتحميل</span>
                            </span>
                            <button
                              type="button"
                              onClick={(e) => toggleSaveLibraryItem(it, e)}
                              className={`h-6.5 px-2 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                isSaved
                                  ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : 'border-stone-200 dark:border-slate-700 text-stone-500 hover:border-amber-500'
                              }`}
                              title={isSaved ? 'إزالة من المحفوظات' : 'حفظ'}
                            >
                              <Bookmark className={`w-3 h-3 ${isSaved ? 'fill-current' : ''}`} />
                              <span>{isSaved ? 'محفوظ' : 'حفظ'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Pagination */}
                {!showSavedLibraryOnly && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={libPage <= 1}
                      onClick={() => setLibPage((p) => Math.max(1, p - 1))}
                      className="px-2.5 h-7 rounded-md border border-stone-200 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                      <span>السابق</span>
                    </button>
                    <span className="text-xs font-mono tabular-nums">
                      {libPage} / {libPagesTotal}
                    </span>
                    <button
                      type="button"
                      disabled={libPage >= libPagesTotal}
                      onClick={() => setLibPage((p) => p + 1)}
                      className="px-2.5 h-7 rounded-md border border-stone-200 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
                    >
                      <span>التالي</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ================= 3. HADITH CANONICAL COLLECTIONS & HADEETHENC ================= */}
        {section === 'hadith' && (
          <div className="max-w-6xl mx-auto space-y-3">
            <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-md border border-stone-200 dark:border-slate-800 bg-stone-100/70 dark:bg-slate-900 p-0.5">
                  <button
                    type="button"
                    onClick={() => setHadithMode('collections')}
                    className={`px-2.5 h-6.5 rounded text-[11px] font-semibold cursor-pointer ${
                      hadithMode === 'collections' ? 'bg-emerald-700 text-white' : 'text-stone-600 dark:text-slate-400'
                    }`}
                  >
                    دواوين السنة (11)
                  </button>
                  <button
                    type="button"
                    onClick={() => setHadithMode('hadeethenc')}
                    className={`px-2.5 h-6.5 rounded text-[11px] font-semibold cursor-pointer ${
                      hadithMode === 'hadeethenc' ? 'bg-emerald-700 text-white' : 'text-stone-600 dark:text-slate-400'
                    }`}
                  >
                    موسوعة الحديث (HadeethEnc)
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={hadithSearchQuery}
                    onChange={(e) => setHadithSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSearchHadith();
                    }}
                    placeholder="ابحث في الأحاديث..."
                    className="h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none w-48"
                  />
                  <button
                    type="button"
                    onClick={handleSearchHadith}
                    className="h-7 px-2.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    بحث
                  </button>
                </div>
              </div>

              {hadithMode === 'collections' ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <select
                    value={hadithBook}
                    onChange={(e) => {
                      setHadithBook(e.target.value);
                      setHadithSearchQuery('');
                      setHadithSectionNum(1);
                    }}
                    className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-semibold outline-none"
                  >
                    {HADITH_BOOKS_CATALOG.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label} — {b.author}
                      </option>
                    ))}
                  </select>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setHadithSearchQuery('');
                        setHadithSectionNum((s) => Math.max(1, s - 1));
                      }}
                      className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 cursor-pointer"
                    >
                      السابق
                    </button>
                    <span className="font-mono px-1.5 tabular-nums">باب {hadithSectionNum}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setHadithSearchQuery('');
                        setHadithSectionNum((s) => s + 1);
                      }}
                      className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 cursor-pointer"
                    >
                      التالي
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <select
                    value={encCatId}
                    onChange={(e) => {
                      setEncCatId(Number(e.target.value));
                      setEncDetail(null);
                    }}
                    className="h-7 px-2 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-semibold outline-none max-w-md"
                  >
                    {encCats.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.hadeeths_count})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {loadingHadith ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>جاري التحميل...</span>
              </div>
            ) : hadithMode === 'collections' ? (
              <div className="max-h-[68vh] overflow-y-auto pl-1 space-y-2.5">
                {hadithMeta?.name && (
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 px-1">{hadithMeta.name}</div>
                )}
                {hadithList.map((h: any, idx: number) => (
                  <div
                    key={`${h.hadithNumber || h.hadithnumber || idx}`}
                    className="p-3.5 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-slate-400 font-mono">
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {h.bookName || HADITH_BOOKS_CATALOG.find((b) => b.id === hadithBook)?.label} ·{' '}
                        {h.hadithNumber || h.hadithnumber || idx + 1}
                      </span>
                      {Array.isArray(h.grades) && h.grades[0]?.grade && (
                        <span className="text-amber-700 dark:text-amber-400 font-sans font-semibold">
                          {h.grades[0].grade}
                        </span>
                      )}
                    </div>
                    <p
                      className="text-base leading-[1.95] text-stone-900 dark:text-stone-100"
                      style={{ fontFamily: '"Amiri", "Scheherazade New", serif' }}
                    >
                      {h.text || h.arab}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-5 max-h-[65vh] overflow-y-auto pl-1 space-y-1.5">
                  {encList.map((item: any) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        IslamicApiClient.fetchHadeethEncOne(Number(item.id)).then((r) => setEncDetail(r.hadeeth));
                      }}
                      className={`w-full text-right p-2.5 rounded-lg border transition-all cursor-pointer ${
                        encDetail?.id === item.id
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] hover:border-emerald-500/40'
                      }`}
                    >
                      <div className="text-xs font-bold leading-snug text-stone-900 dark:text-white">{item.title}</div>
                    </button>
                  ))}
                </div>
                <div className="lg:col-span-7 max-h-[65vh] overflow-y-auto pl-1">
                  {encDetail ? (
                    <div className="p-4 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">{encDetail.grade}</span>
                        <span className="text-stone-500">{encDetail.attribution}</span>
                      </div>
                      <p
                        className="text-base sm:text-lg leading-[1.95] text-stone-900 dark:text-amber-50 p-3 rounded-lg bg-stone-50 dark:bg-slate-900/60 border border-stone-200/80 dark:border-slate-800"
                        style={{ fontFamily: '"Amiri", serif' }}
                      >
                        {encDetail.hadeeth}
                      </p>
                      {encDetail.explanation && (
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-stone-800 dark:text-slate-200">الشرح:</div>
                          <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300 whitespace-pre-line">
                            {encDetail.explanation}
                          </p>
                        </div>
                      )}
                      {Array.isArray(encDetail.hints) && encDetail.hints.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-xs font-bold text-amber-800 dark:text-amber-300">الفوائد:</div>
                          <ul className="list-disc pr-4 space-y-1 text-xs text-stone-700 dark:text-slate-300">
                            {encDetail.hints.map((hint: string, i: number) => (
                              <li key={i}>{hint}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-6 rounded-xl border border-dashed border-stone-300 dark:border-slate-700 text-center text-xs text-stone-500">
                      اختر حديثاً لعرض نصه وشرحه.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= 4. HISN AL-MUSLIM, AUDIO ADHKAR & RABBANA DUAS ================= */}
        {section === 'azkar' && (
          <div className="max-w-6xl mx-auto space-y-3">
            <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'adhkar', label: `الصوتية (${adhkarList.length})` },
                      { id: 'hisn', label: `حصن المسلم (${hisnList.length})` },
                      { id: 'rabbana', label: `أدعية القرآن (${rabbanaList.length})` },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setAzkarTab(t.id)}
                      className={`px-2.5 h-7 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        azkarTab === t.id
                          ? 'bg-emerald-700 text-white'
                          : 'border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-stone-400" />
                  <input
                    type="text"
                    value={azkarQuery}
                    onChange={(e) => setAzkarQuery(e.target.value)}
                    placeholder="ابحث في الأذكار..."
                    className="h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none w-52"
                  />
                </div>
              </div>

              {/* Quick Daily Adhkar Presets */}
              {azkarTab !== 'rabbana' && (
                <div className="flex flex-wrap items-center gap-1 text-[11px] pt-1.5 border-t border-stone-100 dark:border-slate-800/80">
                  {[
                    { label: 'الكل', q: '' },
                    { label: 'الصباح', q: 'الصباح' },
                    { label: 'المساء', q: 'المساء' },
                    { label: 'النوم', q: 'النوم' },
                    { label: 'بعد الصلاة', q: 'الصلاة' },
                    { label: 'الاستيقاظ', q: 'الاستيقاظ' },
                    { label: 'السفر', q: 'السفر' },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setAzkarQuery(p.q)}
                      className={`px-2 h-6.5 rounded-md border cursor-pointer transition-colors ${
                        azkarQuery === p.q
                          ? 'bg-emerald-700 text-white border-emerald-600'
                          : 'border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 hover:border-emerald-500'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {loadingAzkar ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                <span>جاري التحميل...</span>
              </div>
            ) : azkarTab === 'rabbana' ? (
              <div className="max-h-[68vh] overflow-y-auto pl-1 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {rabbanaList.map((d, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] space-y-1.5"
                  >
                    <div className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {d.surahName} · {d.ayah}
                    </div>
                    <p
                      className="text-base sm:text-lg leading-loose text-stone-900 dark:text-amber-50"
                      style={{ fontFamily: '"Amiri Quran", serif' }}
                    >
                      {d.text}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="max-h-[68vh] overflow-y-auto pl-1 space-y-3">
                {(azkarTab === 'adhkar' ? adhkarList : hisnList).slice(0, 40).map((grp: any) => {
                  const title = grp.category || grp.title;
                  return (
                    <div
                      key={`${grp.id}-${title}`}
                      className="rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] overflow-hidden"
                    >
                      <div className="px-3.5 py-2 border-b border-stone-200/80 dark:border-slate-800 bg-stone-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-white">{title}</h3>
                        {grp.audioUrl && (
                          <button
                            type="button"
                            onClick={() => handlePlayAzkarAudio(grp.audioUrl)}
                            className="inline-flex items-center gap-1 px-2 h-6.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {playingAudioUrl === grp.audioUrl ? (
                              <Pause className="w-3 h-3" />
                            ) : (
                              <Play className="w-3 h-3" />
                            )}
                            <span>{playingAudioUrl === grp.audioUrl ? 'إيقاف' : 'استماع'}</span>
                          </button>
                        )}
                      </div>
                      <div className="divide-y divide-stone-200/70 dark:divide-slate-800">
                        {(grp.items || []).slice(0, 25).map((item: any, idx: number) => {
                          const targetCount = Number(item.count || item.repeat || 1);
                          const stepKey = `${azkarTab}-${grp.id}-${idx}`;
                          const done = dhikrStepCounts[stepKey] || 0;
                          const finished = done >= targetCount;
                          return (
                            <div key={idx} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <p
                                className="text-sm sm:text-base leading-[1.9] text-stone-800 dark:text-stone-100 flex-1"
                                style={{ fontFamily: '"Amiri", "Scheherazade New", serif' }}
                              >
                                {item.text}
                              </p>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {item.audioUrl && (
                                  <button
                                    type="button"
                                    onClick={() => handlePlayAzkarAudio(item.audioUrl)}
                                    className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-stone-200 dark:border-slate-700 hover:border-emerald-500 cursor-pointer"
                                    title="تشغيل الصوت"
                                  >
                                    {playingAudioUrl === item.audioUrl ? (
                                      <Pause className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Volume2 className="w-3 h-3 text-emerald-600" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDhikrStepCounts((prev) => ({
                                      ...prev,
                                      [stepKey]: Math.min(targetCount, (prev[stepKey] || 0) + 1),
                                    }))
                                  }
                                  className={`h-7 px-2.5 rounded-md font-mono text-[11px] font-bold tabular-nums border cursor-pointer transition-colors ${
                                    finished
                                      ? 'bg-emerald-700 text-white border-emerald-600'
                                      : 'border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 hover:border-emerald-500'
                                  }`}
                                >
                                  {done}/{targetCount}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= 5. ASMA AL-HUSNA, ZAKAT & INHERITANCE ================= */}
        {section === 'asma_faraid' && (
          <div className="max-w-5xl mx-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-2.5">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'asma', label: 'الأسماء الحسنى (99)' },
                    { id: 'zakat', label: 'الزكاة' },
                    { id: 'inheritance', label: 'المواريث' },
                    { id: 'hijri_convert', label: 'الهجري / الميلادي' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setToolSubTab(t.id)}
                    className={`px-2.5 h-7 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      toolSubTab === t.id
                        ? 'bg-emerald-700 text-white'
                        : 'border border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {toolSubTab === 'asma' && (
                <input
                  type="text"
                  value={asmaFilter}
                  onChange={(e) => setAsmaFilter(e.target.value)}
                  placeholder="ابحث في الأسماء..."
                  className="h-7 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs outline-none w-44"
                />
              )}
            </div>

            {toolSubTab === 'asma' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {filteredAsma.map((n) => (
                  <div
                    key={n.number}
                    className="p-3 rounded-xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] text-center space-y-1"
                  >
                    <div className="text-[10px] font-mono text-stone-400 tabular-nums">{n.number}</div>
                    <div
                      className="text-xl font-bold text-emerald-700 dark:text-emerald-300"
                      style={{ fontFamily: '"Amiri", serif' }}
                    >
                      {n.name}
                    </div>
                    <div className="text-[11px] font-medium text-stone-700 dark:text-slate-300">{n.en?.meaning}</div>
                    <div className="text-[10px] font-mono text-stone-400">{n.transliteration}</div>
                  </div>
                ))}
              </div>
            )}

            {toolSubTab === 'zakat' && (
              <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 space-y-3">
                <div className="text-xs sm:text-sm font-bold">حاسبة الزكاة الشرعية</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  {(
                    [
                      { key: 'cashAmount', label: 'السيولة والمدخرات' },
                      { key: 'goldGrams', label: 'الذهب (جرام)' },
                      { key: 'silverGrams', label: 'الفضة (جرام)' },
                      { key: 'tradeInventory', label: 'عروض التجارة' },
                      { key: 'investmentsValue', label: 'الاستثمارات' },
                      { key: 'debtsOwed', label: 'الديون الحالة' },
                      { key: 'goldPricePerGram', label: 'سعر جرام الذهب' },
                      { key: 'silverPricePerGram', label: 'سعر جرام الفضة' },
                    ] as const
                  ).map((f) => (
                    <label key={f.key} className="space-y-1">
                      <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">{f.label}</span>
                      <input
                        type="number"
                        min={0}
                        value={(zakatForm as any)[f.key]}
                        onChange={(e) => setZakatForm((prev) => ({ ...prev, [f.key]: Number(e.target.value) || 0 }))}
                        className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                      />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={zakatForm.nisabStandard}
                    onChange={(e) => setZakatForm((prev) => ({ ...prev, nisabStandard: e.target.value }))}
                    className="h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 text-xs font-semibold outline-none"
                  >
                    <option value="gold">نصاب الذهب (85 جم)</option>
                    <option value="silver">نصاب الفضة (595 جم)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      IslamicApiClient.calculateZakatOrInheritance({ calculationType: 'zakat', ...zakatForm }).then(
                        setZakatResult,
                      )
                    }
                    className="h-8 px-4 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    احسب الزكاة
                  </button>
                </div>
                {zakatResult && (
                  <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                    <div>
                      <div className="text-[11px] text-stone-500 dark:text-slate-400">الوعاء الزكوي</div>
                      <div className="text-sm font-mono font-bold mt-0.5">{zakatResult.totalZakatableWealth}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-500 dark:text-slate-400">النصاب</div>
                      <div className="text-sm font-mono font-bold mt-0.5">{zakatResult.nisabThresholdValue ?? '—'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-500 dark:text-slate-400">الوجوب</div>
                      <div className="text-sm font-bold mt-0.5">{zakatResult.meetsNisab ? 'تجب الزكاة' : 'دون النصاب'}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-stone-500 dark:text-slate-400">المستحق (2.5%)</div>
                      <div className="text-base font-mono font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                        {zakatResult.zakatDue}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {toolSubTab === 'inheritance' && (
              <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 space-y-3">
                <div className="text-xs sm:text-sm font-bold">حاسبة المواريث</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">صافي التركة</span>
                    <input
                      type="number"
                      min={0}
                      value={inheritForm.estateAmount}
                      onChange={(e) => setInheritForm((p) => ({ ...p, estateAmount: Number(e.target.value) || 0 }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">الزوج / الزوجة</span>
                    <select
                      value={inheritForm.spouse}
                      onChange={(e) => setInheritForm((p) => ({ ...p, spouse: e.target.value }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-semibold text-xs outline-none"
                    >
                      <option value="none">لا يوجد</option>
                      <option value="husband">زوج</option>
                      <option value="wife">زوجة</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">الأبناء الذكور</span>
                    <input
                      type="number"
                      min={0}
                      value={inheritForm.sons}
                      onChange={(e) => setInheritForm((p) => ({ ...p, sons: Number(e.target.value) || 0 }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">البنات</span>
                    <input
                      type="number"
                      min={0}
                      value={inheritForm.daughters}
                      onChange={(e) => setInheritForm((p) => ({ ...p, daughters: Number(e.target.value) || 0 }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">الإخوة الأشقاء</span>
                    <input
                      type="number"
                      min={0}
                      value={inheritForm.fullBrothers}
                      onChange={(e) => setInheritForm((p) => ({ ...p, fullBrothers: Number(e.target.value) || 0 }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">الأخوات الشقيقات</span>
                    <input
                      type="number"
                      min={0}
                      value={inheritForm.fullSisters}
                      onChange={(e) => setInheritForm((p) => ({ ...p, fullSisters: Number(e.target.value) || 0 }))}
                      className="w-full h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono text-xs outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-2 pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inheritForm.fatherAlive}
                      onChange={(e) => setInheritForm((p) => ({ ...p, fatherAlive: e.target.checked }))}
                      className="accent-emerald-600"
                    />
                    <span>الأب حي</span>
                  </label>
                  <label className="flex items-center gap-2 pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inheritForm.motherAlive}
                      onChange={(e) => setInheritForm((p) => ({ ...p, motherAlive: e.target.checked }))}
                      className="accent-emerald-600"
                    />
                    <span>الأم حية</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    IslamicApiClient.calculateZakatOrInheritance({
                      calculationType: 'inheritance',
                      estateValue: inheritForm.estateAmount,
                      husband: inheritForm.spouse === 'husband',
                      wifeCount: inheritForm.spouse === 'wife' ? 1 : 0,
                      sons: inheritForm.sons,
                      daughters: inheritForm.daughters,
                      father: inheritForm.fatherAlive,
                      mother: inheritForm.motherAlive,
                      fullBrothers: inheritForm.fullBrothers,
                      fullSisters: inheritForm.fullSisters,
                    }).then(setInheritResult)
                  }
                  className="h-8 px-4 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  حساب الأنصبة
                </button>

                {inheritResult?.distribution && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {inheritResult.caseNote}
                    </div>
                    <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-slate-800">
                      <table className="w-full text-right text-xs tabular-nums">
                        <thead className="bg-stone-100 dark:bg-slate-900">
                          <tr>
                            <th className="p-2">الوارث</th>
                            <th className="p-2">الفرض</th>
                            <th className="p-2">النسبة</th>
                            <th className="p-2">المبلغ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200/80 dark:divide-slate-800">
                          {inheritResult.distribution.map((row: any, i: number) => (
                            <tr key={i}>
                              <td className="p-2 font-bold">{row.heir}</td>
                              <td className="p-2">
                                {row.type} · {row.fractionNum}/{row.fractionDen}
                                {row.note ? ` (${row.note})` : ''}
                              </td>
                              <td className="p-2 font-mono">{row.percentage}%</td>
                              <td className="p-2 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                {row.amount}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {toolSubTab === 'hijri_convert' && (
              <div className="rounded-2xl border border-stone-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold">
                  <Calendar className="w-4 h-4 text-emerald-600" />
                  <span>محوّل التاريخ الهجري والميلادي</span>
                </div>
                <div className="flex flex-wrap items-end gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">التحويل</span>
                    <select
                      value={convertMode}
                      onChange={(e) => {
                        const next = e.target.value as 'gToH' | 'hToG';
                        setConvertMode(next);
                        setConvertDateInput(next === 'hToG' ? '01-09-1448' : '04-12-2026');
                        setConvertResult(null);
                      }}
                      className="h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-semibold outline-none"
                    >
                      <option value="gToH">ميلادي ← هجري</option>
                      <option value="hToG">هجري ← ميلادي</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold text-stone-600 dark:text-slate-400">
                      التاريخ (DD-MM-YYYY)
                    </span>
                    <input
                      type="text"
                      value={convertDateInput}
                      onChange={(e) => setConvertDateInput(e.target.value)}
                      placeholder={convertMode === 'gToH' ? '04-12-2026' : '01-09-1448'}
                      className="h-8 px-2.5 rounded-md border border-stone-200 dark:border-slate-700 bg-stone-50 dark:bg-slate-900 font-mono outline-none w-36"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={convertLoading}
                    onClick={async () => {
                      setConvertLoading(true);
                      setConvertError(null);
                      try {
                        const res = await IslamicApiClient.convertHijriDate(convertMode, convertDateInput.trim());
                        setConvertResult(res.result);
                      } catch (err: any) {
                        setConvertError(err?.message || 'صيغة غير صحيحة (DD-MM-YYYY).');
                      } finally {
                        setConvertLoading(false);
                      }
                    }}
                    className="h-8 px-4 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {convertLoading ? 'جاري...' : 'تحويل'}
                  </button>
                </div>

                {convertError && <div className="text-xs text-rose-500">{convertError}</div>}

                {convertResult && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-0.5">
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">الهجري</div>
                      <div className="text-base font-bold text-stone-900 dark:text-white">
                        {convertResult.hijri?.weekday?.ar} {convertResult.hijri?.day} {convertResult.hijri?.month?.ar}{' '}
                        {convertResult.hijri?.year} هـ
                      </div>
                      <div className="text-xs font-mono text-stone-500 dark:text-slate-400 tabular-nums">
                        {convertResult.hijri?.date}
                      </div>
                      {Array.isArray(convertResult.hijri?.holidays) && convertResult.hijri.holidays.length > 0 && (
                        <div className="text-xs font-semibold text-amber-700 dark:text-amber-300 pt-0.5">
                          {convertResult.hijri.holidays.join('، ')}
                        </div>
                      )}
                    </div>
                    <div className="p-3 rounded-xl border border-stone-200 dark:border-slate-800 bg-stone-50/80 dark:bg-slate-900/50 space-y-0.5">
                      <div className="text-[11px] font-semibold text-stone-500 dark:text-slate-400">الميلادي</div>
                      <div className="text-base font-bold text-stone-900 dark:text-white">
                        {convertResult.gregorian?.day} {convertResult.gregorian?.month?.en} {convertResult.gregorian?.year} م
                      </div>
                      <div className="text-xs font-mono text-stone-500 dark:text-slate-400 tabular-nums">
                        {convertResult.gregorian?.date}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal: IslamHouse Book / Fatwa / Item Detail & Downloads */}
      {activeLibItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0D131F] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-2.5 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="font-bold text-xs sm:text-sm truncate">{activeLibItem.title}</div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleSaveLibraryItem(activeLibItem)}
                  className={`h-6.5 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    savedLibraryItems.some((s) => s.id === activeLibItem.id)
                      ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:border-amber-500'
                  }`}
                >
                  <Bookmark
                    className={`w-3 h-3 ${savedLibraryItems.some((s) => s.id === activeLibItem.id) ? 'fill-current' : ''}`}
                  />
                  <span>{savedLibraryItems.some((s) => s.id === activeLibItem.id) ? 'محفوظ' : 'حفظ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLibItem(null)}
                  className="w-6.5 h-6.5 inline-flex items-center justify-center rounded-md hover:bg-stone-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              {loadingItemDetail && (
                <div className="flex items-center gap-2 text-xs text-stone-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>جاري التحميل...</span>
                </div>
              )}
              {activeLibItem.prepared_by && activeLibItem.prepared_by.length > 0 && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                  المؤلف: {activeLibItem.prepared_by.map((p) => p.title).join('، ')}
                </div>
              )}
              <p className="text-xs leading-relaxed text-stone-700 dark:text-slate-300 whitespace-pre-line">
                {activeLibItem.full_description || activeLibItem.description || 'لا يوجد وصف.'}
              </p>

              {activeLibItem.attachments && activeLibItem.attachments.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-stone-200 dark:border-slate-800">
                  <div className="text-xs font-bold">المرفقات ({activeLibItem.attachments.length}):</div>
                  <div className="space-y-1.5">
                    {activeLibItem.attachments.map((att, idx) => (
                      <a
                        key={idx}
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-stone-200 dark:border-slate-800 hover:border-emerald-500 bg-stone-50/70 dark:bg-slate-900/50 text-xs transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold truncate">{att.description || `ملف ${att.extension_type || ''}`}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px] text-stone-500 shrink-0">
                          {att.extension_type && <span>{att.extension_type.toUpperCase()}</span>}
                          {att.size && <span>({att.size})</span>}
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <HaramainLivePlayerModal
        isOpen={livePlayerOpen}
        onClose={() => setLivePlayerOpen(false)}
        initialChannelId="sunnah_madinah"
      />

      <IslamicContextAssistantDrawer
        isOpen={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        workspaceType="sunnah-assistant"
        contextTitle={sunnahAssistantContext.title}
        contextSummary={sunnahAssistantContext.summary}
        systemPromptContext={sunnahAssistantContext.fullContext}
        suggestedPrompts={sunnahAssistantContext.prompts}
        settingsVersion={settingsVersion}
      />
    </div>
  );
}
