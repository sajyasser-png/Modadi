import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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
  defaultHeaders?: Record<string, string>;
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
  defaultHeaders?: Record<string, string>;
  enabled?: boolean;
}

const PROJECT_ROOT = path.resolve(process.cwd());
const SHARED_DIR = path.join(PROJECT_ROOT, '.midad-shared');
const APPS_JSON_PATH = path.join(SHARED_DIR, 'apps.json');
const APPS_SECRET_PATH = path.join(SHARED_DIR, 'apps.secret.json');

function ensureDir() {
  if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
  }
}

function readSecretsMap(): Record<string, string> {
  ensureDir();
  if (!fs.existsSync(APPS_SECRET_PATH)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(APPS_SECRET_PATH, 'utf8'));
    return raw && typeof raw === 'object' ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeSecretsMap(map: Record<string, string>) {
  ensureDir();
  fs.writeFileSync(APPS_SECRET_PATH, JSON.stringify(map, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function maskToken(token: string): string {
  const t = token.trim();
  if (!t) return '';
  if (t.length <= 6) return '••••••';
  return `${t.slice(0, 3)}••••${t.slice(-4)}`;
}

export function validateAppEndpointUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('رابط التطبيق غير صالح (يجب أن يبدأ بـ http:// أو https://).');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط ببروتوكول http:// أو https:// للتطبيقات.');
  }
  const host = parsed.hostname.toLowerCase();
  const blockedMetadataHosts = new Set([
    '169.254.169.254',
    'metadata.google.internal',
    'metadata',
    '100.100.100.200',
    'fd00:ec2::254',
  ]);
  if (blockedMetadataHosts.has(host) || host.startsWith('169.254.')) {
    throw new Error('تم حظر عنوان البيانات الوصفية السحابية لأسباب أمنية.');
  }
  return parsed;
}

export function validateDeepLinkScheme(rawScheme?: string): string | undefined {
  if (!rawScheme || !rawScheme.trim()) return undefined;
  const trimmed = rawScheme.trim();
  if (!/^[a-z][a-z0-9+.-]{1,30}:\/\//i.test(trimmed)) {
    throw new Error('صيغة بروتوكول التشغيل غير صالحة (مثال: vscode:// أو slack:// أو obsidian://).');
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    throw new Error('بروتوكول غير مسموح لأسباب أمنية.');
  }
  return trimmed;
}

function readAllAppsRaw(): ConnectedAppRecord[] {
  ensureDir();
  if (!fs.existsSync(APPS_JSON_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(APPS_JSON_PATH, 'utf8'));
    return Array.isArray(raw) ? (raw as ConnectedAppRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAllAppsRaw(apps: ConnectedAppRecord[]) {
  ensureDir();
  fs.writeFileSync(APPS_JSON_PATH, JSON.stringify(apps, null, 2), 'utf8');
}

export function listConnectedApps(): ConnectedAppRecord[] {
  return readAllAppsRaw().sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export function getConnectedAppById(id: string): ConnectedAppRecord | undefined {
  return readAllAppsRaw().find((a) => a.id === id || a.name.toLowerCase() === id.toLowerCase());
}

export function upsertConnectedApp(input: ConnectedAppUpsertInput): ConnectedAppRecord {
  const name = String(input.name || '').trim();
  if (!name) throw new Error('اسم التطبيق مطلوب.');
  const validatedUrl = validateAppEndpointUrl(String(input.baseUrl || ''));
  const cleanBaseUrl = validatedUrl.toString().replace(/\/+$/, '');
  const cleanScheme = validateDeepLinkScheme(input.deepLinkScheme);

  const apps = readAllAppsRaw();
  const secrets = readSecretsMap();
  const now = new Date().toISOString();

  const existingIdx = input.id ? apps.findIndex((a) => a.id === input.id) : -1;
  const existing = existingIdx >= 0 ? apps[existingIdx] : undefined;
  const id = existing?.id || `app_${randomUUID().slice(0, 8)}`;

  if (input.clearToken) {
    delete secrets[id];
  } else if (typeof input.token === 'string' && input.token.trim().length > 0) {
    secrets[id] = input.token.trim();
  }
  writeSecretsMap(secrets);

  const storedToken = secrets[id] || '';
  const record: ConnectedAppRecord = {
    id,
    name,
    category: input.category || existing?.category || 'custom',
    description: String(input.description ?? existing?.description ?? '').trim(),
    baseUrl: cleanBaseUrl,
    healthPath:
      typeof input.healthPath === 'string'
        ? input.healthPath.trim()
        : existing?.healthPath || '',
    mcpEndpointPath:
      typeof input.mcpEndpointPath === 'string'
        ? input.mcpEndpointPath.trim()
        : existing?.mcpEndpointPath || '',
    authType: input.authType || existing?.authType || (storedToken ? 'bearer' : 'none'),
    authHeaderName:
      typeof input.authHeaderName === 'string'
        ? input.authHeaderName.trim()
        : existing?.authHeaderName || 'X-API-Key',
    hasToken: Boolean(storedToken),
    maskedToken: storedToken ? maskToken(storedToken) : undefined,
    deepLinkScheme: cleanScheme ?? existing?.deepLinkScheme,
    defaultHeaders: input.defaultHeaders || existing?.defaultHeaders,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : existing?.enabled ?? true,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastTestedAt: existing?.lastTestedAt,
    lastStatus: existing?.lastStatus || 'untested',
    lastStatusMessage: existing?.lastStatusMessage,
  };

  if (existingIdx >= 0) {
    apps[existingIdx] = record;
  } else {
    apps.push(record);
  }
  writeAllAppsRaw(apps);
  return record;
}

export function deleteConnectedApp(id: string): { deleted: boolean } {
  const apps = readAllAppsRaw();
  const next = apps.filter((a) => a.id !== id);
  if (next.length === apps.length) {
    return { deleted: false };
  }
  writeAllAppsRaw(next);
  const secrets = readSecretsMap();
  if (id in secrets) {
    delete secrets[id];
    writeSecretsMap(secrets);
  }
  return { deleted: true };
}

function buildAuthHeaders(app: ConnectedAppRecord): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'User-Agent': 'Midad-OpenCode-AppBridge/1.0',
    ...(app.defaultHeaders || {}),
  };
  const secrets = readSecretsMap();
  const token = secrets[app.id];
  if (token) {
    if (app.authType === 'bearer') {
      headers.Authorization = token.startsWith('Bearer ') ? token : `Bearer ${token}`;
    } else if (app.authType === 'basic') {
      headers.Authorization = token.startsWith('Basic ')
        ? token
        : `Basic ${Buffer.from(token).toString('base64')}`;
    } else if (app.authType === 'api_key') {
      const hdr = app.authHeaderName?.trim() || 'X-API-Key';
      headers[hdr] = token;
    }
  }
  return headers;
}

function resolveAppTargetUrl(app: ConnectedAppRecord, relativeOrPath?: string): URL {
  const base = validateAppEndpointUrl(app.baseUrl);
  const suffix = (relativeOrPath || '').trim();
  if (!suffix) return base;
  if (/^https?:\/\//i.test(suffix)) {
    const abs = validateAppEndpointUrl(suffix);
    if (abs.origin !== base.origin) {
      throw new Error('تم حظر تمرير أصل نطاق مختلف عن رابط التطبيق المسجل.');
    }
    return abs;
  }
  const cleanPath = suffix.startsWith('/') ? suffix : `/${suffix}`;
  return validateAppEndpointUrl(`${base.toString().replace(/\/+$/, '')}${cleanPath}`);
}

export async function testConnectedApp(id: string): Promise<{
  ok: boolean;
  app: ConnectedAppRecord;
  statusCode?: number;
  latencyMs: number;
  summary: string;
  preview?: string;
}> {
  const apps = readAllAppsRaw();
  const idx = apps.findIndex((a) => a.id === id);
  if (idx < 0) {
    throw new Error('التطبيق غير موجود في السجل.');
  }
  const app = apps[idx];
  const started = Date.now();
  const headers = buildAuthHeaders(app);

  try {
    if (app.category === 'mcp' || app.mcpEndpointPath) {
      const target = resolveAppTargetUrl(app, app.mcpEndpointPath || '');
      const resp = await fetch(target.toString(), {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: `probe_${Date.now()}`,
          method: 'tools/list',
          params: {},
        }),
        signal: AbortSignal.timeout(10000),
      });
      const text = await resp.text().catch(() => '');
      const latencyMs = Date.now() - started;
      const ok = resp.ok;
      app.lastTestedAt = new Date().toISOString();
      app.lastStatus = ok ? 'online' : 'error';
      app.lastStatusMessage = `HTTP ${resp.status} (${latencyMs}ms)`;
      apps[idx] = app;
      writeAllAppsRaw(apps);
      return {
        ok,
        app,
        statusCode: resp.status,
        latencyMs,
        summary: ok ? `اتصال MCP ناجح (HTTP ${resp.status}) خلال ${latencyMs}ms` : `استجاب الخادم برمز HTTP ${resp.status}`,
        preview: text.slice(0, 1200),
      };
    }

    const target = resolveAppTargetUrl(app, app.healthPath || '');
    const resp = await fetch(target.toString(), {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(10000),
    });
    const text = await resp.text().catch(() => '');
    const latencyMs = Date.now() - started;
    const ok = resp.status < 500;
    app.lastTestedAt = new Date().toISOString();
    app.lastStatus = ok ? 'online' : 'error';
    app.lastStatusMessage = `HTTP ${resp.status} (${latencyMs}ms)`;
    apps[idx] = app;
    writeAllAppsRaw(apps);
    return {
      ok,
      app,
      statusCode: resp.status,
      latencyMs,
      summary: `استجاب ${target.origin} برمز HTTP ${resp.status} خلال ${latencyMs}ms`,
      preview: text.slice(0, 1000),
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : 'فشل الاتصال بالتطبيق';
    app.lastTestedAt = new Date().toISOString();
    app.lastStatus = 'error';
    app.lastStatusMessage = msg;
    apps[idx] = app;
    writeAllAppsRaw(apps);
    return {
      ok: false,
      app,
      latencyMs,
      summary: msg,
    };
  }
}

export async function executeAppHttpCall(params: {
  appId: string;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  body?: unknown;
}): Promise<{
  ok: boolean;
  appId: string;
  appName: string;
  url: string;
  statusCode: number;
  bodyText: string;
}> {
  const app = getConnectedAppById(params.appId);
  if (!app) {
    throw new Error(`لم يتم العثور على تطبيق مسجل بالمعرف أو الاسم "${params.appId}".`);
  }
  if (!app.enabled) {
    throw new Error(`التطبيق "${app.name}" معطّل حالياً في قائمة التطبيقات المتصلة.`);
  }
  const method = String(params.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
    throw new Error(`طريقة HTTP غير مدعومة: ${method}`);
  }
  const target = resolveAppTargetUrl(app, params.path || '');
  const headers: Record<string, string> = {
    ...buildAuthHeaders(app),
    ...(params.headers || {}),
  };

  let bodyToSend: string | undefined;
  if (params.body !== undefined && method !== 'GET' && method !== 'HEAD') {
    if (typeof params.body === 'string') {
      bodyToSend = params.body;
    } else {
      bodyToSend = JSON.stringify(params.body);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }

  const resp = await fetch(target.toString(), {
    method,
    headers,
    body: bodyToSend,
    signal: AbortSignal.timeout(20000),
  });
  const text = await resp.text().catch(() => '');
  return {
    ok: resp.ok,
    appId: app.id,
    appName: app.name,
    url: target.toString(),
    statusCode: resp.status,
    bodyText: text.slice(0, 18000),
  };
}

export async function executeAppMcpCall(params: {
  appId: string;
  rpcMethod?: 'tools/list' | 'tools/call' | 'resources/list' | 'prompts/list';
  toolName?: string;
  argumentsObj?: Record<string, unknown>;
}): Promise<{
  ok: boolean;
  appId: string;
  appName: string;
  rpcMethod: string;
  statusCode: number;
  result: unknown;
}> {
  const app = getConnectedAppById(params.appId);
  if (!app) {
    throw new Error(`لم يتم العثور على تطبيق MCP بالمعرف "${params.appId}".`);
  }
  if (!app.enabled) {
    throw new Error(`التطبيق "${app.name}" معطّل حالياً.`);
  }
  const rpcMethod = params.rpcMethod || (params.toolName ? 'tools/call' : 'tools/list');
  const target = resolveAppTargetUrl(app, app.mcpEndpointPath || '');
  const headers = {
    ...buildAuthHeaders(app),
    'Content-Type': 'application/json',
  };

  const rpcParams =
    rpcMethod === 'tools/call'
      ? { name: params.toolName || '', arguments: params.argumentsObj || {} }
      : {};

  const resp = await fetch(target.toString(), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: randomUUID(),
      method: rpcMethod,
      params: rpcParams,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const rawText = await resp.text().catch(() => '');
  let parsed: unknown = rawText;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // keep raw text
  }
  return {
    ok: resp.ok,
    appId: app.id,
    appName: app.name,
    rpcMethod,
    statusCode: resp.status,
    result: parsed,
  };
}
