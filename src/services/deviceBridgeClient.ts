import type { DeviceBridgeCallEvent } from './aiService';

export interface DeviceBridgeOutcome {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export async function probeBrowserDeviceSnapshot(): Promise<Record<string, unknown>> {
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number };
    getBattery?: () => Promise<{ level: number; charging: boolean }>;
  };

  let battery: { levelPercent: number; charging: boolean } | undefined;
  try {
    if (typeof nav.getBattery === 'function') {
      const b = await nav.getBattery();
      battery = { levelPercent: Math.round(b.level * 100), charging: b.charging };
    }
  } catch {
    // ignore battery API blocked
  }

  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    language: navigator.language,
    languages: navigator.languages,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    online: navigator.onLine,
    cpuCores: navigator.hardwareConcurrency || null,
    deviceMemoryGB: nav.deviceMemory || null,
    network: nav.connection ? { effectiveType: nav.connection.effectiveType, downlinkMbps: nav.connection.downlink } : null,
    screen: {
      width: window.screen?.width,
      height: window.screen?.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      pixelRatio: window.devicePixelRatio,
    },
    battery,
    capabilities: {
      clipboard: Boolean(navigator.clipboard),
      geolocation: Boolean(navigator.geolocation),
      notifications: 'Notification' in window,
      mediaDevices: Boolean(navigator.mediaDevices),
      filePicker: true,
    },
  };
}

function pickFilesViaInput(accept?: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    if (accept) inp.accept = accept;
    inp.multiple = multiple;
    inp.style.display = 'none';
    document.body.appendChild(inp);

    let settled = false;
    const cleanup = () => {
      if (inp.parentNode) inp.parentNode.removeChild(inp);
    };

    const done = (files: File[]) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(files);
    };

    inp.addEventListener('change', () => {
      done(Array.from(inp.files || []));
    });
    inp.addEventListener('cancel', () => {
      done([]);
    });

    setTimeout(() => done([]), 60_000);
    inp.click();
  });
}

async function runDeviceToolLocally(call: DeviceBridgeCallEvent): Promise<DeviceBridgeOutcome> {
  const { tool, input } = call;

  try {
    if (tool === 'device_system_info') {
      const info = await probeBrowserDeviceSnapshot();
      return { ok: true, data: info };
    }

    if (tool === 'device_clipboard') {
      const action = String(input.action || 'read');
      if (!navigator.clipboard) {
        return { ok: false, error: 'واجهة الحافظة (Clipboard API) غير متوفرة في هذا المتصفح.' };
      }
      if (action === 'write') {
        const text = String(input.text || '');
        await navigator.clipboard.writeText(text);
        return { ok: true, data: { copied: true, length: text.length } };
      }
      const clipText = await navigator.clipboard.readText();
      return { ok: true, data: { text: clipText.slice(0, 12000), length: clipText.length } };
    }

    if (tool === 'device_location') {
      if (!navigator.geolocation) {
        return { ok: false, error: 'خدمة الموقع الجغرافي غير مدعومة في هذا المتصفح.' };
      }
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          timeout: 15000,
          maximumAge: 60000,
        });
      });
      return {
        ok: true,
        data: {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          timestamp: new Date(pos.timestamp).toISOString(),
        },
      };
    }

    if (tool === 'device_notify') {
      if (!('Notification' in window)) {
        return { ok: false, error: 'إشعارات المتصفح غير مدعومة في هذه النافذة.' };
      }
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm !== 'granted') {
        return { ok: false, error: `رفض المتصفح إذن الإشعارات (${perm}).` };
      }
      const title = String(input.title || 'مداد الرحمن');
      const body = String(input.body || '');
      new Notification(title, { body });
      return { ok: true, data: { notified: true, title, body } };
    }

    if (tool === 'device_pick_files') {
      const accept = typeof input.accept === 'string' ? input.accept : undefined;
      const multiple = Boolean(input.multiple);
      const files = await pickFilesViaInput(accept, multiple);
      if (files.length === 0) {
        return { ok: false, error: 'لم يتم اختيار أي ملفات من الجهاز.' };
      }
      const out = await Promise.all(
        files.slice(0, 10).map(async (f) => {
          const isTextLike =
            f.type.startsWith('text/') ||
            /\.(txt|md|json|ts|tsx|js|jsx|css|html|csv|xml|yaml|yml|log|py|sql)$/i.test(f.name);
          let textPreview: string | undefined;
          if (isTextLike && f.size <= 512 * 1024) {
            textPreview = (await f.text()).slice(0, 12000);
          }
          return {
            name: f.name,
            size: f.size,
            type: f.type || 'application/octet-stream',
            lastModified: new Date(f.lastModified).toISOString(),
            textPreview,
          };
        }),
      );
      return { ok: true, data: { count: out.length, files: out } };
    }

    if (tool === 'device_download_file') {
      const filename = String(input.filename || `midad-${Date.now()}.txt`).replace(/[\\/:*?"<>|]/g, '_');
      const content = String(input.content ?? '');
      const mimeType = String(input.mimeType || 'text/plain;charset=utf-8');
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentNode) a.parentNode.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1000);
      return { ok: true, data: { downloaded: true, filename, bytes: blob.size } };
    }

    if (tool === 'device_capture_snapshot') {
      if (!navigator.mediaDevices) {
        return { ok: false, error: 'واجهة الوسائط غير مدعومة في هذا المتصفح.' };
      }
      const source = String(input.source || 'screen');
      const stream =
        source === 'camera'
          ? await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
          : await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      try {
        const video = document.createElement('video');
        video.srcObject = stream;
        video.muted = true;
        await video.play();
        await new Promise((r) => setTimeout(r, 200));
        const width = video.videoWidth || 640;
        const height = video.videoHeight || 360;
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(width, 960);
        canvas.height = Math.round((height / width) * canvas.width);
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        return {
          ok: true,
          data: {
            captured: true,
            source,
            width: canvas.width,
            height: canvas.height,
            dataUrlLength: dataUrl.length,
          },
        };
      } finally {
        stream.getTracks().forEach((t) => t.stop());
      }
    }

    if (tool === 'device_open_url') {
      const rawUrl = String(input.url || '').trim();
      const lower = rawUrl.toLowerCase();
      if (!rawUrl || lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
        return { ok: false, error: 'تم حظر الرابط لأسباب أمنية.' };
      }
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(rawUrl)) {
        return { ok: false, error: 'صيغة الرابط غير صالحة.' };
      }
      const a = document.createElement('a');
      a.href = rawUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        if (a.parentNode) a.parentNode.removeChild(a);
      }, 500);
      return { ok: true, data: { launched: true, url: rawUrl } };
    }

    return { ok: false, error: `أداة جهاز غير معروفة: ${tool}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'فشل تنفيذ أداة الجهاز على المتصفح.',
    };
  }
}

const handledDeviceCallIds = new Set<string>();

export async function handleIncomingDeviceBridgeCall(call: DeviceBridgeCallEvent): Promise<DeviceBridgeOutcome> {
  if (!call?.callId || handledDeviceCallIds.has(call.callId)) {
    return { ok: true, data: { deduplicated: true } };
  }
  handledDeviceCallIds.add(call.callId);
  if (handledDeviceCallIds.size > 200) {
    const first = handledDeviceCallIds.values().next().value;
    if (first) handledDeviceCallIds.delete(first);
  }

  const outcome = await runDeviceToolLocally(call);
  await fetch(`/api/opencode/device-bridge/${encodeURIComponent(call.callId)}/result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(outcome),
  }).catch(() => undefined);
  return outcome;
}
