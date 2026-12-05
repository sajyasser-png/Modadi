import { Type, type FunctionDeclaration } from '@google/genai';

export type ExtendedIslamicToolKey =
  | 'quranAsbabNuzul'
  | 'quranTajweed'
  | 'quranTadabbur'
  | 'quranMushafPages'
  | 'hadithSanadTakhrij'
  | 'islamhouseLibrary'
  | 'islamicSirahHistory'
  | 'islamicFiqhAqidah'
  | 'arabicIslamicLexicon'
  | 'islamicLiveChannels'
  | 'quranicPropheticDuas'
  | 'islamicZakatMawarith';

export const EXTENDED_ISLAMIC_TOOL_KEYS: ExtendedIslamicToolKey[] = [
  'quranAsbabNuzul',
  'quranTajweed',
  'quranTadabbur',
  'quranMushafPages',
  'hadithSanadTakhrij',
  'islamhouseLibrary',
  'islamicSirahHistory',
  'islamicFiqhAqidah',
  'arabicIslamicLexicon',
  'islamicLiveChannels',
  'quranicPropheticDuas',
  'islamicZakatMawarith',
];

export const EXTENDED_ISLAMIC_TOOL_LABELS_AR: Record<string, string> = {
  quran_asbab_nuzul: 'أسباب النزول ومقاصد السور (الواحدي / الدر المنثور / Quran.com)',
  quran_tajweed_rules: 'أحكام التجويد وتفصيل مخارج الآية (AlQuran Tajweed)',
  quran_tadabbur_and_topics: 'التدبر والعمل والتفسير الصوتي (Tadabbur & MP3Quran)',
  quran_mushaf_page_image: 'صفحات المصحف الشريف المصورة (1–604)',
  hadith_sanad_and_takhrij: 'تخريج الحديث والأسانيد ودرجات المحدثين',
  islamic_library_islamhouse: 'المكتبة الإسلامية الشاملة وخطب وفتاوى (IslamHouse API)',
  islamic_sirah_and_history: 'السيرة النبوية والصحابة والتاريخ الإسلامي',
  islamic_fiqh_and_aqidah_library: 'موسوعة الفقه والعقيدة والمذاهب والفتاوى',
  arabic_islamic_lexicon: 'المعجم العربي والشرعي وتأصيل المصطلحات',
  islamic_live_channels_and_lectures: 'قناتا القرآن والسنة المباشرتان والدروس الصوتية والمرئية',
  islamic_duas_and_adhkar: 'موسوعة الأذكار الصوتية والأدعية القرآنية والنبوية',
  islamic_zakat_and_inheritance: 'الحاسبة الشرعية للزكاة والمواريث والفرائض',
};

export const EXTENDED_TOOL_FUNCTION_TO_KEY: Record<string, ExtendedIslamicToolKey> = {
  quran_asbab_nuzul: 'quranAsbabNuzul',
  quran_tajweed_rules: 'quranTajweed',
  quran_tadabbur_and_topics: 'quranTadabbur',
  quran_mushaf_page_image: 'quranMushafPages',
  hadith_sanad_and_takhrij: 'hadithSanadTakhrij',
  islamic_library_islamhouse: 'islamhouseLibrary',
  islamic_sirah_and_history: 'islamicSirahHistory',
  islamic_fiqh_and_aqidah_library: 'islamicFiqhAqidah',
  arabic_islamic_lexicon: 'arabicIslamicLexicon',
  islamic_live_channels_and_lectures: 'islamicLiveChannels',
  islamic_duas_and_adhkar: 'quranicPropheticDuas',
  islamic_zakat_and_inheritance: 'islamicZakatMawarith',
};

const extCache = new Map<string, { expiresAt: number; data: unknown }>();

async function fetchJsonCached<T>(url: string, ttlMs = 15 * 60 * 1000, timeoutMs = 12000): Promise<T> {
  const now = Date.now();
  const hit = extCache.get(url);
  if (hit && hit.expiresAt > now) {
    return hit.data as T;
  }
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Midad-Quran-Sunnah-Tools/1.0',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} from ${url}`);
  }
  const data = (await resp.json()) as T;
  extCache.set(url, { expiresAt: now + ttlMs, data });
  return data;
}

function normalizeAr(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ـ/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildExtendedIslamicDeclarations(
  isEnabledFn: (key: ExtendedIslamicToolKey) => boolean,
): FunctionDeclaration[] {
  const decls: FunctionDeclaration[] = [];

  if (isEnabledFn('quranAsbabNuzul')) {
    decls.push({
      name: 'quran_asbab_nuzul',
      description:
        'Retrieve Asbab al-Nuzul (reasons/occasions of revelation by Imam al-Wahidi + Al-Durr al-Manthur) for a specific Surah:Ayah AND retrieve Surah overview, naming reason, virtues, and themes via Quran.com v4.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          surah: { type: Type.INTEGER, description: 'Surah number (1-114).' },
          ayah: { type: Type.INTEGER, description: 'Optional Ayah number for specific revelation occasion.' },
        },
        required: ['surah'],
      },
    });
  }

  if (isEnabledFn('quranTajweed')) {
    decls.push({
      name: 'quran_tajweed_rules',
      description:
        'Analyze an Ayah or Surah snippet with detailed Tajweed rule annotations (Ghunnah, Idgham, Ikhfa, Iqlab, Madd Muttasil/Munfasil/Lazim, Qalqalah, Hamzat Wasl, Lam Shamsiyyah) using AlQuran Cloud quran-tajweed API.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          reference: { type: Type.STRING, description: 'Ayah reference like "2:255" or "112:1", or global ayah number.' },
        },
        required: ['reference'],
      },
    });
  }

  if (isEnabledFn('quranTadabbur')) {
    decls.push({
      name: 'quran_tadabbur_and_topics',
      description:
        'Fetch practical Quran Tadabbur & Action points (التدبر والعمل), audio Tafsir summaries (الخلاصة من تفسير الطبري), and Tadabbur audio/video reflections via spa5k/tafsir_api and MP3Quran v3.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          surah: { type: Type.INTEGER, description: 'Surah number (1-114).' },
          ayah: { type: Type.INTEGER, description: 'Optional Ayah number for Tadabbur wa Amal.' },
          includeAudioTafsir: { type: Type.BOOLEAN, description: 'Fetch MP3Quran audio tafsir tracks for the Surah.' },
          includeTadabburMedia: { type: Type.BOOLEAN, description: 'Fetch MP3Quran Tadabbur video/audio cards.' },
        },
        required: ['surah'],
      },
    });
  }

  if (isEnabledFn('quranMushafPages')) {
    decls.push({
      name: 'quran_mushaf_page_image',
      description:
        'Fetch high-resolution Mushaf Madinah page image (pages 1-604) along with the Surah/Ayah text on that page, displaying the Mushaf page directly to the user.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          page: { type: Type.INTEGER, description: 'Mushaf page number (1-604).' },
        },
        required: ['page'],
      },
    });
  }

  if (isEnabledFn('hadithSanadTakhrij')) {
    decls.push({
      name: 'hadith_sanad_and_takhrij',
      description:
        'Perform Hadith Takhrij (تخريج الحديث), locate parallel narrations across canonical collections (Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasai, Ibn Majah, Ahmad, Darimi), and gather scholarly gradings from Fawaz Hadith API & HadeethEnc.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Distinctive Arabic text phrase from the Hadith matn.' },
          limit: { type: Type.INTEGER, description: 'Max narrations per source (default 5).' },
        },
        required: ['query'],
      },
    });
  }

  if (isEnabledFn('islamhouseLibrary')) {
    decls.push({
      name: 'islamic_library_islamhouse',
      description:
        'Browse and query the open-source IslamHouse.com v3 Islamic library (books PDF, fatwas, articles, khutbas, audios, videos, category tree, and full item metadata).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description: 'browse | categories | get_category | get_item | filter_by_keyword',
          },
          itemType: {
            type: Type.STRING,
            description: 'showall | books | fatwa | articles | audios | videos | khotab',
          },
          keyword: { type: Type.STRING, description: 'Optional Arabic filter keyword across titles/descriptions.' },
          categoryId: { type: Type.STRING, description: 'Category source_id for get_category.' },
          itemId: { type: Type.STRING, description: 'Item ID for get_item.' },
          page: { type: Type.INTEGER, description: 'Page number (default 1).' },
        },
        required: ['action'],
      },
    });
  }

  if (isEnabledFn('islamicSirahHistory')) {
    decls.push({
      name: 'islamic_sirah_and_history',
      description:
        'Research the Prophetic Biography (السيرة النبوية), Companions (الصحابة), Battles (الغزوات), Caliphs, Scholars, and Islamic Civilization history using Arabic Wikipedia Open API & IslamHouse.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          topic: { type: Type.STRING, description: 'Sirah event, Companion name, Scholar, Battle, or Historical topic in Arabic.' },
          includeFullExtract: { type: Type.BOOLEAN, description: 'Fetch full readable encyclopedic extract of top match.' },
        },
        required: ['topic'],
      },
    });
  }

  if (isEnabledFn('islamicFiqhAqidah')) {
    decls.push({
      name: 'islamic_fiqh_and_aqidah_library',
      description:
        'Fetch open-source Fiqh, Usul al-Fiqh, Aqidah, Comparative Madhhab, and Fatwa resources & downloadable books/fatwas from IslamHouse Categories & Fatwa API.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          domain: {
            type: Type.STRING,
            description: 'aqidah | fiqh | fatwa | family | transactions | ethics | all',
          },
          keyword: { type: Type.STRING, description: 'Optional Arabic topic filter (e.g. الصيام, الزكاة, البيع, التوحيد).' },
        },
      },
    });
  }

  if (isEnabledFn('arabicIslamicLexicon')) {
    decls.push({
      name: 'arabic_islamic_lexicon',
      description:
        'Look up Classical Arabic lexical meanings, morphological roots (الجذر اللغوي), and Islamic jurisprudential/theological terminology via Arabic Wiktionary & Wikipedia.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING, description: 'Arabic word, root, or Islamic technical term (e.g. التقوى، الفطرة، الاجتهاد).' },
        },
        required: ['term'],
      },
    });
  }

  if (isEnabledFn('islamicLiveChannels')) {
    decls.push({
      name: 'islamic_live_channels_and_lectures',
      description:
        'Fetch official Live TV streams for Makkah Quran Channel & Madinah Sunnah Channel (MP3Quran Live TV) plus recent Islamic audio lectures and Friday Khutbas from IslamHouse.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          includeLectures: { type: Type.BOOLEAN, description: 'Include recent lectures and Friday sermons from IslamHouse.' },
          includeVideos: { type: Type.BOOLEAN, description: 'Include recent Quran recitation videos from MP3Quran.' },
        },
      },
    });
  }

  if (isEnabledFn('quranicPropheticDuas')) {
    decls.push({
      name: 'islamic_duas_and_adhkar',
      description:
        'Search and retrieve authentic Prophetic & Quranic Duas and daily Adhkar with exact repetition counts and playable MP3 audio links (via rn0x/Adhkar-json & AlQuran Cloud Rabbana Duas).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          mode: { type: Type.STRING, description: 'adhkar_search | adhkar_categories | quran_rabbana_duas' },
          query: { type: Type.STRING, description: 'Keyword or category name (e.g. الصباح، السفر، الهم، الاستغفار).' },
        },
        required: ['mode'],
      },
    });
  }

  if (isEnabledFn('islamicZakatMawarith')) {
    decls.push({
      name: 'islamic_zakat_and_inheritance',
      description:
        'Exact Shariah calculator for: (1) Zakat on cash, gold/silver, trade goods, investments, agriculture, and Zakat al-Fitr (85g gold / 595g silver nisab); AND (2) Islamic Inheritance (المواريث والفرائض) with exact Quranic Faraid shares, Asabah, Awl, and Radd.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          calculationType: { type: Type.STRING, description: 'zakat | inheritance' },
          cashAmount: { type: Type.NUMBER, description: 'Cash & savings amount.' },
          goldGrams: { type: Type.NUMBER, description: 'Pure gold equivalent in grams.' },
          silverGrams: { type: Type.NUMBER, description: 'Silver in grams.' },
          tradeInventory: { type: Type.NUMBER, description: 'Net trade goods/inventory value.' },
          investmentsValue: { type: Type.NUMBER, description: 'Zakatable stocks/investments value.' },
          debtsOwed: { type: Type.NUMBER, description: 'Immediate deductible debts.' },
          goldPricePerGram: { type: Type.NUMBER, description: 'Price of 1g 24k gold in user currency.' },
          silverPricePerGram: { type: Type.NUMBER, description: 'Price of 1g silver in user currency.' },
          nisabStandard: { type: Type.STRING, description: 'gold (85g) or silver (595g, default conservative).' },
          estateValue: { type: Type.NUMBER, description: 'Total estate value for inheritance.' },
          wasiyyah: { type: Type.NUMBER, description: 'Valid bequest amount (capped at 1/3 after debts).' },
          husband: { type: Type.BOOLEAN, description: 'Whether deceased left a husband.' },
          wifeCount: { type: Type.INTEGER, description: 'Number of surviving wives (0-4).' },
          sons: { type: Type.INTEGER, description: 'Number of sons.' },
          daughters: { type: Type.INTEGER, description: 'Number of daughters.' },
          father: { type: Type.BOOLEAN, description: 'Whether father is alive.' },
          mother: { type: Type.BOOLEAN, description: 'Whether mother is alive.' },
          fullBrothers: { type: Type.INTEGER, description: 'Number of full brothers.' },
          fullSisters: { type: Type.INTEGER, description: 'Number of full sisters.' },
          maternalSiblings: { type: Type.INTEGER, description: 'Total maternal brothers/sisters.' },
        },
        required: ['calculationType'],
      },
    });
  }

  return decls;
}

const TAJWEED_CODE_LABELS: Record<string, string> = {
  h: 'همزة وصل (Hamzat Wasl)',
  l: 'لام شمسية (Lam Shamsiyyah)',
  n: 'مد طبيعي / ألف خنجرية (Madd Tabi\'i)',
  p: 'مد جائز منفصل (Madd Jaiz Munfasil)',
  o: 'مد واجب متصل (Madd Wajib Muttasil)',
  m: 'مد لازم (Madd Lazim)',
  q: 'قلقلة (Qalqalah)',
  a: 'إدغام بغنة (Idgham bi-Ghunnah)',
  u: 'إدغام بغير غنة (Idgham bila-Ghunnah)',
  i: 'إقلاب (Iqlab)',
  f: 'إخفاء حقيقي (Ikhfa Haqiqi)',
  c: 'إخفاء شفوي (Ikhfa Shafawi)',
  w: 'إدغام شفوي / متماثلين (Idgham Shafawi)',
  g: 'غنة حركتان (Ghunnah)',
  s: 'سكت (Saktah)',
};

function parseTajweedSegments(rawText: string): {
  cleanText: string;
  rules: Array<{ ruleCode: string; ruleName: string; segment: string }>;
} {
  const rules: Array<{ ruleCode: string; ruleName: string; segment: string }> = [];
  // Matches AlQuran Cloud pattern [code(:id)?[segment]] or [code[segment]]
  const cleanText = rawText.replace(/\[([a-z]+)(?::\d+)?\[([^\]]*)\]/gi, (_full, code: string, seg: string) => {
    const lc = code.toLowerCase();
    rules.push({
      ruleCode: lc,
      ruleName: TAJWEED_CODE_LABELS[lc] || `حكم (${lc})`,
      segment: seg,
    });
    return seg;
  });
  return { cleanText: cleanText.replace(/\[[^\]]*\]/g, ''), rules };
}

function computeInheritanceShares(args: Record<string, unknown>) {
  const grossEstate = Math.max(0, Number(args.estateValue || 0));
  const debts = Math.max(0, Number(args.debtsOwed || 0));
  const afterDebts = Math.max(0, grossEstate - debts);
  const rawWasiyyah = Math.max(0, Number(args.wasiyyah || 0));
  const maxWasiyyah = afterDebts / 3;
  const appliedWasiyyah = Math.min(rawWasiyyah, maxWasiyyah);
  const netEstate = Math.max(0, afterDebts - appliedWasiyyah);

  const husband = Boolean(args.husband);
  const wifeCount = Math.max(0, Math.min(4, Math.floor(Number(args.wifeCount || 0))));
  const sons = Math.max(0, Math.floor(Number(args.sons || 0)));
  const daughters = Math.max(0, Math.floor(Number(args.daughters || 0)));
  const father = Boolean(args.father);
  const mother = Boolean(args.mother);
  const fullBrothers = Math.max(0, Math.floor(Number(args.fullBrothers || 0)));
  const fullSisters = Math.max(0, Math.floor(Number(args.fullSisters || 0)));
  const maternalSiblings = Math.max(0, Math.floor(Number(args.maternalSiblings || 0)));

  const hasDescendants = sons > 0 || daughters > 0;
  const hasMaleDescendant = sons > 0;
  const totalSiblings = fullBrothers + fullSisters + maternalSiblings;

  type ShareItem = {
    heir: string;
    count: number;
    type: 'فرض' | 'تعصيب' | 'فرض + تعصيب' | 'محجوب';
    fractionNum: number;
    fractionDen: number;
    percentage: number;
    amount: number;
    note?: string;
  };

  // Use base 2400 common denominator for crisp exact arithmetic
  const BASE = 2400;
  const shares: Array<{
    heir: string;
    count: number;
    units: number;
    isSpouse?: boolean;
    asabahWeight?: number;
    fixedDesc?: string;
    blockedReason?: string;
  }> = [];

  if (husband) {
    const units = hasDescendants ? BASE / 4 : BASE / 2;
    shares.push({
      heir: 'الزوج',
      count: 1,
      units,
      isSpouse: true,
      fixedDesc: hasDescendants ? '1/4 (لوجود الفرع الوارث)' : '1/2 (لعدم وجود الفرع الوارث)',
    });
  } else if (wifeCount > 0) {
    const units = hasDescendants ? BASE / 8 : BASE / 4;
    shares.push({
      heir: wifeCount > 1 ? `الزوجات (${wifeCount})` : 'الزوجة',
      count: wifeCount,
      units,
      isSpouse: true,
      fixedDesc: hasDescendants ? '1/8 (لوجود الفرع الوارث)' : '1/4 (لعدم وجود الفرع الوارث)',
    });
  }

  // Umariyyatayn special case check: only Spouse + Father + Mother (no descendants, siblings < 2)
  const isUmariyyah =
    (husband || wifeCount > 0) &&
    father &&
    mother &&
    !hasDescendants &&
    totalSiblings === 0;

  if (mother) {
    if (isUmariyyah) {
      const spouseUnits = shares.reduce((s, x) => s + (x.isSpouse ? x.units : 0), 0);
      const remainder = BASE - spouseUnits;
      shares.push({
        heir: 'الأم',
        count: 1,
        units: remainder / 3,
        fixedDesc: '1/3 الباقي بعد فرض أحد الزوجين (المسألة العمرية)',
      });
    } else if (hasDescendants || totalSiblings >= 2) {
      shares.push({
        heir: 'الأم',
        count: 1,
        units: BASE / 6,
        fixedDesc: '1/6 (لوجود الفرع الوارث أو جمع من الإخوة)',
      });
    } else {
      shares.push({
        heir: 'الأم',
        count: 1,
        units: BASE / 3,
        fixedDesc: '1/3 (لعدم الفرع الوارث وجمع الإخوة)',
      });
    }
  }

  if (father) {
    if (hasMaleDescendant) {
      shares.push({
        heir: 'الأب',
        count: 1,
        units: BASE / 6,
        fixedDesc: '1/6 فرضاً (لوجود الابن)',
      });
    } else if (daughters > 0) {
      shares.push({
        heir: 'الأب',
        count: 1,
        units: BASE / 6,
        asabahWeight: 1,
        fixedDesc: '1/6 فرضاً + الباقي تعصيباً إن وجد',
      });
    } else {
      shares.push({
        heir: 'الأب',
        count: 1,
        units: 0,
        asabahWeight: 1,
        fixedDesc: 'عصبة بالنفس (يأخذ الباقي)',
      });
    }
  }

  if (sons > 0) {
    const totalWeight = sons * 2 + daughters;
    shares.push({
      heir: sons > 1 ? `الأبناء (${sons})` : 'الابن',
      count: sons,
      units: 0,
      asabahWeight: (sons * 2) / totalWeight,
      fixedDesc: daughters > 0 ? 'تعصيب بالغير للذكر مثل حظ الأنثيين' : 'تعصيب بالنفس بالتساوي',
    });
    if (daughters > 0) {
      shares.push({
        heir: daughters > 1 ? `البنات (${daughters})` : 'البنت',
        count: daughters,
        units: 0,
        asabahWeight: daughters / totalWeight,
        fixedDesc: 'تعصيب بالغير مع الابن',
      });
    }
  } else if (daughters > 0) {
    const units = daughters === 1 ? BASE / 2 : (BASE * 2) / 3;
    shares.push({
      heir: daughters > 1 ? `البنات (${daughters})` : 'البنت',
      count: daughters,
      units,
      fixedDesc: daughters === 1 ? '1/2 فرضاً (بنت واحدة)' : '2/3 فرضاً (بنتان فأكثر)',
    });
  }

  // Siblings
  const siblingsBlockedBy = father ? 'الأب' : hasMaleDescendant ? 'الابن' : '';
  if (maternalSiblings > 0) {
    if (father || hasDescendants) {
      shares.push({
        heir: `الإخوة لأم (${maternalSiblings})`,
        count: maternalSiblings,
        units: 0,
        blockedReason: `محجوب بوجود ${father ? 'الأب' : 'الفرع الوارث'}`,
      });
    } else {
      shares.push({
        heir: maternalSiblings === 1 ? 'أخ/أخت لأم' : `الإخوة لأم (${maternalSiblings})`,
        count: maternalSiblings,
        units: maternalSiblings === 1 ? BASE / 6 : BASE / 3,
        fixedDesc: maternalSiblings === 1 ? '1/6 (كلالة)' : '1/3 بالتساوي بينهم',
      });
    }
  }

  if (fullBrothers > 0 || fullSisters > 0) {
    if (siblingsBlockedBy) {
      shares.push({
        heir: `الإخوة والأخوات الأشقاء (${fullBrothers + fullSisters})`,
        count: fullBrothers + fullSisters,
        units: 0,
        blockedReason: `محجوب بوجود ${siblingsBlockedBy}`,
      });
    } else if (fullBrothers > 0) {
      const w = fullBrothers * 2 + fullSisters;
      if (fullBrothers > 0) {
        shares.push({
          heir: fullBrothers > 1 ? `الإخوة الأشقاء (${fullBrothers})` : 'الأخ الشقيق',
          count: fullBrothers,
          units: 0,
          asabahWeight: (fullBrothers * 2) / w,
          fixedDesc: fullSisters > 0 ? 'تعصيب بالغير (للذكر مثل حظ الأنثيين)' : 'تعصيب بالنفس',
        });
      }
      if (fullSisters > 0) {
        shares.push({
          heir: fullSisters > 1 ? `الأخوات الشقيقات (${fullSisters})` : 'الأخت الشقيقة',
          count: fullSisters,
          units: 0,
          asabahWeight: fullSisters / w,
          fixedDesc: 'تعصيب بالغير مع الأخ الشقيق',
        });
      }
    } else if (fullSisters > 0) {
      if (daughters > 0) {
        // Sisters become Asabah ma'al Ghayr with daughters
        shares.push({
          heir: fullSisters > 1 ? `الأخوات الشقيقات (${fullSisters})` : 'الأخت الشقيقة',
          count: fullSisters,
          units: 0,
          asabahWeight: 1,
          fixedDesc: 'عصبة مع الغير (مع البنات)',
        });
      } else {
        shares.push({
          heir: fullSisters > 1 ? `الأخوات الشقيقات (${fullSisters})` : 'الأخت الشقيقة',
          count: fullSisters,
          units: fullSisters === 1 ? BASE / 2 : (BASE * 2) / 3,
          fixedDesc: fullSisters === 1 ? '1/2 فرضاً (كلالة)' : '2/3 فرضاً (كلالة)',
        });
      }
    }
  }

  const totalFixedUnits = shares.reduce((acc, s) => acc + s.units, 0);
  const asabahHeirs = shares.filter((s) => (s.asabahWeight || 0) > 0);
  let caseNote = 'مسألة عادلة';
  let divisor = BASE;

  if (totalFixedUnits > BASE) {
    // Awl (العول)
    divisor = totalFixedUnits;
    caseNote = `عول المسألة (زادت الفروض من 100% إلى ${((totalFixedUnits / BASE) * 100).toFixed(1)}% فتنقص الأنصبة بنسبة العول)`;
  } else if (totalFixedUnits < BASE) {
    const remainder = BASE - totalFixedUnits;
    if (asabahHeirs.length > 0) {
      const totalW = asabahHeirs.reduce((acc, s) => acc + (s.asabahWeight || 0), 0);
      for (const ah of asabahHeirs) {
        ah.units += remainder * ((ah.asabahWeight || 0) / totalW);
      }
      caseNote = 'مسألة بالتعصيب (استغرق أصحاب الفروض والعصبة كامل التركة)';
    } else {
      // Radd (الرد) on non-spouse fixed heirs
      const nonSpouseFixed = shares.filter((s) => !s.isSpouse && s.units > 0);
      const nonSpouseUnits = nonSpouseFixed.reduce((acc, s) => acc + s.units, 0);
      if (nonSpouseUnits > 0) {
        for (const rHeir of nonSpouseFixed) {
          rHeir.units += remainder * (rHeir.units / nonSpouseUnits);
        }
        caseNote = 'مسألة فيها ردّ على ذوي الفروض النسبية (دون الزوجين)';
      } else {
        caseNote = 'يوجد باقٍ من التركة يُردّ إلى ذوي الأرحام أو بيت المال';
      }
    }
  }

  const distribution: ShareItem[] = shares.map((s) => {
    if (s.blockedReason) {
      return {
        heir: s.heir,
        count: s.count,
        type: 'محجوب',
        fractionNum: 0,
        fractionDen: 1,
        percentage: 0,
        amount: 0,
        note: s.blockedReason,
      };
    }
    const ratio = s.units / divisor;
    const type: ShareItem['type'] =
      s.asabahWeight && s.fixedDesc?.includes('فرضاً +') ? 'فرض + تعصيب' : s.asabahWeight ? 'تعصيب' : 'فرض';
    return {
      heir: s.heir,
      count: s.count,
      type,
      fractionNum: Number(s.units.toFixed(2)),
      fractionDen: Number(divisor.toFixed(2)),
      percentage: Number((ratio * 100).toFixed(2)),
      amount: Number((netEstate * ratio).toFixed(2)),
      note: s.fixedDesc,
    };
  });

  return {
    grossEstate,
    debts,
    appliedWasiyyah: Number(appliedWasiyyah.toFixed(2)),
    wasiyyahNote: rawWasiyyah > maxWasiyyah ? 'تم تقليص الوصية للحد الشرعي الأقصى (الثلث) إلا إذا أجازها الورثة.' : undefined,
    netEstate: Number(netEstate.toFixed(2)),
    caseNote,
    distribution,
  };
}

export async function executeExtendedIslamicTool(
  name: string,
  args: Record<string, unknown>,
): Promise<{
  responsePayload: Record<string, unknown>;
  summary: string;
  webSources?: Array<{ title: string; uri: string }>;
  artifact?: {
    id: string;
    kind: 'image' | 'audio';
    title: string;
    mimeType?: string;
    dataUrl?: string;
    text?: string;
    meta?: Record<string, unknown>;
  };
}> {
  if (name === 'quran_asbab_nuzul') {
    const surah = Math.max(1, Math.min(114, Number(args.surah || 1)));
    const ayah = typeof args.ayah === 'number' && args.ayah > 0 ? args.ayah : undefined;

    const chapterInfoPromise = fetchJsonCached<any>(
      `https://api.quran.com/api/v4/chapters/${surah}/info?language=ar`,
    ).catch(() => null);

    const chapterMetaPromise = fetchJsonCached<any>(`https://api.quran.com/api/v4/chapters/${surah}?language=ar`).catch(
      () => null,
    );

    const [chapterInfo, chapterMeta] = await Promise.all([chapterInfoPromise, chapterMetaPromise]);

    let asbabWahidi: string | undefined;
    let durrManthur: string | undefined;
    if (ayah) {
      const [w, d] = await Promise.all([
        fetchJsonCached<{ text?: string }>(
          `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/en-asbab-al-nuzul-by-al-wahidi/${surah}/${ayah}.json`,
        ).catch(() => null),
        fetchJsonCached<{ text?: string }>(
          `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-durr-al-manthur/${surah}/${ayah}.json`,
        ).catch(() => null),
      ]);
      asbabWahidi = w?.text;
      durrManthur = d?.text?.slice(0, 5000);
    }

    return {
      responsePayload: {
        ok: true,
        surah,
        ayah,
        chapterMeta: chapterMeta?.chapter || null,
        chapterInfo: chapterInfo?.chapter_info || null,
        wahidiAsbabAlNuzul: asbabWahidi || null,
        alDurrAlManthurNarrations: durrManthur || null,
      },
      summary: ayah
        ? `أسباب النزول ومقاصد السورة للآية ${surah}:${ayah}`
        : `مقاصد ومعلومات سورة ${chapterMeta?.chapter?.name_arabic || surah}`,
      webSources: [{ title: `Quran.com Surah ${surah}`, uri: `https://quran.com/surah/${surah}/info` }],
    };
  }

  if (name === 'quran_tajweed_rules') {
    const ref = String(args.reference || '1:1').trim();
    const json = await fetchJsonCached<any>(
      `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/quran-tajweed`,
    );
    const raw = String(json.data?.text || '');
    const parsed = parseTajweedSegments(raw);
    return {
      responsePayload: {
        ok: true,
        reference: `${json.data?.surah?.number}:${json.data?.numberInSurah}`,
        surahName: json.data?.surah?.name,
        cleanText: parsed.cleanText,
        rawTajweedMarkup: raw,
        detectedRulesCount: parsed.rules.length,
        tajweedRules: parsed.rules,
      },
      summary: `استخراج ${parsed.rules.length} حكماً تجويدياً من ${json.data?.surah?.name || ref}`,
    };
  }

  if (name === 'quran_tadabbur_and_topics') {
    const surah = Math.max(1, Math.min(114, Number(args.surah || 1)));
    const ayah = typeof args.ayah === 'number' && args.ayah > 0 ? args.ayah : 1;

    const tadabburWaAmal = await fetchJsonCached<{ text?: string }>(
      `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/tadabbur-wa-amal/${surah}/${ayah}.json`,
    ).catch(() => null);

    let audioTafsir: any[] | undefined;
    if (args.includeAudioTafsir !== false) {
      const t = await fetchJsonCached<any>(
        `https://www.mp3quran.net/api/v3/tafsir?tafsir=1&language=ar&sura=${surah}`,
      ).catch(() => null);
      audioTafsir = t?.tafasir?.soar?.[String(surah)]?.slice(0, 12);
    }

    let tadabburMedia: any[] | undefined;
    if (args.includeTadabburMedia !== false) {
      const m = await fetchJsonCached<any>(
        `https://mp3quran.net/api/v3/tadabor?sura=${surah}&language=ar`,
      ).catch(() => null);
      tadabburMedia = m?.tadabor?.[String(surah)]?.slice(0, 10);
    }

    return {
      responsePayload: {
        ok: true,
        surah,
        ayah,
        tadabburWaAmalText: tadabburWaAmal?.text?.slice(0, 6000) || null,
        mp3QuranAudioTafsir: audioTafsir || [],
        mp3QuranTadabburClips: tadabburMedia || [],
      },
      summary: `التدبر والعمل والتفسير الصوتي لسورة ${surah} (آية ${ayah})`,
    };
  }

  if (name === 'quran_mushaf_page_image') {
    const page = Math.max(1, Math.min(604, Math.floor(Number(args.page || 1))));
    const padded = String(page).padStart(3, '0');
    const imageUrl = `https://cdn.jsdelivr.net/gh/GovarJabbar/Quran-PNG@master/${padded}.png`;

    const pageData = await fetchJsonCached<any>(
      `https://api.alquran.cloud/v1/page/${page}/quran-uthmani`,
    ).catch(() => null);
    const ayahs: any[] = pageData?.data?.ayahs || [];
    const surahNames = Array.from(new Set(ayahs.map((a) => a.surah?.name).filter(Boolean)));

    return {
      responsePayload: {
        ok: true,
        page,
        imageUrl,
        surahsOnPage: surahNames,
        ayahsCount: ayahs.length,
        firstAyah: ayahs[0] ? `${ayahs[0].surah?.number}:${ayahs[0].numberInSurah}` : undefined,
        lastAyah: ayahs.length > 0 ? `${ayahs[ayahs.length - 1].surah?.number}:${ayahs[ayahs.length - 1].numberInSurah}` : undefined,
      },
      summary: `صفحة المصحف رقم ${page} (${surahNames.join('، ') || 'القرآن الكريم'})`,
      artifact: {
        id: `art-mushaf-${page}-${Date.now()}`,
        kind: 'image',
        title: `المصحف الشريف — صفحة ${page} (${surahNames.join(' · ')})`,
        mimeType: 'image/png',
        dataUrl: imageUrl,
      },
    };
  }

  if (name === 'hadith_sanad_and_takhrij') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('نص الحديث أو طرفه مطلوب للتخريج.');
    const normQ = normalizeAr(query);
    const limit = Math.max(1, Math.min(10, Number(args.limit || 4)));

    const canonicalBooks = ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik'];
    const takhrijResults: Array<{ book: string; bookName: string; hadithNumber: number; text: string; grades?: unknown }> = [];

    await Promise.all(
      canonicalBooks.map(async (book) => {
        try {
          const data = await fetchJsonCached<{
            metadata?: { name?: string };
            hadiths?: Array<{ hadithnumber: number; text: string; grades?: unknown }>;
          }>(`https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-${book}.min.json`, 30 * 60 * 1000, 18000);
          let count = 0;
          for (const h of data.hadiths || []) {
            if (count >= limit) break;
            if (normalizeAr(h.text || '').includes(normQ)) {
              takhrijResults.push({
                book,
                bookName: data.metadata?.name || book,
                hadithNumber: h.hadithnumber,
                text: h.text,
                grades: h.grades,
              });
              count += 1;
            }
          }
        } catch {
          // ignore book timeout
        }
      }),
    );

    // Check HadeethEnc grading & explanations for first root categories
    const hadeethEncHits: any[] = [];
    try {
      const cats = await fetchJsonCached<Array<{ id: string; title: string }>>(
        'https://hadeethenc.com/api/v1/categories/roots/?language=ar',
      );
      for (const cat of cats.slice(0, 6)) {
        if (hadeethEncHits.length >= 4) break;
        const list = await fetchJsonCached<{ data?: Array<{ id: string; title: string }> }>(
          `https://hadeethenc.com/api/v1/hadeeths/list/?language=ar&category_id=${encodeURIComponent(cat.id)}&page=1&per_page=50`,
        ).catch(() => ({ data: [] }));
        for (const item of list.data || []) {
          if (normalizeAr(item.title || '').includes(normQ)) {
            const detail = await fetchJsonCached<any>(
              `https://hadeethenc.com/api/v1/hadeeths/one/?language=ar&id=${encodeURIComponent(item.id)}`,
            ).catch(() => null);
            if (detail) {
              hadeethEncHits.push({
                id: detail.id,
                title: detail.title,
                hadeeth: detail.hadeeth,
                attribution: detail.attribution,
                grade: detail.grade,
                explanation: detail.explanation,
              });
            }
            if (hadeethEncHits.length >= 4) break;
          }
        }
      }
    } catch {
      // optional
    }

    return {
      responsePayload: {
        ok: true,
        query,
        takhrijCount: takhrijResults.length,
        canonicalNarrations: takhrijResults,
        hadeethEncGradings: hadeethEncHits,
      },
      summary: `تخريج الحديث: ${takhrijResults.length} رواية في الكتب السبعة و${hadeethEncHits.length} في HadeethEnc`,
    };
  }

  if (name === 'islamic_library_islamhouse') {
    const action = String(args.action || 'browse').toLowerCase();
    const page = Math.max(1, Number(args.page || 1));

    if (action === 'categories') {
      const cats = await fetchJsonCached<any[]>(
        'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/categories/showall/ar/json',
        30 * 60 * 1000,
      );
      const q = typeof args.keyword === 'string' ? normalizeAr(args.keyword) : '';
      const filtered = q
        ? cats.filter(
            (c) =>
              normalizeAr(c.title || '').includes(q) ||
              normalizeAr(c.shortdescription || '').includes(q),
          )
        : cats;
      return {
        responsePayload: { ok: true, count: filtered.length, categories: filtered.slice(0, 40) },
        summary: `شجرة تصنيفات IslamHouse (${filtered.length} تصنيفاً)`,
        webSources: [{ title: 'IslamHouse.com', uri: 'https://islamhouse.com/ar' }],
      };
    }

    if (action === 'get_item') {
      const id = String(args.itemId || '').trim();
      if (!id) throw new Error('معرّف المادة itemId مطلوب.');
      const item = await fetchJsonCached<any>(
        `https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/get-item/${encodeURIComponent(id)}/ar/json`,
      );
      return {
        responsePayload: { ok: true, item },
        summary: `تفاصيل مادة IslamHouse: ${item.title || id}`,
        webSources: [{ title: item.title || 'IslamHouse Item', uri: `https://islamhouse.com/ar/item/${id}` }],
      };
    }

    if (action === 'get_category') {
      const catId = String(args.categoryId || '86219').trim();
      const resp = await fetchJsonCached<any>(
        `https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/categories/viewcat/${encodeURIComponent(catId)}/ar/showall/json`,
      );
      return {
        responsePayload: { ok: true, categoryId: catId, content: resp },
        summary: `محتويات التصنيف ${catId} من IslamHouse`,
      };
    }

    const itemType = ['books', 'fatwa', 'articles', 'audios', 'videos', 'khotab', 'showall'].includes(
      String(args.itemType || 'showall'),
    )
      ? String(args.itemType || 'showall')
      : 'showall';
    const kw = typeof args.keyword === 'string' ? normalizeAr(args.keyword) : '';
    const batchSize = kw ? 50 : 20;
    const data = await fetchJsonCached<{ data?: any[] }>(
      `https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/${itemType}/ar/ar/${page}/${batchSize}/json`,
    );
    let items = (data.data || []).map((i) => ({
      id: i.id,
      title: i.title,
      type: i.type,
      description: i.description,
      authors: (i.prepared_by || []).map((a: any) => a.title),
      attachments: i.attachments,
      url: `https://islamhouse.com/ar/item/${i.id}`,
    }));
    if (kw) {
      items = items.filter(
        (i) =>
          normalizeAr(i.title || '').includes(kw) ||
          normalizeAr(i.description || '').includes(kw),
      );
    }
    return {
      responsePayload: { ok: true, itemType, page, count: items.length, items: items.slice(0, 20) },
      summary: `مكتبة IslamHouse (${itemType}): ${items.length} مادة`,
      webSources: items.slice(0, 5).map((i) => ({ title: i.title, uri: i.url })),
    };
  }

  if (name === 'islamic_sirah_and_history') {
    const topic = String(args.topic || '').trim();
    if (!topic) throw new Error('موضوع السيرة أو التاريخ الإسلامي مطلوب.');

    const searchJson = await fetchJsonCached<any>(
      `https://ar.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        topic,
      )}&srlimit=6&format=json&utf8=1`,
    );
    const hits = (searchJson.query?.search || []).map((s: any) => ({
      title: s.title,
      pageid: s.pageid,
      snippet: String(s.snippet || '').replace(/<[^>]+>/g, ''),
      url: `https://ar.wikipedia.org/wiki/${encodeURIComponent(String(s.title).replace(/ /g, '_'))}`,
    }));

    let topExtract: string | undefined;
    if (args.includeFullExtract !== false && hits[0]) {
      const ext = await fetchJsonCached<any>(
        `https://ar.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=false&explaintext=1&exchars=9000&titles=${encodeURIComponent(
          hits[0].title,
        )}&format=json&utf8=1`,
      ).catch(() => null);
      const pages = ext?.query?.pages || {};
      const firstPage = Object.values(pages)[0] as any;
      topExtract = firstPage?.extract;
    }

    return {
      responsePayload: {
        ok: true,
        topic,
        matches: hits,
        topArticleTitle: hits[0]?.title,
        topArticleExtract: topExtract,
      },
      summary: `مصادر السيرة والتاريخ الإسلامي لـ "${topic}" (${hits.length} مقالات)`,
      webSources: hits.slice(0, 4).map((h: any) => ({ title: h.title, uri: h.url })),
    };
  }

  if (name === 'islamic_fiqh_and_aqidah_library') {
    const domain = String(args.domain || 'all').toLowerCase();
    const keyword = typeof args.keyword === 'string' ? normalizeAr(args.keyword) : '';

    const [fatwas, books, articles] = await Promise.all([
      fetchJsonCached<{ data?: any[] }>(
        'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/fatwa/ar/ar/1/35/json',
      ).catch(() => ({ data: [] })),
      fetchJsonCached<{ data?: any[] }>(
        'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/books/ar/ar/1/35/json',
      ).catch(() => ({ data: [] })),
      fetchJsonCached<{ data?: any[] }>(
        'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/articles/ar/ar/1/35/json',
      ).catch(() => ({ data: [] })),
    ]);

    const combined = [...(fatwas.data || []), ...(books.data || []), ...(articles.data || [])].map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      description: item.description,
      attachments: item.attachments,
      url: `https://islamhouse.com/ar/item/${item.id}`,
    }));

    const domainKeywords: Record<string, string[]> = {
      aqidah: ['عقيدة', 'توحيد', 'شرك', 'ايمان', 'اسماء', 'صفات'],
      fiqh: ['فقه', 'صلاة', 'زكاة', 'صوم', 'حج', 'طهارة', 'مذهب'],
      fatwa: ['فتوى', 'حكم', 'يجوز', 'شبهات'],
      family: ['اسرة', 'نكاح', 'زواج', 'طلاق', 'تربية'],
      transactions: ['بيع', 'ربا', 'معاملات', 'تجارة', 'مال'],
      ethics: ['اخلاق', 'اداب', 'رقائق', 'تزكية', 'توبة'],
    };

    const filtered = combined.filter((item) => {
      const hay = normalizeAr(`${item.title || ''} ${item.description || ''}`);
      if (keyword && !hay.includes(keyword)) return false;
      if (domain !== 'all' && domain in domainKeywords) {
        if (domain === 'fatwa' && item.type === 'fatwa') return true;
        return domainKeywords[domain].some((k) => hay.includes(normalizeAr(k)));
      }
      return true;
    });

    const resultList = (filtered.length > 0 ? filtered : combined).slice(0, 18);
    return {
      responsePayload: { ok: true, domain, keyword: args.keyword || null, count: resultList.length, resources: resultList },
      summary: `المكتبة الفقهية والعقدية (${resultList.length} مرجعاً من IslamHouse)`,
      webSources: resultList.slice(0, 5).map((r) => ({ title: r.title, uri: r.url })),
    };
  }

  if (name === 'arabic_islamic_lexicon') {
    const term = String(args.term || '').trim();
    if (!term) throw new Error('الكلمة أو المصطلح مطلوب.');

    const [wikt, wiki] = await Promise.all([
      fetchJsonCached<any>(
        `https://ar.wiktionary.org/w/api.php?action=query&prop=extracts&explaintext=1&exchars=5000&titles=${encodeURIComponent(
          term,
        )}&format=json&utf8=1`,
      ).catch(() => null),
      fetchJsonCached<any>(
        `https://ar.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=true&explaintext=1&exchars=4000&titles=${encodeURIComponent(
          term,
        )}&format=json&utf8=1`,
      ).catch(() => null),
    ]);

    const wiktPage = Object.values(wikt?.query?.pages || {})[0] as any;
    const wikiPage = Object.values(wiki?.query?.pages || {})[0] as any;

    return {
      responsePayload: {
        ok: true,
        term,
        wiktionaryDefinition: wiktPage?.missing === '' ? null : wiktPage?.extract || null,
        encyclopediaDefinition: wikiPage?.missing === '' ? null : wikiPage?.extract || null,
      },
      summary: `المعجم اللغوي والشرعي لمصطلح "${term}"`,
      webSources: [
        { title: `ويكاموس: ${term}`, uri: `https://ar.wiktionary.org/wiki/${encodeURIComponent(term)}` },
        { title: `ويكيبيديا: ${term}`, uri: `https://ar.wikipedia.org/wiki/${encodeURIComponent(term)}` },
      ],
    };
  }

  if (name === 'islamic_live_channels_and_lectures') {
    const [recVideos, lectures, khutbas] = await Promise.all([
      args.includeVideos !== false
        ? fetchJsonCached<{ videos?: any[] }>('https://mp3quran.net/api/v3/videos?language=ar').catch(() => ({
            videos: [],
          }))
        : Promise.resolve({ videos: [] }),
      args.includeLectures !== false
        ? fetchJsonCached<{ data?: any[] }>(
            'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/audios/ar/ar/1/10/json',
          ).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
      args.includeLectures !== false
        ? fetchJsonCached<{ data?: any[] }>(
            'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main/khotab/ar/ar/1/10/json',
          ).catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
    ]);

    const verifiedLiveTv = [
      {
        id: 'quran_makkah',
        name: 'قناة القرآن الكريم المباشرة — المسجد الحرام (مكة المكرمة)',
        url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_quran/hls_roku/index.m3u8',
      },
      {
        id: 'sunnah_madinah',
        name: 'قناة السنة النبوية المباشرة — المسجد النبوي (المدينة المنورة)',
        url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
      },
      {
        id: 'quran_radio_tv',
        name: 'إذاعة القرآن الكريم السعودية المباشرة',
        url: 'https://live.kwikmotion.com/sbrksaquranradiolive/srpksaquranradio/playlist.m3u8',
      },
    ];

    return {
      responsePayload: {
        ok: true,
        liveTvChannels: verifiedLiveTv,
        recitationVideosSample: (recVideos.videos || []).slice(0, 10),
        audioLectures: (lectures.data || []).map((a) => ({
          id: a.id,
          title: a.title,
          attachments: a.attachments,
          url: `https://islamhouse.com/ar/item/${a.id}`,
        })),
        fridayKhutbas: (khutbas.data || []).map((k) => ({
          id: k.id,
          title: k.title,
          attachments: k.attachments,
          url: `https://islamhouse.com/ar/item/${k.id}`,
        })),
      },
      summary: `القنوات المباشرة الموثقة (${verifiedLiveTv.length}) والخطب والدروس الصوتية`,
    };
  }

  if (name === 'islamic_duas_and_adhkar') {
    const mode = String(args.mode || 'adhkar_search').toLowerCase();
    const q = typeof args.query === 'string' ? args.query.trim() : '';
    const normQ = normalizeAr(q);

    if (mode === 'quran_rabbana_duas') {
      const searchRes = await fetchJsonCached<any>(
        'https://api.alquran.cloud/v1/search/ربنا/all/quran-simple-clean',
      ).catch(() => null);
      const matches = (searchRes?.data?.matches || []).slice(0, 25).map((m: any) => ({
        verseKey: `${m.surah?.number}:${m.numberInSurah}`,
        surahName: m.surah?.name,
        text: m.text,
      }));
      return {
        responsePayload: { ok: true, mode, count: matches.length, quranicRabbanaDuas: matches },
        summary: `أدعية "ربّنا" من القرآن الكريم (${matches.length} آية)`,
      };
    }

    const adhkar = await fetchJsonCached<
      Array<{ id: number; category: string; audio?: string; array: Array<{ id: number; text: string; count: number; audio?: string }> }>
    >('https://raw.githubusercontent.com/rn0x/Adhkar-json/main/adhkar.json', 60 * 60 * 1000);

    if (mode === 'adhkar_categories') {
      return {
        responsePayload: {
          ok: true,
          count: adhkar.length,
          categories: adhkar.map((c) => ({ id: c.id, category: c.category, itemsCount: c.array?.length ?? 0 })),
        },
        summary: `تصنيفات موسوعة الأذكار (${adhkar.length} قسماً)`,
      };
    }

    const hits: any[] = [];
    for (const cat of adhkar) {
      if (hits.length >= 4) break;
      const catMatches = !normQ || normalizeAr(cat.category).includes(normQ);
      const itemMatches = (cat.array || []).filter((item) => !normQ || normalizeAr(item.text).includes(normQ));
      if (catMatches || itemMatches.length > 0) {
        const chosen = (catMatches ? cat.array : itemMatches).slice(0, 12).map((item) => ({
          text: item.text,
          repeatCount: item.count,
          audioUrl: item.audio ? `https://raw.githubusercontent.com/rn0x/Adhkar-json/main${item.audio}` : undefined,
        }));
        hits.push({ category: cat.category, items: chosen });
      }
    }

    const firstAudio = hits[0]?.items?.[0]?.audioUrl;
    return {
      responsePayload: { ok: true, query: q, count: hits.length, results: hits },
      summary: `الأذكار والأدعية المأثورة (${hits.length} قسماً)`,
      ...(firstAudio
        ? {
            artifact: {
              id: `art-zikr-${Date.now()}`,
              kind: 'audio' as const,
              title: hits[0].category,
              mimeType: 'audio/mpeg',
              dataUrl: firstAudio,
              text: hits[0]?.items?.[0]?.text,
            },
          }
        : {}),
    };
  }

  if (name === 'islamic_zakat_and_inheritance') {
    const calcType = String(args.calculationType || 'zakat').toLowerCase();
    if (calcType === 'inheritance') {
      const result = computeInheritanceShares(args);
      return {
        responsePayload: { ok: true, calculationType: 'inheritance', ...result },
        summary: `حساب المواريث الشرعية (${result.distribution.length} فئة · ${result.caseNote})`,
      };
    }

    // Zakat Calculation
    const cash = Math.max(0, Number(args.cashAmount || 0));
    const goldGrams = Math.max(0, Number(args.goldGrams || 0));
    const silverGrams = Math.max(0, Number(args.silverGrams || 0));
    const tradeInventory = Math.max(0, Number(args.tradeInventory || 0));
    const investmentsValue = Math.max(0, Number(args.investmentsValue || 0));
    const debts = Math.max(0, Number(args.debtsOwed || 0));
    const goldPrice = Math.max(0, Number(args.goldPricePerGram || 0));
    const silverPrice = Math.max(0, Number(args.silverPricePerGram || 0));

    const goldNisabGrams = 85;
    const silverNisabGrams = 595;
    const goldValue = goldGrams * goldPrice;
    const silverValue = silverGrams * silverPrice;
    const totalZakatableWealth = Math.max(0, cash + goldValue + silverValue + tradeInventory + investmentsValue - debts);

    const std = String(args.nisabStandard || (silverPrice > 0 ? 'silver' : 'gold')).toLowerCase();
    const nisabThreshold =
      std === 'silver' && silverPrice > 0
        ? silverNisabGrams * silverPrice
        : goldPrice > 0
        ? goldNisabGrams * goldPrice
        : null;

    const meetsNisab =
      nisabThreshold !== null
        ? totalZakatableWealth >= nisabThreshold
        : goldGrams >= goldNisabGrams || silverGrams >= silverNisabGrams;

    const zakatDue = meetsNisab ? Number((totalZakatableWealth * 0.025).toFixed(2)) : 0;

    return {
      responsePayload: {
        ok: true,
        calculationType: 'zakat',
        goldNisabGrams,
        silverNisabGrams,
        nisabStandard: std,
        nisabThresholdValue: nisabThreshold,
        totalZakatableWealth: Number(totalZakatableWealth.toFixed(2)),
        meetsNisab,
        zakatRate: '2.5% (ربع العشر)',
        zakatDue,
        zakatFitrPerPerson: 'صاع واحد (≈ 2.5–3 كجم من غالب قوت البلد)',
        needsMetalPriceToConvertCurrency: nisabThreshold === null && cash + tradeInventory + investmentsValue > 0,
      },
      summary: meetsNisab
        ? `الزكاة الواجبة (2.5%): ${zakatDue}`
        : nisabThreshold !== null
        ? 'المبلغ لم يبلغ النصاب الشرعي'
        : 'يرجى تزويد سعر غرام الذهب أو الفضة بالعملة لحساب قيمة النصاب بدقة',
    };
  }

  throw new Error(`أداة إسلامية موسّعة غير معروفة: ${name}`);
}
