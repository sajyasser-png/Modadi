import { Type, type FunctionDeclaration } from '@google/genai';
import {
  buildExtendedIslamicDeclarations,
  executeExtendedIslamicTool,
  EXTENDED_ISLAMIC_TOOL_KEYS,
  EXTENDED_ISLAMIC_TOOL_LABELS_AR,
  EXTENDED_TOOL_FUNCTION_TO_KEY,
  type ExtendedIslamicToolKey,
} from './islamicExtendedTools.ts';

export type IslamicToolKey =
  | 'quranSurahAyah'
  | 'quranSearch'
  | 'quranWordMorphology'
  | 'quranTafsir'
  | 'quranTranslations'
  | 'quranQiraat'
  | 'quranAudio'
  | 'quranMetadata'
  | 'hadithCollections'
  | 'hadithSearch'
  | 'hadeethEnc'
  | 'hadithCatalog'
  | 'hisnAlmuslim'
  | 'prayerTimes'
  | 'qiblaHijri'
  | 'asmaAlHusna'
  | ExtendedIslamicToolKey;

export const ALL_ISLAMIC_TOOL_KEYS: IslamicToolKey[] = [
  'quranSurahAyah',
  'quranSearch',
  'quranWordMorphology',
  'quranTafsir',
  'quranTranslations',
  'quranQiraat',
  'quranAudio',
  'quranMetadata',
  'hadithCollections',
  'hadithSearch',
  'hadeethEnc',
  'hadithCatalog',
  'hisnAlmuslim',
  'prayerTimes',
  'qiblaHijri',
  'asmaAlHusna',
  ...EXTENDED_ISLAMIC_TOOL_KEYS,
];

export const ISLAMIC_TOOL_LABELS_AR: Record<string, string> = {
  quran_get_surah_or_ayah: 'القرآن الكريم: السور والآيات (AlQuran Cloud / Quran.com)',
  quran_search: 'البحث النصي في القرآن الكريم',
  quran_word_morphology: 'التحليل الصرفي وإعراب وغريب القرآن',
  quran_tafsir: 'تفسير القرآن الكريم (55+ تفسيراً مفتوح المصدر)',
  quran_translations: 'ترجمات معاني القرآن (QuranEnc / 440+ إصدار)',
  quran_qiraat_riwayat: 'القراءات والروايات القرآنية (حفص/ورش/قالون/الدوري...)',
  quran_recitations_audio: 'التلاوات الصوتية والإذاعات (MP3Quran / EveryAyah)',
  quran_metadata: 'فهرس السور والأجزاء والسجدات (Metadata)',
  hadith_get_from_collection: 'كتب السنة النبوية التسعة والأربعون النووية',
  hadith_search_collections: 'البحث في دواوين السنة النبوية',
  hadith_encyclopedia_hadeethenc: 'موسوعة الحديث الشريف المترجمة (HadeethEnc)',
  hadith_list_books_and_sections: 'فهارس وأبواب كتب الحديث الشريف',
  azkar_hisn_almuslim: 'حصن المسلم — الأذكار والأدعية المأثورة',
  islamic_prayer_times: 'مواقيت الصلاة الشرعية والتقويم الشهري (AlAdhan)',
  islamic_qibla_and_hijri: 'اتجاه القبلة والتقويم الهجري والمناسبات الإسلامية (AlAdhan)',
  islamic_asma_alhusna: 'أسماء الله الحسنى ومعانيها',
  ...EXTENDED_ISLAMIC_TOOL_LABELS_AR,
};

const TOOL_FUNCTION_TO_KEY: Record<string, IslamicToolKey> = {
  quran_get_surah_or_ayah: 'quranSurahAyah',
  quran_search: 'quranSearch',
  quran_word_morphology: 'quranWordMorphology',
  quran_tafsir: 'quranTafsir',
  quran_translations: 'quranTranslations',
  quran_qiraat_riwayat: 'quranQiraat',
  quran_recitations_audio: 'quranAudio',
  quran_metadata: 'quranMetadata',
  hadith_get_from_collection: 'hadithCollections',
  hadith_search_collections: 'hadithSearch',
  hadith_encyclopedia_hadeethenc: 'hadeethEnc',
  hadith_list_books_and_sections: 'hadithCatalog',
  azkar_hisn_almuslim: 'hisnAlmuslim',
  islamic_prayer_times: 'prayerTimes',
  islamic_qibla_and_hijri: 'qiblaHijri',
  islamic_asma_alhusna: 'asmaAlHusna',
  ...EXTENDED_TOOL_FUNCTION_TO_KEY,
};

export function isIslamicToolFunction(name: string): boolean {
  return name in TOOL_FUNCTION_TO_KEY;
}

export function isIslamicToolEnabled(
  map: Partial<Record<IslamicToolKey, boolean>> | undefined,
  key: IslamicToolKey,
): boolean {
  if (!map) return false;
  return map[key] === true;
}

// --- Lightweight In-Memory Caches for Open-Source Static JSON Datasets ---
const jsonCache = new Map<string, { expiresAt: number; data: unknown }>();

async function fetchJsonCached<T>(url: string, ttlMs = 15 * 60 * 1000, timeoutMs = 12000): Promise<T> {
  const now = Date.now();
  const hit = jsonCache.get(url);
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
  jsonCache.set(url, { expiresAt: now + ttlMs, data });
  return data;
}

function normalizeArabicText(text: string): string {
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

export function buildIslamicFunctionDeclarations(
  enabledMap: Partial<Record<IslamicToolKey, boolean>> | undefined,
): FunctionDeclaration[] {
  const decls: FunctionDeclaration[] = [];

  if (isIslamicToolEnabled(enabledMap, 'quranSurahAyah')) {
    decls.push({
      name: 'quran_get_surah_or_ayah',
      description:
        'Fetch verses from the Holy Quran by Surah (1-114), Ayah key (e.g. "2:255" or "18:10"), Juz (1-30), Mushaf Page (1-604), HizbQuarter (1-240), Manzil (1-7), Ruku (1-556), or Sajda verses using AlQuran Cloud & Quran.com open-source APIs.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          scope: {
            type: Type.STRING,
            description: 'ayah | surah | juz | page | hizbQuarter | manzil | ruku | sajda',
          },
          reference: {
            type: Type.STRING,
            description:
              'Reference matching scope: e.g. "2:255" or "262" for ayah; "18" for surah; "30" for juz; "604" for page; "1" for hizbQuarter.',
          },
          edition: {
            type: Type.STRING,
            description:
              'Optional edition code: quran-uthmani (default), quran-simple-clean, quran-tajweed, ar.alafasy (audio), en.sahih, etc.',
          },
          offset: { type: Type.INTEGER, description: 'Optional ayah offset when fetching a long surah.' },
          limit: { type: Type.INTEGER, description: 'Max ayahs to return for surah/juz (default 25, max 60).' },
        },
        required: ['scope'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranSearch')) {
    decls.push({
      name: 'quran_search',
      description:
        'Search the full text of the Holy Quran in Arabic or translations using Quran.com v4 and AlQuran Cloud open-source search APIs.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Arabic or translated search phrase/keyword.' },
          language: { type: Type.STRING, description: 'Optional ISO language code (ar, en, fr, ur, etc.).' },
          limit: { type: Type.INTEGER, description: 'Max results to return (default 10, max 25).' },
        },
        required: ['query'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranWordMorphology')) {
    decls.push({
      name: 'quran_word_morphology',
      description:
        'Inspect word-by-word Quranic breakdown (Uthmani text, Arabic root, lemma, transliteration, word meaning) via Quran.com v4 AND fetch classical I\'rab (إعراب القرآن) & Gharib al-Quran (غريب القرآن) via spa5k/tafsir_api.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          verseKey: { type: Type.STRING, description: 'Verse key in "surah:ayah" format, e.g. "1:1" or "2:255".' },
          includeIrab: { type: Type.BOOLEAN, description: 'Include classical grammatical I\'rab (الإعراب الميسر / الجدول).' },
          includeGharib: { type: Type.BOOLEAN, description: 'Include Gharib al-Quran vocabulary explanation (السراج في غريب القرآن).' },
        },
        required: ['verseKey'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranTafsir')) {
    decls.push({
      name: 'quran_tafsir',
      description:
        'Access 55+ open-source Arabic and multilingual Quran Tafsirs (Ibn Kathir, Al-Tabari, Al-Qurtubi, Al-Saadi, Al-Baghawi, Al-Muyassar, Al-Jalalayn, Ibn Ashur, Adwa al-Bayan, Ibn Uthaymeen, Al-Razi, etc.) via spa5k/tafsir_api and Quran.com v4.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'get_tafsir | list_editions' },
          surah: { type: Type.INTEGER, description: 'Surah number (1-114) for get_tafsir.' },
          ayah: { type: Type.INTEGER, description: 'Ayah number within the surah for get_tafsir.' },
          tafsirSlug: {
            type: Type.STRING,
            description:
              'Tafsir slug (default "ar-tafsir-ibn-kathir"). Examples: ar-tafsir-muyassar, ar-tafsir-as-saadi, ar-tafsir-al-tabari, ar-tafseer-al-qurtubi, ar-tafsir-al-baghawi, ar-tafsir-al-jalalayn, ar-tafseer-tahrir-al-tanwir, adwa-al-bayan, tafsir-ibn-uthaymeen, ar-tafsir-al-mukhtasar.',
          },
          language: { type: Type.STRING, description: 'Optional language filter for list_editions (e.g. arabic, english).' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranTranslations')) {
    decls.push({
      name: 'quran_translations',
      description:
        'List and fetch verified Quran translations across 90+ languages (440+ editions) via QuranEnc API v1 and FawazAhmed0 Quran API.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'get_ayah | get_surah | list_editions' },
          translationKey: {
            type: Type.STRING,
            description: 'QuranEnc key (e.g. english_saheeh, french_montada, urdu_junagarhi) or Fawaz edition name.',
          },
          surah: { type: Type.INTEGER, description: 'Surah number (1-114).' },
          ayah: { type: Type.INTEGER, description: 'Ayah number for get_ayah.' },
          language: { type: Type.STRING, description: 'Optional language code/name filter for list_editions (e.g. en, fr, ur).' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranQiraat')) {
    decls.push({
      name: 'quran_qiraat_riwayat',
      description:
        'Fetch authentic Quranic Riwayat & Qira\'at text variations (Hafs, Warsh, Qaloon, Al-Duri, Al-Susi, Shu\'bah, Al-Bazzi, Qunbul) via FawazAhmed0 Quran API plus Al-Nashr & Qira\'at Encyclopedia explanations.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          surah: { type: Type.INTEGER, description: 'Surah number (1-114).' },
          ayah: { type: Type.INTEGER, description: 'Ayah number.' },
          riwaya: {
            type: Type.STRING,
            description: 'Optional riwaya: all | hafs | warsh | qaloon | doori | soosi | shouba | bazzi | qumbul (default "all" compares main riwayat).',
          },
          includeScholarlyNotes: {
            type: Type.BOOLEAN,
            description: 'Include scholarly Qira\'at notes from Mawsooat al-Qiraat & Al-Nashr.',
          },
        },
        required: ['surah', 'ayah'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranAudio')) {
    decls.push({
      name: 'quran_recitations_audio',
      description:
        'Browse 230+ Quran reciters and Riwayat, get MP3 Surah audio links, ayah-by-ayah audio URLs, and live Quran radio streams via MP3Quran v3 & AlQuran Cloud.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'search_reciters | get_surah_audio | get_ayah_audio | list_radios' },
          query: { type: Type.STRING, description: 'Reciter name or riwaya filter (e.g. المنشاوي, الحصري, العفاسي, ورش).' },
          reciterId: { type: Type.INTEGER, description: 'MP3Quran reciter ID.' },
          surah: { type: Type.INTEGER, description: 'Surah number (1-114).' },
          ayah: { type: Type.INTEGER, description: 'Ayah number for get_ayah_audio.' },
          audioEdition: { type: Type.STRING, description: 'AlQuran Cloud audio edition for ayah (default ar.alafasy).' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'quranMetadata')) {
    decls.push({
      name: 'quran_metadata',
      description:
        'Retrieve Quran structural metadata: all 114 Surahs (Arabic/English names, Makki/Madani, revelation order, ayah counts), 30 Juzs, 15 Sajda verses, and Hizb/Page counts.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          section: { type: Type.STRING, description: 'surahs | sajdas | juzs | overview' },
          surah: { type: Type.INTEGER, description: 'Optional specific Surah number (1-114).' },
        },
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'hadithCollections')) {
    decls.push({
      name: 'hadith_get_from_collection',
      description:
        'Retrieve authentic Hadiths with chains, Arabic text, translations, and scholarly grades from canonical open-source Hadith books (Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasai, Ibn Majah, Muwatta Malik, Musnad Ahmad, Darimi, 40 Nawawi, Hadith Qudsi, Dehlawi).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          book: {
            type: Type.STRING,
            description: 'bukhari | muslim | abudawud | tirmidhi | nasai | ibnmajah | malik | ahmad | darimi | nawawi | qudsi | dehlawi',
          },
          hadithNumber: { type: Type.INTEGER, description: 'Specific hadith number.' },
          sectionNumber: { type: Type.INTEGER, description: 'Optional book/chapter section number (if hadithNumber omitted).' },
          language: { type: Type.STRING, description: 'ara (default Arabic with tashkeel) | ara1 (Arabic without tashkeel) | eng | fra | urd | tur | ind.' },
        },
        required: ['book'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'hadithSearch')) {
    decls.push({
      name: 'hadith_search_collections',
      description:
        'Search full Arabic or English text across open-source canonical Hadith collections (Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasai, Ibn Majah, Malik, Ahmad, Darimi, 40 Nawawi, Hadith Qudsi).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Arabic (with or without diacritics) or English search text.' },
          books: {
            type: Type.STRING,
            description: 'Comma-separated books to search (default "bukhari,muslim,nawawi,qudsi") or "all_six" or specific book.',
          },
          language: { type: Type.STRING, description: 'ara (default) or eng.' },
          limit: { type: Type.INTEGER, description: 'Max matching hadiths to return (default 8, max 20).' },
        },
        required: ['query'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'hadeethEnc')) {
    decls.push({
      name: 'hadith_encyclopedia_hadeethenc',
      description:
        'Query HadeethEnc.com open encyclopedia for verified Hadiths with full scholarly explanation (الشرح), word meanings (معاني الكلمات), derived benefits (الفوائد), grading (الدرجة), and translations in 50+ languages.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'categories | list | get | search' },
          language: { type: Type.STRING, description: 'ISO code: ar (default), en, fr, es, ur, tr, id, etc.' },
          categoryId: { type: Type.STRING, description: 'Category ID for list action.' },
          hadithId: { type: Type.STRING, description: 'HadeethEnc Hadith ID for get action.' },
          query: { type: Type.STRING, description: 'Keyword to filter/search across HadeethEnc titles when action is search.' },
          page: { type: Type.INTEGER, description: 'Page number (default 1).' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'hadithCatalog')) {
    decls.push({
      name: 'hadith_list_books_and_sections',
      description:
        'List all open-source Hadith books, available language editions, and chapter/section indices with hadith number ranges.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          book: { type: Type.STRING, description: 'Optional book ID (e.g. bukhari, muslim, tirmidhi) to inspect its sections.' },
        },
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'hisnAlmuslim')) {
    decls.push({
      name: 'azkar_hisn_almuslim',
      description:
        'Retrieve authentic daily Azkar and Duas from Hisn al-Muslim (حصن المسلم — 134 chapters including morning/evening remembrances, prayer, sleep, travel, istikhara, distress).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'list_chapters | search | get_chapter' },
          query: { type: Type.STRING, description: 'Chapter title or keyword inside Azkar (e.g. الصباح, النوم, الاستخارة).' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'prayerTimes')) {
    decls.push({
      name: 'islamic_prayer_times',
      description:
        'Compute accurate Islamic prayer times (daily or full monthly calendar) and inspect calculation methods worldwide via AlAdhan open-source API.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'timings (default) | calendar_month | methods' },
          city: { type: Type.STRING, description: 'City name (e.g. Makkah, Riyadh, Cairo, London).' },
          country: { type: Type.STRING, description: 'Country name (e.g. Saudi Arabia, Egypt).' },
          latitude: { type: Type.NUMBER, description: 'Optional latitude (if city omitted).' },
          longitude: { type: Type.NUMBER, description: 'Optional longitude (if city omitted).' },
          method: {
            type: Type.INTEGER,
            description: 'Calculation method: 4=Umm al-Qura Makkah (default), 3=MWL, 5=Egyptian, 2=ISNA, 1=Karachi.',
          },
          date: { type: Type.STRING, description: 'Optional DD-MM-YYYY date.' },
          month: { type: Type.INTEGER, description: 'Optional month (1-12) for calendar_month.' },
          year: { type: Type.INTEGER, description: 'Optional year for calendar_month.' },
        },
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'qiblaHijri')) {
    decls.push({
      name: 'islamic_qibla_and_hijri',
      description:
        'Compute Qibla compass direction, convert dates between Gregorian and Hijri, fetch Hijri calendar, list Islamic special days & holidays, or check next Hijri holiday via AlAdhan open-source API.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description: 'qibla | gregorian_to_hijri | hijri_to_gregorian | hijri_calendar | special_days | next_holiday | current_date',
          },
          latitude: { type: Type.NUMBER, description: 'Latitude for qibla.' },
          longitude: { type: Type.NUMBER, description: 'Longitude for qibla.' },
          date: { type: Type.STRING, description: 'Date in DD-MM-YYYY format for conversion.' },
          month: { type: Type.INTEGER, description: 'Hijri month (1-12) for hijri_calendar.' },
          year: { type: Type.INTEGER, description: 'Hijri year (e.g. 1448) for hijri_calendar.' },
        },
        required: ['action'],
      },
    });
  }

  if (isIslamicToolEnabled(enabledMap, 'asmaAlHusna')) {
    decls.push({
      name: 'islamic_asma_alhusna',
      description:
        'Fetch the 99 Names of Allah (أسماء الله الحسنى) with Arabic text, transliteration, and English meaning by number(s) or search keyword.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          numbers: { type: Type.STRING, description: 'Optional comma-separated numbers 1..99 (e.g. "1,2,3") or "all".' },
          query: { type: Type.STRING, description: 'Optional Arabic or English search keyword.' },
        },
      },
    });
  }

  decls.push(...buildExtendedIslamicDeclarations((k) => isIslamicToolEnabled(enabledMap, k)));

  return decls;
}

export async function executeQuranSunnahTool(
  name: string,
  args: Record<string, unknown>,
  userLocation?: { latitude: number; longitude: number },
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
  if (name in EXTENDED_TOOL_FUNCTION_TO_KEY) {
    return await executeExtendedIslamicTool(name, args);
  }
  if (name === 'quran_get_surah_or_ayah') {
    const scope = String(args.scope || 'ayah').toLowerCase();
    const ref = String(args.reference || '1:1').trim();
    const edition = String(args.edition || 'quran-uthmani').trim();

    if (scope === 'ayah') {
      const json = await fetchJsonCached<any>(
        `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/editions/${encodeURIComponent(edition)},ar.muyassar`,
      );
      const list = Array.isArray(json.data) ? json.data : [json.data];
      const primary = list[0];
      return {
        responsePayload: { ok: true, scope, reference: ref, editions: list },
        summary: `آية ${primary?.surah?.name || ''} (${primary?.surah?.number}:${primary?.numberInSurah})`,
        webSources: [{ title: 'AlQuran Cloud API', uri: `https://alquran.cloud/ayah?reference=${encodeURIComponent(ref)}` }],
      };
    }

    if (scope === 'sajda') {
      const json = await fetchJsonCached<any>(`https://api.alquran.cloud/v1/sajda/${encodeURIComponent(edition)}`);
      return {
        responsePayload: { ok: true, scope, count: json.data?.ayahs?.length ?? 0, ayahs: json.data?.ayahs ?? [] },
        summary: `آيات السجدة (${json.data?.ayahs?.length ?? 0} موضعاً)`,
      };
    }

    const offset = Math.max(0, Number(args.offset || 0));
    const limit = Math.max(1, Math.min(60, Number(args.limit || 25)));
    const endpointMap: Record<string, string> = {
      surah: `https://api.alquran.cloud/v1/surah/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
      juz: `https://api.alquran.cloud/v1/juz/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
      page: `https://api.alquran.cloud/v1/page/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
      hizbquarter: `https://api.alquran.cloud/v1/hizbQuarter/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
      manzil: `https://api.alquran.cloud/v1/manzil/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
      ruku: `https://api.alquran.cloud/v1/ruku/${encodeURIComponent(ref)}/${encodeURIComponent(edition)}`,
    };
    const url = endpointMap[scope] || endpointMap.surah;
    const json = await fetchJsonCached<any>(url);
    const ayahs: any[] = Array.isArray(json.data?.ayahs) ? json.data.ayahs : [];
    const sliced = ayahs.slice(offset, offset + limit);
    return {
      responsePayload: {
        ok: true,
        scope,
        reference: ref,
        edition,
        surahInfo: json.data?.name ? { number: json.data.number, name: json.data.name, numberOfAyahs: json.data.numberOfAyahs } : undefined,
        totalAyahs: ayahs.length,
        offset,
        returnedCount: sliced.length,
        ayahs: sliced,
      },
      summary: `${json.data?.name || `${scope} ${ref}`} (${sliced.length} من ${ayahs.length} آية)`,
      webSources: [{ title: 'AlQuran Cloud', uri: 'https://alquran.cloud' }],
    };
  }

  if (name === 'quran_search') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('نص البحث القرآني مطلوب.');
    const limit = Math.max(1, Math.min(25, Number(args.limit || 10)));
    const lang = typeof args.language === 'string' && args.language.trim() ? args.language.trim() : '';

    const qcomUrl = `https://api.quran.com/api/v4/search?q=${encodeURIComponent(query)}&size=${limit}&page=1${
      lang ? `&language=${encodeURIComponent(lang)}` : ''
    }`;
    const qcomResp = await fetch(qcomUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'Midad-Quran-Sunnah-Tools/1.0' },
      signal: AbortSignal.timeout(10000),
    });

    if (qcomResp.ok && qcomResp.status !== 204) {
      const json = (await qcomResp.json()) as any;
      const results = (json.search?.results || []).slice(0, limit).map((r: any) => ({
        verseKey: r.verse_key,
        text: String(r.text || '').replace(/<[^>]+>/g, ''),
        translations: r.translations || [],
      }));
      return {
        responsePayload: {
          ok: true,
          source: 'quran.com-v4',
          query,
          totalResults: json.search?.total_results ?? results.length,
          results,
        },
        summary: `نتائج البحث القرآني (${results.length} من ${json.search?.total_results ?? results.length})`,
        webSources: [{ title: 'Quran.com Search', uri: `https://quran.com/search?q=${encodeURIComponent(query)}` }],
      };
    }

    // Fallback to AlQuran Cloud search
    const editionOrLang = lang || 'ar';
    const alqResp = await fetch(
      `https://api.alquran.cloud/v1/search/${encodeURIComponent(query)}/all/${encodeURIComponent(editionOrLang)}`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (alqResp.ok) {
      const json = (await alqResp.json()) as any;
      const matches = (json.data?.matches || []).slice(0, limit).map((m: any) => ({
        verseKey: `${m.surah?.number}:${m.numberInSurah}`,
        surahName: m.surah?.name,
        text: m.text,
        edition: m.edition?.identifier,
      }));
      return {
        responsePayload: { ok: true, source: 'alquran.cloud', query, totalResults: json.data?.count ?? matches.length, results: matches },
        summary: `نتائج البحث في القرآن (${matches.length} مطابقة)`,
      };
    }

    return {
      responsePayload: { ok: true, query, totalResults: 0, results: [] },
      summary: `لم يتم العثور على مطابقات للبحث "${query}"`,
    };
  }

  if (name === 'quran_word_morphology') {
    const verseKey = String(args.verseKey || '1:1').trim();
    const [surahStr, ayahStr] = verseKey.split(':');
    const surah = Number(surahStr);
    const ayah = Number(ayahStr);
    if (!surah || !ayah) throw new Error('صيغة الآية يجب أن تكون مثل "2:255".');

    const wordsJson = await fetchJsonCached<any>(
      `https://api.quran.com/api/v4/verses/by_key/${surah}:${ayah}?words=true&word_fields=text_uthmani,lemma,root,location&translation_fields=text`,
    );
    const words = (wordsJson.verse?.words || []).map((w: any) => ({
      position: w.position,
      text: w.text_uthmani || w.text,
      charType: w.char_type_name,
      transliteration: w.transliteration?.text,
      translation: w.translation?.text,
      lemma: w.lemma?.text || w.lemma,
      root: w.root?.text || w.root,
    }));

    let irab: string | undefined;
    let gharib: string | undefined;

    if (args.includeIrab !== false) {
      try {
        const j = await fetchJsonCached<any>(
          `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-i-rab-al-muyassar/${surah}/${ayah}.json`,
        );
        irab = j.text;
      } catch {
        try {
          const j2 = await fetchJsonCached<any>(
            `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-jadwal-fi-i-rab-al-quran/${surah}/${ayah}.json`,
          );
          irab = j2.text;
        } catch {
          // optional
        }
      }
    }

    if (args.includeGharib !== false) {
      try {
        const g = await fetchJsonCached<any>(
          `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/asseraj-fi-bayan-gharib-alquran/${surah}/${ayah}.json`,
        );
        gharib = g.text;
      } catch {
        // optional
      }
    }

    return {
      responsePayload: {
        ok: true,
        verseKey,
        words,
        irab: irab?.slice(0, 6000),
        gharib: gharib?.slice(0, 4000),
      },
      summary: `التحليل الصرفي والإعراب للآية ${verseKey} (${words.length} كلمة)`,
      webSources: [{ title: `Quran.com ${verseKey}`, uri: `https://quran.com/${surah}/${ayah}` }],
    };
  }

  if (name === 'quran_tafsir') {
    const action = String(args.action || 'get_tafsir').toLowerCase();
    if (action === 'list_editions') {
      const all = await fetchJsonCached<Array<{ id: number; name: string; author_name: string; language_name: string; slug: string }>>(
        'https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/editions.json',
      );
      const langFilter = typeof args.language === 'string' ? args.language.trim().toLowerCase() : '';
      const filtered = langFilter ? all.filter((e) => e.language_name.toLowerCase().includes(langFilter)) : all;
      return {
        responsePayload: { ok: true, count: filtered.length, editions: filtered },
        summary: `قائمة التفاسير المتاحة (${filtered.length} تفسيراً)`,
      };
    }

    const surah = Number(args.surah || 1);
    const ayah = Number(args.ayah || 1);
    const slug = String(args.tafsirSlug || 'ar-tafsir-ibn-kathir').trim();
    const data = await fetchJsonCached<{ text?: string }>(
      `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${encodeURIComponent(slug)}/${surah}/${ayah}.json`,
    );
    return {
      responsePayload: {
        ok: true,
        tafsirSlug: slug,
        surah,
        ayah,
        text: (data.text || '').slice(0, 14000),
      },
      summary: `تفسير (${slug}) للآية ${surah}:${ayah}`,
      webSources: [{ title: `Tafsir ${slug} (${surah}:${ayah})`, uri: `https://quran.com/${surah}/${ayah}` }],
    };
  }

  if (name === 'quran_translations') {
    const action = String(args.action || 'get_ayah').toLowerCase();
    const lang = typeof args.language === 'string' ? args.language.trim().toLowerCase() : '';

    if (action === 'list_editions') {
      const [quranEncList, fawazEditions] = await Promise.all([
        fetchJsonCached<any>(`https://quranenc.com/api/v1/translations/list/${lang || ''}`).catch(() => ({ translations: [] })),
        fetchJsonCached<Record<string, { name: string; author: string; language: string }>>(
          'https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions.min.json',
        ).catch(() => ({})),
      ]);
      const fawazArr = Object.values(fawazEditions)
        .filter((e) => !lang || e.language.toLowerCase().includes(lang) || e.name.toLowerCase().includes(lang))
        .slice(0, 40);
      return {
        responsePayload: {
          ok: true,
          quranEncCount: quranEncList?.translations?.length ?? 0,
          quranEncSample: (quranEncList?.translations || []).slice(0, 30),
          fawazTotal: Object.keys(fawazEditions).length,
          fawazSample: fawazArr,
        },
        summary: `قائمة ترجمات القرآن (QuranEnc + ${Object.keys(fawazEditions).length} إصدار)`,
      };
    }

    const key = String(args.translationKey || 'english_saheeh').trim();
    const surah = Number(args.surah || 1);
    const ayah = Number(args.ayah || 1);

    if (action === 'get_surah') {
      try {
        const qenc = await fetchJsonCached<any>(
          `https://quranenc.com/api/v1/translation/sura/${encodeURIComponent(key)}/${surah}`,
        );
        return {
          responsePayload: {
            ok: true,
            source: 'quranenc',
            translationKey: key,
            surah,
            verses: (qenc.result || []).slice(0, 40),
          },
          summary: `ترجمة سورة ${surah} (${key})`,
        };
      } catch {
        const fawaz = await fetchJsonCached<any>(
          `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${encodeURIComponent(key)}/${surah}.json`,
        );
        return {
          responsePayload: {
            ok: true,
            source: 'fawazahmed0/quran-api',
            translationKey: key,
            surah,
            verses: (fawaz.chapter || []).slice(0, 40),
          },
          summary: `ترجمة سورة ${surah} (${key})`,
        };
      }
    }

    try {
      const qenc = await fetchJsonCached<any>(
        `https://quranenc.com/api/v1/translation/aya/${encodeURIComponent(key)}/${surah}/${ayah}`,
      );
      return {
        responsePayload: { ok: true, source: 'quranenc', translationKey: key, result: qenc.result },
        summary: `ترجمة الآية ${surah}:${ayah} (${key})`,
      };
    } catch {
      const fawaz = await fetchJsonCached<any>(
        `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${encodeURIComponent(key)}/${surah}/${ayah}.json`,
      );
      return {
        responsePayload: { ok: true, source: 'fawazahmed0/quran-api', translationKey: key, result: fawaz },
        summary: `ترجمة الآية ${surah}:${ayah} (${key})`,
      };
    }
  }

  if (name === 'quran_qiraat_riwayat') {
    const surah = Number(args.surah || 1);
    const ayah = Number(args.ayah || 1);
    const riwaya = String(args.riwaya || 'all').toLowerCase();

    const RIWAYAT_MAP: Record<string, { label: string; edition: string }> = {
      hafs: { label: 'حفص عن عاصم', edition: 'ara-quranuthmanihaf' },
      warsh: { label: 'ورش عن نافع', edition: 'ara-quranwarsh' },
      qaloon: { label: 'قالون عن نافع', edition: 'ara-quranqaloon' },
      doori: { label: 'الدوري عن أبي عمرو', edition: 'ara-qurandoori' },
      soosi: { label: 'السوسي عن أبي عمرو', edition: 'ara-quransoosi' },
      shouba: { label: 'شعبة عن عاصم', edition: 'ara-quranshouba' },
      bazzi: { label: 'البزي عن ابن كثير', edition: 'ara-quranbazzi' },
      qumbul: { label: 'قنبل عن ابن كثير', edition: 'ara-quranqumbul' },
    };

    const keysToFetch = riwaya === 'all' ? ['hafs', 'warsh', 'qaloon', 'doori', 'soosi', 'shouba'] : [riwaya];
    const readings = await Promise.all(
      keysToFetch.map(async (k) => {
        const info = RIWAYAT_MAP[k] || RIWAYAT_MAP.hafs;
        try {
          const data = await fetchJsonCached<{ text?: string }>(
            `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${info.edition}/${surah}/${ayah}.json`,
          );
          return { riwaya: info.label, edition: info.edition, text: data.text || '' };
        } catch {
          return { riwaya: info.label, edition: info.edition, text: null };
        }
      }),
    );

    let scholarlyNotes: string | undefined;
    if (args.includeScholarlyNotes !== false) {
      try {
        const qEnc = await fetchJsonCached<{ text?: string }>(
          `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-qira-at-al-mawsoo-ah-al-qur-aniyyah/${surah}/${ayah}.json`,
        );
        scholarlyNotes = qEnc.text;
      } catch {
        // optional
      }
    }

    return {
      responsePayload: {
        ok: true,
        surah,
        ayah,
        readings: readings.filter((r) => r.text),
        scholarlyNotes: scholarlyNotes?.slice(0, 6000),
      },
      summary: `القراءات والروايات للآية ${surah}:${ayah} (${readings.filter((r) => r.text).length} رواية)`,
    };
  }

  if (name === 'quran_recitations_audio') {
    const action = String(args.action || 'search_reciters').toLowerCase();

    if (action === 'list_radios') {
      const radios = await fetchJsonCached<{ radios: Array<{ id: number; name: string; url: string }> }>(
        'https://mp3quran.net/api/v3/radios?language=ar',
      );
      const q = typeof args.query === 'string' ? normalizeArabicText(args.query) : '';
      const list = (radios.radios || []).filter((r) => !q || normalizeArabicText(r.name).includes(q)).slice(0, 20);
      return {
        responsePayload: { ok: true, count: list.length, radios: list },
        summary: `إذاعات القرآن المباشرة (${list.length} إذاعة)`,
      };
    }

    if (action === 'get_ayah_audio') {
      const surah = Number(args.surah || 1);
      const ayah = Number(args.ayah || 1);
      const audioEdition = String(args.audioEdition || 'ar.alafasy').trim();
      const json = await fetchJsonCached<any>(
        `https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/${encodeURIComponent(audioEdition)}`,
      );
      const audioUrl = json.data?.audio || '';
      return {
        responsePayload: {
          ok: true,
          surah,
          ayah,
          edition: audioEdition,
          audioUrl,
          text: json.data?.text,
        },
        summary: `تلاوة الآية ${surah}:${ayah} (${audioEdition})`,
        ...(audioUrl
          ? {
              artifact: {
                id: `art-quran-ayah-${Date.now()}`,
                kind: 'audio' as const,
                title: `تلاوة الآية ${surah}:${ayah} (${audioEdition})`,
                mimeType: 'audio/mpeg',
                dataUrl: audioUrl,
                text: json.data?.text,
              },
            }
          : {}),
      };
    }

    const recitersData = await fetchJsonCached<{
      reciters: Array<{
        id: number;
        name: string;
        moshaf: Array<{ id: number; name: string; server: string; surah_list: string }>;
      }>;
    }>('https://mp3quran.net/api/v3/reciters?language=ar');

    if (action === 'get_surah_audio') {
      const surah = Number(args.surah || 1);
      const paddedSurah = String(surah).padStart(3, '0');
      const reciterId = typeof args.reciterId === 'number' ? args.reciterId : undefined;
      const q = typeof args.query === 'string' ? normalizeArabicText(args.query) : '';
      const matched =
        recitersData.reciters.find((r) => (reciterId ? r.id === reciterId : q && normalizeArabicText(r.name).includes(q))) ||
        recitersData.reciters[0];
      const moshaf = matched?.moshaf?.[0];
      const serverBase = (moshaf?.server || '').replace(/\/+$/, '');
      const mp3Url = serverBase ? `${serverBase}/${paddedSurah}.mp3` : '';
      return {
        responsePayload: {
          ok: true,
          reciterId: matched?.id,
          reciterName: matched?.name,
          moshaf: moshaf?.name,
          surah,
          mp3Url,
        },
        summary: `تلاوة سورة ${surah} بصوت ${matched?.name || ''}`,
        ...(mp3Url
          ? {
              artifact: {
                id: `art-quran-surah-${Date.now()}`,
                kind: 'audio' as const,
                title: `سورة رقم ${surah} — ${matched?.name} (${moshaf?.name || ''})`,
                mimeType: 'audio/mpeg',
                dataUrl: mp3Url,
              },
            }
          : {}),
      };
    }

    // search_reciters
    const q = typeof args.query === 'string' ? normalizeArabicText(args.query) : '';
    const found = recitersData.reciters
      .filter((r) => !q || normalizeArabicText(r.name).includes(q))
      .slice(0, 20)
      .map((r) => ({
        id: r.id,
        name: r.name,
        moshafList: (r.moshaf || []).map((m) => ({ id: m.id, name: m.name, server: m.server })),
      }));
    return {
      responsePayload: { ok: true, totalAvailable: recitersData.reciters.length, matchedCount: found.length, reciters: found },
      summary: `قائمة القراء (${found.length} من ${recitersData.reciters.length} قارئاً)`,
    };
  }

  if (name === 'quran_metadata') {
    const section = String(args.section || 'overview').toLowerCase();
    const meta = await fetchJsonCached<any>('https://api.alquran.cloud/v1/meta');
    const data = meta.data || {};
    if (section === 'surahs') {
      const refs = data.surahs?.references || [];
      if (typeof args.surah === 'number') {
        const single = refs.find((s: any) => s.number === args.surah);
        return {
          responsePayload: { ok: true, surah: single || null },
          summary: `بيانات سورة ${single?.name || args.surah}`,
        };
      }
      return {
        responsePayload: { ok: true, count: refs.length, surahs: refs },
        summary: `فهرس سور القرآن الكريم (${refs.length} سورة)`,
      };
    }
    if (section === 'sajdas') {
      return {
        responsePayload: { ok: true, sajdas: data.sajdas?.references || [] },
        summary: `مواضع السجود في القرآن (${data.sajdas?.count ?? 15})`,
      };
    }
    if (section === 'juzs') {
      return {
        responsePayload: { ok: true, juzs: data.juzs?.references || [] },
        summary: `أجزاء القرآن الكريم (${data.juzs?.count ?? 30})`,
      };
    }
    return {
      responsePayload: {
        ok: true,
        ayahsCount: data.ayahs?.count ?? 6236,
        surahsCount: data.surahs?.count ?? 114,
        juzsCount: data.juzs?.count ?? 30,
        pagesCount: data.pages?.count ?? 604,
        manzilsCount: data.manzils?.count ?? 7,
        rukusCount: data.rukus?.count ?? 556,
        sajdasCount: data.sajdas?.count ?? 15,
      },
      summary: 'البنية الإحصائية الكاملة للقرآن الكريم (114 سورة · 6236 آية · 604 صفحة)',
    };
  }

  if (name === 'hadith_get_from_collection') {
    const book = String(args.book || 'bukhari').trim().toLowerCase();
    const lang = String(args.language || 'ara').trim().toLowerCase();
    const editionName = `${lang}-${book}`;
    const gadingMap: Record<string, string> = {
      ahmad: 'مسند الإمام أحمد',
      darimi: 'سنن الدارمي',
      bukhari: 'صحيح البخاري',
      muslim: 'صحيح مسلم',
      abudawud: 'سنن أبي داود',
      tirmidhi: 'جامع الترمذي',
      nasai: 'سنن النسائي',
      ibnmajah: 'سنن ابن ماجه',
      malik: 'موطأ مالك',
    };

    const fetchFromGading = async () => {
      if (!(book in gadingMap)) {
        throw new Error(`الكتاب ${book} غير متوفر.`);
      }
      const arr = await fetchJsonCached<Array<{ number: number; arab: string; id?: string }>>(
        `https://raw.githubusercontent.com/gadingnst/hadith-api/master/books/${encodeURIComponent(book)}.json`,
        30 * 60 * 1000,
        20000,
      );
      if (typeof args.hadithNumber === 'number' && args.hadithNumber > 0) {
        const found = arr.find((h) => h.number === args.hadithNumber);
        if (!found) throw new Error(`الحديث رقم ${args.hadithNumber} غير موجود في ${gadingMap[book]}.`);
        return {
          responsePayload: {
            ok: true,
            source: 'gadingnst/hadith-api',
            book,
            metadata: { name: gadingMap[book] },
            hadiths: [{ hadithnumber: found.number, text: found.arab, idTranslation: found.id }],
          },
          summary: `حديث رقم ${args.hadithNumber} من ${gadingMap[book]}`,
        };
      }
      const section = Math.max(1, typeof args.sectionNumber === 'number' ? args.sectionNumber : 1);
      const startIdx = (section - 1) * 15;
      const slice = arr.slice(startIdx, startIdx + 15).map((h) => ({
        hadithnumber: h.number,
        text: h.arab,
      }));
      return {
        responsePayload: {
          ok: true,
          source: 'gadingnst/hadith-api',
          book,
          section,
          metadata: { name: gadingMap[book] },
          returnedCount: slice.length,
          hadiths: slice,
        },
        summary: `مجموعة أحاديث (${section}) من ${gadingMap[book]} (${slice.length} حديثاً)`,
      };
    };

    if (book === 'ahmad' || book === 'darimi') {
      return await fetchFromGading();
    }

    try {
      if (typeof args.hadithNumber === 'number' && args.hadithNumber > 0) {
        const json = await fetchJsonCached<any>(
          `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${encodeURIComponent(editionName)}/${args.hadithNumber}.json`,
        );
        return {
          responsePayload: { ok: true, book, edition: editionName, metadata: json.metadata, hadiths: json.hadiths },
          summary: `حديث رقم ${args.hadithNumber} من ${json.metadata?.name || book}`,
        };
      }

      const section = typeof args.sectionNumber === 'number' ? args.sectionNumber : 1;
      const json = await fetchJsonCached<any>(
        `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${encodeURIComponent(editionName)}/sections/${section}.json`,
      );
      const hadiths = Array.isArray(json.hadiths) ? json.hadiths.slice(0, 20) : [];
      return {
        responsePayload: {
          ok: true,
          book,
          edition: editionName,
          section,
          metadata: json.metadata,
          returnedCount: hadiths.length,
          hadiths,
        },
        summary: `باب رقم ${section} من ${json.metadata?.name || book} (${hadiths.length} حديثاً)`,
      };
    } catch {
      if (book in gadingMap) {
        return await fetchFromGading();
      }
      throw new Error(`تعذر جلب الحديث من ${book}.`);
    }
  }

  if (name === 'hadith_search_collections') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('نص البحث في الحديث مطلوب.');
    const normQuery = normalizeArabicText(query);
    const lang = String(args.language || 'ara').toLowerCase() === 'eng' ? 'eng' : 'ara';
    const limit = Math.max(1, Math.min(20, Number(args.limit || 8)));
    const booksRaw = String(args.books || 'bukhari,muslim,nawawi,qudsi').toLowerCase();
    const bookList =
      booksRaw === 'all_six'
        ? ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah']
        : booksRaw === 'all_nine' || booksRaw === 'all'
        ? ['bukhari', 'muslim', 'abudawud', 'tirmidhi', 'nasai', 'ibnmajah', 'malik', 'ahmad', 'darimi']
        : booksRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 9);

    const matches: Array<{ book: string; bookName: string; hadithNumber: number; text: string; grades?: unknown }> = [];

    for (const book of bookList) {
      if (matches.length >= limit) break;
      if (book === 'ahmad' || book === 'darimi') {
        try {
          const arr = await fetchJsonCached<Array<{ number: number; arab: string }>>(
            `https://raw.githubusercontent.com/gadingnst/hadith-api/master/books/${encodeURIComponent(book)}.json`,
            30 * 60 * 1000,
            20000,
          );
          const bookName = book === 'ahmad' ? 'مسند الإمام أحمد' : 'سنن الدارمي';
          for (const h of arr) {
            if (matches.length >= limit) break;
            if (normalizeArabicText(h.arab || '').includes(normQuery)) {
              matches.push({
                book,
                bookName,
                hadithNumber: h.number,
                text: h.arab,
              });
            }
          }
        } catch {
          // continue
        }
        continue;
      }

      try {
        const edition = `${lang}-${book}`;
        const data = await fetchJsonCached<{
          metadata?: { name?: string };
          hadiths?: Array<{ hadithnumber: number; text: string; grades?: unknown }>;
        }>(`https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${edition}.min.json`, 30 * 60 * 1000, 18000);
        const bookName = data.metadata?.name || book;
        for (const h of data.hadiths || []) {
          if (matches.length >= limit) break;
          const haystack = lang === 'ara' ? normalizeArabicText(h.text || '') : (h.text || '').toLowerCase();
          if (haystack.includes(normQuery)) {
            matches.push({
              book,
              bookName,
              hadithNumber: h.hadithnumber,
              text: h.text,
              grades: h.grades,
            });
          }
        }
      } catch {
        // continue to next book
      }
    }

    return {
      responsePayload: { ok: true, query, searchedBooks: bookList, count: matches.length, matches },
      summary: `نتائج البحث في دواوين السنة (${matches.length} حديثاً)`,
    };
  }

  if (name === 'hadith_encyclopedia_hadeethenc') {
    const action = String(args.action || 'categories').toLowerCase();
    const lang = String(args.language || 'ar').trim();
    const page = Math.max(1, Number(args.page || 1));

    if (action === 'categories') {
      const cats = await fetchJsonCached<any[]>(
        `https://hadeethenc.com/api/v1/categories/roots/?language=${encodeURIComponent(lang)}`,
      );
      return {
        responsePayload: { ok: true, language: lang, categories: cats },
        summary: `تصنيفات موسوعة HadeethEnc (${cats.length} تصنيفاً رئيسياً)`,
        webSources: [{ title: 'HadeethEnc.com', uri: `https://hadeethenc.com/${lang}` }],
      };
    }

    if (action === 'get') {
      const id = String(args.hadithId || '').trim();
      if (!id) throw new Error('معرّف الحديث hadithId مطلوب.');
      const item = await fetchJsonCached<any>(
        `https://hadeethenc.com/api/v1/hadeeths/one/?language=${encodeURIComponent(lang)}&id=${encodeURIComponent(id)}`,
      );
      return {
        responsePayload: { ok: true, hadith: item },
        summary: `شرح وتخريج الحديث (${item.title?.slice(0, 60) || id})`,
        webSources: [{ title: `HadeethEnc #${id}`, uri: `https://hadeethenc.com/${lang}/browse/hadith/${id}` }],
      };
    }

    if (action === 'search') {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('كلمة البحث مطلوبة في HadeethEnc.');
      const normQ = normalizeArabicText(query);
      const cats = await fetchJsonCached<Array<{ id: string; title: string }>>(
        `https://hadeethenc.com/api/v1/categories/roots/?language=${encodeURIComponent(lang)}`,
      );
      const hits: any[] = [];
      for (const cat of cats.slice(0, 12)) {
        if (hits.length >= 10) break;
        try {
          const listResp = await fetchJsonCached<{ data?: Array<{ id: string; title: string }> }>(
            `https://hadeethenc.com/api/v1/hadeeths/list/?language=${encodeURIComponent(lang)}&category_id=${encodeURIComponent(
              cat.id,
            )}&page=1&per_page=50`,
          );
          for (const h of listResp.data || []) {
            if (normalizeArabicText(h.title || '').includes(normQ)) {
              hits.push({ ...h, category: cat.title });
              if (hits.length >= 10) break;
            }
          }
        } catch {
          // continue
        }
      }
      return {
        responsePayload: { ok: true, query, count: hits.length, results: hits },
        summary: `نتائج موسوعة HadeethEnc (${hits.length} حديثاً)`,
      };
    }

    const catId = String(args.categoryId || '1').trim();
    const listResp = await fetchJsonCached<any>(
      `https://hadeethenc.com/api/v1/hadeeths/list/?language=${encodeURIComponent(lang)}&category_id=${encodeURIComponent(
        catId,
      )}&page=${page}&per_page=15`,
    );
    return {
      responsePayload: { ok: true, categoryId: catId, page, ...listResp },
      summary: `أحاديث التصنيف ${catId} (${listResp.data?.length ?? 0} حديثاً)`,
    };
  }

  if (name === 'hadith_list_books_and_sections') {
    const [info, editions] = await Promise.all([
      fetchJsonCached<Record<string, { metadata?: { name?: string; sections?: Record<string, string>; section_detail?: unknown } }>>(
        'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/info.json',
      ),
      fetchJsonCached<Record<string, { name: string; collection: Array<{ name: string; language: string }> }>>(
        'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions.min.json',
      ),
    ]);
    const book = typeof args.book === 'string' && args.book.trim() ? args.book.trim().toLowerCase() : '';
    if (book && info[book]) {
      return {
        responsePayload: {
          ok: true,
          book,
          metadata: info[book].metadata,
          editions: editions[book]?.collection || [],
        },
        summary: `أبواب وإصدارات كتاب ${info[book].metadata?.name || book}`,
      };
    }
    const booksSummary = Object.entries(editions).map(([id, val]) => ({
      id,
      name: val.name,
      sectionsCount: Object.keys(info[id]?.metadata?.sections || {}).length,
      languages: val.collection.map((c) => `${c.language} (${c.name})`),
    }));
    return {
      responsePayload: { ok: true, totalBooks: booksSummary.length, books: booksSummary },
      summary: `فهرس كتب السنة المتاحة (${booksSummary.length} كتاباً)`,
    };
  }

  if (name === 'azkar_hisn_almuslim') {
    const action = String(args.action || 'list_chapters').toLowerCase();
    const data = await fetchJsonCached<Record<string, { text?: string[]; footnote?: string[] }>>(
      'https://raw.githubusercontent.com/rn0x/hisn_almuslim_json/main/hisn_almuslim.json',
      60 * 60 * 1000,
    );
    const chapters = Object.keys(data);

    if (action === 'list_chapters') {
      return {
        responsePayload: { ok: true, count: chapters.length, chapters },
        summary: `أبواب حصن المسلم (${chapters.length} باباً)`,
      };
    }

    const q = String(args.query || '').trim();
    const normQ = normalizeArabicText(q);

    if (action === 'get_chapter') {
      const matchedTitle =
        chapters.find((c) => c === q) ||
        chapters.find((c) => normalizeArabicText(c).includes(normQ)) ||
        chapters[0];
      const entry = data[matchedTitle];
      return {
        responsePayload: {
          ok: true,
          chapter: matchedTitle,
          azkar: entry?.text || [],
          footnotes: entry?.footnote || [],
        },
        summary: `حصن المسلم: ${matchedTitle} (${entry?.text?.length ?? 0} ذكراً)`,
      };
    }

    // search
    const hits: Array<{ chapter: string; azkar: string[]; footnotes?: string[] }> = [];
    for (const ch of chapters) {
      if (hits.length >= 6) break;
      const entry = data[ch];
      const titleMatch = normalizeArabicText(ch).includes(normQ);
      const matchedTexts = (entry?.text || []).filter((t) => normalizeArabicText(t).includes(normQ));
      if (titleMatch || matchedTexts.length > 0) {
        hits.push({
          chapter: ch,
          azkar: titleMatch ? entry?.text || [] : matchedTexts,
          footnotes: entry?.footnote,
        });
      }
    }
    return {
      responsePayload: { ok: true, query: q, count: hits.length, results: hits },
      summary: `نتائج أذكار حصن المسلم (${hits.length} باباً)`,
    };
  }

  if (name === 'islamic_prayer_times') {
    const action = String(args.action || 'timings').toLowerCase();
    if (action === 'methods') {
      const json = await fetchJsonCached<any>('https://api.aladhan.com/v1/methods', 60 * 60 * 1000);
      return {
        responsePayload: { ok: true, methods: json.data },
        summary: 'طرق ومذاهب حساب مواقيت الصلاة المعتمدة عالمياً',
      };
    }

    const method = Number(args.method || 4);
    if (action === 'calendar_month') {
      const now = new Date();
      const month = Number(args.month || now.getMonth() + 1);
      const year = Number(args.year || now.getFullYear());
      const city = encodeURIComponent(String(args.city || 'Makkah').trim());
      const country = encodeURIComponent(String(args.country || 'Saudi Arabia').trim());
      const json = await fetchJsonCached<any>(
        `https://api.aladhan.com/v1/calendarByCity/${year}/${month}?city=${city}&country=${country}&method=${method}`,
        15 * 60 * 1000,
      );
      return {
        responsePayload: { ok: true, city: args.city || 'Makkah', month, year, days: json.data || [] },
        summary: `جدول مواقيت الصلاة الشهري (${args.city || 'Makkah'} · ${month}/${year})`,
      };
    }

    const datePart = typeof args.date === 'string' && args.date.trim() ? `/${encodeURIComponent(args.date.trim())}` : '';
    let url: string;
    if (typeof args.city === 'string' && args.city.trim()) {
      const city = encodeURIComponent(args.city.trim());
      const country = encodeURIComponent(String(args.country || 'Saudi Arabia').trim());
      url = `https://api.aladhan.com/v1/timingsByCity${datePart}?city=${city}&country=${country}&method=${method}`;
    } else {
      const lat = typeof args.latitude === 'number' ? args.latitude : userLocation?.latitude ?? 21.4225;
      const lng = typeof args.longitude === 'number' ? args.longitude : userLocation?.longitude ?? 39.8262;
      url = `https://api.aladhan.com/v1/timings${datePart}?latitude=${lat}&longitude=${lng}&method=${method}`;
    }
    const json = await fetchJsonCached<any>(url, 5 * 60 * 1000);
    return {
      responsePayload: {
        ok: true,
        timings: json.data?.timings,
        date: json.data?.date,
        meta: json.data?.meta,
      },
      summary: `مواقيت الصلاة (${args.city || 'الإحداثيات'}) — ${json.data?.date?.hijri?.date || ''}`,
    };
  }

  if (name === 'islamic_qibla_and_hijri') {
    const action = String(args.action || 'qibla').toLowerCase();
    if (action === 'special_days') {
      const json = await fetchJsonCached<any>('https://api.aladhan.com/v1/specialDays', 60 * 60 * 1000);
      return {
        responsePayload: { ok: true, action, specialDays: json.data || [] },
        summary: `الأيام والمناسبات الإسلامية (${json.data?.length ?? 0} مناسبة)`,
      };
    }
    if (action === 'next_holiday') {
      const json = await fetchJsonCached<any>('https://api.aladhan.com/v1/nextHijriHoliday', 30 * 60 * 1000);
      return {
        responsePayload: { ok: true, action, holiday: json.data },
        summary: `المناسبة الهجرية القادمة: ${json.data?.hijri?.holidays?.join('، ') || json.data?.hijri?.date || ''}`,
      };
    }
    if (action === 'current_date') {
      const [y, m] = await Promise.all([
        fetchJsonCached<any>('https://api.aladhan.com/v1/currentIslamicYear', 30 * 60 * 1000),
        fetchJsonCached<any>('https://api.aladhan.com/v1/currentIslamicMonth', 30 * 60 * 1000),
      ]);
      return {
        responsePayload: { ok: true, action, currentHijriYear: y.data, currentHijriMonth: m.data },
        summary: `الشهر والسنة الهجرية الحالية: ${m.data}/${y.data} هـ`,
      };
    }
    if (action === 'qibla') {
      const lat = typeof args.latitude === 'number' ? args.latitude : userLocation?.latitude ?? 24.7136;
      const lng = typeof args.longitude === 'number' ? args.longitude : userLocation?.longitude ?? 46.6753;
      const json = await fetchJsonCached<any>(`https://api.aladhan.com/v1/qibla/${lat}/${lng}`);
      return {
        responsePayload: { ok: true, action, ...json.data },
        summary: `اتجاه القبلة: ${Number(json.data?.direction || 0).toFixed(2)}° من الشمال الحقيقي`,
      };
    }
    if (action === 'hijri_to_gregorian') {
      const d = String(args.date || '01-09-1448').trim();
      const json = await fetchJsonCached<any>(`https://api.aladhan.com/v1/hToG/${encodeURIComponent(d)}`);
      return {
        responsePayload: { ok: true, action, ...json.data },
        summary: `تحويل ${d} هـ إلى الميلادي: ${json.data?.gregorian?.date || ''}`,
      };
    }
    if (action === 'hijri_calendar') {
      const month = Number(args.month || 9);
      const year = Number(args.year || 1448);
      const json = await fetchJsonCached<any>(`https://api.aladhan.com/v1/hToGCalendar/${month}/${year}`);
      return {
        responsePayload: { ok: true, action, month, year, days: json.data },
        summary: `التقويم الهجري لشهر ${month}/${year} هـ`,
      };
    }
    const today = new Date();
    const fallbackDate = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(
      2,
      '0',
    )}-${today.getFullYear()}`;
    const d = String(args.date || fallbackDate).trim();
    const json = await fetchJsonCached<any>(`https://api.aladhan.com/v1/gToH/${encodeURIComponent(d)}`);
    return {
      responsePayload: { ok: true, action, ...json.data },
      summary: `تحويل ${d} م إلى الهجري: ${json.data?.hijri?.date || ''}`,
    };
  }

  if (name === 'islamic_asma_alhusna') {
    const numbers = typeof args.numbers === 'string' && args.numbers.trim() ? args.numbers.trim() : '';
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const url =
      numbers && numbers.toLowerCase() !== 'all'
        ? `https://api.aladhan.com/v1/asmaAlHusna/${encodeURIComponent(numbers)}`
        : 'https://api.aladhan.com/v1/asmaAlHusna';
    const json = await fetchJsonCached<{ data: Array<{ name: string; transliteration: string; number: number; en?: { meaning?: string } }> }>(
      url,
      60 * 60 * 1000,
    );
    let list = json.data || [];
    if (query) {
      const normQ = normalizeArabicText(query);
      list = list.filter(
        (item) =>
          normalizeArabicText(item.name).includes(normQ) ||
          item.transliteration.toLowerCase().includes(query.toLowerCase()) ||
          String(item.en?.meaning || '').toLowerCase().includes(query.toLowerCase()),
      );
    }
    return {
      responsePayload: { ok: true, count: list.length, names: list },
      summary: `أسماء الله الحسنى (${list.length} اسماً)`,
    };
  }

  throw new Error(`أداة قرآنية/نبوية غير معروفة: ${name}`);
}
