export type GeminiTtsVoice = string;

export const GEMINI_TTS_VOICES: string[] = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];

let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let activeFetchController: AbortController | null = null;
let activeEndHandler: (() => void) | null = null;

function cleanupAudioResources(notifyEnd = false): void {
  if (activeFetchController) {
    activeFetchController.abort();
    activeFetchController = null;
  }

  if (activeAudio) {
    activeAudio.onended = null;
    activeAudio.onerror = null;
    activeAudio.pause();
    activeAudio.src = '';
    activeAudio = null;
  }

  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }

  const endCb = activeEndHandler;
  activeEndHandler = null;
  if (notifyEnd && endCb) {
    endCb();
  }
}

export function stopGeminiAudio(): void {
  cleanupAudioResources(true);
}

export function getSavedGeminiVoice(): string {
  try {
    const saved = localStorage.getItem('midad_tts_voice');
    if (saved && saved.trim()) {
      return saved.trim();
    }
  } catch {
    // ignore storage access issues
  }
  return 'Kore';
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

export interface SpeakGeminiOptions {
  voiceName?: GeminiTtsVoice;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

export async function speakWithGeminiTts(text: string, options: SpeakGeminiOptions = {}): Promise<void> {
  const { voiceName = getSavedGeminiVoice(), onStart, onEnd, onError } = options;

  // Cancel any in-flight request or currently playing clip before starting a new one
  cleanupAudioResources(true);

  const controller = new AbortController();
  activeFetchController = controller;
  activeEndHandler = onEnd || null;

  try {
    onStart?.();

    const resp = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      signal: controller.signal,
      body: JSON.stringify({ text, voiceName }),
    });

    const json = await resp.json();
    if (!resp.ok || !json.ok || !json.audioBase64) {
      throw new Error(json.error || 'فشل توليد الصوت عبر Gemini TTS.');
    }

    if (controller.signal.aborted) {
      return;
    }

    const wavBlob = base64ToBlob(json.audioBase64, json.mimeType || 'audio/wav');
    const objectUrl = URL.createObjectURL(wavBlob);
    const audio = new Audio(objectUrl);

    activeFetchController = null;
    activeAudioUrl = objectUrl;
    activeAudio = audio;

    audio.onended = () => {
      cleanupAudioResources(true);
    };

    audio.onerror = () => {
      cleanupAudioResources(true);
      onError?.('تعذر تشغيل ملف الصوت الناتج من Gemini TTS.');
    };

    await audio.play();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return;
    }
    const msg = err instanceof Error ? err.message : 'فشل تشغيل قارئ Gemini TTS عبر الخادم.';
    cleanupAudioResources(true);
    onError?.(msg);
  }
}
