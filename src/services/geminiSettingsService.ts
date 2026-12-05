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

export const DEFAULT_GEMINI_TASK_SETTINGS: GeminiTaskSettings = {
  taskExecutionModel: 'gemini-4-hydrogen',
  ttsPrimaryModel: 'gemini-3.8-flash-tts',
  ttsFallbackModel: 'gemini-3.8-flash-lite-tts',
  ttsVoice: 'Kore',
  liveChatModel: 'gemini-4-live',
  liveTranslateModel: 'gemini-4-live-translate',
  liveChatVoice: 'Zephyr',
  liveTranslateVoice: 'mirror',
};

export interface GeminiProviderCatalog {
  models: ProviderGeminiModel[];
  voices: ProviderVoiceInfo[];
  counts: Record<GeminiModelCategory | 'total', number>;
  fetchedAt: string;
  settings: GeminiTaskSettings;
}

export async function fetchAllGeminiProviderModels(): Promise<GeminiProviderCatalog> {
  const resp = await fetch('/api/gemini/models', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر جلب جميع معرفات النماذج من المزوّد.');
  }
  return {
    models: Array.isArray(json.models) ? json.models : [],
    voices: Array.isArray(json.voices) ? json.voices : [],
    counts: json.counts || { total: 0, audio: 0, text: 0, gemma_robotics: 0, multimodal_other: 0 },
    fetchedAt: json.fetchedAt || new Date().toISOString(),
    settings: json.settings || DEFAULT_GEMINI_TASK_SETTINGS,
  };
}

export interface GeminiApiKeyStatus {
  configured: boolean;
  source: 'custom' | 'env' | 'none';
  maskedKey: string | null;
}

export async function fetchGeminiSettings(): Promise<{
  configured: boolean;
  keyStatus?: GeminiApiKeyStatus;
  settings: GeminiTaskSettings;
}> {
  const resp = await fetch('/api/gemini/settings', {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر قراءة إعدادات Gemini.');
  }
  return {
    configured: Boolean(json.configured),
    keyStatus: json.keyStatus,
    settings: json.settings || DEFAULT_GEMINI_TASK_SETTINGS,
  };
}

export async function saveGeminiApiKey(apiKey: string): Promise<{
  configured: boolean;
  keyStatus: GeminiApiKeyStatus;
}> {
  const resp = await fetch('/api/gemini/api-key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ apiKey }),
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر التحقق من مفتاح Gemini API واعتماده.');
  }
  return {
    configured: Boolean(json.configured),
    keyStatus: json.keyStatus as GeminiApiKeyStatus,
  };
}

export async function clearGeminiApiKey(): Promise<{
  configured: boolean;
  keyStatus: GeminiApiKeyStatus;
}> {
  const resp = await fetch('/api/gemini/api-key', {
    method: 'DELETE',
    credentials: 'include',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر إزالة المفتاح المخصص.');
  }
  return {
    configured: Boolean(json.configured),
    keyStatus: json.keyStatus as GeminiApiKeyStatus,
  };
}

export async function saveGeminiSettings(patch: Partial<GeminiTaskSettings>): Promise<GeminiTaskSettings> {
  const resp = await fetch('/api/gemini/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر حفظ إعدادات Gemini.');
  }
  try {
    if (json.settings?.ttsVoice) {
      localStorage.setItem('midad_tts_voice', json.settings.ttsVoice);
    }
  } catch {
    // ignore storage error
  }
  return json.settings as GeminiTaskSettings;
}

export async function resetGeminiSettings(): Promise<GeminiTaskSettings> {
  const resp = await fetch('/api/gemini/settings/reset', {
    method: 'POST',
    credentials: 'include',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر إعادة تعيين إعدادات Gemini.');
  }
  return json.settings as GeminiTaskSettings;
}

export async function testGeminiTaskModel(model: string, prompt: string): Promise<{ model: string; text: string }> {
  const resp = await fetch('/api/gemini/task-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ model, prompt }),
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'فشل اختبار النموذج.');
  }
  return { model: json.model, text: json.text };
}
