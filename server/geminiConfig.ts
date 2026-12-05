import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { PROJECT_ROOT, SHARED_DIR } from './opencodeRuntime.ts';

export const GEMINI_SETTINGS_PATH = path.join(SHARED_DIR, 'gemini-settings.json');

export interface GeminiTaskSettings {
  taskExecutionModel: string;
  ttsPrimaryModel: string;
  ttsFallbackModel: string;
  ttsVoice: string;
  liveChatModel: string;
  liveTranslateModel: string;
  liveChatVoice: string;
  liveTranslateVoice: string;
}

export const DEFAULT_GEMINI_SETTINGS: GeminiTaskSettings = {
  taskExecutionModel: 'gemini-4-hydrogen',
  ttsPrimaryModel: 'gemini-3.8-flash-tts',
  ttsFallbackModel: 'gemini-3.8-flash-lite-tts',
  ttsVoice: 'Kore',
  liveChatModel: 'gemini-4-live',
  liveTranslateModel: 'gemini-4-live-translate',
  liveChatVoice: 'Zephyr',
  liveTranslateVoice: 'mirror',
};

export type GeminiModelCategory = 'audio' | 'text' | 'gemma_robotics' | 'multimodal_other';

export interface ProviderGeminiModel {
  id: string;
  rawName: string;
  displayName: string;
  description: string;
  category: GeminiModelCategory;
  subCategory: string;
  supportedActions: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface ProviderVoiceInfo {
  id: string;
  displayName: string;
  gender?: string;
  languageCode?: string;
}

const DEFAULT_VOICES: ProviderVoiceInfo[] = [
  { id: 'Kore', displayName: 'Kore' },
  { id: 'Puck', displayName: 'Puck' },
  { id: 'Charon', displayName: 'Charon' },
  { id: 'Fenrir', displayName: 'Fenrir' },
  { id: 'Zephyr', displayName: 'Zephyr' },
];

export const GEMINI_API_KEY_SECRET_PATH = path.join(SHARED_DIR, 'gemini-api-key.secret.json');

export interface GeminiApiKeyStatus {
  configured: boolean;
  source: 'custom' | 'env' | 'none';
  maskedKey: string;
}

function getEnvGeminiApiKey(): string {
  return String(process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
}

function maskApiKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '';
  if (clean.length <= 8) return `${clean.slice(0, 2)}••••`;
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}

let customRuntimeApiKey: string | null = null;
let cachedClientKey = '';
let cachedBetaClient: GoogleGenAI | null = null;

function loadStoredCustomApiKey(): string {
  if (customRuntimeApiKey !== null) return customRuntimeApiKey;
  try {
    if (fs.existsSync(GEMINI_API_KEY_SECRET_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GEMINI_API_KEY_SECRET_PATH, 'utf8')) as { apiKey?: string };
      customRuntimeApiKey = typeof parsed?.apiKey === 'string' ? parsed.apiKey.trim() : '';
      return customRuntimeApiKey;
    }
  } catch {
    // ignore read error
  }
  customRuntimeApiKey = '';
  return customRuntimeApiKey;
}

export function getEffectiveGeminiApiKey(): string {
  const custom = loadStoredCustomApiKey();
  if (custom) return custom;
  return getEnvGeminiApiKey();
}

export function getGeminiApiKeyStatus(): GeminiApiKeyStatus {
  const custom = loadStoredCustomApiKey();
  if (custom) {
    return { configured: true, source: 'custom', maskedKey: maskApiKey(custom) };
  }
  const envKey = getEnvGeminiApiKey();
  if (envKey) {
    return { configured: true, source: 'env', maskedKey: maskApiKey(envKey) };
  }
  return { configured: false, source: 'none', maskedKey: '' };
}

function buildGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getGeminiBetaClient(): GoogleGenAI | null {
  const activeKey = getEffectiveGeminiApiKey();
  if (!activeKey) {
    cachedBetaClient = null;
    cachedClientKey = '';
    return null;
  }
  if (!cachedBetaClient || cachedClientKey !== activeKey) {
    cachedBetaClient = buildGeminiClient(activeKey);
    cachedClientKey = activeKey;
  }
  return cachedBetaClient;
}

export async function setRuntimeGeminiApiKey(rawKey: string): Promise<GeminiApiKeyStatus> {
  const cleaned = String(rawKey || '').trim();
  if (!cleaned || cleaned.length < 12) {
    throw new Error('صيغة مفتاح Gemini API غير صالحة. يرجى إدخال مفتاح صحيح.');
  }

  const probeClient = buildGeminiClient(cleaned);
  try {
    await probeClient.models.list({ config: { pageSize: 1 } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('401') || msg.includes('403') || msg.includes('400')) {
      throw new Error('تم رفض مفتاح Gemini API من المزوّد. تأكد من صحة المفتاح وصلاحياته.');
    }
    // Network blips still shouldn't accept visibly malformed keys, rethrow clear reason
    throw new Error(`تعذر التحقق من مفتاح Gemini API: ${msg}`);
  }

  customRuntimeApiKey = cleaned;
  cachedBetaClient = probeClient;
  cachedClientKey = cleaned;

  try {
    ensureSharedDir();
    fs.writeFileSync(
      GEMINI_API_KEY_SECRET_PATH,
      JSON.stringify({ apiKey: cleaned, updatedAt: new Date().toISOString() }, null, 2),
      { encoding: 'utf8', mode: 0o600 },
    );
  } catch {
    // keep active in memory if fs write fails
  }

  return getGeminiApiKeyStatus();
}

export function clearRuntimeGeminiApiKey(): GeminiApiKeyStatus {
  customRuntimeApiKey = '';
  cachedBetaClient = null;
  cachedClientKey = '';
  try {
    if (fs.existsSync(GEMINI_API_KEY_SECRET_PATH)) {
      fs.unlinkSync(GEMINI_API_KEY_SECRET_PATH);
    }
  } catch {
    // ignore
  }
  return getGeminiApiKeyStatus();
}

function ensureSharedDir(): void {
  if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
  }
}

let cachedSettings: GeminiTaskSettings | null = null;

export function getGeminiTaskSettings(): GeminiTaskSettings {
  if (cachedSettings) return { ...cachedSettings };
  try {
    if (fs.existsSync(GEMINI_SETTINGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(GEMINI_SETTINGS_PATH, 'utf8')) as Partial<GeminiTaskSettings>;
      cachedSettings = {
        ...DEFAULT_GEMINI_SETTINGS,
        ...parsed,
      };
      return { ...cachedSettings };
    }
  } catch {
    // fallback to defaults
  }
  cachedSettings = { ...DEFAULT_GEMINI_SETTINGS };
  return { ...cachedSettings };
}

export function updateGeminiTaskSettings(patch: Partial<GeminiTaskSettings>): GeminiTaskSettings {
  const current = getGeminiTaskSettings();
  const clean = (val: unknown, fallback: string) =>
    typeof val === 'string' && val.trim() ? val.trim() : fallback;

  const next: GeminiTaskSettings = {
    taskExecutionModel: clean(patch.taskExecutionModel, current.taskExecutionModel),
    ttsPrimaryModel: clean(patch.ttsPrimaryModel, current.ttsPrimaryModel),
    ttsFallbackModel: clean(patch.ttsFallbackModel, current.ttsFallbackModel),
    ttsVoice: clean(patch.ttsVoice, current.ttsVoice),
    liveChatModel: clean(patch.liveChatModel, current.liveChatModel),
    liveTranslateModel: clean(patch.liveTranslateModel, current.liveTranslateModel),
    liveChatVoice: clean(patch.liveChatVoice, current.liveChatVoice),
    liveTranslateVoice: clean(patch.liveTranslateVoice, current.liveTranslateVoice),
  };

  cachedSettings = next;
  try {
    ensureSharedDir();
    fs.writeFileSync(GEMINI_SETTINGS_PATH, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // keep in memory if fs write fails
  }
  return { ...next };
}

export function resetGeminiTaskSettings(): GeminiTaskSettings {
  cachedSettings = { ...DEFAULT_GEMINI_SETTINGS };
  try {
    ensureSharedDir();
    fs.writeFileSync(GEMINI_SETTINGS_PATH, JSON.stringify(cachedSettings, null, 2), 'utf8');
  } catch {
    // ignore
  }
  return { ...cachedSettings };
}

function classifyProviderModel(
  id: string,
  displayName: string,
  description: string,
  supportedActions: string[],
): { category: GeminiModelCategory; subCategory: string } {
  const idLower = id.toLowerCase();
  const metaLower = `${displayName} ${description}`.toLowerCase();
  const actionsLower = supportedActions.map((a) => a.toLowerCase());
  const supportsBidi = actionsLower.some((a) => a.includes('bidigeneratecontent'));

  // 1. Gemma & Robotics Models (checked early so robotics streaming stays grouped with Robotics)
  if (idLower.includes('robotics') || idLower.includes('robot')) {
    return {
      category: 'gemma_robotics',
      subCategory: idLower.includes('streaming') || supportsBidi ? 'Robotics (البث الحي)' : 'Robotics',
    };
  }
  if (idLower.includes('gemma')) {
    return { category: 'gemma_robotics', subCategory: 'Gemma' };
  }

  // 2. Interactive Worlds / Video / Agents / Media / Embeddings / Decisions
  if (idLower.includes('genie')) {
    return { category: 'multimodal_other', subCategory: 'العوالم التفاعلية (Genie)' };
  }
  if (idLower.includes('antigravity') || idLower.includes('deep-research')) {
    return { category: 'multimodal_other', subCategory: 'الوكلاء والبحث العميق' };
  }

  // 3. Audio & Voice Models (Live, Live Translate, TTS, Transcribe, Native Audio, Music)
  if (idLower.includes('live-translate') || idLower.includes('translate')) {
    return { category: 'audio', subCategory: 'الترجمة الصوتية الفورية' };
  }
  if (idLower.includes('transcribe')) {
    return { category: 'audio', subCategory: 'التفريغ الصوتي' };
  }
  if (idLower.includes('tts') || idLower.includes('speech')) {
    return { category: 'audio', subCategory: 'تحويل النص إلى كلام (TTS)' };
  }
  if (idLower.includes('lyria')) {
    return { category: 'audio', subCategory: 'توليد الموسيقى والصوتيات' };
  }
  if (idLower.includes('live') || idLower.includes('native-audio') || idLower.includes('audio') || supportsBidi) {
    return { category: 'audio', subCategory: 'المحادثة الصوتية الحية' };
  }

  // 4. Multimodal Media, Embedding, Decision & Specialized Models
  if (idLower.includes('image') || idLower.includes('imagen') || idLower.includes('nano-banana')) {
    return { category: 'multimodal_other', subCategory: 'توليد وتعديل الصور' };
  }
  if (idLower.includes('omni') || idLower.includes('veo')) {
    return { category: 'multimodal_other', subCategory: 'الفيديو متعدد الوسائط' };
  }
  if (idLower.includes('embed')) {
    return { category: 'multimodal_other', subCategory: 'التضمين (Embeddings)' };
  }
  if (idLower.includes('decision')) {
    return { category: 'multimodal_other', subCategory: 'اتخاذ القرار (Decisions)' };
  }
  if (idLower === 'aqa') {
    return { category: 'multimodal_other', subCategory: 'الإجابة الموثّقة (AQA)' };
  }

  // 5. Gemini Text & Reasoning Models
  if (idLower.includes('computer-use')) {
    return { category: 'text', subCategory: 'استخدام الحاسوب (Computer Use)' };
  }
  if (idLower.includes('gemini') || metaLower.includes('gemini')) {
    return { category: 'text', subCategory: 'نصوص وتفكير Gemini' };
  }

  // Fallback: keep every single remaining provider model without exclusion
  return { category: 'multimodal_other', subCategory: 'نماذج المزوّد الأخرى' };
}

export async function fetchAllGeminiProviderModels(): Promise<{
  models: ProviderGeminiModel[];
  voices: ProviderVoiceInfo[];
  counts: Record<GeminiModelCategory | 'total', number>;
  fetchedAt: string;
}> {
  const client = getGeminiBetaClient();
  if (!client) {
    throw new Error('مفتاح Gemini API غير مضبوط في الخادم. يرجى إدخاله من الإعدادات أو ضبط GEMINI_API_KEY.');
  }

  const models: ProviderGeminiModel[] = [];
  const seen = new Set<string>();

  const pager = await client.models.list({ config: { pageSize: 100 } });
  for await (const raw of pager) {
    const rawName = String(raw.name || '').trim();
    if (!rawName) continue;
    const id = rawName.replace(/^models\//, '');
    if (seen.has(id)) continue;
    seen.add(id);

    const displayName = String(raw.displayName || id);
    const description = String(raw.description || '');
    const supportedActions = Array.isArray(raw.supportedActions)
      ? raw.supportedActions.map((a) => String(a))
      : [];
    const { category, subCategory } = classifyProviderModel(id, displayName, description, supportedActions);

    models.push({
      id,
      rawName,
      displayName,
      description,
      category,
      subCategory,
      supportedActions,
      inputTokenLimit: typeof raw.inputTokenLimit === 'number' ? raw.inputTokenLimit : undefined,
      outputTokenLimit: typeof raw.outputTokenLimit === 'number' ? raw.outputTokenLimit : undefined,
    });
  }

  // Sort predictably within categories
  models.sort((a, b) => a.id.localeCompare(b.id));

  let voices: ProviderVoiceInfo[] = DEFAULT_VOICES;
  try {
    const voiceResp = await client.voices.list({
      type: ['prebuilt'],
      page_size: 50,
    });
    if (Array.isArray(voiceResp.voices) && voiceResp.voices.length > 0) {
      const mapped = voiceResp.voices
        .filter((v) => typeof v.id === 'string' && v.id.trim().length > 0)
        .map((v) => ({
          id: String(v.id),
          displayName: String(v.display_name || v.id),
          gender: v.gender ? String(v.gender) : undefined,
          languageCode: v.language_code ? String(v.language_code) : undefined,
        }));
      if (mapped.length > 0) {
        voices = mapped;
      }
    }
  } catch {
    // Fallback gracefully to standard preset voices if /voices endpoint is unavailable
    voices = DEFAULT_VOICES;
  }

  const counts: Record<GeminiModelCategory | 'total', number> = {
    total: models.length,
    audio: models.filter((m) => m.category === 'audio').length,
    text: models.filter((m) => m.category === 'text').length,
    gemma_robotics: models.filter((m) => m.category === 'gemma_robotics').length,
    multimodal_other: models.filter((m) => m.category === 'multimodal_other').length,
  };

  return {
    models,
    voices,
    counts,
    fetchedAt: new Date().toISOString(),
  };
}

export async function runGeminiTaskTest(model: string, prompt: string): Promise<{ model: string; text: string }> {
  const client = getGeminiBetaClient();
  if (!client) {
    throw new Error('مفتاح Gemini API غير مضبوط في الخادم. يرجى إدخاله من الإعدادات أو ضبط GEMINI_API_KEY.');
  }
  const cleanModel = model.trim() || getGeminiTaskSettings().taskExecutionModel;
  const response = await client.models.generateContent({
    model: cleanModel,
    contents: prompt.trim() || 'أجب بجملة عربية قصيرة تؤكد جاهزية النموذج.',
  });
  return {
    model: cleanModel,
    text: response.text || '',
  };
}

export const GEMINI_WORKSPACE_ROOT = PROJECT_ROOT;
