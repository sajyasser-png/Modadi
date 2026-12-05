import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FunctionDeclaration } from '@google/genai';
import {
  ALL_ISLAMIC_TOOL_KEYS,
  buildIslamicFunctionDeclarations,
  executeQuranSunnahTool,
  isIslamicToolFunction,
  type IslamicToolKey,
} from './quranSunnahTools.ts';
import {
  executeAppHttpCall,
  executeAppMcpCall,
  getConnectedAppById,
  listConnectedApps,
} from './opencodeAppsStore.ts';

const PROJECT_ROOT = path.resolve(process.cwd());
const SHARED_DIR = path.join(PROJECT_ROOT, '.midad-shared');
const ALWAYS_PERMISSIONS_PATH = path.join(SHARED_DIR, 'permissions-always.json');

export type PermissionDecision = 'approved' | 'once' | 'always' | 'denied';

export interface AlwaysPermissionRule {
  id: string;
  tool: string;
  scopePattern: string;
  label: string;
  createdAt: string;
}

export interface EnginePermissionRequest {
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

export interface EngineToolPart {
  id: string;
  tool: string;
  label?: string;
  category?: ExpandedToolCategory;
  status: 'running' | 'completed' | 'error' | 'waiting_permission';
  input: Record<string, unknown>;
  output?: string;
  permissionId?: string;
  step?: number;
  durationMs?: number;
  startedAt: string;
  finishedAt?: string;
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

export type ExpandedToolCategory =
  | 'workspace'
  | 'git_diagnostics'
  | 'shell_system'
  | 'web'
  | 'device'
  | 'apps'
  | 'planning'
  | 'islamic';

export interface ExpandedToolCatalogItem {
  name: string;
  titleAr: string;
  category: ExpandedToolCategory;
  description: string;
  requiresPermission: boolean;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

function ensureSharedDir() {
  if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
  }
}

export function resolveSafeProjectPathEngine(relativePath: string): string {
  const cleaned = (relativePath || '.').trim();
  const resolved = path.resolve(PROJECT_ROOT, cleaned);
  if (resolved !== PROJECT_ROOT && !resolved.startsWith(PROJECT_ROOT + path.sep)) {
    throw new Error('تم رفض المسار: الوصول محصور داخل مجلد المشروع فقط.');
  }
  const base = path.basename(resolved).toLowerCase();
  if (
    base === '.env' ||
    base.startsWith('.env.local') ||
    base.startsWith('.env.production') ||
    base.endsWith('.secret.json')
  ) {
    throw new Error('تم رفض الوصول: ملفات الأسرار محمية على الخادم.');
  }
  return resolved;
}

export function validateExternalWebUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('الرابط غير صالح.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط ببروتوكول http:// أو https://.');
  }
  const host = parsed.hostname.toLowerCase();
  const blocked = new Set([
    '169.254.169.254',
    'metadata.google.internal',
    'metadata',
    '100.100.100.200',
    'fd00:ec2::254',
    '127.0.0.1',
    'localhost',
    '::1',
    '0.0.0.0',
  ]);
  if (
    blocked.has(host) ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('تم حظر الوصول إلى الشبكة المحلية أو عناوين البيانات الوصفية من أداة الويب العامة (استخدم أدوات التطبيقات المتصلة للخدمات المحلية).');
  }
  return parsed;
}

// --- Always Permission Persistence & Matching ---
export function listAlwaysRules(): AlwaysPermissionRule[] {
  ensureSharedDir();
  if (!fs.existsSync(ALWAYS_PERMISSIONS_PATH)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(ALWAYS_PERMISSIONS_PATH, 'utf8'));
    return Array.isArray(raw) ? (raw as AlwaysPermissionRule[]) : [];
  } catch {
    return [];
  }
}

function writeAlwaysRules(rules: AlwaysPermissionRule[]) {
  ensureSharedDir();
  fs.writeFileSync(ALWAYS_PERMISSIONS_PATH, JSON.stringify(rules, null, 2), 'utf8');
}

export function derivePermissionPattern(tool: string, commandOrPath: string): string {
  const trimmed = (commandOrPath || '').trim();
  if (tool === 'bash') {
    const firstToken = trimmed.split(/\s+/)[0]?.toLowerCase() || '';
    if (firstToken && /^[a-z0-9._-]+$/i.test(firstToken)) {
      return `${firstToken} *`;
    }
    return '*';
  }
  if (
    tool === 'write' ||
    tool === 'edit' ||
    tool === 'multi_edit' ||
    tool === 'delete_file' ||
    tool === 'external_url' ||
    tool.startsWith('device_') ||
    tool.startsWith('app_')
  ) {
    return '*';
  }
  return '*';
}

export function matchesScopePattern(scopePattern: string, commandOrPath: string): boolean {
  const pat = (scopePattern || '*').trim();
  if (!pat || pat === '*') return true;
  const target = (commandOrPath || '').trim();
  if (pat.endsWith(' *')) {
    const prefix = pat.slice(0, -2).trim().toLowerCase();
    const tLower = target.toLowerCase();
    return tLower === prefix || tLower.startsWith(`${prefix} `);
  }
  if (pat.endsWith('*')) {
    const prefix = pat.slice(0, -1).toLowerCase();
    return target.toLowerCase().startsWith(prefix);
  }
  return target.toLowerCase() === pat.toLowerCase();
}

export function isAlwaysAllowed(tool: string, commandOrPath: string): boolean {
  const rules = listAlwaysRules();
  return rules.some((r) => r.tool === tool && matchesScopePattern(r.scopePattern, commandOrPath));
}

export function addAlwaysRule(input: { tool: string; scopePattern?: string; label?: string }): AlwaysPermissionRule {
  const rules = listAlwaysRules();
  const scopePattern = (input.scopePattern || '*').trim() || '*';
  const existing = rules.find((r) => r.tool === input.tool && r.scopePattern === scopePattern);
  if (existing) return existing;
  const created: AlwaysPermissionRule = {
    id: `rule_${randomUUID().slice(0, 8)}`,
    tool: input.tool,
    scopePattern,
    label: input.label || `${input.tool} (${scopePattern})`,
    createdAt: new Date().toISOString(),
  };
  rules.unshift(created);
  writeAlwaysRules(rules);
  return created;
}

export function removeAlwaysRule(id: string): { removed: boolean } {
  const rules = listAlwaysRules();
  const next = rules.filter((r) => r.id !== id);
  if (next.length === rules.length) return { removed: false };
  writeAlwaysRules(next);
  return { removed: true };
}

// --- Real Blocking Permission Waiters ---
interface PermissionWaiter {
  perm: EnginePermissionRequest;
  resolve: (decision: 'once' | 'always' | 'denied') => void;
  timer: NodeJS.Timeout;
  cleanupAbort?: () => void;
}

const pendingPermissionWaiters = new Map<string, PermissionWaiter>();

export function requestAndAwaitPermission(params: {
  tool: string;
  title: string;
  detail: string;
  commandOrPath: string;
  sessionId: string;
  permissionsMap: Map<string, EnginePermissionRequest>;
  emitEvent: (type: string, summary: string, sessionId?: string, payload?: unknown) => void;
  onEmitPermission?: (perm: EnginePermissionRequest) => void;
  requireApproval: boolean;
  signal?: AbortSignal;
}): Promise<{ allowed: boolean; decision: 'once' | 'always' | 'denied'; permission: EnginePermissionRequest | null }> {
  if (!params.requireApproval) {
    return Promise.resolve({ allowed: true, decision: 'once', permission: null });
  }
  if (isAlwaysAllowed(params.tool, params.commandOrPath)) {
    return Promise.resolve({ allowed: true, decision: 'always', permission: null });
  }

  const pattern = derivePermissionPattern(params.tool, params.commandOrPath);
  const perm: EnginePermissionRequest = {
    id: `perm_${randomUUID().slice(0, 10)}`,
    sessionId: params.sessionId || 'global',
    tool: params.tool,
    title: params.title,
    detail: params.detail,
    commandOrPath: params.commandOrPath,
    pattern,
    status: 'pending',
    source: 'embedded',
    createdAt: new Date().toISOString(),
  };

  params.permissionsMap.set(perm.id, perm);
  params.emitEvent('permission.requested', perm.title, perm.sessionId, perm);
  params.onEmitPermission?.(perm);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (decision: 'once' | 'always' | 'denied') => {
      if (settled) return;
      settled = true;
      const waiter = pendingPermissionWaiters.get(perm.id);
      if (waiter) {
        clearTimeout(waiter.timer);
        waiter.cleanupAbort?.();
        pendingPermissionWaiters.delete(perm.id);
      }
      perm.status = decision === 'denied' ? 'denied' : 'approved';
      perm.decision = decision;
      resolve({
        allowed: decision !== 'denied',
        decision,
        permission: perm,
      });
    };

    const timer = setTimeout(() => {
      perm.status = 'denied';
      perm.decision = 'denied';
      params.emitEvent('permission.timeout', `انتهت مهلة انتظار موافقة ${perm.tool}`, perm.sessionId, perm);
      params.onEmitPermission?.(perm);
      finish('denied');
    }, 120_000);

    let cleanupAbort: (() => void) | undefined;
    if (params.signal) {
      const onAbort = () => {
        finish('denied');
      };
      params.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => params.signal?.removeEventListener('abort', onAbort);
    }

    pendingPermissionWaiters.set(perm.id, {
      perm,
      resolve: finish,
      timer,
      cleanupAbort,
    });
  });
}

export function resolveBlockingPermission(
  id: string,
  rawDecision: PermissionDecision,
  permissionsMap: Map<string, EnginePermissionRequest>,
  emitEvent: (type: string, summary: string, sessionId?: string, payload?: unknown) => void,
): { permission: EnginePermissionRequest | null; autoApprovedIds: string[]; addedRule?: AlwaysPermissionRule } {
  const perm = permissionsMap.get(id);
  if (!perm) {
    return { permission: null, autoApprovedIds: [] };
  }

  const normalized: 'once' | 'always' | 'denied' =
    rawDecision === 'denied' ? 'denied' : rawDecision === 'always' ? 'always' : 'once';

  perm.status = normalized === 'denied' ? 'denied' : 'approved';
  perm.decision = normalized;

  let addedRule: AlwaysPermissionRule | undefined;
  const autoApprovedIds: string[] = [];

  if (normalized === 'always') {
    addedRule = addAlwaysRule({
      tool: perm.tool,
      scopePattern: perm.pattern || derivePermissionPattern(perm.tool, perm.commandOrPath),
      label: `سماح دائم لأداة ${perm.tool}`,
    });
    emitEvent('permission.always_rule_added', `تم حفظ قاعدة سماح دائم: ${addedRule.label}`, perm.sessionId, addedRule);
  }

  // Resolve primary waiter
  const waiter = pendingPermissionWaiters.get(id);
  if (waiter) {
    waiter.resolve(normalized);
  }

  emitEvent(
    'permission.resolved',
    `تم ${normalized === 'always' ? 'الاعتماد الدائم' : normalized === 'once' ? 'السماح' : 'الرفض'} لصلاحية ${perm.tool}`,
    perm.sessionId,
    perm,
  );

  // If "always", auto-resolve any other queued pending permissions matching the new rule
  if (normalized === 'always') {
    for (const [otherId, otherPerm] of permissionsMap.entries()) {
      if (otherId === id || otherPerm.status !== 'pending') continue;
      if (isAlwaysAllowed(otherPerm.tool, otherPerm.commandOrPath)) {
        otherPerm.status = 'approved';
        otherPerm.decision = 'always';
        autoApprovedIds.push(otherId);
        const otherWaiter = pendingPermissionWaiters.get(otherId);
        if (otherWaiter) {
          otherWaiter.resolve('always');
        }
        emitEvent(
          'permission.resolved',
          `تم الاعتماد التلقائي (سماح دائم) لصلاحية ${otherPerm.tool}`,
          otherPerm.sessionId,
          otherPerm,
        );
      }
    }
  }

  return { permission: perm, autoApprovedIds, addedRule };
}

// --- Real Browser Device Bridge Waiters ---
interface DeviceBridgeWaiter {
  resolve: (result: { ok: boolean; data?: unknown; error?: string }) => void;
  timer: NodeJS.Timeout;
  cleanupAbort?: () => void;
}

const pendingDeviceWaiters = new Map<string, DeviceBridgeWaiter>();

export function registerDeviceBridgeResult(
  callId: string,
  payload: { ok: boolean; data?: unknown; error?: string },
): boolean {
  const waiter = pendingDeviceWaiters.get(callId);
  if (!waiter) return false;
  clearTimeout(waiter.timer);
  waiter.cleanupAbort?.();
  pendingDeviceWaiters.delete(callId);
  waiter.resolve(payload);
  return true;
}

export function requestClientDeviceTool(params: {
  tool: DeviceBridgeCallEvent['tool'];
  input: Record<string, unknown>;
  sessionId: string;
  onEmitDeviceCall?: (call: DeviceBridgeCallEvent) => void;
  emitEvent: (type: string, summary: string, sessionId?: string, payload?: unknown) => void;
  signal?: AbortSignal;
}): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const callEvent: DeviceBridgeCallEvent = {
    callId: `dev_${randomUUID().slice(0, 10)}`,
    sessionId: params.sessionId,
    tool: params.tool,
    input: params.input,
    createdAt: new Date().toISOString(),
  };

  const emitDeviceCall = params.onEmitDeviceCall;
  if (!emitDeviceCall) {
    return Promise.resolve({
      ok: false,
      error: 'جسر جهاز المتصفح غير متصل بهذا المسار (أرسِل الطلب من نافذة الدردشة المباشرة لتنفيذ أدوات الجهاز).',
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: { ok: boolean; data?: unknown; error?: string }) => {
      if (settled) return;
      settled = true;
      const w = pendingDeviceWaiters.get(callEvent.callId);
      if (w) {
        clearTimeout(w.timer);
        w.cleanupAbort?.();
        pendingDeviceWaiters.delete(callEvent.callId);
      }
      resolve(result);
    };

    const timeoutMs =
      params.tool === 'device_pick_files' || params.tool === 'device_capture_snapshot' ? 75_000 : 35_000;

    const timer = setTimeout(() => {
      finish({ ok: false, error: `انتهت مهلة استجابة جهاز المستخدم للأداة ${params.tool}.` });
    }, timeoutMs);

    let cleanupAbort: (() => void) | undefined;
    if (params.signal) {
      const onAbort = () => finish({ ok: false, error: 'تم إلغاء الطلب.' });
      params.signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => params.signal?.removeEventListener('abort', onAbort);
    }

    pendingDeviceWaiters.set(callEvent.callId, { resolve: finish, timer, cleanupAbort });
    params.emitEvent('device.call_requested', `طلب الوصول لأداة الجهاز: ${params.tool}`, params.sessionId, callEvent);
    emitDeviceCall(callEvent);
  });
}

// --- Convert Gemini Schema to Standard OpenAI JSON Schema ---
function convertSchemaNode(node: any): Record<string, unknown> {
  if (!node || typeof node !== 'object') return { type: 'string' };
  const out: Record<string, unknown> = {};
  if (node.type) {
    out.type = String(node.type).toLowerCase();
  }
  if (node.description) out.description = String(node.description);
  if (Array.isArray(node.enum)) out.enum = node.enum;
  if (node.items) out.items = convertSchemaNode(node.items);
  if (node.properties && typeof node.properties === 'object') {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.properties)) {
      props[k] = convertSchemaNode(v);
    }
    out.properties = props;
  }
  if (Array.isArray(node.required)) out.required = node.required;
  return out;
}

function getAllIslamicToolsMap(): Record<IslamicToolKey, boolean> {
  const map = {} as Record<IslamicToolKey, boolean>;
  for (const k of ALL_ISLAMIC_TOOL_KEYS) {
    map[k] = true;
  }
  return map;
}

const CORE_OPENCODE_TOOLS_CATALOG: ExpandedToolCatalogItem[] = [
  // Workspace & Code
  {
    name: 'read',
    titleAr: 'قراءة ملف أو مجلد',
    category: 'workspace',
    description: 'Read a file with optional line range (offset, limit) or list directory contents inside project root.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path inside project root (e.g. "package.json" or "src").' },
        offset: { type: 'integer', description: 'Optional 1-indexed start line.' },
        limit: { type: 'integer', description: 'Optional max lines to return.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write',
    titleAr: 'إنشاء أو كتابة ملف',
    category: 'workspace',
    description: 'Create or overwrite a file in project workspace. Requires permission when approval guard is enabled.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative file path.' },
        content: { type: 'string', description: 'Full file content.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit',
    titleAr: 'تعديل جزء محدد في ملف',
    category: 'workspace',
    description: 'Replace an exact text segment in an existing workspace file.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative file path.' },
        oldText: { type: 'string', description: 'Exact text to replace.' },
        newText: { type: 'string', description: 'Replacement text.' },
        replaceAll: { type: 'boolean', description: 'Replace all occurrences if true.' },
      },
      required: ['path', 'oldText', 'newText'],
    },
  },
  {
    name: 'multi_edit',
    titleAr: 'تعديلات متعددة على ملف',
    category: 'workspace',
    description: 'Apply multiple sequential search-and-replace edits on a single project file.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative file path.' },
        edits: {
          type: 'array',
          description: 'Array of { oldText, newText } edits.',
          items: {
            type: 'object',
            properties: {
              oldText: { type: 'string' },
              newText: { type: 'string' },
            },
            required: ['oldText', 'newText'],
          },
        },
      },
      required: ['path', 'edits'],
    },
  },
  {
    name: 'delete_file',
    titleAr: 'حذف ملف من المشروع',
    category: 'workspace',
    description: 'Delete a non-protected file inside project root.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative path of file to delete.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'list_dir',
    titleAr: 'استعراض شجرة المجلدات',
    category: 'workspace',
    description: 'List directory contents recursively up to a given depth with file sizes.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative directory path (default ".").' },
        depth: { type: 'integer', description: 'Max recursion depth (default 2, max 4).' },
      },
    },
  },
  {
    name: 'glob',
    titleAr: 'البحث بنمط أسماء الملفات',
    category: 'workspace',
    description: 'Find workspace files matching substring or extension pattern (e.g. ".tsx", "server/").',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Filename/path filter or glob like "*.ts".' },
        path: { type: 'string', description: 'Starting directory (default ".").' },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'grep',
    titleAr: 'البحث في محتوى الشيفرة',
    category: 'workspace',
    description: 'Search text or regex pattern across workspace code files.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Text or regex pattern to search.' },
        path: { type: 'string', description: 'Subdirectory or file (default ".").' },
        regex: { type: 'boolean', description: 'Treat pattern as regex if true.' },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'symbol_search',
    titleAr: 'البحث عن الدوال والرموز البرمجية',
    category: 'workspace',
    description: 'Find exported functions, classes, types, interfaces, and components in TypeScript/JavaScript files.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Symbol name or keyword.' },
        path: { type: 'string', description: 'Subdirectory to scan (default ".").' },
      },
      required: ['query'],
    },
  },

  // Git & Diagnostics
  {
    name: 'git',
    titleAr: 'عمليات Git للمشروع',
    category: 'git_diagnostics',
    description: 'Run safe read-only git inspection (status, diff, log, branch, show).',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'diff', 'log', 'branch', 'show'], description: 'Git inspection command.' },
        ref: { type: 'string', description: 'Optional file path or commit ref.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'diagnostics',
    titleAr: 'فحص أخطاء TypeScript والمشروع',
    category: 'git_diagnostics',
    description: 'Run TypeScript compiler check (tsc --noEmit) to inspect live type/syntax errors.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {},
    },
  },

  // Shell & Host System
  {
    name: 'bash',
    titleAr: 'تنفيذ أوامر الطرفية (Bash)',
    category: 'shell_system',
    description: 'Execute shell command inside local container workspace. Requires user permission (Once / Always / Deny).',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command to execute.' },
      },
      required: ['command'],
    },
  },
  {
    name: 'system_metrics',
    titleAr: 'فحص موارد النظام والحاوية',
    category: 'shell_system',
    description: 'Inspect live host OS, CPU cores, load average, free/total RAM, uptime, Node version, and workspace path.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {},
    },
  },

  // Planning & Collaboration
  {
    name: 'todowrite',
    titleAr: 'تحديث قائمة مهام الجلسة',
    category: 'planning',
    description: 'Update the live interactive Todo list for the current OpenCode session.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        todos: {
          type: 'array',
          description: 'Array of todo items.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              content: { type: 'string' },
              status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
              priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            },
            required: ['content', 'status'],
          },
        },
      },
      required: ['todos'],
    },
  },
  {
    name: 'todoread',
    titleAr: 'قراءة مهام الجلسة الحالية',
    category: 'planning',
    description: 'Read current session todos.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'shared_space',
    titleAr: 'لوحة المساحة المشتركة',
    category: 'planning',
    description: 'Read or post messages/markers to the persistent shared workspace board (.midad-shared/board.json).',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['read', 'post'], description: 'read or post' },
        content: { type: 'string', description: 'Message content when action=post.' },
        author: { type: 'string', description: 'Author label.' },
        tags: { type: 'array', items: { type: 'string' } },
      },
    },
  },

  // Web Research
  {
    name: 'web_search',
    titleAr: 'البحث المباشر على الويب',
    category: 'web',
    description: 'Search the live web (DuckDuckGo + Wikipedia fallback) and return verified URLs and snippets.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query in Arabic or English.' },
        limit: { type: 'integer', description: 'Max results (default 6, max 12).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'web_fetch',
    titleAr: 'جلب وقراءة صفحات الويب',
    category: 'web',
    description: 'Fetch a public http/https webpage or JSON endpoint and extract readable text.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public http:// or https:// URL.' },
        maxChars: { type: 'integer', description: 'Max characters to extract (default 10000).' },
      },
      required: ['url'],
    },
  },

  // User Device Bridge Tools
  {
    name: 'device_system_info',
    titleAr: 'معلومات جهاز المستخدم والمتصفح',
    category: 'device',
    description: 'Read live user device/browser details (platform, language, timezone, screen size, memory cores, online state, battery).',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'device_clipboard',
    titleAr: 'الحافظة على جهاز المستخدم (قراءة/نسخ)',
    category: 'device',
    description: 'Read text from user clipboard or copy text into user device clipboard. Requires user permission.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['read', 'write'], description: 'read or write' },
        text: { type: 'string', description: 'Text to copy when action=write.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'device_location',
    titleAr: 'الموقع الجغرافي لجهاز المستخدم (GPS)',
    category: 'device',
    description: 'Request current latitude, longitude, and accuracy from user device geolocation sensor. Requires user permission.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'device_notify',
    titleAr: 'إرسال إشعار لنظام جهاز المستخدم',
    category: 'device',
    description: 'Display a native browser/OS notification on the user device. Requires user permission.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Notification title.' },
        body: { type: 'string', description: 'Notification body message.' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'device_pick_files',
    titleAr: 'قراءة ملفات من جهاز المستخدم مباشرة',
    category: 'device',
    description: 'Prompt user to pick one or more files from their computer/device and return file metadata + text content.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        accept: { type: 'string', description: 'Optional file extensions filter e.g. ".txt,.json,.md,.ts,.pdf".' },
        multiple: { type: 'boolean', description: 'Allow selecting multiple files.' },
      },
    },
  },
  {
    name: 'device_download_file',
    titleAr: 'تنزيل ملف مباشرة إلى جهاز المستخدم',
    category: 'device',
    description: 'Trigger a direct file download onto the user computer/device with custom filename and content.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        filename: { type: 'string', description: 'Target filename (e.g. "report.md" or "script.ts").' },
        content: { type: 'string', description: 'Text content to download.' },
        mimeType: { type: 'string', description: 'MIME type (default "text/plain;charset=utf-8").' },
      },
      required: ['filename', 'content'],
    },
  },
  {
    name: 'device_capture_snapshot',
    titleAr: 'التقاط صورة من الكاميرا أو الشاشة',
    category: 'device',
    description: 'Request a single frame snapshot from user screen or camera with explicit OS dialog consent.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: ['screen', 'camera'], description: 'Capture source: screen or camera.' },
      },
    },
  },
  {
    name: 'device_open_url',
    titleAr: 'فتح رابط أو تطبيق على جهاز المستخدم',
    category: 'device',
    description: 'Launch an https:// URL or registered app deep-link scheme on the user device.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Safe https:// URL or registered scheme.' },
      },
      required: ['url'],
    },
  },

  // Connected Apps & MCP Tools
  {
    name: 'app_list_connections',
    titleAr: 'استعراض التطبيقات والخدمات المتصلة',
    category: 'apps',
    description: 'List all apps, webhooks, local services, and MCP servers connected by the user.',
    requiresPermission: false,
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'app_http_call',
    titleAr: 'الاتصال بتطبيق أو Webhook مسجل (REST)',
    category: 'apps',
    description: 'Send an authenticated HTTP request (GET/POST/PUT/DELETE) to a user-connected app or local app service.',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: 'Connected app ID or exact name from app_list_connections.' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], description: 'HTTP method.' },
        path: { type: 'string', description: 'Endpoint path appended to baseUrl (e.g. "/api/issues").' },
        body: { type: 'object', description: 'Optional JSON body for POST/PUT/PATCH.' },
      },
      required: ['appId'],
    },
  },
  {
    name: 'app_mcp_call',
    titleAr: 'تشغيل أدوات خادم MCP متصل',
    category: 'apps',
    description: 'Discover or invoke tools on a connected MCP JSON-RPC 2.0 server (tools/list, tools/call, resources/list).',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: 'Connected MCP app ID or exact name.' },
        rpcMethod: { type: 'string', enum: ['tools/list', 'tools/call', 'resources/list', 'prompts/list'] },
        toolName: { type: 'string', description: 'MCP tool name when rpcMethod=tools/call.' },
        argumentsObj: { type: 'object', description: 'Arguments JSON object for the MCP tool.' },
      },
      required: ['appId'],
    },
  },
  {
    name: 'app_launch',
    titleAr: 'تشغيل تطبيق محلي عبر البروتوكول',
    category: 'apps',
    description: 'Launch a connected local/desktop application using its registered deepLinkScheme (e.g. vscode://, obsidian://).',
    requiresPermission: true,
    parameters: {
      type: 'object',
      properties: {
        appId: { type: 'string', description: 'Connected app ID or exact name.' },
        pathSuffix: { type: 'string', description: 'Optional deep-link path or query.' },
      },
      required: ['appId'],
    },
  },
];

let cachedFullCatalog: ExpandedToolCatalogItem[] | null = null;

export function getExpandedToolsCatalog(): ExpandedToolCatalogItem[] {
  if (cachedFullCatalog) return cachedFullCatalog;

  const islamicDecls: FunctionDeclaration[] = buildIslamicFunctionDeclarations(getAllIslamicToolsMap());
  const islamicItems: ExpandedToolCatalogItem[] = islamicDecls.map((decl) => ({
    name: decl.name || 'islamic_tool',
    titleAr: decl.name || 'أداة قرآنية/نبوية',
    category: 'islamic',
    description: decl.description || '',
    requiresPermission: false,
    parameters: convertSchemaNode(decl.parameters || { type: 'OBJECT', properties: {} }) as ExpandedToolCatalogItem['parameters'],
  }));

  cachedFullCatalog = [...CORE_OPENCODE_TOOLS_CATALOG, ...islamicItems];
  return cachedFullCatalog;
}

function runSpawnNoShell(cmd: string, args: string[], timeoutMs = 15000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const cleanEnv = { ...process.env };
    delete cleanEnv.GEMINI_API_KEY;

    const child = spawn(cmd, args, {
      cwd: PROJECT_ROOT,
      env: cleanEnv,
      shell: false,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`انتهت مهلة تنفيذ ${cmd}.`));
    }, timeoutMs);

    child.stdout.on('data', (c) => {
      stdout += c.toString();
      if (stdout.length > 24000) stdout = stdout.slice(0, 24000) + '\n...[truncated]';
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString();
      if (stderr.length > 12000) stderr = stderr.slice(0, 12000) + '\n...[truncated]';
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 0, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

function runSafeBashInternal(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanEnv = { ...process.env };
    delete cleanEnv.GEMINI_API_KEY;

    const child = spawn('bash', ['-lc', command], {
      cwd: PROJECT_ROOT,
      env: cleanEnv,
    });

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('انتهت مهلة تنفيذ الأمر (25 ثانية).'));
    }, 25000);

    child.stdout.on('data', (c) => {
      stdout += c.toString();
      if (stdout.length > 32000) stdout = stdout.slice(0, 32000) + '\n... [truncated]';
    });
    child.stderr.on('data', (c) => {
      stderr += c.toString();
      if (stderr.length > 16000) stderr = stderr.slice(0, 16000) + '\n... [truncated]';
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
      resolve(combined || `(exit code ${code ?? 0})`);
    });
  });
}

async function performLiveWebSearch(
  query: string,
  limit = 6,
): Promise<{ sources: Array<{ title: string; url: string; snippet?: string }>; textSummary: string }> {
  const results: Array<{ title: string; url: string; snippet?: string }> = [];

  // 1. DuckDuckGo HTML lightweight search
  try {
    const ddgResp = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MidadOpenCode/1.0)',
        Accept: 'text/html',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (ddgResp.ok) {
      const html = await ddgResp.text();
      const linkRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snippetRegex = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;
      const links: Array<{ url: string; title: string }> = [];
      let m: RegExpExecArray | null;
      while ((m = linkRegex.exec(html)) !== null && links.length < limit) {
        let href = m[1].replace(/&amp;/g, '&');
        const uddgMatch = href.match(/uddg=([^&]+)/);
        if (uddgMatch) {
          href = decodeURIComponent(uddgMatch[1]);
        }
        const title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (href.startsWith('http') && title) {
          links.push({ url: href, title });
        }
      }
      const snippets: string[] = [];
      while ((m = snippetRegex.exec(html)) !== null && snippets.length < limit) {
        snippets.push(m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      }
      links.forEach((l, i) => {
        results.push({ title: l.title, url: l.url, snippet: snippets[i] });
      });
    }
  } catch {
    // fallback below
  }

  // 2. Wikipedia OpenSearch fallback/supplement
  if (results.length < 3) {
    const hasArabic = /[\u0600-\u06FF]/.test(query);
    const wikiHost = hasArabic ? 'ar.wikipedia.org' : 'en.wikipedia.org';
    try {
      const wResp = await fetch(
        `https://${wikiHost}/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=${limit}&format=json`,
        { signal: AbortSignal.timeout(7000) },
      );
      if (wResp.ok) {
        const arr = (await wResp.json()) as [string, string[], string[], string[]];
        const titles = arr[1] || [];
        const descs = arr[2] || [];
        const urls = arr[3] || [];
        for (let i = 0; i < titles.length && results.length < limit; i++) {
          if (urls[i] && !results.some((r) => r.url === urls[i])) {
            results.push({ title: titles[i], url: urls[i], snippet: descs[i] || '' });
          }
        }
      }
    } catch {
      // ignore
    }
  }

  const textSummary =
    results.length > 0
      ? results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`).join('\n')
      : `لم يتم العثور على نتائج ويب مباشرة للاستعلام: ${query}`;

  return { sources: results, textSummary };
}

export interface ExecuteExpandedToolContext {
  sessionId: string;
  selectedModel: string;
  requireToolApproval: boolean;
  permissionsMap: Map<string, EnginePermissionRequest>;
  sessionTodos: Array<{ id: string; content: string; status: 'pending' | 'in_progress' | 'completed'; priority: 'high' | 'medium' | 'low' }>;
  onTodosUpdated?: (todos: ExecuteExpandedToolContext['sessionTodos']) => void;
  readSharedBoardFn: () => unknown;
  addSharedMessageFn: (input: { author: string; role: 'user' | 'assistant' | 'system'; model: string; content: string; tags?: string[] }) => { messages: unknown[] };
  emitEvent: (type: string, summary: string, sessionId?: string, payload?: unknown) => void;
  onPartUpdate?: (part: EngineToolPart) => void;
  onEmitPermission?: (perm: EnginePermissionRequest) => void;
  onEmitDeviceCall?: (call: DeviceBridgeCallEvent) => void;
  onWebSources?: (sources: Array<{ title: string; url: string; snippet?: string }>) => void;
  signal?: AbortSignal;
  step?: number;
  bypassApproval?: boolean;
}

export async function executeExpandedOpenCodeTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: ExecuteExpandedToolContext,
): Promise<EngineToolPart> {
  const catalogEntry = getExpandedToolsCatalog().find((c) => c.name === toolName);
  const startedMs = Date.now();
  const part: EngineToolPart = {
    id: `part_${randomUUID().slice(0, 10)}`,
    tool: toolName,
    label: catalogEntry?.titleAr || toolName,
    category: catalogEntry?.category || (isIslamicToolFunction(toolName) ? 'islamic' : 'workspace'),
    status: 'running',
    input: args,
    step: ctx.step,
    startedAt: new Date().toISOString(),
  };

  ctx.onPartUpdate?.({ ...part });

  const awaitGate = async (title: string, detail: string, commandOrPath: string): Promise<boolean> => {
    if (ctx.bypassApproval) return true;
    if (!ctx.requireToolApproval) return true;
    if (isAlwaysAllowed(toolName, commandOrPath)) return true;

    part.status = 'waiting_permission';
    part.output = `بانتظار قرار المستخدم (سماح / دائماً / رفض): ${commandOrPath}`;
    ctx.onPartUpdate?.({ ...part });

    const res = await requestAndAwaitPermission({
      tool: toolName,
      title,
      detail,
      commandOrPath,
      sessionId: ctx.sessionId,
      permissionsMap: ctx.permissionsMap,
      emitEvent: ctx.emitEvent,
      onEmitPermission: ctx.onEmitPermission,
      requireApproval: ctx.requireToolApproval,
      signal: ctx.signal,
    });

    if (res.permission) {
      part.permissionId = res.permission.id;
    }

    if (!res.allowed) {
      part.status = 'error';
      part.output = `تم رفض الإذن لتنفيذ الأداة (${toolName}) من طرف المستخدم أو انتهت المهلة.`;
      part.finishedAt = new Date().toISOString();
      part.durationMs = Date.now() - startedMs;
      ctx.onPartUpdate?.({ ...part });
      return false;
    }

    part.status = 'running';
    part.output = `تم اعتماد الصلاحية (${res.decision === 'always' ? 'دائماً' : 'مرة واحدة'})، جارٍ التنفيذ...`;
    ctx.onPartUpdate?.({ ...part });
    return true;
  };

  try {
    // --- Islamic & Quranic Tools ---
    if (isIslamicToolFunction(toolName)) {
      const result = await executeQuranSunnahTool(toolName, args);
      if (result.webSources?.length) {
        ctx.onWebSources?.(
          result.webSources.map((s) => ({ title: s.title, url: s.uri })),
        );
      }
      part.output = JSON.stringify({ summary: result.summary, ...result.responsePayload }, null, 2).slice(0, 18000);
      part.status = 'completed';
    } else if (toolName === 'read') {
      const target = resolveSafeProjectPathEngine(String(args.path || 'package.json'));
      if (!fs.existsSync(target)) throw new Error(`الملف غير موجود: ${args.path}`);
      const stat = fs.statSync(target);
      if (stat.isDirectory()) {
        const items = fs
          .readdirSync(target, { withFileTypes: true })
          .map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
        part.output = items.join('\n');
      } else {
        const lines = fs.readFileSync(target, 'utf8').split('\n');
        const offset = Math.max(1, Number(args.offset || 1));
        const limit = Math.max(1, Math.min(800, Number(args.limit || 400)));
        const slice = lines.slice(offset - 1, offset - 1 + limit);
        part.output = slice
          .map((l, i) => `${offset + i}: ${l}`)
          .join('\n')
          .slice(0, 20000);
      }
      part.status = 'completed';
    } else if (toolName === 'list_dir') {
      const start = resolveSafeProjectPathEngine(String(args.path || '.'));
      const maxDepth = Math.max(1, Math.min(4, Number(args.depth || 2)));
      const lines: string[] = [];
      const walk = (dir: string, depth: number, prefix: string) => {
        if (depth > maxDepth || lines.length >= 250) return;
        const entries = fs
          .readdirSync(dir, { withFileTypes: true })
          .filter((e) => !['node_modules', '.git', 'dist'].includes(e.name))
          .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
        for (const e of entries) {
          if (lines.length >= 250) break;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            lines.push(`${prefix}📁 ${e.name}/`);
            walk(full, depth + 1, `${prefix}  `);
          } else {
            const st = fs.statSync(full);
            lines.push(`${prefix}📄 ${e.name} (${st.size} B)`);
          }
        }
      };
      walk(start, 1, '');
      part.output = lines.join('\n') || '(مجلد فارغ)';
      part.status = 'completed';
    } else if (toolName === 'glob') {
      const pattern = String(args.pattern || '').trim().toLowerCase();
      const start = resolveSafeProjectPathEngine(String(args.path || '.'));
      const cleanPat = pattern.replace(/\*\*\//g, '').replace(/\*/g, '');
      const found: string[] = [];
      const walk = (dir: string) => {
        if (found.length >= 100) return;
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (['node_modules', '.git', 'dist'].includes(e.name)) continue;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full);
          else {
            const rel = path.relative(PROJECT_ROOT, full);
            if (!cleanPat || rel.toLowerCase().includes(cleanPat)) found.push(rel);
          }
        }
      };
      walk(start);
      part.output = found.length > 0 ? found.join('\n') : 'لم يُعثر على ملفات مطابقة.';
      part.status = 'completed';
    } else if (toolName === 'grep') {
      const pattern = String(args.pattern || '').trim();
      if (!pattern) throw new Error('يرجى تحديد نص البحث.');
      const searchDir = resolveSafeProjectPathEngine(String(args.path || '.'));
      const useRegex = Boolean(args.regex);
      const re = useRegex ? new RegExp(pattern, 'i') : null;
      const matches: string[] = [];
      const walk = (dir: string) => {
        if (matches.length >= 60) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (['node_modules', '.git', 'dist'].includes(entry.name)) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(ts|tsx|js|jsx|json|md|css|html|sh|yml|yaml)$/i.test(entry.name)) {
            try {
              const lines = fs.readFileSync(full, 'utf8').split('\n');
              lines.forEach((line, idx) => {
                if (matches.length >= 60) return;
                const matched = re ? re.test(line) : line.toLowerCase().includes(pattern.toLowerCase());
                if (matched) matches.push(`${path.relative(PROJECT_ROOT, full)}:${idx + 1}: ${line.trim()}`);
              });
            } catch {
              // ignore
            }
          }
        }
      };
      if (fs.statSync(searchDir).isFile()) {
        const lines = fs.readFileSync(searchDir, 'utf8').split('\n');
        lines.forEach((line, idx) => {
          if (matches.length >= 60) return;
          const matched = re ? re.test(line) : line.toLowerCase().includes(pattern.toLowerCase());
          if (matched) matches.push(`${path.relative(PROJECT_ROOT, searchDir)}:${idx + 1}: ${line.trim()}`);
        });
      } else {
        walk(searchDir);
      }
      part.output = matches.length > 0 ? matches.join('\n') : 'لم يتم العثور على مطابقات.';
      part.status = 'completed';
    } else if (toolName === 'symbol_search') {
      const query = String(args.query || '').trim().toLowerCase();
      if (!query) throw new Error('اسم الرمز مطلوب.');
      const searchDir = resolveSafeProjectPathEngine(String(args.path || '.'));
      const hits: string[] = [];
      const symbolRegex =
        /^\s*(?:export\s+(?:async\s+)?)?(?:function|class|interface|type|const|enum)\s+([A-Za-z0-9_$]+)/;
      const walk = (dir: string) => {
        if (hits.length >= 50) return;
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if (['node_modules', '.git', 'dist'].includes(e.name)) continue;
          const full = path.join(dir, e.name);
          if (e.isDirectory()) walk(full);
          else if (/\.(ts|tsx|js|jsx)$/i.test(e.name)) {
            const lines = fs.readFileSync(full, 'utf8').split('\n');
            lines.forEach((line, idx) => {
              if (hits.length >= 50) return;
              const m = line.match(symbolRegex);
              if (m && m[1].toLowerCase().includes(query)) {
                hits.push(`${path.relative(PROJECT_ROOT, full)}:${idx + 1} -> ${line.trim()}`);
              }
            });
          }
        }
      };
      walk(searchDir);
      part.output = hits.length > 0 ? hits.join('\n') : 'لم يُعثر على رموز مطابقة.';
      part.status = 'completed';
    } else if (toolName === 'write') {
      const rel = String(args.path || '').trim();
      const target = resolveSafeProjectPathEngine(rel);
      const ok = await awaitGate(
        `موافقة مطلوبة للكتابة في ${rel}`,
        'أداة write تطلب موافقتك قبل إنشاء أو تعديل ملفات المشروع.',
        rel,
      );
      if (!ok) return part;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, String(args.content ?? ''), 'utf8');
      part.output = `تم حفظ الملف بنجاح: ${path.relative(PROJECT_ROOT, target)}`;
      part.status = 'completed';
    } else if (toolName === 'edit') {
      const rel = String(args.path || '').trim();
      const target = resolveSafeProjectPathEngine(rel);
      if (!fs.existsSync(target)) throw new Error(`الملف غير موجود: ${rel}`);
      const oldText = String(args.oldText ?? '');
      const newText = String(args.newText ?? '');
      if (!oldText) throw new Error('النص المستهدف oldText مطلوب.');
      const ok = await awaitGate(
        `موافقة مطلوبة لتعديل ${rel}`,
        'أداة edit تطلب موافقتك قبل تعديل جزء من الملف.',
        rel,
      );
      if (!ok) return part;
      const content = fs.readFileSync(target, 'utf8');
      if (!content.includes(oldText)) {
        throw new Error(`النص المطلوب استبداله غير موجود بدقة داخل ${rel}`);
      }
      const next = args.replaceAll ? content.split(oldText).join(newText) : content.replace(oldText, newText);
      fs.writeFileSync(target, next, 'utf8');
      part.output = `تم تعديل الملف ${path.relative(PROJECT_ROOT, target)} بنجاح.`;
      part.status = 'completed';
    } else if (toolName === 'multi_edit') {
      const rel = String(args.path || '').trim();
      const target = resolveSafeProjectPathEngine(rel);
      if (!fs.existsSync(target)) throw new Error(`الملف غير موجود: ${rel}`);
      const edits = Array.isArray(args.edits) ? (args.edits as Array<{ oldText?: string; newText?: string }>) : [];
      if (edits.length === 0) throw new Error('قائمة التعديلات edits فارغة.');
      const ok = await awaitGate(
        `موافقة مطلوبة لتطبيق ${edits.length} تعديلات في ${rel}`,
        'أداة multi_edit تطلب موافقتك قبل تعديل الملف.',
        rel,
      );
      if (!ok) return part;
      let content = fs.readFileSync(target, 'utf8');
      let applied = 0;
      for (const e of edits) {
        const oldT = String(e.oldText ?? '');
        const newT = String(e.newText ?? '');
        if (!oldT || !content.includes(oldT)) {
          throw new Error(`فشل تطبيق أحد التعديلات: النص "${oldT.slice(0, 60)}" غير موجود في ${rel}`);
        }
        content = content.replace(oldT, newT);
        applied += 1;
      }
      fs.writeFileSync(target, content, 'utf8');
      part.output = `تم تطبيق ${applied} تعديل(ات) على ${path.relative(PROJECT_ROOT, target)}.`;
      part.status = 'completed';
    } else if (toolName === 'delete_file') {
      const rel = String(args.path || '').trim();
      const target = resolveSafeProjectPathEngine(rel);
      if (!fs.existsSync(target)) throw new Error(`الملف غير موجود: ${rel}`);
      const ok = await awaitGate(
        `موافقة مطلوبة لحذف الملف ${rel}`,
        'أداة delete_file تطلب موافقتك قبل حذف الملف نهائياً.',
        rel,
      );
      if (!ok) return part;
      fs.unlinkSync(target);
      part.output = `تم حذف الملف: ${rel}`;
      part.status = 'completed';
    } else if (toolName === 'git') {
      const action = String(args.action || 'status').toLowerCase();
      const ref = typeof args.ref === 'string' && args.ref.trim() ? args.ref.trim() : '';
      let gitArgs: string[] = ['status', '--short'];
      if (action === 'diff') gitArgs = ['diff', '--stat', ...(ref ? [ref] : [])];
      else if (action === 'log') gitArgs = ['log', '-n', '12', '--oneline'];
      else if (action === 'branch') gitArgs = ['branch', '-a'];
      else if (action === 'show') gitArgs = ['show', '--stat', ref || 'HEAD'];
      const r = await runSpawnNoShell('git', gitArgs);
      part.output = [r.stdout, r.stderr].filter(Boolean).join('\n') || '(لا توجد تغييرات في git)';
      part.status = 'completed';
    } else if (toolName === 'diagnostics') {
      const tscBin = path.join(PROJECT_ROOT, 'node_modules', '.bin', 'tsc');
      const r = await runSpawnNoShell(fs.existsSync(tscBin) ? tscBin : 'npx', ['tsc', '--noEmit'], 25000);
      part.output =
        r.code === 0
          ? 'فحص TypeScript (tsc --noEmit): سليم 100% — لا توجد أي أخطاء.'
          : [r.stdout, r.stderr].filter(Boolean).join('\n');
      part.status = 'completed';
    } else if (toolName === 'bash') {
      const cmd = String(args.command || '').trim();
      if (!cmd) throw new Error('يرجى تمرير أمر bash للتنفيذ.');
      const ok = await awaitGate(
        'موافقة مطلوبة لتنفيذ أمر طرفية',
        'أداة bash تطلب موافقتك قبل تنفيذ الأمر داخل الحاوية المحلية.',
        cmd,
      );
      if (!ok) return part;
      part.output = await runSafeBashInternal(cmd);
      part.status = 'completed';
    } else if (toolName === 'system_metrics') {
      const totalMemGb = (os.totalmem() / 1024 ** 3).toFixed(2);
      const freeMemGb = (os.freemem() / 1024 ** 3).toFixed(2);
      part.output = JSON.stringify(
        {
          hostname: os.hostname(),
          platform: `${os.platform()} ${os.release()} (${os.arch()})`,
          nodeVersion: process.version,
          cpus: os.cpus().length,
          loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
          memory: { totalGB: Number(totalMemGb), freeGB: Number(freeMemGb) },
          uptimeSeconds: Math.round(os.uptime()),
          workspaceRoot: PROJECT_ROOT,
        },
        null,
        2,
      );
      part.status = 'completed';
    } else if (toolName === 'todowrite') {
      const rawTodos = Array.isArray(args.todos) ? (args.todos as Array<Record<string, unknown>>) : [];
      const normalized = rawTodos.map((t, idx) => ({
        id: String(t.id || `todo-${idx + 1}`),
        content: String(t.content || '').trim() || `مهمة ${idx + 1}`,
        status: (['pending', 'in_progress', 'completed'].includes(String(t.status))
          ? String(t.status)
          : 'pending') as 'pending' | 'in_progress' | 'completed',
        priority: (['high', 'medium', 'low'].includes(String(t.priority))
          ? String(t.priority)
          : 'medium') as 'high' | 'medium' | 'low',
      }));
      ctx.onTodosUpdated?.(normalized);
      part.output = `تم تحديث قائمة المهام (${normalized.length} عنصر).`;
      part.status = 'completed';
    } else if (toolName === 'todoread') {
      part.output = JSON.stringify(ctx.sessionTodos || [], null, 2);
      part.status = 'completed';
    } else if (toolName === 'shared_space') {
      const action = String(args.action || 'read');
      if (action === 'post' && args.content) {
        const updated = ctx.addSharedMessageFn({
          author: String(args.author || 'OpenCode Agent'),
          role: 'assistant',
          model: ctx.selectedModel,
          content: String(args.content),
          tags: Array.isArray(args.tags) ? (args.tags as string[]) : ['agent'],
        });
        part.output = `تم النشر في المساحة المشتركة (${updated.messages.length} رسالة).`;
      } else {
        part.output = JSON.stringify(ctx.readSharedBoardFn(), null, 2);
      }
      part.status = 'completed';
    } else if (toolName === 'web_search') {
      const query = String(args.query || '').trim();
      if (!query) throw new Error('استعلام البحث مطلوب.');
      const limit = Math.max(1, Math.min(12, Number(args.limit || 6)));
      const searchRes = await performLiveWebSearch(query, limit);
      if (searchRes.sources.length > 0) {
        ctx.onWebSources?.(searchRes.sources);
      }
      part.output = searchRes.textSummary;
      part.status = 'completed';
    } else if (toolName === 'web_fetch') {
      const urlStr = String(args.url || '').trim();
      const parsed = validateExternalWebUrl(urlStr);
      const ok = await awaitGate(
        `موافقة مطلوبة لجلب رابط خارجي`,
        `أداة web_fetch ستقرأ محتوى الرابط ${parsed.origin}`,
        parsed.toString(),
      );
      if (!ok) return part;
      const resp = await fetch(parsed.toString(), {
        headers: {
          'User-Agent': 'Midad-OpenCode-WebFetch/1.0',
          Accept: 'text/html, application/json, text/plain',
        },
        signal: AbortSignal.timeout(12000),
      });
      const rawText = await resp.text();
      const clean = rawText
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const maxChars = Math.max(500, Math.min(20000, Number(args.maxChars || 10000)));
      ctx.onWebSources?.([{ title: parsed.hostname, url: parsed.toString() }]);
      part.output = `HTTP ${resp.status} (${parsed.toString()}):\n${clean.slice(0, maxChars)}`;
      part.status = 'completed';
    } else if (
      toolName === 'device_system_info' ||
      toolName === 'device_clipboard' ||
      toolName === 'device_location' ||
      toolName === 'device_notify' ||
      toolName === 'device_pick_files' ||
      toolName === 'device_download_file' ||
      toolName === 'device_capture_snapshot' ||
      toolName === 'device_open_url'
    ) {
      if (toolName !== 'device_system_info') {
        const desc =
          toolName === 'device_open_url'
            ? String(args.url || '')
            : toolName === 'device_download_file'
            ? String(args.filename || '')
            : toolName === 'device_clipboard'
            ? `${args.action || 'read'}`
            : toolName;
        const ok = await awaitGate(
          `طلب وصول إلى جهاز المستخدم (${catalogEntry?.titleAr || toolName})`,
          `النموذج يطلب تشغيل أداة جهاز المستخدم: ${toolName}`,
          desc,
        );
        if (!ok) return part;
      }

      const bridgeRes = await requestClientDeviceTool({
        tool: toolName,
        input: args,
        sessionId: ctx.sessionId,
        onEmitDeviceCall: ctx.onEmitDeviceCall,
        emitEvent: ctx.emitEvent,
        signal: ctx.signal,
      });

      if (!bridgeRes.ok) {
        if (toolName === 'device_system_info') {
          // Graceful container host fallback when invoked outside interactive browser stream
          part.output = JSON.stringify(
            {
              bridgeNote: bridgeRes.error,
              containerHost: {
                platform: os.platform(),
                release: os.release(),
                arch: os.arch(),
                cpus: os.cpus().length,
                totalMemGB: Number((os.totalmem() / 1024 ** 3).toFixed(2)),
              },
            },
            null,
            2,
          );
          part.status = 'completed';
        } else {
          throw new Error(bridgeRes.error || `تعذر تنفيذ أداة الجهاز ${toolName}`);
        }
      } else {
        part.output = JSON.stringify(bridgeRes.data ?? { ok: true }, null, 2).slice(0, 18000);
        part.status = 'completed';
      }
    } else if (toolName === 'app_list_connections') {
      const apps = listConnectedApps();
      part.output =
        apps.length > 0
          ? JSON.stringify(apps, null, 2)
          : 'لا توجد تطبيقات متصلة حالياً. يمكن للمستخدم إضافتها من لوحة «التطبيقات المتصلة والجهاز» في واجهة OpenCode.';
      part.status = 'completed';
    } else if (toolName === 'app_http_call') {
      const appId = String(args.appId || '').trim();
      const targetPath = String(args.path || '');
      const ok = await awaitGate(
        `طلب اتصال بتطبيق خارجي/محلي (${appId})`,
        `أداة app_http_call ستنفذ طلب ${String(args.method || 'GET').toUpperCase()} على التطبيق ${appId}${targetPath}`,
        `${appId} ${String(args.method || 'GET').toUpperCase()} ${targetPath}`.trim(),
      );
      if (!ok) return part;
      const callRes = await executeAppHttpCall({
        appId,
        method: typeof args.method === 'string' ? args.method : 'GET',
        path: targetPath,
        body: args.body,
      });
      part.output = JSON.stringify(callRes, null, 2).slice(0, 18000);
      part.status = callRes.ok ? 'completed' : 'error';
    } else if (toolName === 'app_mcp_call') {
      const appId = String(args.appId || '').trim();
      const rpcMethod = (typeof args.rpcMethod === 'string' ? args.rpcMethod : 'tools/list') as
        | 'tools/list'
        | 'tools/call'
        | 'resources/list'
        | 'prompts/list';
      const ok = await awaitGate(
        `طلب تشغيل خادم MCP متصل (${appId})`,
        `أداة app_mcp_call تطلب استدعاء ${rpcMethod} ${args.toolName ? `(${args.toolName})` : ''}`,
        `${appId} ${rpcMethod} ${String(args.toolName || '')}`.trim(),
      );
      if (!ok) return part;
      const mcpRes = await executeAppMcpCall({
        appId,
        rpcMethod,
        toolName: typeof args.toolName === 'string' ? args.toolName : undefined,
        argumentsObj:
          args.argumentsObj && typeof args.argumentsObj === 'object'
            ? (args.argumentsObj as Record<string, unknown>)
            : undefined,
      });
      part.output = JSON.stringify(mcpRes, null, 2).slice(0, 18000);
      part.status = mcpRes.ok ? 'completed' : 'error';
    } else if (toolName === 'app_launch') {
      const appId = String(args.appId || '').trim();
      const app = getConnectedAppById(appId);
      if (!app) throw new Error(`التطبيق "${appId}" غير موجود في التطبيقات المتصلة.`);
      const launchUrl = app.deepLinkScheme
        ? `${app.deepLinkScheme}${String(args.pathSuffix || '').replace(/^\/+/, '')}`
        : `${app.baseUrl}${String(args.pathSuffix || '')}`;
      const ok = await awaitGate(
        `طلب فتح تطبيق على جهاز المستخدم (${app.name})`,
        `سيتم فتح الرابط ${launchUrl} على جهاز المستخدم.`,
        launchUrl,
      );
      if (!ok) return part;
      const bridgeRes = await requestClientDeviceTool({
        tool: 'device_open_url',
        input: { url: launchUrl, appName: app.name },
        sessionId: ctx.sessionId,
        onEmitDeviceCall: ctx.onEmitDeviceCall,
        emitEvent: ctx.emitEvent,
        signal: ctx.signal,
      });
      if (!bridgeRes.ok) throw new Error(bridgeRes.error || 'تعذر إطلاق التطبيق.');
      part.output = JSON.stringify({ ok: true, launched: launchUrl, app: app.name }, null, 2);
      part.status = 'completed';
    } else {
      throw new Error(`الأداة غير معروفة: ${toolName}`);
    }
  } catch (err) {
    part.status = 'error';
    part.output = err instanceof Error ? err.message : 'خطأ أثناء تنفيذ الأداة.';
  }

  part.finishedAt = new Date().toISOString();
  part.durationMs = Date.now() - startedMs;
  ctx.emitEvent(`tool.${toolName}`, part.output?.slice(0, 140) || toolName, ctx.sessionId, part);
  ctx.onPartUpdate?.({ ...part });
  return part;
}
