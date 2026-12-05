export interface QuranChapter {
  id: number;
  name_arabic: string;
  name_simple: string;
  revelation_place: string;
  verses_count: number;
  pages?: [number, number];
  translated_name?: { name: string };
}

export interface QuranVerse {
  id: number;
  verseKey: string;
  surah: number;
  surahName: string;
  ayah: number;
  text: string;
  tajweedHtml: string;
  uthmaniText: string;
  indopakText: string;
  imlaeiText: string;
  pageNumber: number;
  juzNumber: number;
  hizbNumber: number;
  sajdahNumber: number | null;
  audioUrl: string;
}

export interface QuranReadResponse {
  ok: boolean;
  mode: 'surah' | 'page' | 'juz';
  riwaya: string;
  surah: number;
  page: number;
  juz: number;
  pageImageUrl: string;
  surahInfo: any;
  versesCount: number;
  verses: QuranVerse[];
}

export interface AyahStudyResponse {
  ok: boolean;
  reference: string;
  surah: number;
  ayah: number;
  tafsirCatalog: Array<{ slug: string; name: string; author?: string }>;
  selectedTafsir: { slug: string; text: string };
  comparativeTafsirs: { muyassar: string; tabari: string };
  irabText: string;
  gharibText: string;
  asbabWahidi: string;
  durrManthur: string;
  tadabburWaAmal: string;
  qiraatBooks: { alNashr: string; mawsooat: string };
  riwayatComparison: Array<{
    riwaya: string;
    edition: string;
    text: string;
  }>;
  translations?: Array<{
    language: string;
    name: string;
    text: string;
  }>;
  words: Array<{
    position: number;
    uthmani: string;
    indopak?: string;
    transliteration: string;
    translation: string;
  }>;
}

export interface MP3Reciter {
  id: number;
  name: string;
  letter?: string;
  moshaf: Array<{
    id: number;
    name: string;
    server: string;
    surah_total: number;
    surah_list: string;
  }>;
}

export interface MP3Radio {
  id: number;
  name: string;
  url: string;
}

export interface PrayerDashboardResponse {
  ok: boolean;
  location: { city: string; country: string; latitude: number; longitude: number };
  daily: {
    timings: Record<string, string>;
    date: {
      readable: string;
      hijri: {
        date: string;
        day: string;
        month: { number: number; ar: string; en: string };
        year: string;
        weekday: { ar: string; en: string };
        holidays?: string[];
      };
      gregorian: { date: string };
    };
    meta: { timezone: string; method?: { id: number; name: string } };
  } | null;
  calendar: Array<{
    timings: Record<string, string>;
    date: {
      readable: string;
      hijri: { day: string; month: { ar: string }; year: string; weekday: { ar: string } };
      gregorian: { day: string; month: { number: number } };
    };
  }>;
  qibla: { direction: number; latitude: number; longitude: number } | null;
  methods: Record<string, { id: number; name: string }>;
  nextHoliday: {
    hijri?: { date: string; month?: { ar: string }; holidays?: string[] };
    gregorian?: { date: string };
  } | null;
  specialDays: Array<{ month: number; day: number; name: string }>;
}

export interface IslamHouseCategory {
  id: number;
  source_id: number;
  title: string;
  shortdescription?: string | null;
  apiurl?: string;
}

export interface IslamHouseAttachment {
  order?: number;
  size?: string;
  extension_type?: string;
  description?: string;
  url: string;
}

export interface IslamHouseItem {
  id: number;
  source_id?: number;
  title: string;
  type: string;
  description?: string;
  full_description?: string | null;
  image?: string | null;
  add_date?: number;
  prepared_by?: Array<{ id: number; title: string; kind?: string }>;
  attachments?: IslamHouseAttachment[];
}

export interface AzkarItem {
  text: string;
  repeat?: number;
  count?: number;
  audioUrl?: string;
}

export interface HisnChapter {
  id: number;
  title: string;
  audioUrl?: string;
  items: AzkarItem[];
}

export interface AdhkarSection {
  id: number;
  category: string;
  audioUrl?: string;
  items: AzkarItem[];
}

export interface AzkarResponse {
  ok: boolean;
  hisnCount: number;
  adhkarCount: number;
  rabbanaCount: number;
  hisn: HisnChapter[];
  adhkar: AdhkarSection[];
  rabbana: Array<{ surah: number; surahName: string; ayah: number; text: string }>;
}

export interface AsmaName {
  number: number;
  name: string;
  transliteration: string;
  en?: { meaning?: string };
}

export const MUSHAF_RIWAYAT_CATALOG = [
  { id: 'hafs', label: 'حفص عن عاصم (الرسم العثماني)', imam: 'عاصم الكوفي', defaultFont: 'hafs18' },
  { id: 'hafs_smart', label: 'مصحف المدينة الذكي (حفص v8)', imam: 'مجمع الملك فهد', defaultFont: 'hafssmart8' },
  { id: 'warsh', label: 'ورش عن نافع (رواية أهل المغرب)', imam: 'نافع المدني', defaultFont: 'warsh10' },
  { id: 'qaloon', label: 'قالون عن نافع', imam: 'نافع المدني', defaultFont: 'qaloon10' },
  { id: 'doori', label: 'الدوري عن أبي عمرو', imam: 'أبو عمرو البصري', defaultFont: 'doori9' },
  { id: 'soosi', label: 'السوسي عن أبي عمرو', imam: 'أبو عمرو البصري', defaultFont: 'soosi9' },
  { id: 'shouba', label: 'شعبة عن عاصم', imam: 'عاصم الكوفي', defaultFont: 'shouba8' },
  { id: 'bazzi', label: 'البزي عن ابن كثير', imam: 'ابن كثير المكي', defaultFont: 'bazzi7' },
  { id: 'qumbul', label: 'قنبل عن ابن كثير', imam: 'ابن كثير المكي', defaultFont: 'qumbul7' },
  { id: 'indopak', label: 'المصحف النستعليق (Indopak)', imam: 'رسم الهند وباكستان', defaultFont: 'IndopakNastaleeq' },
  { id: 'simple', label: 'الرسم الإملائي الميسر', imam: 'إملائي قياسي', defaultFont: 'Scheherazade New' },
] as const;

export const QURAN_FONTS_CATALOG = [
  { id: 'hafs18', label: 'خط حفص العثماني — مجمع الملك فهد v18', group: 'مجمع الملك فهد' },
  { id: 'hafssmart8', label: 'خط حفص الذكي — مجمع الملك فهد v8', group: 'مجمع الملك فهد' },
  { id: 'warsh10', label: 'خط مصحف ورش — مجمع الملك فهد v10', group: 'مجمع الملك فهد' },
  { id: 'qaloon10', label: 'خط مصحف قالون — مجمع الملك فهد v10', group: 'مجمع الملك فهد' },
  { id: 'doori9', label: 'خط مصحف الدوري — مجمع الملك فهد v9', group: 'مجمع الملك فهد' },
  { id: 'soosi9', label: 'خط مصحف السوسي — مجمع الملك فهد v9', group: 'مجمع الملك فهد' },
  { id: 'shouba8', label: 'خط مصحف شعبة — مجمع الملك فهد v8', group: 'مجمع الملك فهد' },
  { id: 'bazzi7', label: 'خط مصحف البزي — مجمع الملك فهد v7', group: 'مجمع الملك فهد' },
  { id: 'qumbul7', label: 'خط مصحف قنبل — مجمع الملك فهد v7', group: 'مجمع الملك فهد' },
  { id: 'UthmanicHafs18', label: 'خط المصحف العثماني الرقمي (Quran.com)', group: 'مصاحف رقمية' },
  { id: 'me_quran', label: 'خط مِ القرآن العثماني (me_quran)', group: 'مصاحف رقمية' },
  { id: 'IndopakNastaleeq', label: 'خط النستعليق الهندي (Indopak v4)', group: 'مصاحف رقمية' },
  { id: 'Amiri Quran', label: 'خط أميري قرآن الكلاسيكي', group: 'خطوط النسخ والتراث' },
  { id: 'Scheherazade New', label: 'خط شهرزاد الجديد (SIL)', group: 'خطوط النسخ والتراث' },
  { id: 'Noto Naskh Arabic', label: 'خط نوتو نسخ العربي', group: 'خطوط النسخ والتراث' },
  { id: 'Noto Nastaliq Urdu', label: 'خط نوتو نستعليق', group: 'خطوط النسخ والتراث' },
  { id: 'Lateef', label: 'خط لطيف القرآني', group: 'خطوط النسخ والتراث' },
  { id: 'Markazi Text', label: 'خط مركزي التراثي', group: 'خطوط النسخ والتراث' },
] as const;

export const EVERYAYAH_RECITERS = [
  { id: 'Alafasy_128kbps', label: 'مشاري راشد العفاسي' },
  { id: 'Husary_128kbps', label: 'محمود خليل الحصري' },
  { id: 'Minshawy_Murattal_128kbps', label: 'محمد صديق المنشاوي (مرتل)' },
  { id: 'Minshawy_Mujawwad_192kbps', label: 'محمد صديق المنشاوي (مجود)' },
  { id: 'Abdul_Basit_Murattal_192kbps', label: 'عبد الباسط عبد الصمد (مرتل)' },
  { id: 'Abdurrahmaan_As-Sudais_192kbps', label: 'عبد الرحمن السديس' },
  { id: 'Saood_ash-Shuraym_128kbps', label: 'سعود الشريم' },
  { id: 'MaherAlMuaiqly128kbps', label: 'ماهر المعيقلي' },
  { id: 'Yasser_Ad-Dussary_128kbps', label: 'ياسر الدوسري' },
  { id: 'Nasser_Alqatami_128kbps', label: 'ناصر القطامي' },
  { id: 'Muhammad_Ayyoub_128kbps', label: 'محمد أيوب' },
  { id: 'warsh/warsh_yassin_al_jazaery_64kbps', label: 'ياسين الجزائري (برواية ورش)' },
];

export const TAJWEED_RULES_LEGEND = [
  { key: 'ghunnah', label: 'غنة (حركتان)', lightHex: '#15803d', darkHex: '#34d399' },
  { key: 'idgham_ghunnah', label: 'إدغام بغنة / شفوي', lightHex: '#0f766e', darkHex: '#2dd4bf' },
  { key: 'idgham_wo_ghunnah', label: 'إدغام بلا غنة', lightHex: '#64748b', darkHex: '#94a3b8' },
  { key: 'ikhafa', label: 'إخفاء حقيقي / شفوي', lightHex: '#6d28d9', darkHex: '#c084fc' },
  { key: 'iqlab', label: 'إقلاب', lightHex: '#0369a1', darkHex: '#38bdf8' },
  { key: 'qalaqah', label: 'قلقلة (قطب جد)', lightHex: '#1d4ed8', darkHex: '#60a5fa' },
  { key: 'madda_normal', label: 'مد طبيعي (حركتان)', lightHex: '#b45309', darkHex: '#fbbf24' },
  { key: 'madda_permissible', label: 'مد جائز منفصل', lightHex: '#ea580c', darkHex: '#fb923c' },
  { key: 'madda_obligatory', label: 'مد واجب متصل', lightHex: '#e11d48', darkHex: '#fb7185' },
  { key: 'madda_necessary', label: 'مد لازم (6 حركات)', lightHex: '#b91c1c', darkHex: '#f87171' },
  { key: 'ham_wasl', label: 'همزة وصل / صامت', lightHex: '#78716c', darkHex: '#64748b' },
] as const;

const RULE_NAME_AR: Record<string, string> = {
  ghunnah: 'غنة بمقدار حركتين',
  idgham_ghunnah: 'إدغام بغنة',
  idgham_shafawi: 'إدغام شفوي بغنة',
  idgham_wo_ghunnah: 'إدغام بغير غنة',
  idgham_mutajanisayn: 'إدغام متجانسين',
  idgham_mutaqaribayn: 'إدغام متقاربين',
  ikhafa: 'إخفاء حقيقي',
  ikhafa_shafawi: 'إخفاء شفوي',
  iqlab: 'إقلاب',
  qalaqah: 'قلقلة',
  madda_normal: 'مد طبيعي (حركتان)',
  madda_permissible: 'مد جائز منفصل / عارض',
  madda_obligatory: 'مد واجب متصل',
  madda_necessary: 'مد لازم (6 حركات)',
  ham_wasl: 'همزة وصل',
  laam_shamsiyah: 'لام شمسية مدغمة',
  slnt: 'حرف صامت لا يُلفظ',
};

export interface TajweedToken {
  text: string;
  ruleClass?: string;
  labelAr?: string;
}

/**
 * Safe tokenizer converting Quran.com <tajweed class=...>...</tajweed> markup into pure data tokens
 * so React renders <span> elements cleanly without raw HTML injection.
 */
export function parseTajweedHtmlTokens(html: string): TajweedToken[] {
  if (!html) return [];
  // Strip ayah-end ornate glyphs embedded at end of tajweedHtml (we draw clean markers separately)
  const cleaned = html.replace(/<span\s+class=["']?end["']?[^>]*>[\s\S]*?<\/span>/gi, '').trim();
  const tokens: TajweedToken[] = [];
  const regex = /<tajweed\s+class=["']?([a-zA-Z0-9_-]+)["']?[^>]*>([\s\S]*?)<\/tajweed>/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const plain = cleaned.slice(lastIndex, match.index).replace(/<[^>]+>/g, '');
      if (plain) tokens.push({ text: plain });
    }
    const cls = match[1];
    const inner = match[2].replace(/<[^>]+>/g, '');
    if (inner) {
      tokens.push({
        text: inner,
        ruleClass: `tj-${cls}`,
        labelAr: RULE_NAME_AR[cls] || cls,
      });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < cleaned.length) {
    const tail = cleaned.slice(lastIndex).replace(/<[^>]+>/g, '');
    if (tail) tokens.push({ text: tail });
  }
  return tokens;
}

export const TEN_QIRAAT_IMAMS = [
  { id: 1, imam: 'نافع المدني', rawiyan: 'قالون وورش', city: 'المدينة المنورة' },
  { id: 2, imam: 'ابن كثير المكي', rawiyan: 'البزي وقنبل', city: 'مكة المكرمة' },
  { id: 3, imam: 'أبو عمرو البصري', rawiyan: 'الدوري والسوسي', city: 'البصرة' },
  { id: 4, imam: 'ابن عامر الشامي', rawiyan: 'هشام وابن ذكوان', city: 'دمشق' },
  { id: 5, imam: 'عاصم الكوفي', rawiyan: 'شعبة وحفص', city: 'الكوفة' },
  { id: 6, imam: 'حمزة الزيات', rawiyan: 'خلف وخلاد', city: 'الكوفة' },
  { id: 7, imam: 'علي الكسائي', rawiyan: 'أبو الحارث والدوري', city: 'الكوفة' },
  { id: 8, imam: 'أبو جعفر المدني', rawiyan: 'ابن وردان وابن جماز', city: 'المدينة المنورة' },
  { id: 9, imam: 'يعقوب الحضرمي', rawiyan: 'رويس وروح', city: 'البصرة' },
  { id: 10, imam: 'خلف العاشر', rawiyan: 'إسحاق وإدريس', city: 'بغداد' },
];

export const HADITH_BOOKS_CATALOG = [
  { id: 'bukhari', label: 'صحيح البخاري', author: 'الإمام محمد بن إسماعيل البخاري' },
  { id: 'muslim', label: 'صحيح مسلم', author: 'الإمام مسلم بن الحجاج' },
  { id: 'abudawud', label: 'سنن أبي داود', author: 'أبو داود السجستاني' },
  { id: 'tirmidhi', label: 'جامع الترمذي', author: 'أبو عيسى الترمذي' },
  { id: 'nasai', label: 'سنن النسائي', author: 'أحمد بن شعيب النسائي' },
  { id: 'ibnmajah', label: 'سنن ابن ماجه', author: 'ابن ماجه القزويني' },
  { id: 'malik', label: 'موطأ الإمام مالك', author: 'الإمام مالك بن أنس' },
  { id: 'ahmad', label: 'مسند الإمام أحمد', author: 'الإمام أحمد بن حنبل' },
  { id: 'darimi', label: 'سنن الدارمي', author: 'عبد الله بن عبد الرحمن الدارمي' },
  { id: 'nawawi', label: 'الأربعون النووية', author: 'الإمام النووي' },
  { id: 'qudsi', label: 'الأحاديث القدسية', author: 'المنتخبة' },
];

export const SUNNAH_TASBIH_PRESETS = [
  { id: 'subhanallah', text: 'سبحان الله', virtue: 'تكتب له ألف حسنة أو يحط عنه ألف خطيئة (رواه مسلم)', defaultTarget: 33 },
  { id: 'alhamdulillah', text: 'الحمد لله', virtue: 'الحمد لله تملأ الميزان (رواه مسلم)', defaultTarget: 33 },
  { id: 'allahuakbar', text: 'الله أكبر', virtue: 'تملأ ما بين السماوات والأرض', defaultTarget: 34 },
  { id: 'tahlil', text: 'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير', virtue: 'كانت له عدل عشر رقاب وكتبت له مائة حسنة (متفق عليه)', defaultTarget: 100 },
  { id: 'baqiyat', text: 'سبحان الله، والحمد لله، ولا إله إلا الله، والله أكبر', virtue: 'أحب الكلام إلى الله وأثقل في الميزان', defaultTarget: 100 },
  { id: 'kalimatan', text: 'سبحان الله وبحمده، سبحان الله العظيم', virtue: 'كلمتان خفيفتان على اللسان ثقيلتان في الميزان حبيبتان إلى الرحمن', defaultTarget: 100 },
  { id: 'hawqalah', text: 'لا حول ولا قوة إلا بالله', virtue: 'كنز من كنوز الجنة (متفق عليه)', defaultTarget: 100 },
  { id: 'istighfar', text: 'أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه', virtue: 'غُفرت ذنوبه وإن كان قد فرّ من الزحف', defaultTarget: 100 },
  { id: 'salawat', text: 'اللهم صلّ وسلم وبارك على نبينا محمد وعلى آله وصحبه أجمعين', virtue: 'من صلى عليّ صلاة صلى الله عليه بها عشراً (رواه مسلم)', defaultTarget: 100 },
  { id: 'sayyid', text: 'اللهم أنت ربي لا إله إلا أنت خلقتني وأنا عبدك وأنا على عهدك ووعدك ما استطعت، أعوذ بك من شر ما صنعت، أبوء لك بنعمتك عليّ وأبوء بذنبي فاغفر لي فإنه لا يغفر الذنوب إلا أنت', virtue: 'سيد الاستغفار — من قالها موقناً ومات من يومه أو ليلته دخل الجنة', defaultTarget: 1 },
];

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `فشل الطلب (${res.status})`);
  }
  return data as T;
}

export const IslamicApiClient = {
  fetchSurahs: () => getJson<{ ok: boolean; chapters: QuranChapter[] }>('/api/islamic/quran/surahs'),
  readQuran: (params: {
    mode: 'surah' | 'page' | 'juz';
    surah?: number;
    page?: number;
    juz?: number;
    riwaya?: string;
    reciterFolder?: string;
  }) => {
    const sp = new URLSearchParams({
      mode: params.mode,
      surah: String(params.surah || 1),
      page: String(params.page || 1),
      juz: String(params.juz || 1),
      riwaya: params.riwaya || 'hafs',
      reciterFolder: params.reciterFolder || 'Alafasy_128kbps',
    });
    return getJson<QuranReadResponse>(`/api/islamic/quran/read?${sp.toString()}`);
  },
  fetchAyahStudy: (surah: number, ayah: number, tafsir = 'ar-tafsir-ibn-kathir') =>
    getJson<AyahStudyResponse>(
      `/api/islamic/quran/ayah-study?surah=${surah}&ayah=${ayah}&tafsir=${encodeURIComponent(tafsir)}`,
    ),
  searchQuran: (q: string) =>
    getJson<{ ok: boolean; count: number; matches: Array<{ surah: number; surahName: string; ayah: number; text: string }> }>(
      `/api/islamic/quran/search?q=${encodeURIComponent(q)}`,
    ),
  fetchReciters: (q = '', riwaya = '') =>
    getJson<{ ok: boolean; total: number; reciters: MP3Reciter[]; riwayatCatalog: any[] }>(
      `/api/islamic/quran/audio?action=reciters&q=${encodeURIComponent(q)}&riwaya=${encodeURIComponent(riwaya)}`,
    ),
  fetchRadios: () =>
    getJson<{ ok: boolean; radios: MP3Radio[]; liveTv: any[] }>('/api/islamic/quran/audio?action=radios'),
  fetchLiveTv: () =>
    getJson<{
      ok: boolean;
      checkedAt: string;
      channels: Array<{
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
      }>;
    }>('/api/islamic/live-tv'),
  fetchPrayer: (params: {
    city?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
    method?: number;
    school?: number;
    month?: number;
    year?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.city) sp.set('city', params.city);
    if (params.country) sp.set('country', params.country);
    if (params.latitude !== undefined) sp.set('latitude', String(params.latitude));
    if (params.longitude !== undefined) sp.set('longitude', String(params.longitude));
    if (params.method !== undefined) sp.set('method', String(params.method));
    if (params.school !== undefined) sp.set('school', String(params.school));
    if (params.month !== undefined) sp.set('month', String(params.month));
    if (params.year !== undefined) sp.set('year', String(params.year));
    return getJson<PrayerDashboardResponse>(`/api/islamic/prayer?${sp.toString()}`);
  },
  convertHijriDate: (mode: 'gToH' | 'hToG', date: string) =>
    getJson<{ ok: boolean; mode: string; result: any }>(
      `/api/islamic/prayer/convert?mode=${mode}&date=${encodeURIComponent(date)}`,
    ),
  fetchLibraryCategories: () =>
    getJson<{ ok: boolean; categories: IslamHouseCategory[] }>('/api/islamic/library?action=categories'),
  fetchLibrarySubcategories: (categoryId: number) =>
    getJson<{ ok: boolean; subcategories: any[] }>(
      `/api/islamic/library?action=subcategories&categoryId=${categoryId}`,
    ),
  fetchLibraryList: (params: { type?: string; categoryId?: number; page?: number; q?: string }) => {
    const sp = new URLSearchParams({
      action: 'list',
      type: params.type || 'showall',
      page: String(params.page || 1),
    });
    if (params.categoryId) sp.set('categoryId', String(params.categoryId));
    if (params.q) sp.set('q', params.q);
    return getJson<{
      ok: boolean;
      page: number;
      totalItems: number;
      pagesNumber: number;
      items: IslamHouseItem[];
    }>(`/api/islamic/library?${sp.toString()}`);
  },
  fetchLibraryItem: (itemId: number) =>
    getJson<{ ok: boolean; item: IslamHouseItem }>(`/api/islamic/library?action=item&itemId=${itemId}`),
  fetchHadithCollection: (book: string, section = 1, hadithNumber?: number) => {
    const sp = new URLSearchParams({ action: 'read', book, section: String(section) });
    if (hadithNumber !== undefined) sp.set('hadithNumber', String(hadithNumber));
    return getJson<any>(`/api/islamic/hadith?${sp.toString()}`);
  },
  searchHadith: (q: string, books = 'bukhari,muslim,nawawi,qudsi') =>
    getJson<any>(`/api/islamic/hadith?action=search&q=${encodeURIComponent(q)}&books=${encodeURIComponent(books)}`),
  fetchHadeethEncCats: () => getJson<{ ok: boolean; categories: any[] }>('/api/islamic/hadith?action=hadeethenc_cats'),
  fetchHadeethEncList: (categoryId: number, page = 1) =>
    getJson<any>(`/api/islamic/hadith?action=hadeethenc_list&categoryId=${categoryId}&page=${page}`),
  fetchHadeethEncOne: (id: number) =>
    getJson<any>(`/api/islamic/hadith?action=hadeethenc_one&hadeethId=${id}`),
  fetchAzkar: (source = 'all', q = '') =>
    getJson<AzkarResponse>(`/api/islamic/azkar?source=${encodeURIComponent(source)}&q=${encodeURIComponent(q)}`),
  fetchAsma: () => getJson<{ ok: boolean; names: AsmaName[] }>('/api/islamic/asma'),
  calculateZakatOrInheritance: async (payload: Record<string, unknown>) => {
    const res = await fetch('/api/islamic/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || data?.ok === false) {
      throw new Error(data?.error || 'تعذر إجراء الحساب الشرعي.');
    }
    return data;
  },
};
