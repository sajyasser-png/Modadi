export type AgentRole = 'build' | 'plan' | 'explore' | 'general';

export interface OpenCodeModelInfo {
  id: string;
  name: string;
  provider: string;
  contextLength?: number;
  free?: boolean;
  reasoning?: boolean;
  source: string;
}

export interface OpenCodeTodo {
  id: string;
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
  priority: 'high' | 'medium' | 'low';
}

export interface OpenCodeToolPart {
  id: string;
  tool: string;
  label?: string;
  category?: string;
  status: 'running' | 'completed' | 'error' | 'waiting_permission';
  input: Record<string, unknown>;
  output?: string;
  permissionId?: string;
  step?: number;
  durationMs?: number;
  startedAt: string;
  finishedAt?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  model?: string;
  agent?: AgentRole;
  parts?: OpenCodeToolPart[];
  sources?: Array<{ title: string; url: string; snippet?: string }>;
  createdAt: string;
}

export interface OpenCodeSession {
  id: string;
  title: string;
  agent: AgentRole;
  model: string;
  status: 'idle' | 'streaming' | 'error';
  messages: ChatMessage[];
  todos: OpenCodeTodo[];
  createdAt: string;
  updatedAt: string;
  lastError?: string;
}

export type PermissionDecision = 'approved' | 'once' | 'always' | 'denied';

export interface OpenCodePermissionRequest {
  id: string;
  sessionId: string;
  tool: string;
  title: string;
  detail: string;
  commandOrPath: string;
  pattern?: string;
  status: 'pending' | 'approved' | 'denied';
  decision?: 'once' | 'always' | 'denied';
  source?: 'embedded' | 'external-4096';
  createdAt: string;
}

export interface AlwaysPermissionRule {
  id: string;
  tool: string;
  scopePattern: string;
  label: string;
  createdAt: string;
}

export interface DeviceBridgeCallEvent {
  callId: string;
  sessionId: string;
  tool:
    | 'device_system_info'
    | 'device_clipboard'
    | 'device_location'
    | 'device_notify'
    | 'device_pick_files'
    | 'device_download_file'
    | 'device_capture_snapshot'
    | 'device_open_url';
  input: Record<string, unknown>;
  createdAt: string;
}

export interface ExpandedToolCatalogItem {
  name: string;
  titleAr: string;
  category: string;
  description: string;
  requiresPermission: boolean;
}

export type ConnectedAppCategory = 'messaging' | 'dev' | 'automation' | 'mcp' | 'local' | 'custom';
export type ConnectedAppAuthType = 'none' | 'bearer' | 'api_key' | 'basic';

export interface ConnectedAppRecord {
  id: string;
  name: string;
  category: ConnectedAppCategory;
  description: string;
  baseUrl: string;
  healthPath?: string;
  mcpEndpointPath?: string;
  authType: ConnectedAppAuthType;
  authHeaderName?: string;
  hasToken: boolean;
  maskedToken?: string;
  deepLinkScheme?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastTestedAt?: string;
  lastStatus?: 'online' | 'error' | 'untested';
  lastStatusMessage?: string;
}

export interface ConnectedAppUpsertInput {
  id?: string;
  name: string;
  category?: ConnectedAppCategory;
  description?: string;
  baseUrl: string;
  healthPath?: string;
  mcpEndpointPath?: string;
  authType?: ConnectedAppAuthType;
  authHeaderName?: string;
  token?: string;
  clearToken?: boolean;
  deepLinkScheme?: string;
  enabled?: boolean;
}

export interface SharedSpaceMarker {
  id: string;
  title: string;
  status: 'active' | 'pending' | 'resolved';
  owner: string;
  note: string;
}

export interface SharedSpaceMessage {
  id: string;
  author: string;
  role: 'user' | 'assistant' | 'system';
  model: string;
  content: string;
  tags: string[];
  createdAt: string;
}

export interface SharedSpaceBoard {
  version: number;
  updatedAt: string;
  markers: SharedSpaceMarker[];
  messages: SharedSpaceMessage[];
}

export interface OpenCodeEventRecord {
  id: string;
  type: string;
  sessionId?: string;
  summary: string;
  timestamp: string;
  payload?: unknown;
}

export interface RuntimeStatus {
  healthy: boolean;
  port: number;
  mode: 'managed-serve' | 'external-serve' | 'offline';
  localServerUrl: string;
  configuredServerUrl: string;
  localServeAlive: boolean;
  externalCliDetected: boolean;
  geminiDisabled: boolean;
  modelsCount: number;
  modelsSource: string;
  sessionsCount: number;
  pendingPermissionsCount: number;
  settings: {
    selectedModel: string;
    agent: AgentRole;
    serverUrl: string;
    requireToolApproval: boolean;
    enableWebSearch: boolean;
    enableDeepThinking: boolean;
    enableTools: boolean;
  };
}

export const LOCAL_STORAGE_MODEL_KEY = 'midad_opencode_selected_model';
export const LOCAL_STORAGE_AGENT_KEY = 'midad_opencode_selected_agent';

export function isForbiddenGeminiModel(idOrName?: string | null): boolean {
  return String(idOrName ?? '').toLowerCase().includes('gemini');
}

export async function fetchOpenCodeModels(forceRefresh = false): Promise<{
  models: OpenCodeModelInfo[];
  source: string;
  fetchedAt: string;
  excludedGeminiCount: number;
  selectedModel: string;
}> {
  const url = forceRefresh ? '/api/opencode/models?refresh=1' : '/api/opencode/models';
  const resp = await fetch(url, { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) {
    throw new Error('تعذر جلب قائمة نماذج OpenCode.');
  }
  const data = await resp.json();
  const filteredModels = Array.isArray(data.models)
    ? (data.models as OpenCodeModelInfo[]).filter(
        (m) => !isForbiddenGeminiModel(m.id) && !isForbiddenGeminiModel(m.name) && !isForbiddenGeminiModel(m.provider),
      )
    : [];
  return {
    models: filteredModels,
    source: data.source || 'live-local-4096',
    fetchedAt: data.fetchedAt || new Date().toISOString(),
    excludedGeminiCount: Number(data.excludedGeminiCount || 0),
    selectedModel: isForbiddenGeminiModel(data.selectedModel) ? 'big-pickle' : data.selectedModel || 'big-pickle',
  };
}

export async function fetchRuntimeStatus(): Promise<RuntimeStatus> {
  const resp = await fetch('/api/opencode/status', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) throw new Error('تعذر جلب حالة الخادم المحلي.');
  return resp.json();
}

export async function syncSettingsToServer(patch: Partial<RuntimeStatus['settings']>) {
  if (patch.selectedModel && isForbiddenGeminiModel(patch.selectedModel)) {
    throw new Error('نماذج Gemini محظورة نهائياً في هذه المنصة.');
  }
  const resp = await fetch('/api/opencode/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json.error || 'تعذر حفظ الإعدادات.');
  if (patch.selectedModel) {
    try {
      localStorage.setItem(LOCAL_STORAGE_MODEL_KEY, patch.selectedModel);
    } catch {
      // ignore storage quota errors
    }
  }
  if (patch.agent) {
    try {
      localStorage.setItem(LOCAL_STORAGE_AGENT_KEY, patch.agent);
    } catch {
      // ignore
    }
  }
  return json.settings as RuntimeStatus['settings'];
}

export async function connectLocalServer(serverUrl?: string) {
  const resp = await fetch('/api/opencode/connect-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ serverUrl }),
  });
  return resp.json() as Promise<{
    ok: boolean;
    connected: boolean;
    serverUrl: string;
    mode: string;
    modelsCount?: number;
    error?: string;
  }>;
}

export interface StreamCallbacks {
  onMeta?: (meta: { sessionId: string; serverUrl: string; agent: AgentRole; model: string }) => void;
  onStep?: (stepInfo: { step: number; label: string }) => void;
  onThinkingDelta?: (delta: string) => void;
  onTextDelta?: (delta: string) => void;
  onSources?: (sources: Array<{ title: string; url: string; snippet?: string }>) => void;
  onEvent?: (evt: { part?: OpenCodeToolPart; todos?: OpenCodeTodo[] }) => void;
  onPermission?: (permission: OpenCodePermissionRequest) => void;
  onDeviceCall?: (call: DeviceBridgeCallEvent) => void;
  onError?: (message: string, status?: number) => void;
  onDone?: (payload: { sessionId: string; message?: ChatMessage; todos?: OpenCodeTodo[]; error?: string }) => void;
}

export async function callOpenCodeStream(
  payload: {
    sessionId?: string;
    agent: AgentRole;
    model: string;
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    enableWebSearch: boolean;
    enableDeepThinking: boolean;
    enableTools: boolean;
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  if (isForbiddenGeminiModel(payload.model)) {
    const errMsg = 'تم رفض الطلب: نماذج Gemini محظورة نهائياً ولا يمكن استخدامها.';
    callbacks.onError?.(errMsg, 400);
    callbacks.onDone?.({ sessionId: payload.sessionId || '', error: errMsg });
    return;
  }

  const resp = await fetch('/api/opencode/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    signal,
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errJson = await resp.json().catch(() => ({ error: resp.statusText }));
    const msg = errJson.error || `HTTP ${resp.status}`;
    callbacks.onError?.(msg, resp.status);
    callbacks.onDone?.({ sessionId: payload.sessionId || '', error: msg });
    return;
  }

  const reader = resp.body?.getReader();
  if (!reader) {
    throw new Error('تعذر قراءة تدفق SSE.');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let activeSessionId = payload.sessionId || '';
  let receivedDone = false;

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    const type = String(parsed.type || eventName);
    if (type === 'meta') {
      activeSessionId = String(parsed.sessionId || activeSessionId);
      callbacks.onMeta?.({
        sessionId: activeSessionId,
        serverUrl: String(parsed.serverUrl || 'http://127.0.0.1:4096'),
        agent: (parsed.agent as AgentRole) || payload.agent,
        model: String(parsed.model || payload.model),
      });
    } else if (type === 'step') {
      callbacks.onStep?.({
        step: Number(parsed.step || 1),
        label: String(parsed.label || ''),
      });
    } else if (type === 'thinkingDelta') {
      callbacks.onThinkingDelta?.(String(parsed.text || ''));
    } else if (type === 'text') {
      callbacks.onTextDelta?.(String(parsed.text || ''));
    } else if (type === 'sources') {
      callbacks.onSources?.((parsed.sources as Array<{ title: string; url: string; snippet?: string }>) || []);
    } else if (type === 'permission' && parsed.permission) {
      callbacks.onPermission?.(parsed.permission as OpenCodePermissionRequest);
    } else if (type === 'device_call' && parsed.call) {
      callbacks.onDeviceCall?.(parsed.call as DeviceBridgeCallEvent);
    } else if (type === 'event') {
      callbacks.onEvent?.({
        part: parsed.part as OpenCodeToolPart | undefined,
        todos: parsed.todos as OpenCodeTodo[] | undefined,
      });
    } else if (type === 'error') {
      callbacks.onError?.(String(parsed.message || 'خطأ في البث'), Number(parsed.status || 500));
    } else if (type === 'done') {
      receivedDone = true;
      callbacks.onDone?.({
        sessionId: String(parsed.sessionId || activeSessionId),
        message: parsed.message as ChatMessage | undefined,
        todos: parsed.todos as OpenCodeTodo[] | undefined,
        error: parsed.error ? String(parsed.error) : undefined,
      });
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() || '';
    for (const frame of frames) {
      if (frame.trim()) dispatchFrame(frame);
    }
  }
  if (buffer.trim()) {
    dispatchFrame(buffer);
  }

  // Fallback recovery polling if SSE drops before receiving 'done'
  if (!receivedDone && activeSessionId) {
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise((r) => setTimeout(r, 900));
      try {
        const pollResp = await fetch(`/api/opencode/sessions/${encodeURIComponent(activeSessionId)}`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (pollResp.ok) {
          const { session } = (await pollResp.json()) as { session: OpenCodeSession };
          if (session.status !== 'streaming') {
            const lastAssistant = [...session.messages].reverse().find((m) => m.role === 'assistant');
            callbacks.onDone?.({
              sessionId: session.id,
              message: lastAssistant,
              todos: session.todos,
              error: session.lastError,
            });
            return;
          }
        }
      } catch {
        // retry
      }
    }
  }
}

export async function fetchSessions(): Promise<OpenCodeSession[]> {
  const resp = await fetch('/api/opencode/sessions', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.sessions || [];
}

export async function fetchSharedBoard(): Promise<SharedSpaceBoard> {
  const resp = await fetch('/api/shared-space', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) throw new Error('تعذر تحميل المساحة المشتركة.');
  return resp.json();
}

export async function postSharedMessage(input: {
  author: string;
  role: 'user' | 'assistant' | 'system';
  model: string;
  content: string;
  tags?: string[];
}): Promise<SharedSpaceBoard> {
  const resp = await fetch('/api/shared-space/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json.error || 'تعذر إرسال الرسالة.');
  return json;
}

export async function upsertSharedMarker(marker: Partial<SharedSpaceMarker> & { title: string }): Promise<SharedSpaceBoard> {
  const resp = await fetch('/api/shared-space/markers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(marker),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json.error || 'تعذر تحديث المؤشر.');
  return json;
}

export async function deleteSharedMarker(id: string): Promise<SharedSpaceBoard> {
  const resp = await fetch(`/api/shared-space/markers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  return resp.json();
}

export async function fetchPermissions(): Promise<{
  permissions: OpenCodePermissionRequest[];
  alwaysRules: AlwaysPermissionRule[];
}> {
  const resp = await fetch('/api/opencode/permissions', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return { permissions: [], alwaysRules: [] };
  const data = await resp.json();
  return {
    permissions: data.permissions || [],
    alwaysRules: data.alwaysRules || [],
  };
}

export async function resolvePermissionRequest(
  id: string,
  decision: 'approved' | 'always' | 'denied',
): Promise<{
  ok?: boolean;
  permission?: OpenCodePermissionRequest;
  autoApprovedIds?: string[];
  addedRule?: AlwaysPermissionRule;
  alwaysRules?: AlwaysPermissionRule[];
}> {
  const resp = await fetch(`/api/opencode/permissions/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ decision }),
  });
  return resp.json();
}

export async function fetchAlwaysPermissions(): Promise<AlwaysPermissionRule[]> {
  const resp = await fetch('/api/opencode/permissions/always', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.rules || [];
}

export async function deleteAlwaysPermission(id: string): Promise<AlwaysPermissionRule[]> {
  const resp = await fetch(`/api/opencode/permissions/always/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await resp.json();
  return data.rules || [];
}

export async function fetchToolsCatalog(): Promise<ExpandedToolCatalogItem[]> {
  const resp = await fetch('/api/opencode/tools/catalog', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.tools || [];
}

export async function executeTool(
  tool: string,
  input: Record<string, unknown>,
  sessionId?: string,
): Promise<OpenCodeToolPart> {
  const resp = await fetch('/api/opencode/tools/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ tool, input, sessionId }),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json.error || 'تعذر تنفيذ الأداة.');
  return json.part;
}

export async function runTerminalCommand(command: string, permissionGranted = false, sessionId?: string) {
  const resp = await fetch('/api/opencode/terminal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ command, permissionGranted, sessionId }),
  });
  return resp.json() as Promise<{
    ok?: boolean;
    output?: string;
    error?: string;
    requiresPermission?: boolean;
    part?: OpenCodeToolPart;
  }>;
}

export async function fetchConnectedApps(): Promise<ConnectedAppRecord[]> {
  const resp = await fetch('/api/opencode/apps', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.apps || [];
}

export async function saveConnectedApp(input: ConnectedAppUpsertInput): Promise<{
  ok: boolean;
  app?: ConnectedAppRecord;
  apps?: ConnectedAppRecord[];
  error?: string;
}> {
  const resp = await fetch('/api/opencode/apps', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  return resp.json();
}

export async function deleteConnectedApp(id: string): Promise<ConnectedAppRecord[]> {
  const resp = await fetch(`/api/opencode/apps/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await resp.json();
  return data.apps || [];
}

export async function testConnectedApp(id: string): Promise<{
  ok: boolean;
  app?: ConnectedAppRecord;
  statusCode?: number;
  latencyMs?: number;
  summary?: string;
  preview?: string;
  error?: string;
}> {
  const resp = await fetch(`/api/opencode/apps/${encodeURIComponent(id)}/test`, {
    method: 'POST',
    credentials: 'include',
  });
  return resp.json();
}

export async function fetchEvents(): Promise<OpenCodeEventRecord[]> {
  const resp = await fetch('/api/opencode/events', { credentials: 'include', cache: 'no-store' });
  if (!resp.ok) return [];
  const data = await resp.json();
  return data.events || [];
}

export function subscribeOpenCodeEventsStream(handlers: {
  onInit?: (payload: {
    events: OpenCodeEventRecord[];
    permissions: OpenCodePermissionRequest[];
    alwaysRules: AlwaysPermissionRule[];
  }) => void;
  onEventRecord?: (record: OpenCodeEventRecord) => void;
  onPermissionChange?: () => void;
}): () => void {
  const es = new EventSource('/api/opencode/events/stream', { withCredentials: true });

  es.addEventListener('connected', (ev: MessageEvent) => {
    try {
      const data = JSON.parse(ev.data);
      handlers.onInit?.({
        events: data.events || [],
        permissions: data.permissions || [],
        alwaysRules: data.alwaysRules || [],
      });
    } catch {
      // ignore
    }
  });

  const knownEvents = [
    'permission.requested',
    'permission.resolved',
    'permission.timeout',
    'permission.always_rule_added',
    'device.call_requested',
    'stream.started',
    'stream.step',
    'stream.completed',
    'stream.error',
    'stream.tools_fallback',
    'models.refreshed',
    'settings.updated',
    'session.created',
    'shared_space.updated',
    'opencode.connected',
    'opencode.reconnected',
    'opencode.local_server_started',
  ];

  const handleNamed = (ev: MessageEvent) => {
    try {
      const rec = JSON.parse(ev.data) as OpenCodeEventRecord;
      handlers.onEventRecord?.(rec);
      if (rec.type.startsWith('permission.')) {
        handlers.onPermissionChange?.();
      }
    } catch {
      // ignore
    }
  };

  for (const name of knownEvents) {
    es.addEventListener(name, handleNamed);
  }
  es.onmessage = handleNamed;

  return () => {
    es.close();
  };
}

export async function uploadWorkspaceFile(file: File): Promise<{ ok: boolean; path: string; filename: string }> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const contentBase64 = btoa(binary);
  const resp = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      filename: file.name,
      contentBase64,
    }),
  });
  const json = await resp.json();
  if (!resp.ok) throw new Error(json.error || 'فشل رفع الملف.');
  return json;
}
