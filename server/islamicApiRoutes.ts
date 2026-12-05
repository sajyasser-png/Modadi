import { Router } from 'express';
import { executeExtendedIslamicTool } from './islamicExtendedTools.ts';
import { executeQuranSunnahTool } from './quranSunnahTools.ts';

const apiCache = new Map<string, { expiresAt: number; data: unknown }>();

async function fetchCachedJson<T>(url: string, ttlMs = 20 * 60 * 1000, timeoutMs = 15000): Promise<T> {
  const now = Date.now();
  const hit = apiCache.get(url);
  if (hit && hit.expiresAt > now) {
    return hit.data as T;
  }
  const resp = await fetch(url, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Midad-Islamic-Workspace/1.0',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} from ${url}`);
  }
  const data = (await resp.json()) as T;
  apiCache.set(url, { expiresAt: now + ttlMs, data });
  return data;
}

function normalizeArabic(text: string): string {
  return String(text || '')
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

const RIWAYA_FAWAZ_MAP: Record<string, { edition: string; label: string; reader: string }> = {
  hafs: { edition: 'ara-quranuthmanihaf', label: 'حفص عن عاصم (الرسم العثماني)', reader: 'عاصم الكوفي' },
  hafs_smart: { edition: 'ara-kingfahadquranc', label: 'مصحف المدينة المنورة (حفص الذكي)', reader: 'مجمع الملك فهد' },
  warsh: { edition: 'ara-quranwarsh', label: 'ورش عن نافع', reader: 'نافع المدني' },
  qaloon: { edition: 'ara-quranqaloon', label: 'قالون عن نافع', reader: 'نافع المدني' },
  doori: { edition: 'ara-qurandoori', label: 'الدوري عن أبي عمرو', reader: 'أبو عمرو البصري' },
  soosi: { edition: 'ara-quransoosi', label: 'السوسي عن أبي عمرو', reader: 'أبو عمرو البصري' },
  shouba: { edition: 'ara-quranshouba', label: 'شعبة عن عاصم', reader: 'عاصم الكوفي' },
  bazzi: { edition: 'ara-quranbazzi', label: 'البزي عن ابن كثير', reader: 'ابن كثير المكي' },
  qumbul: { edition: 'ara-quranqumbul', label: 'قنبل عن ابن كثير', reader: 'ابن كثير المكي' },
  indopak: { edition: 'ara-quranindopak', label: 'المصحف النستعليق (Indopak)', reader: 'برسم الهند وباكستان' },
  simple: { edition: 'ara-quran-la1', label: 'الرسم الإملائي الميسّر', reader: 'مبسط' },
};

const RIWAYA_ALQURAN_CLOUD_MAP: Record<string, string> = {
  tajweed: 'quran-tajweed',
  hafs: 'quran-uthmani',
  hafs_smart: 'quran-uthmani-min',
  simple: 'quran-simple',
  academy: 'quran-academy',
};

interface QuranComVerseRaw {
  id: number;
  verse_number: number;
  verse_key: string;
  page_number?: number;
  juz_number?: number;
  hizb_number?: number;
  ruku_number?: number;
  manzil_number?: number;
  sajdah_number?: number | null;
  text_uthmani?: string;
  text_uthmani_tajweed?: string;
  text_indopak?: string;
  text_imlaei?: string;
  words?: Array<{
    id: number;
    position: number;
    char_type_name: string;
    text_uthmani?: string;
    text_indopak?: string;
    translation?: { text?: string };
    transliteration?: { text?: string };
  }>;
}

async function fetchQuranComChapters(): Promise<any[]> {
  const cacheKey = 'qcom:chapters:ar';
  const hit = apiCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.data as any[];
  try {
    const res = await fetchCachedJson<{ chapters: any[] }>('https://api.quran.com/api/v4/chapters?language=ar', 60 * 60 * 1000);
    apiCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: res.chapters || [] });
    return res.chapters || [];
  } catch {
    const fallback = await fetchCachedJson<{ data: any[] }>('https://api.alquran.cloud/v1/surah', 60 * 60 * 1000);
    const mapped = (fallback.data || []).map((s: any) => ({
      id: s.number,
      name_arabic: s.name,
      name_simple: s.englishName,
      revelation_place: s.revelationType === 'Meccan' ? 'makkah' : 'madinah',
      verses_count: s.numberOfAyahs,
      translated_name: { name: s.englishNameTranslation },
    }));
    apiCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: mapped });
    return mapped;
  }
}

async function fetchQuranComSurahVerses(surah: number): Promise<QuranComVerseRaw[]> {
  const cacheKey = `qcom:surah:${surah}:tajweed`;
  const hit = apiCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.data as QuranComVerseRaw[];

  const all: QuranComVerseRaw[] = [];
  let page = 1;
  let totalPages = 1;
  const fields =
    'text_uthmani,text_uthmani_tajweed,text_indopak,text_imlaei,page_number,juz_number,hizb_number,ruku_number,manzil_number,sajdah_number';

  while (page <= totalPages && page <= 10) {
    const url = `https://api.quran.com/api/v4/verses/by_chapter/${surah}?language=ar&page=${page}&per_page=50&fields=${fields}`;
    const res = await fetchCachedJson<{
      verses?: QuranComVerseRaw[];
      pagination?: { total_pages?: number };
    }>(url, 60 * 60 * 1000, 15000);
    if (Array.isArray(res.verses)) {
      all.push(...res.verses);
    }
    totalPages = res.pagination?.total_pages || 1;
    page += 1;
  }

  apiCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: all });
  return all;
}

async function fetchQuranComPageVerses(pageNum: number): Promise<QuranComVerseRaw[]> {
  const fields =
    'text_uthmani,text_uthmani_tajweed,text_indopak,text_imlaei,page_number,juz_number,hizb_number,ruku_number,manzil_number,sajdah_number';
  const url = `https://api.quran.com/api/v4/verses/by_page/${pageNum}?language=ar&per_page=50&fields=${fields}`;
  const res = await fetchCachedJson<{ verses?: QuranComVerseRaw[] }>(url, 60 * 60 * 1000, 15000);
  return res.verses || [];
}

async function fetchQuranComJuzVerses(juzNum: number): Promise<QuranComVerseRaw[]> {
  const cacheKey = `qcom:juz:${juzNum}:tajweed`;
  const hit = apiCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) return hit.data as QuranComVerseRaw[];

  const all: QuranComVerseRaw[] = [];
  let page = 1;
  let totalPages = 1;
  const fields =
    'text_uthmani,text_uthmani_tajweed,text_indopak,text_imlaei,page_number,juz_number,hizb_number,ruku_number,manzil_number,sajdah_number';

  while (page <= totalPages && page <= 14) {
    const url = `https://api.quran.com/api/v4/verses/by_juz/${juzNum}?language=ar&page=${page}&per_page=50&fields=${fields}`;
    const res = await fetchCachedJson<{
      verses?: QuranComVerseRaw[];
      pagination?: { total_pages?: number };
    }>(url, 60 * 60 * 1000, 15000);
    if (Array.isArray(res.verses)) {
      all.push(...res.verses);
    }
    totalPages = res.pagination?.total_pages || 1;
    page += 1;
  }

  apiCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: all });
  return all;
}

async function fetchFawazSurahMap(edition: string, surah: number): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const url = `https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/${encodeURIComponent(edition)}/${surah}.json`;
  const data = await fetchCachedJson<{ chapter?: Array<{ chapter: number; verse: number; text: string }> }>(
    url,
    60 * 60 * 1000,
    12000,
  ).catch(() => null);
  for (const row of data?.chapter || []) {
    map.set(Number(row.verse), String(row.text || ''));
  }
  return map;
}

function buildAyahAudioUrl(surah: number, ayah: number, reciterFolder = 'Alafasy_128kbps'): string {
  const s = String(surah).padStart(3, '0');
  const a = String(ayah).padStart(3, '0');
  return `https://everyayah.com/data/${reciterFolder}/${s}${a}.mp3`;
}

export function createIslamicApiRouter(): Router {
  const router = Router();

  // --- 1. Quran Chapters List (114 Surahs) ---
  router.get('/quran/surahs', async (_req, res) => {
    try {
      const chapters = await fetchQuranComChapters();
      res.json({ ok: true, count: chapters.length, chapters });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب قائمة السور.' });
    }
  });

  // --- 2. Quran Reader (Surah / Mushaf Page 1-604 / Juz 1-30 across all Riwayat & Tajweed) ---
  router.get('/quran/read', async (req, res) => {
    try {
      const mode = req.query.mode === 'page' ? 'page' : req.query.mode === 'juz' ? 'juz' : 'surah';
      const surah = Math.max(1, Math.min(114, Number(req.query.surah || 1)));
      const pageNum = Math.max(1, Math.min(604, Number(req.query.page || 1)));
      const juzNum = Math.max(1, Math.min(30, Number(req.query.juz || 1)));
      const riwaya = String(req.query.riwaya || 'hafs').toLowerCase();
      const reciterFolder = String(req.query.reciterFolder || 'Alafasy_128kbps').replace(/[^a-zA-Z0-9_-]/g, '');

      const chapters = await fetchQuranComChapters();
      const chapterLookup = new Map<number, any>(chapters.map((c: any) => [Number(c.id), c]));

      let rawVerses: QuranComVerseRaw[] = [];
      let surahInfo: any = null;

      if (mode === 'surah') {
        rawVerses = await fetchQuranComSurahVerses(surah);
        surahInfo = await fetchCachedJson<{ chapter_info?: any }>(
          `https://api.quran.com/api/v4/chapters/${surah}/info?language=ar`,
          60 * 60 * 1000,
        )
          .then((r) => ({ ...chapterLookup.get(surah), ...r.chapter_info }))
          .catch(() => chapterLookup.get(surah) || null);
      } else if (mode === 'page') {
        rawVerses = await fetchQuranComPageVerses(pageNum);
      } else {
        rawVerses = await fetchQuranComJuzVerses(juzNum);
      }

      // Load specific Riwaya script when needed
      const distinctSurahs = Array.from(
        new Set(rawVerses.map((v) => Number(String(v.verse_key || `${surah}:1`).split(':')[0]))),
      );
      const riwayaTextBySurah = new Map<number, Map<number, string>>();

      if (riwaya in RIWAYA_FAWAZ_MAP && riwaya !== 'hafs' && riwaya !== 'tajweed' && riwaya !== 'indopak' && riwaya !== 'simple') {
        const ed = RIWAYA_FAWAZ_MAP[riwaya].edition;
        await Promise.all(
          distinctSurahs.map(async (sNum) => {
            const m = await fetchFawazSurahMap(ed, sNum);
            riwayaTextBySurah.set(sNum, m);
          }),
        );
      } else if (riwaya === 'academy') {
        if (mode === 'surah') {
          const aq = await fetchCachedJson<{ data?: { ayahs?: Array<{ numberInSurah: number; text: string }> } }>(
            `https://api.alquran.cloud/v1/surah/${surah}/${RIWAYA_ALQURAN_CLOUD_MAP.academy}`,
            60 * 60 * 1000,
          ).catch(() => null);
          const m = new Map<number, string>();
          for (const a of aq?.data?.ayahs || []) m.set(a.numberInSurah, a.text);
          riwayaTextBySurah.set(surah, m);
        }
      }

      const verses = rawVerses.map((v) => {
        const [sStr, aStr] = String(v.verse_key || `${surah}:${v.verse_number}`).split(':');
        const vSurah = Number(sStr) || surah;
        const vAyah = Number(aStr) || v.verse_number;
        const chMeta = chapterLookup.get(vSurah);

        const fawazMap = riwayaTextBySurah.get(vSurah);
        const fawazText = fawazMap?.get(vAyah);

        let displayText = v.text_uthmani || '';
        if (fawazText) {
          displayText = fawazText;
        } else if (riwaya === 'indopak' && v.text_indopak) {
          displayText = v.text_indopak;
        } else if (riwaya === 'simple' && v.text_imlaei) {
          displayText = v.text_imlaei;
        }

        return {
          id: v.id,
          verseKey: v.verse_key || `${vSurah}:${vAyah}`,
          surah: vSurah,
          surahName: chMeta?.name_arabic || `سورة ${vSurah}`,
          ayah: vAyah,
          text: displayText,
          tajweedHtml: v.text_uthmani_tajweed || v.text_uthmani || '',
          uthmaniText: v.text_uthmani || '',
          indopakText: v.text_indopak || '',
          imlaeiText: v.text_imlaei || '',
          pageNumber: v.page_number || pageNum,
          juzNumber: v.juz_number || 1,
          hizbNumber: v.hizb_number || 1,
          sajdahNumber: v.sajdah_number ?? null,
          audioUrl: buildAyahAudioUrl(vSurah, vAyah, reciterFolder),
        };
      });

      const activePage = verses[0]?.pageNumber || pageNum;
      const paddedPage = String(activePage).padStart(3, '0');
      const pageImageUrl = `https://cdn.jsdelivr.net/gh/GovarJabbar/Quran-PNG@master/${paddedPage}.png`;

      res.json({
        ok: true,
        mode,
        riwaya,
        surah: mode === 'surah' ? surah : verses[0]?.surah || surah,
        page: activePage,
        juz: verses[0]?.juzNumber || juzNum,
        pageImageUrl,
        surahInfo,
        versesCount: verses.length,
        verses,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحميل آيات المصحف.' });
    }
  });

  // --- 3. Deep Ayah Study: Tafsir + 10 Qira'at + Morphology/I'rab/Gharib + Asbab Nuzul ---
  router.get('/quran/ayah-study', async (req, res) => {
    try {
      const surah = Math.max(1, Math.min(114, Number(req.query.surah || 1)));
      const ayah = Math.max(1, Number(req.query.ayah || 1));
      const tafsirSlug = String(req.query.tafsir || 'ar-tafsir-ibn-kathir').trim();
      const ref = `${surah}:${ayah}`;

      const [
        tafsirCatalogRes,
        primaryTafsirRes,
        muyassarRes,
        tabariRes,
        irabRes,
        gharibRes,
        asbabWahidiRes,
        durrRes,
        tadabburRes,
        alNashrRes,
        mawsooatQiraatRes,
        qcomWordsRes,
        qiraatToolRes,
        translationsRes,
      ] = await Promise.allSettled([
        fetchCachedJson<any[]>('https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/editions.json', 24 * 60 * 60 * 1000),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${encodeURIComponent(tafsirSlug)}/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-tafsir-al-muyassar/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-tafsir-al-tabari/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-al-i-rab-al-muyassar/${surah}/${ayah}.json`).catch(() =>
          fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-jadwal-fi-irab-al-quran/${surah}/${ayah}.json`),
        ),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-siraj-fi-bayan-gharib-al-quran/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-asbab-al-nuzul-by-al-wahidi/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/ar-tafsir-al-durr-al-manthur/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/tadabbur-wa-amal/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-nashr-li-ibn-al-jazari/${surah}/${ayah}.json`),
        fetchCachedJson<any>(`https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/al-qira-at-al-mawsoo-ah-al-qur-aniyyah/${surah}/${ayah}.json`),
        fetchCachedJson<any>(
          `https://api.quran.com/api/v4/verses/by_key/${ref}?language=ar&words=true&word_fields=text_uthmani,text_indopak&fields=text_uthmani,text_uthmani_tajweed`,
        ),
        executeQuranSunnahTool('quran_qiraat_riwayat', { surah, ayah, riwaya: 'all', includeScholarlyNotes: true }),
        fetchCachedJson<any>(
          `https://api.alquran.cloud/v1/ayah/${ref}/editions/en.sahih,fr.hamidullah,id.indonesian,tr.diyanet,ur.jalandhry`,
          60 * 60 * 1000,
        ),
      ]);

      const tafsirsList =
        tafsirCatalogRes.status === 'fulfilled' && Array.isArray(tafsirCatalogRes.value)
          ? tafsirCatalogRes.value
              .filter((e: any) => String(e.language_name || '').toLowerCase() === 'arabic' || String(e.slug || '').startsWith('ar-'))
              .map((e: any) => ({ slug: e.slug, name: e.name, author: e.author_name }))
          : [];

      const words =
        qcomWordsRes.status === 'fulfilled'
          ? (qcomWordsRes.value?.verse?.words || [])
              .filter((w: any) => w.char_type_name === 'word')
              .map((w: any) => ({
                position: w.position,
                uthmani: w.text_uthmani || w.text,
                indopak: w.text_indopak,
                transliteration: w.transliteration?.text || '',
                translation: w.translation?.text || '',
              }))
          : [];

      res.json({
        ok: true,
        reference: ref,
        surah,
        ayah,
        tafsirCatalog: tafsirsList,
        selectedTafsir: {
          slug: tafsirSlug,
          text: primaryTafsirRes.status === 'fulfilled' ? primaryTafsirRes.value?.text || '' : '',
        },
        comparativeTafsirs: {
          muyassar: muyassarRes.status === 'fulfilled' ? muyassarRes.value?.text || '' : '',
          tabari: tabariRes.status === 'fulfilled' ? tabariRes.value?.text || '' : '',
        },
        irabText: irabRes.status === 'fulfilled' ? irabRes.value?.text || '' : '',
        gharibText: gharibRes.status === 'fulfilled' ? gharibRes.value?.text || '' : '',
        asbabWahidi: asbabWahidiRes.status === 'fulfilled' ? asbabWahidiRes.value?.text || '' : '',
        durrManthur: durrRes.status === 'fulfilled' ? durrRes.value?.text || '' : '',
        tadabburWaAmal: tadabburRes.status === 'fulfilled' ? tadabburRes.value?.text || '' : '',
        qiraatBooks: {
          alNashr: alNashrRes.status === 'fulfilled' ? alNashrRes.value?.text || '' : '',
          mawsooat: mawsooatQiraatRes.status === 'fulfilled' ? mawsooatQiraatRes.value?.text || '' : '',
        },
        riwayatComparison:
          qiraatToolRes.status === 'fulfilled' ? (qiraatToolRes.value?.responsePayload?.readings || []) : [],
        translations:
          translationsRes.status === 'fulfilled' && Array.isArray(translationsRes.value?.data)
            ? translationsRes.value.data.map((t: any) => ({
                language: t.edition?.language || '',
                name: t.edition?.name || t.edition?.englishName || '',
                text: t.text || '',
              }))
            : [],
        words,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحليل الآية.' });
    }
  });

  // --- 4. Quran Full-Text Search ---
  router.get('/quran/search', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      if (!q) {
        res.json({ ok: true, count: 0, matches: [] });
        return;
      }
      const data = await fetchCachedJson<any>(
        `https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/quran-simple-clean`,
        15 * 60 * 1000,
      ).catch(() => null);
      const matches = (data?.data?.matches || []).slice(0, 40).map((m: any) => ({
        surah: m.surah?.number,
        surahName: m.surah?.name,
        ayah: m.numberInSurah,
        text: m.text,
      }));
      res.json({ ok: true, count: data?.data?.count || matches.length, matches });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'فشل البحث في القرآن.' });
    }
  });

  // --- 5. MP3Quran Reciters, Radios & Verified Haramain Live TV ---
  const VERIFIED_HARAMAIN_STREAMS = [
    {
      id: 'quran_makkah',
      name: 'قناة القرآن الكريم المباشرة — المسجد الحرام (مكة المكرمة)',
      shortName: 'القرآن الكريم · مكة',
      city: 'مكة المكرمة',
      url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_quran/hls_roku/index.m3u8',
      backupUrl: 'https://media2.streambrothers.com:1936/8122/8122/playlist.m3u8',
      type: 'tv' as const,
    },
    {
      id: 'sunnah_madinah',
      name: 'قناة السنة النبوية المباشرة — المسجد النبوي (المدينة المنورة)',
      shortName: 'السنة النبوية · المدينة',
      city: 'المدينة المنورة',
      url: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
      backupUrl: 'https://cdn-globecast.akamaized.net/live/eds/saudi_sunnah/hls_roku/index.m3u8',
      type: 'tv' as const,
    },
    {
      id: 'quran_radio_tv',
      name: 'إذاعة القرآن الكريم السعودية — البث المباشر',
      shortName: 'إذاعة القرآن (بث مرئي)',
      city: 'الرياض',
      url: 'https://live.kwikmotion.com/sbrksaquranradiolive/srpksaquranradio/playlist.m3u8',
      backupUrl: 'https://live.kwikmotion.com/sbrksaquranradiolive/srpksaquranradio/playlist.m3u8',
      type: 'tv' as const,
    },
  ];

  const HLS_PROXY_ALLOWED_HOSTS = new Set([
    'cdn-globecast.akamaized.net',
    'media2.streambrothers.com',
    'live.kwikmotion.com',
    'win.holol.com',
  ]);

  async function probeM3u8Stream(url: string): Promise<{ ok: boolean; status: number; isM3u8: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(5500),
      });
      const text = await resp.text();
      return {
        ok: resp.ok && text.includes('#EXTM3U'),
        status: resp.status,
        isM3u8: text.includes('#EXTM3U'),
        latencyMs: Date.now() - start,
      };
    } catch {
      return { ok: false, status: 0, isM3u8: false, latencyMs: Date.now() - start };
    }
  }

  router.get('/live-tv', async (_req, res) => {
    try {
      const cacheKey = 'islamic:live-tv:verified:v1';
      const hit = apiCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        res.json(hit.data);
        return;
      }

      const checked = await Promise.all(
        VERIFIED_HARAMAIN_STREAMS.map(async (ch) => {
          const primaryProbe = await probeM3u8Stream(ch.url);
          if (primaryProbe.ok) {
            return {
              ...ch,
              activeUrl: ch.url,
              verified: true,
              status: primaryProbe.status,
              latencyMs: primaryProbe.latencyMs,
            };
          }
          const backupProbe = ch.backupUrl !== ch.url ? await probeM3u8Stream(ch.backupUrl) : primaryProbe;
          return {
            ...ch,
            activeUrl: backupProbe.ok ? ch.backupUrl : ch.url,
            verified: backupProbe.ok,
            status: backupProbe.status,
            latencyMs: backupProbe.latencyMs,
          };
        }),
      );

      const payload = {
        ok: true,
        checkedAt: new Date().toISOString(),
        channels: checked,
      };
      apiCache.set(cacheKey, { expiresAt: Date.now() + 2 * 60 * 1000, data: payload });
      res.json(payload);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر التحقق من روابط البث.' });
    }
  });

  // Strict allowlisted HLS proxy (used automatically if client CORS fallback is needed)
  router.get('/hls-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ ok: false, error: 'رابط البث مطلوب' });
        return;
      }
      const targetUrl = new URL(rawUrl);
      if (targetUrl.protocol !== 'https:' || !HLS_PROXY_ALLOWED_HOSTS.has(targetUrl.hostname.toLowerCase())) {
        res.status(403).json({ ok: false, error: 'المضيف غير مصرح به في وكيل البث.' });
        return;
      }

      const upstream = await fetch(targetUrl.toString(), {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(12000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).end();
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      const isPlaylist =
        targetUrl.pathname.endsWith('.m3u8') ||
        contentType.includes('mpegurl') ||
        contentType.includes('x-mpegURL');

      if (isPlaylist) {
        const text = await upstream.text();
        const rewritten = text
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
              return line.replace(/URI="([^"]+)"/g, (_m, uri) => {
                try {
                  const abs = new URL(uri, upstream.url || targetUrl.toString()).toString();
                  return `URI="/api/islamic/hls-proxy?url=${encodeURIComponent(abs)}"`;
                } catch {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, upstream.url || targetUrl.toString()).toString();
              return `/api/islamic/hls-proxy?url=${encodeURIComponent(abs)}`;
            } catch {
              return line;
            }
          })
          .join('\n');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(rewritten);
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType || 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=30');
      res.send(buf);
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب مقطع البث.' });
    }
  });

  router.get('/quran/audio', async (req, res) => {
    try {
      const action = String(req.query.action || 'reciters');
      if (action === 'radios') {
        const radiosRes = await fetchCachedJson<any>('https://www.mp3quran.net/api/v3/radios?language=ar', 30 * 60 * 1000);
        res.json({
          ok: true,
          radios: radiosRes.radios || [],
          liveTv: VERIFIED_HARAMAIN_STREAMS.map((ch, idx) => ({
            id: idx + 1,
            channelKey: ch.id,
            name: ch.name,
            url: ch.url,
          })),
        });
        return;
      }

      const q = String(req.query.q || '').trim();
      const riwayaFilter = String(req.query.riwaya || '').trim();
      const [recRes, riwRes] = await Promise.all([
        fetchCachedJson<any>('https://www.mp3quran.net/api/v3/reciters?language=ar', 60 * 60 * 1000),
        fetchCachedJson<any>('https://www.mp3quran.net/api/v3/riwayat?language=ar', 60 * 60 * 1000).catch(() => ({ riwayat: [] })),
      ]);

      let list: any[] = recRes.reciters || [];
      if (q) {
        const nq = normalizeArabic(q);
        list = list.filter((r) => normalizeArabic(r.name || '').includes(nq));
      }
      if (riwayaFilter) {
        const nf = normalizeArabic(riwayaFilter);
        list = list.filter((r) =>
          (r.moshaf || []).some((m: any) => normalizeArabic(m.name || '').includes(nf)),
        );
      }
      res.json({
        ok: true,
        total: list.length,
        reciters: list.slice(0, 80),
        riwayatCatalog: riwRes.riwayat || [],
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب القراء والتلاوات.' });
    }
  });

  // --- 6. Prayer Times, Monthly Calendar, Qibla, Hijri Holidays & Calculation Methods ---
  router.get('/prayer', async (req, res) => {
    try {
      const lat = req.query.latitude !== undefined ? Number(req.query.latitude) : null;
      const lng = req.query.longitude !== undefined ? Number(req.query.longitude) : null;
      const city = String(req.query.city || 'Makkah').trim();
      const country = String(req.query.country || 'SA').trim();
      const method = Number(req.query.method ?? 4); // 4 = Umm Al-Qura Makkah
      const school = Number(req.query.school ?? 0); // 0 = Shafi/Jumhur, 1 = Hanafi

      const now = new Date();
      const month = Number(req.query.month || now.getMonth() + 1);
      const year = Number(req.query.year || now.getFullYear());

      const useCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
      const dailyUrl = useCoords
        ? `https://api.aladhan.com/v1/timings?latitude=${lat}&longitude=${lng}&method=${method}&school=${school}`
        : `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}&school=${school}`;

      const calUrl = useCoords
        ? `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${lat}&longitude=${lng}&method=${method}&school=${school}`
        : `https://api.aladhan.com/v1/calendarByCity/${year}/${month}?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${method}&school=${school}`;

      const [dailyRes, calRes, methodsRes, holidayRes, specialRes] = await Promise.allSettled([
        fetchCachedJson<any>(dailyUrl, 5 * 60 * 1000),
        fetchCachedJson<any>(calUrl, 30 * 60 * 1000),
        fetchCachedJson<any>('https://api.aladhan.com/v1/methods', 24 * 60 * 60 * 1000),
        fetchCachedJson<any>('https://api.aladhan.com/v1/nextHijriHoliday', 60 * 60 * 1000),
        fetchCachedJson<any>('https://api.aladhan.com/v1/specialDays', 24 * 60 * 60 * 1000),
      ]);

      const dailyData = dailyRes.status === 'fulfilled' ? dailyRes.value?.data : null;
      const effectiveLat = useCoords ? lat! : Number(dailyData?.meta?.latitude || 21.4225);
      const effectiveLng = useCoords ? lng! : Number(dailyData?.meta?.longitude || 39.8262);
      const qiblaRes = await fetchCachedJson<any>(
        `https://api.aladhan.com/v1/qibla/${effectiveLat}/${effectiveLng}`,
        60 * 60 * 1000,
      ).catch(() => null);

      res.json({
        ok: true,
        location: { city, country, latitude: effectiveLat, longitude: effectiveLng },
        daily: dailyData,
        calendar: calRes.status === 'fulfilled' ? calRes.value?.data || [] : [],
        qibla: qiblaRes?.data || null,
        methods: methodsRes.status === 'fulfilled' ? methodsRes.value?.data || {} : {},
        nextHoliday: holidayRes.status === 'fulfilled' ? holidayRes.value?.data || null : null,
        specialDays: specialRes.status === 'fulfilled' ? specialRes.value?.data || [] : [],
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب مواقيت الصلاة.' });
    }
  });

  // --- 6b. Hijri <-> Gregorian Date Converter ---
  router.get('/prayer/convert', async (req, res) => {
    try {
      const mode = req.query.mode === 'hToG' ? 'hToG' : 'gToH';
      const date = String(req.query.date || '').trim();
      if (!date) {
        res.status(400).json({ ok: false, error: 'التاريخ مطلوب بصيغة DD-MM-YYYY' });
        return;
      }
      const data = await fetchCachedJson<any>(
        `https://api.aladhan.com/v1/${mode}/${encodeURIComponent(date)}`,
        24 * 60 * 60 * 1000,
      );
      res.json({ ok: true, mode, result: data.data });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحويل التاريخ.' });
    }
  });

  // --- 7. IslamHouse Approved Books, Fiqh Encyclopedia, Fatwas, Articles & Audio ---
  router.get('/library', async (req, res) => {
    try {
      const action = String(req.query.action || 'list');
      const BASE = 'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy';

      if (action === 'categories') {
        const raw = await fetchCachedJson<Record<string, any>>(`${BASE}/categories/showall/ar/json`, 60 * 60 * 1000);
        const categories = Object.values(raw || {}).filter((c) => c && typeof c === 'object' && c.title);
        res.json({ ok: true, count: categories.length, categories });
        return;
      }

      if (action === 'subcategories') {
        const sourceId = Number(req.query.categoryId || 199946);
        const raw = await fetchCachedJson<any>(`${BASE}/categories/viewcat/${sourceId}/ar/showall/json`, 60 * 60 * 1000);
        const subs = Array.isArray(raw) ? raw : Object.values(raw || {}).filter((x) => x && typeof x === 'object');
        res.json({ ok: true, categoryId: sourceId, subcategories: subs });
        return;
      }

      if (action === 'item') {
        const itemId = Number(req.query.itemId || 0);
        if (!itemId) {
          res.status(400).json({ ok: false, error: 'itemId مطلوب' });
          return;
        }
        const item = await fetchCachedJson<any>(`${BASE}/main/get-item/${itemId}/ar/json`, 30 * 60 * 1000);
        res.json({ ok: true, item });
        return;
      }

      // action === 'list'
      const type = String(req.query.type || 'showall').replace(/[^a-z]/g, '');
      const allowedTypes = ['showall', 'books', 'fatwa', 'articles', 'audios', 'videos', 'khotab'];
      const safeType = allowedTypes.includes(type) ? type : 'showall';
      const categoryId = req.query.categoryId ? Number(req.query.categoryId) : 0;
      const page = Math.max(1, Number(req.query.page || 1));
      const limit = Math.max(5, Math.min(25, Number(req.query.limit || 20)));
      const q = String(req.query.q || '').trim();

      if (q) {
        // Fetch 3 pages in parallel for broad keyword filtering across the selected category/type
        const urls = [1, 2, 3].map((p) =>
          categoryId > 0
            ? `${BASE}/main/get-category-items/${categoryId}/${safeType}/ar/ar/${p}/25/json`
            : `${BASE}/main/${safeType}/ar/ar/${p}/25/json`,
        );
        const pages = await Promise.all(urls.map((u) => fetchCachedJson<any>(u, 15 * 60 * 1000).catch(() => ({ data: [] }))));
        const combined: any[] = [];
        const seen = new Set<number>();
        for (const pg of pages) {
          for (const it of pg.data || []) {
            if (!seen.has(it.id)) {
              seen.add(it.id);
              combined.push(it);
            }
          }
        }
        const nq = normalizeArabic(q);
        const filtered = combined.filter(
          (it) =>
            normalizeArabic(it.title || '').includes(nq) ||
            normalizeArabic(it.description || '').includes(nq) ||
            (it.prepared_by || []).some((a: any) => normalizeArabic(a.title || '').includes(nq)),
        );
        res.json({
          ok: true,
          type: safeType,
          categoryId,
          page: 1,
          totalItems: filtered.length,
          pagesNumber: 1,
          items: filtered,
        });
        return;
      }

      const listUrl =
        categoryId > 0
          ? `${BASE}/main/get-category-items/${categoryId}/${safeType}/ar/ar/${page}/${limit}/json`
          : `${BASE}/main/${safeType}/ar/ar/${page}/${limit}/json`;
      const payload = await fetchCachedJson<any>(listUrl, 15 * 60 * 1000);
      res.json({
        ok: true,
        type: safeType,
        categoryId,
        page: payload.links?.current_page || page,
        totalItems: payload.links?.total_items || (payload.data || []).length,
        pagesNumber: payload.links?.pages_number || 1,
        items: payload.data || [],
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحميل المكتبة الإسلامية.' });
    }
  });

  // --- 8. Hadith Canonical Collections & HadeethEnc ---
  router.get('/hadith', async (req, res) => {
    try {
      const action = String(req.query.action || 'read');

      if (action === 'hadeethenc_cats') {
        const lang = String(req.query.lang || 'ar').slice(0, 5);
        const cats = await fetchCachedJson<any>(
          `https://hadeethenc.com/api/v1/categories/list/?language=${encodeURIComponent(lang)}`,
          60 * 60 * 1000,
        );
        res.json({ ok: true, categories: cats });
        return;
      }

      if (action === 'hadeethenc_list') {
        const lang = String(req.query.lang || 'ar').slice(0, 5);
        const categoryId = Number(req.query.categoryId || 1);
        const page = Math.max(1, Number(req.query.page || 1));
        const resData = await fetchCachedJson<any>(
          `https://hadeethenc.com/api/v1/hadeeths/list/?language=${encodeURIComponent(lang)}&category_id=${categoryId}&page=${page}&per_page=20`,
          20 * 60 * 1000,
        );
        res.json({ ok: true, ...resData });
        return;
      }

      if (action === 'hadeethenc_one') {
        const lang = String(req.query.lang || 'ar').slice(0, 5);
        const hadeethId = Number(req.query.hadeethId || 2962);
        const one = await fetchCachedJson<any>(
          `https://hadeethenc.com/api/v1/hadeeths/one/?language=${encodeURIComponent(lang)}&id=${hadeethId}`,
          30 * 60 * 1000,
        );
        res.json({ ok: true, hadeeth: one });
        return;
      }

      if (action === 'search') {
        const q = String(req.query.q || '').trim();
        const books = String(req.query.books || 'bukhari,muslim,nawawi,qudsi').trim();
        const toolRes = await executeQuranSunnahTool('hadith_search_collections', {
          query: q,
          books,
          language: 'ara',
          limit: 18,
        });
        res.json(toolRes.responsePayload);
        return;
      }

      // action === 'read' from Fawaz / Gading
      const book = String(req.query.book || 'nawawi').toLowerCase();
      const section = req.query.section !== undefined ? Number(req.query.section) : 1;
      const hadithNumber = req.query.hadithNumber !== undefined ? Number(req.query.hadithNumber) : undefined;
      const toolRes = await executeQuranSunnahTool('hadith_get_from_collection', {
        book,
        section: hadithNumber ? undefined : section,
        hadithNumber,
        language: 'ara',
        limit: 30,
      });
      res.json(toolRes.responsePayload);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب الحديث الشريف.' });
    }
  });

  // --- 9. Azkar, Hisn Al-Muslim, Audio Adhkar & Quranic Rabbana Duas ---
  router.get('/azkar', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim();
      const source = String(req.query.source || 'all').toLowerCase();

      const [hisnRes, audioAdhkarRes, rabbanaRes] = await Promise.allSettled([
        fetchCachedJson<Record<string, { text?: string[]; footnote?: string[] }>>(
          'https://raw.githubusercontent.com/rn0x/hisn_almuslim_json/main/hisn_almuslim.json',
          60 * 60 * 1000,
          18000,
        ),
        fetchCachedJson<any[]>(
          'https://raw.githubusercontent.com/rn0x/Adhkar-json/main/adhkar.json',
          60 * 60 * 1000,
          18000,
        ),
        fetchCachedJson<any>(
          `https://api.alquran.cloud/v1/search/${encodeURIComponent('ربنا')}/all/quran-simple-clean`,
          60 * 60 * 1000,
        ),
      ]);

      const normQ = q ? normalizeArabic(q) : '';

      // Parse Hisn al-Muslim (Record<chapterTitle, { text: string[], footnote: string[] }>)
      let hisnChapters: Array<{ id: number; title: string; audioUrl?: string; items: Array<{ text: string; repeat: number; audioUrl?: string }> }> = [];
      if (hisnRes.status === 'fulfilled' && hisnRes.value && typeof hisnRes.value === 'object') {
        hisnChapters = Object.entries(hisnRes.value)
          .map(([title, entry], idx) => ({
            id: idx + 1,
            title,
            items: Array.isArray(entry?.text)
              ? entry.text.map((t) => ({
                  text: String(t || ''),
                  repeat: 1,
                }))
              : [],
          }))
          .filter((c) => c.title && c.items.length > 0);
      }

      // Parse Adhkar-json with MP3
      let adhkarSections: Array<{ id: number; category: string; audioUrl?: string; items: Array<{ text: string; count: number; audioUrl?: string }> }> = [];
      if (audioAdhkarRes.status === 'fulfilled' && Array.isArray(audioAdhkarRes.value)) {
        const resolveMp3 = (p?: string) =>
          p ? (p.startsWith('http') ? p : `https://raw.githubusercontent.com/rn0x/Adhkar-json/main${p}`) : undefined;
        adhkarSections = audioAdhkarRes.value.map((sec: any, idx: number) => ({
          id: Number(sec.id || idx + 1),
          category: String(sec.category || `قسم ${idx + 1}`),
          audioUrl: resolveMp3(sec.audio),
          items: Array.isArray(sec.array)
            ? sec.array.map((it: any) => ({
                text: String(it.text || ''),
                count: Number(it.count || 1),
                audioUrl: resolveMp3(it.audio),
              }))
            : [],
        }));
      }

      // Quranic Rabbana Duas
      const rabbanaDuas =
        rabbanaRes.status === 'fulfilled'
          ? (rabbanaRes.value?.data?.matches || [])
              .filter((m: any) => String(m.text || '').includes('ربنا'))
              .slice(0, 45)
              .map((m: any) => ({
                surah: m.surah?.number,
                surahName: m.surah?.name,
                ayah: m.numberInSurah,
                text: m.text,
              }))
          : [];

      if (normQ) {
        hisnChapters = hisnChapters.filter(
          (c) => normalizeArabic(c.title).includes(normQ) || c.items.some((i) => normalizeArabic(i.text).includes(normQ)),
        );
        adhkarSections = adhkarSections.filter(
          (c) =>
            normalizeArabic(c.category).includes(normQ) || c.items.some((i) => normalizeArabic(i.text).includes(normQ)),
        );
      }

      res.json({
        ok: true,
        hisnCount: hisnChapters.length,
        adhkarCount: adhkarSections.length,
        rabbanaCount: rabbanaDuas.length,
        hisn: source === 'adhkar' || source === 'rabbana' ? [] : hisnChapters,
        adhkar: source === 'hisn' || source === 'rabbana' ? [] : adhkarSections,
        rabbana: source === 'hisn' || source === 'adhkar' ? [] : rabbanaDuas,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحميل الأذكار والأدعية.' });
    }
  });

  // --- 10. 99 Names of Allah (Asma Al-Husna) ---
  router.get('/asma', async (_req, res) => {
    try {
      const data = await fetchCachedJson<{ data: any[] }>('https://api.aladhan.com/v1/asmaAlHusna', 24 * 60 * 60 * 1000);
      res.json({ ok: true, count: (data.data || []).length, names: data.data || [] });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر جلب أسماء الله الحسنى.' });
    }
  });

  // --- 11. Zakat & Islamic Inheritance (Fara'id) Calculator ---
  router.post('/calculate', async (req, res) => {
    try {
      const result = await executeExtendedIslamicTool('islamic_zakat_and_inheritance', req.body || {});
      res.json(result.responsePayload);
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'خطأ في الحساب الشرعي.' });
    }
  });

  return router;
}
