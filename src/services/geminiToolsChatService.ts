export type GeminiToolKey =
  | 'googleSearch'
  | 'urlContext'
  | 'codeExecution'
  | 'googleMaps'
  | 'generateImage'
  | 'generateMusic'
  | 'generateVideo'
  | 'synthesizeSpeech'
  | 'embedContent'
  | 'calibratedDecision'
  | 'deepResearch'
  | 'antigravityAgent'
  | 'workspaceTools';

export interface GeminiToolDescriptor {
  key: GeminiToolKey;
  label: string;
  apiName: string;
  description: string;
}

export const GEMINI_TOOLS_CATALOG: GeminiToolDescriptor[] = [
  { key: 'googleSearch', label: 'بحث Google المباشر', apiName: 'googleSearch', description: 'البحث الحي في الويب مع توثيق المصادر والروابط' },
  { key: 'urlContext', label: 'قراءة الروابط', apiName: 'urlContext', description: 'جلب وتحليل محتوى صفحات الويب (حتى 20 رابطاً)' },
  { key: 'codeExecution', label: 'تنفيذ Python', apiName: 'codeExecution', description: 'تشغيل شيفرات بايثون وحساب النتائج برمجياً' },
  { key: 'googleMaps', label: 'خرائط Google', apiName: 'googleMaps', description: 'البحث عن الأماكن والمواقع والتقييمات الجغرافية' },
  { key: 'generateImage', label: 'توليد الصور', apiName: 'Nano Banana', description: 'إنشاء وتعديل الصور عبر نماذج الصور من Gemini' },
  { key: 'generateMusic', label: 'تأليف الموسيقى', apiName: 'Lyria 3', description: 'توليد مقاطع ومقطوعات موسيقية مع كلمات' },
  { key: 'generateVideo', label: 'توليد الفيديو', apiName: 'Omni Flash', description: 'إنشاء مقاطع فيديو عالية الدقة عبر Interactions API' },
  { key: 'synthesizeSpeech', label: 'القارئ الصوتي TTS', apiName: 'Gemini TTS', description: 'تحويل النصوص إلى مقاطع صوتية طبيعية' },
  { key: 'embedContent', label: 'التضمين الدلالي', apiName: 'gemini-embedding-2', description: 'حساب المتجهات الدلالية وقياس التشابه النصي' },
  { key: 'calibratedDecision', label: 'تقييم القرارات', apiName: 'gemini-decision-1', description: 'تقييمات احتمالية معايرة (نعم/لا، اختيار، مقياس)' },
  { key: 'deepResearch', label: 'البحث العميق', apiName: 'Deep Research', description: 'تقارير بحثية شاملة متعددة الخطوات' },
  { key: 'antigravityAgent', label: 'وكيل Antigravity', apiName: 'Antigravity', description: 'تنفيذ مهام برمجية وبحثية مستقلة في بيئة معزولة' },
  { key: 'workspaceTools', label: 'ملفات المشروع', apiName: 'Workspace', description: 'قراءة واستعراض والبحث داخل ملفات مساحة العمل' },
];

export const GEMINI_FALLBACK_TOOLS_CATALOG: Array<{ name: string; label: string; description: string }> = [
  { name: 'web_search', label: 'web_search', description: 'بحث الويب المباشر عبر الخادم عند تعطيل بحث Google' },
  { name: 'fetch', label: 'fetch', description: 'جلب وقراءة صفحات الويب والواجهات البرمجية عند تعطيل URL Context' },
  { name: 'read_file', label: 'read_file', description: 'قراءة ملفات المشروع' },
  { name: 'list_files', label: 'list_files', description: 'استعراض مجلدات وملفات المشروع' },
  { name: 'grep_search', label: 'grep_search', description: 'البحث النصي داخل ملفات المشروع' },
  { name: 'shared_space', label: 'shared_space', description: 'قراءة أو تحديث لوحة المساحة المشتركة' },
  { name: 'get_current_time', label: 'get_current_time', description: 'معرفة التاريخ والوقت الحالي' },
  { name: 'calculate', label: 'calculate', description: 'حاسبة رياضية دقيقة عند تعطيل تنفيذ Python' },
];

export type IslamicToolKey =
  | 'quranSurahAyah'
  | 'quranSearch'
  | 'quranWordMorphology'
  | 'quranTafsir'
  | 'quranTranslations'
  | 'quranQiraat'
  | 'quranAudio'
  | 'quranMetadata'
  | 'quranAsbabNuzul'
  | 'quranTajweed'
  | 'quranTadabbur'
  | 'quranMushafPages'
  | 'hadithCollections'
  | 'hadithSearch'
  | 'hadeethEnc'
  | 'hadithCatalog'
  | 'hadithSanadTakhrij'
  | 'islamhouseLibrary'
  | 'islamicSirahHistory'
  | 'islamicFiqhAqidah'
  | 'arabicIslamicLexicon'
  | 'islamicLiveChannels'
  | 'hisnAlmuslim'
  | 'quranicPropheticDuas'
  | 'prayerTimes'
  | 'qiblaHijri'
  | 'asmaAlHusna'
  | 'islamicZakatMawarith';

export type IslamicToolGroup = 'quran' | 'sunnah' | 'library' | 'utilities';

export interface IslamicToolDescriptor {
  key: IslamicToolKey;
  label: string;
  group: IslamicToolGroup;
  source: string;
  description: string;
}

export const ISLAMIC_TOOLS_CATALOG: IslamicToolDescriptor[] = [
  // القرآن الكريم وعلومه (12)
  {
    key: 'quranSurahAyah',
    label: 'السور والآيات والمنازل',
    group: 'quran',
    source: 'AlQuran Cloud / Quran.com',
    description: 'جلب السور والآيات والأجزاء والصفحات والأحزاب والمنازل والأركاع والسجدات بالرسم العثماني',
  },
  {
    key: 'quranSearch',
    label: 'البحث في القرآن',
    group: 'quran',
    source: 'Quran.com v4 + AlQuran Cloud',
    description: 'البحث النصي في كامل القرآن الكريم بالعربية أو الترجمات',
  },
  {
    key: 'quranWordMorphology',
    label: 'الإعراب والصرف والغريب',
    group: 'quran',
    source: 'Quran.com Words + spa5k I\'rab',
    description: 'تحليل الكلمات والجذر اللغوي والإعراب الميسر وغريب القرآن',
  },
  {
    key: 'quranTafsir',
    label: 'تفاسير القرآن (55+)',
    group: 'quran',
    source: 'spa5k/tafsir_api',
    description: 'ابن كثير، الطبري، القرطبي، السعدي، البغوي، الميسر، الجلالين، التحرير والتنوير وغيرها',
  },
  {
    key: 'quranTranslations',
    label: 'ترجمات المعاني (440+)',
    group: 'quran',
    source: 'QuranEnc + Fawaz Quran API',
    description: 'ترجمات موثوقة لمعاني القرآن بأكثر من 90 لغة',
  },
  {
    key: 'quranQiraat',
    label: 'القراءات والروايات',
    group: 'quran',
    source: 'Fawaz Quran API + النشر',
    description: 'مقارنة روايات حفص، ورش، قالون، الدوري، السوسي، شعبة، البزي، قنبل مع النشر لابن الجزري',
  },
  {
    key: 'quranAudio',
    label: 'التلاوات والإذاعات',
    group: 'quran',
    source: 'MP3Quran v3 + AlQuran Cloud',
    description: 'تلاوات 230+ قارئاً للسور والآيات مع مشغل صوتي وإذاعات القرآن المباشرة',
  },
  {
    key: 'quranMetadata',
    label: 'فهرس وبنية المصحف',
    group: 'quran',
    source: 'AlQuran Cloud Meta',
    description: 'فهرس 114 سورة ومواضع السجود الـ15 والأجزاء والصفحات والمكي والمدني',
  },
  {
    key: 'quranAsbabNuzul',
    label: 'أسباب النزول ومقاصد السور',
    group: 'quran',
    source: 'الواحدي + الدر المنثور + Quran.com',
    description: 'أسباب النزول وسبب التسمية وفضل السور وموضوعاتها الرئيسية',
  },
  {
    key: 'quranTajweed',
    label: 'أحكام التجويد وتفصيلها',
    group: 'quran',
    source: 'AlQuran Cloud Tajweed',
    description: 'استخراج أحكام الغنة والإدغام والإخفاء والإقلاب والمدود والقلقلة لكل آية',
  },
  {
    key: 'quranTadabbur',
    label: 'التدبر والتفسير الصوتي',
    group: 'quran',
    source: 'التدبر والعمل + MP3Quran Tafsir',
    description: 'منهاج التدبر والعمل للآيات ومقاطع التدبر والتفسير الصوتي',
  },
  {
    key: 'quranMushafPages',
    label: 'صفحات المصحف المصورة',
    group: 'quran',
    source: 'Quran-PNG (1–604)',
    description: 'عرض صور صفحات مصحف المدينة المنورة عالية الدقة (1–604) داخل المحادثة',
  },

  // السنة النبوية والحديث الشريف (5)
  {
    key: 'hadithCollections',
    label: 'دواوين السنة التسعة',
    group: 'sunnah',
    source: 'Fawaz Hadith + Gading API',
    description: 'البخاري، مسلم، أبو داود، الترمذي، النسائي، ابن ماجه، مالك، أحمد، الدارمي، النووية والقدسي',
  },
  {
    key: 'hadithSearch',
    label: 'البحث في الأحاديث',
    group: 'sunnah',
    source: 'Fawaz Hadith + Gading API',
    description: 'بحث نصي عربي وإنجليزي عبر الكتب التسعة والأربعين النووية والقدسي',
  },
  {
    key: 'hadeethEnc',
    label: 'موسوعة HadeethEnc',
    group: 'sunnah',
    source: 'HadeethEnc.com API',
    description: 'أحاديث مشروحة مع الدرجة ومعاني الكلمات والفوائد المستنبطة بـ50+ لغة',
  },
  {
    key: 'hadithCatalog',
    label: 'فهارس وأبواب الحديث',
    group: 'sunnah',
    source: 'Fawaz Hadith Metadata',
    description: 'استعراض الكتب والأبواب والترقيمات والإصدارات اللغوية المتاحة',
  },
  {
    key: 'hadithSanadTakhrij',
    label: 'التخريج ودرجات المحدثين',
    group: 'sunnah',
    source: 'Canonical Collections + HadeethEnc',
    description: 'تخريج الحديث ومقارنة رواياته في الكتب السبعة ودرجات التصحيح',
  },

  // المكتبة الإسلامية والسيرة والفقه واللغة (5)
  {
    key: 'islamhouseLibrary',
    label: 'مكتبة IslamHouse الشاملة',
    group: 'library',
    source: 'IslamHouse.com v3 API',
    description: 'آلاف الكتب PDF والفتاوى والمقالات والخطب والصوتيات وشجرة التصنيفات الإسلامية',
  },
  {
    key: 'islamicSirahHistory',
    label: 'السيرة والصحابة والتاريخ',
    group: 'library',
    source: 'Arabic Wikipedia + Sirah API',
    description: 'السيرة النبوية والغزوات وسير الصحابة والخلفاء والعلماء والتاريخ الإسلامي',
  },
  {
    key: 'islamicFiqhAqidah',
    label: 'الفقه والعقيدة والفتاوى',
    group: 'library',
    source: 'IslamHouse Fiqh & Fatwa',
    description: 'مراجع الفقه وأصوله والعقيدة والمعاملات والأسرة والفتاوى الشرعية',
  },
  {
    key: 'arabicIslamicLexicon',
    label: 'المعجم العربي والشرعي',
    group: 'library',
    source: 'Arabic Wiktionary + Wikipedia',
    description: 'تأصيل المفردات العربية والجذور اللغوية والمصطلحات الشرعية والفقهية',
  },
  {
    key: 'islamicLiveChannels',
    label: 'قناتا الحرمين والدروس',
    group: 'library',
    source: 'MP3Quran Live TV + IslamHouse',
    description: 'البث المباشر لقناتي القرآن والسنة النبوية وخطب الجمعة والدروس الصوتية',
  },

  // العبادات والأذكار والمواقيت والفرائض (6)
  {
    key: 'hisnAlmuslim',
    label: 'حصن المسلم (134 باباً)',
    group: 'utilities',
    source: 'hisn_almuslim_json',
    description: 'أذكار الصباح والمساء والنوم والصلاة والاستخارة والأدعية المأثورة كاملة',
  },
  {
    key: 'quranicPropheticDuas',
    label: 'الأذكار الصوتية والأدعية',
    group: 'utilities',
    source: 'Adhkar-json + أدعية ربّنا',
    description: 'موسوعة الأذكار مع عداد التكرار وملفات MP3 صوتية وأدعية "ربّنا" القرآنية',
  },
  {
    key: 'prayerTimes',
    label: 'مواقيت الصلاة والجدول الشهري',
    group: 'utilities',
    source: 'AlAdhan API v1',
    description: 'مواقيت الصلاة اليومية والشهرية بالمدينة أو الإحداثيات ومنهجيات الحساب العالمية',
  },
  {
    key: 'qiblaHijri',
    label: 'القبلة والتقويم والمناسبات',
    group: 'utilities',
    source: 'AlAdhan API v1',
    description: 'اتجاه القبلة بالدرجات وتحويل الهجري والميلادي والأعياد والمناسبات الإسلامية',
  },
  {
    key: 'asmaAlHusna',
    label: 'أسماء الله الحسنى',
    group: 'utilities',
    source: 'AlAdhan AsmaAlHusna API',
    description: 'الأسماء الـ99 الحسنى مع الشرح والبحث بالاسم أو الرقم',
  },
  {
    key: 'islamicZakatMawarith',
    label: 'حاسبة الزكاة والمواريث',
    group: 'utilities',
    source: 'حساب شرعي دقيق (الفرائض)',
    description: 'حساب زكاة المال والذهب والفضة والأسهم، وتوزيع التركة والفرائض والعول والرد بدقة',
  },
];

export interface GeminiAttachment {
  name: string;
  mimeType: string;
  dataBase64: string;
}

export interface GeminiToolInvocation {
  callId: string;
  name: string;
  label: string;
  args: Record<string, unknown>;
  status: 'running' | 'done' | 'error';
  durationMs?: number;
  summary?: string;
}

export interface GeminiCodeExecutionBlock {
  phase: 'code' | 'result';
  language?: string;
  code?: string;
  outcome?: string;
  output?: string;
}

export interface GeminiGroundingBundle {
  webSources: Array<{ title: string; uri: string }>;
  searchQueries: string[];
  urlContexts: Array<{ url: string; status: string }>;
  mapPlaces: Array<{ title: string; uri: string; snippet?: string }>;
}

export interface GeminiChatArtifact {
  id: string;
  kind: 'image' | 'audio' | 'video' | 'decision' | 'embedding' | 'map' | 'research';
  title: string;
  mimeType?: string;
  dataUrl?: string;
  text?: string;
  meta?: Record<string, unknown>;
}

export interface GeminiUsageStats {
  inputTokens?: number;
  outputTokens?: number;
  thoughtTokens?: number;
  totalTokens?: number;
  durationMs?: number;
}

export interface GeminiToolsChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking?: string;
  model?: string;
  attachments?: GeminiAttachment[];
  toolInvocations?: GeminiToolInvocation[];
  codeBlocks?: GeminiCodeExecutionBlock[];
  grounding?: GeminiGroundingBundle;
  artifacts?: GeminiChatArtifact[];
  usage?: GeminiUsageStats;
  createdAt: string;
}

export interface RawSseLogItem {
  id: string;
  event: string;
  timestamp: string;
  preview: string;
}

export interface GeminiToolsSseCallbacks {
  onSessionStart?: (data: {
    requestId: string;
    model: string;
    enabledTools: string[];
    enabledIslamicTools?: string[];
    fallbackTools?: string[];
    all13Disabled?: boolean;
  }) => void;
  onTurnStart?: (data: { step: number; model: string }) => void;
  onThoughtDelta?: (text: string) => void;
  onTextDelta?: (text: string) => void;
  onCodeExecution?: (block: GeminiCodeExecutionBlock) => void;
  onToolCall?: (call: { callId: string; name: string; label: string; args: Record<string, unknown> }) => void;
  onToolResult?: (res: {
    callId: string;
    name: string;
    label: string;
    status: 'done' | 'error';
    durationMs: number;
    summary: string;
  }) => void;
  onGrounding?: (grounding: GeminiGroundingBundle) => void;
  onArtifact?: (artifact: GeminiChatArtifact) => void;
  onUsage?: (usage: GeminiUsageStats) => void;
  onError?: (err: { code?: string; message: string }) => void;
  onDone?: (summary: { requestId: string; totalDurationMs: number; toolCallsCount: number; usage?: GeminiUsageStats }) => void;
  onRawSseEvent?: (log: RawSseLogItem) => void;
}

export async function streamGeminiAllToolsChat(
  params: {
    model: string;
    thinkingLevel: string;
    systemInstruction?: string;
    enabledTools: Record<GeminiToolKey, boolean>;
    enabledIslamicTools?: Record<IslamicToolKey, boolean>;
    userLocation?: { latitude: number; longitude: number };
    messages: Array<{ role: 'user' | 'assistant'; content: string; attachments?: GeminiAttachment[] }>;
  },
  callbacks: GeminiToolsSseCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  const resp = await fetch('/api/gemini/tools-chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    credentials: 'include',
    body: JSON.stringify(params),
    signal,
  });

  if (!resp.ok || !resp.body) {
    let msg = `فشل فتح قناة البث SSE (HTTP ${resp.status}).`;
    try {
      const json = await resp.json();
      if (json?.error) msg = json.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split('\n');
    let frameId = '';
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('id:')) {
        frameId = line.slice(3).trim();
      } else if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: any;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = { raw: rawData };
    }

    callbacks.onRawSseEvent?.({
      id: frameId || String(Date.now()),
      event: eventName,
      timestamp: new Date().toLocaleTimeString('en-GB', { hour12: false }),
      preview: rawData.slice(0, 140),
    });

    switch (eventName) {
      case 'session_start':
        callbacks.onSessionStart?.(parsed);
        break;
      case 'turn_start':
        callbacks.onTurnStart?.(parsed);
        break;
      case 'thought_delta':
        if (parsed?.text) callbacks.onThoughtDelta?.(String(parsed.text));
        break;
      case 'text_delta':
        if (parsed?.text) callbacks.onTextDelta?.(String(parsed.text));
        break;
      case 'code_execution':
        callbacks.onCodeExecution?.(parsed);
        break;
      case 'tool_call':
        callbacks.onToolCall?.(parsed);
        break;
      case 'tool_result':
        callbacks.onToolResult?.(parsed);
        break;
      case 'grounding':
        callbacks.onGrounding?.(parsed);
        break;
      case 'artifact':
        callbacks.onArtifact?.(parsed);
        break;
      case 'usage':
        callbacks.onUsage?.(parsed);
        break;
      case 'error':
        callbacks.onError?.(parsed);
        break;
      case 'done':
        callbacks.onDone?.(parsed);
        break;
      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const frame = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      if (frame.trim()) {
        dispatchFrame(frame);
      }
      sepIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    dispatchFrame(buffer);
  }
}
