export type LiveMode = 'translate' | 'chat';
export type LiveSessionState = 'idle' | 'connecting' | 'active' | 'error';

export interface LiveStatusResponse {
  ok: boolean;
  configured: boolean;
  models: {
    chat: string;
    translate: string;
  };
}

export async function fetchGeminiLiveStatus(): Promise<LiveStatusResponse> {
  const resp = await fetch('/api/gemini/live/status', { credentials: 'include' });
  if (!resp.ok) {
    throw new Error('تعذر التحقق من حالة خدمة Gemini Live.');
  }
  return resp.json();
}

function downsampleTo16kPcm(input: Float32Array, inputSampleRate: number): Int16Array {
  if (inputSampleRate === 16000) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / 16000;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIdx - idx0;
    const sample = input[idx0] * (1 - frac) + input[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export interface LiveSessionOptions {
  mode: LiveMode;
  targetLanguage?: string;
  voiceName?: string;
  onStateChange?: (state: LiveSessionState) => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onTurnComplete?: () => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onAudioLevel?: (level: number) => void;
  onError?: (message: string) => void;
}

export interface LiveSessionHandle {
  sendText: (text: string) => void;
  sendVideoFrame: (base64Jpeg: string) => void;
  setMuted: (muted: boolean) => void;
  stop: () => void;
}

export async function startGeminiLiveSession(options: LiveSessionOptions): Promise<LiveSessionHandle> {
  const {
    mode,
    targetLanguage = 'en',
    voiceName = mode === 'translate' ? 'mirror' : 'Zephyr',
    onStateChange,
    onInputTranscript,
    onOutputTranscript,
    onTurnComplete,
    onSpeakingChange,
    onAudioLevel,
    onError,
  } = options;

  onStateChange?.('connecting');

  let ws: WebSocket | null = null;
  let micStream: MediaStream | null = null;
  let inputCtx: AudioContext | null = null;
  let outputCtx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let silentGain: GainNode | null = null;
  let stopped = false;
  let muted = false;
  let nextStartTime = 0;
  const activePlaybackNodes = new Set<AudioBufferSourceNode>();

  const clearPlaybackQueue = () => {
    for (const node of activePlaybackNodes) {
      try {
        node.onended = null;
        node.stop();
      } catch {
        // ignore stop errors
      }
    }
    activePlaybackNodes.clear();
    nextStartTime = 0;
    onSpeakingChange?.(false);
  };

  const cleanup = (nextState: LiveSessionState = 'idle') => {
    if (stopped) return;
    stopped = true;
    clearPlaybackQueue();

    if (processor) {
      processor.onaudioprocess = null;
      try {
        processor.disconnect();
      } catch {
        // ignore
      }
      processor = null;
    }

    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        // ignore
      }
      sourceNode = null;
    }

    if (silentGain) {
      try {
        silentGain.disconnect();
      } catch {
        // ignore
      }
      silentGain = null;
    }

    if (micStream) {
      for (const track of micStream.getTracks()) {
        track.stop();
      }
      micStream = null;
    }

    if (inputCtx) {
      inputCtx.close().catch(() => undefined);
      inputCtx = null;
    }

    if (outputCtx) {
      outputCtx.close().catch(() => undefined);
      outputCtx = null;
    }

    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      } catch {
        // ignore
      }
      ws = null;
    }

    onAudioLevel?.(0);
    onStateChange?.(nextState);
  };

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('المتصفح لا يدعم الوصول إلى الميكروفون.');
    }

    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    inputCtx = new AudioCtx({ sampleRate: 16000 });
    outputCtx = new AudioCtx({ sampleRate: 24000 });
    await Promise.all([inputCtx.resume(), outputCtx.resume()]);

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const params = new URLSearchParams({
      mode,
      targetLanguage,
      voiceName,
    });
    const wsUrl = `${wsProtocol}//${window.location.host}/api/gemini/live?${params.toString()}`;
    ws = new WebSocket(wsUrl);

    const scheduleOutputChunk = (base64Pcm: string) => {
      if (!outputCtx || stopped) return;
      const samples = base64Pcm24kToFloat32(base64Pcm);
      if (samples.length === 0) return;

      const audioBuffer = outputCtx.createBuffer(1, samples.length, 24000);
      audioBuffer.getChannelData(0).set(samples);

      const src = outputCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(outputCtx.destination);

      const startAt = Math.max(outputCtx.currentTime + 0.015, nextStartTime);
      nextStartTime = startAt + audioBuffer.duration;

      activePlaybackNodes.add(src);
      onSpeakingChange?.(true);

      src.onended = () => {
        activePlaybackNodes.delete(src);
        if (activePlaybackNodes.size === 0) {
          onSpeakingChange?.(false);
        }
      };

      src.start(startAt);
    };

    ws.onmessage = (event) => {
      if (stopped) return;
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          text?: string;
          data?: string;
          message?: string;
        };
        if (msg.type === 'ready') {
          onStateChange?.('active');
        } else if (msg.type === 'audio' && msg.data) {
          scheduleOutputChunk(msg.data);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          onInputTranscript?.(msg.text);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          onOutputTranscript?.(msg.text);
        } else if (msg.type === 'interrupted') {
          clearPlaybackQueue();
        } else if (msg.type === 'turnComplete') {
          onTurnComplete?.();
        } else if (msg.type === 'error') {
          onError?.(msg.message || 'تعذر تشغيل جلسة Gemini Live.');
          cleanup('error');
        } else if (msg.type === 'closed') {
          cleanup('idle');
        }
      } catch {
        // ignore invalid frames
      }
    };

    ws.onerror = () => {
      if (!stopped) {
        onError?.('تعذر الاتصال بخادم البث الصوتي المباشر (WebSocket).');
        cleanup('error');
      }
    };

    ws.onclose = () => {
      if (!stopped) {
        cleanup('idle');
      }
    };

    sourceNode = inputCtx.createMediaStreamSource(micStream);
    processor = inputCtx.createScriptProcessor(4096, 1, 1);
    silentGain = inputCtx.createGain();
    silentGain.gain.value = 0;

    sourceNode.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(inputCtx.destination);

    processor.onaudioprocess = (e) => {
      if (stopped || muted || !ws || ws.readyState !== WebSocket.OPEN || !inputCtx) {
        onAudioLevel?.(0);
        return;
      }
      const channelData = e.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < channelData.length; i++) {
        sumSquares += channelData[i] * channelData[i];
      }
      const rms = Math.sqrt(sumSquares / channelData.length);
      onAudioLevel?.(Math.min(1, rms * 5));

      const pcm16k = downsampleTo16kPcm(channelData, inputCtx.sampleRate);
      const base64Audio = int16ToBase64(pcm16k);
      ws.send(JSON.stringify({ type: 'audio', data: base64Audio }));
    };

    return {
      sendText: (text: string) => {
        if (!stopped && ws && ws.readyState === WebSocket.OPEN && text.trim()) {
          ws.send(JSON.stringify({ type: 'text', text: text.trim() }));
        }
      },
      sendVideoFrame: (base64Jpeg: string) => {
        if (!stopped && ws && ws.readyState === WebSocket.OPEN && base64Jpeg) {
          ws.send(JSON.stringify({ type: 'video', data: base64Jpeg, mimeType: 'image/jpeg' }));
        }
      },
      setMuted: (nextMuted: boolean) => {
        muted = nextMuted;
        if (nextMuted) {
          onAudioLevel?.(0);
        }
      },
      stop: () => cleanup('idle'),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر بدء الميكروفون أو الجلسة الصوتية.';
    onError?.(message);
    cleanup('error');
    throw err;
  }
}
