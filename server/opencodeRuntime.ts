import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import type { Request, Response } from 'express';
import SevenZip from '7z-wasm';
import { listConnectedApps } from './opencodeAppsStore.ts';
import {
  derivePermissionPattern,
  executeExpandedOpenCodeTool,
  getExpandedToolsCatalog,
  isAlwaysAllowed,
  listAlwaysRules,
  registerDeviceBridgeResult,
  removeAlwaysRule,
  resolveBlockingPermission,
  type AlwaysPermissionRule,
  type DeviceBridgeCallEvent,
  type EnginePermissionRequest,
  type EngineToolPart,
  type PermissionDecision,
} from './opencodeToolsEngine.ts';

export {
  getExpandedToolsCatalog,
  listAlwaysRules,
  registerDeviceBridgeResult,
  removeAlwaysRule,
  type AlwaysPermissionRule,
  type DeviceBridgeCallEvent,
  type PermissionDecision,
};

export const PROJECT_ROOT = path.resolve(process.cwd());
export const SHARED_DIR = path.join(PROJECT_ROOT, '.midad-shared');
export const BOARD_JSON_PATH = path.join(SHARED_DIR, 'board.json');
export const BOARD_MD_PATH = path.join(SHARED_DIR, 'SHARED_BOARD.md');
export const SETTINGS_JSON_PATH = path.join(SHARED_DIR, 'settings.json');
export const UPLOADS_DIR = path.join(SHARED_DIR, 'uploads');

export type OpenCodeMode = 'managed-serve' | 'external-serve' | 'offline';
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

export type OpenCodePermissionRequest = EnginePermissionRequest;
export type OpenCodeToolPart = EngineToolPart;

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

export interface OpenCodeRuntimeSettings {
  selectedModel: string;
  agent: AgentRole;
  serverUrl: string;
  requireToolApproval: boolean;
  enableWebSearch: boolean;
  enableDeepThinking: boolean;
  enableTools: boolean;
}

export interface OpenCodeEventRecord {
  id: string;
  type: string;
  sessionId?: string;
  summary: string;
  timestamp: string;
  payload?: unknown;
}

// Strict Gemini rejection filter (no Gemini models permitted anywhere)
export function isGeminiModel(idOrName?: string | null, provider?: string | null): boolean {
  const combined = `${idOrName ?? ''} ${provider ?? ''}`.toLowerCase();
  return combined.includes('gemini');
}

export function assertNonGeminiModel(modelId?: string | null): string {
  const trimmed = (modelId || '').trim();
  if (!trimmed) {
    return runtimeState.settings.selectedModel;
  }
  if (isGeminiModel(trimmed)) {
    throw new Error('تم رفض المعرّف: نماذج Gemini محظورة نهائياً في هذه المنصة ولا يُسمح بالتحويل إليها.');
  }
  return trimmed;
}

// Validate server/web URLs against SSRF metadata endpoints
export function validateServerUrl(rawUrl: string, allowLoopback = true): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('رابط الخادم غير صالح.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط ببروتوكول http أو https.');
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
    throw new Error('تم حظر عنوان البيانات الوصفية لأسباب أمنية.');
  }

  if (!allowLoopback) {
    if (
      host === '127.0.0.1' ||
      host === 'localhost' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      throw new Error('تم حظر الوصول إلى الشبكة الداخلية من أداة الويب.');
    }
  }

  return parsed;
}

// Path confinement check strictly within PROJECT_ROOT
export function resolveSafeProjectPath(relativePath: string): string {
  const cleaned = (relativePath || '.').trim();
  const resolved = path.resolve(PROJECT_ROOT, cleaned);
  if (resolved !== PROJECT_ROOT && !resolved.startsWith(PROJECT_ROOT + path.sep)) {
    throw new Error('تم رفض المسار: الوصول محصور داخل مجلد المشروع فقط.');
  }
  const base = path.basename(resolved).toLowerCase();
  if (base === '.env' || base.startsWith('.env.local') || base.startsWith('.env.production')) {
    throw new Error('تم رفض الوصول: ملفات الأسرار محمية على الخادم.');
  }
  return resolved;
}

interface RuntimeState {
  mode: OpenCodeMode;
  localServePort: number;
  localServeHost: string;
  localServeAlive: boolean;
  externalCliDetected: boolean;
  cliProcess: ChildProcess | null;
  settings: OpenCodeRuntimeSettings;
  sessions: Map<string, OpenCodeSession>;
  permissions: Map<string, OpenCodePermissionRequest>;
  events: OpenCodeEventRecord[];
  eventSubscribers: Set<Response>;
  cachedModels: OpenCodeModelInfo[];
  modelsFetchedAt: string;
  modelsSource: string;
  excludedGeminiCount: number;
}

function ensureSharedDir() {
  if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function loadInitialSettings(): OpenCodeRuntimeSettings {
  ensureSharedDir();
  const envDefaultModel = process.env.OPENCODE_DEFAULT_MODEL || 'big-pickle';
  const safeDefaultModel = isGeminiModel(envDefaultModel) ? 'big-pickle' : envDefaultModel;
  const defaults: OpenCodeRuntimeSettings = {
    selectedModel: safeDefaultModel,
    agent: 'build',
    serverUrl: process.env.OPENCODE_SERVER_URL || 'http://127.0.0.1:4096',
    requireToolApproval: true,
    enableWebSearch: true,
    enableDeepThinking: true,
    enableTools: true,
  };
  try {
    if (fs.existsSync(SETTINGS_JSON_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_JSON_PATH, 'utf8'));
      const candidateModel = typeof raw.selectedModel === 'string' && !isGeminiModel(raw.selectedModel)
        ? raw.selectedModel
        : defaults.selectedModel;
      return {
        ...defaults,
        ...raw,
        selectedModel: candidateModel,
      };
    }
  } catch {
    // ignore malformed persisted settings
  }
  return defaults;
}

const runtimeState: RuntimeState = {
  mode: 'offline',
  localServePort: Number(process.env.OPENCODE_PORT || 4096),
  localServeHost: process.env.OPENCODE_HOST || '127.0.0.1',
  localServeAlive: false,
  externalCliDetected: false,
  cliProcess: null,
  settings: loadInitialSettings(),
  sessions: new Map<string, OpenCodeSession>(),
  permissions: new Map<string, OpenCodePermissionRequest>(),
  events: [],
  eventSubscribers: new Set<Response>(),
  cachedModels: [],
  modelsFetchedAt: new Date(0).toISOString(),
  modelsSource: 'live-local-4096',
  excludedGeminiCount: 0,
};

function persistSettings() {
  ensureSharedDir();
  fs.writeFileSync(SETTINGS_JSON_PATH, JSON.stringify(runtimeState.settings, null, 2), 'utf8');
}

export function emitRuntimeEvent(type: string, summary: string, sessionId?: string, payload?: unknown) {
  const rec: OpenCodeEventRecord = {
    id: randomUUID(),
    type,
    sessionId,
    summary,
    timestamp: new Date().toISOString(),
    payload,
  };
  runtimeState.events.unshift(rec);
  if (runtimeState.events.length > 200) {
    runtimeState.events.length = 200;
  }

  const ssePayload = `event: ${type}\ndata: ${JSON.stringify(rec)}\n\n`;
  for (const res of runtimeState.eventSubscribers) {
    try {
      res.write(ssePayload);
    } catch {
      runtimeState.eventSubscribers.delete(res);
    }
  }
}

export function subscribeEvents(res: Response) {
  runtimeState.eventSubscribers.add(res);
  res.on('close', () => {
    runtimeState.eventSubscribers.delete(res);
  });
}

// Shared Space Persistence (.midad-shared/board.json & SHARED_BOARD.md)
export function readSharedBoard(): SharedSpaceBoard {
  ensureSharedDir();
  if (!fs.existsSync(BOARD_JSON_PATH)) {
    const initial: SharedSpaceBoard = {
      version: 1,
      updatedAt: new Date().toISOString(),
      markers: [
        {
          id: 'marker-local-runtime',
          title: 'بيئة الحاوية المحلية',
          status: 'active',
          owner: 'System',
          note: 'المنصة تعمل محلياً على المنفذ 3000 وخادم OpenCode على 127.0.0.1:4096 بدون أي نماذج Gemini.',
        },
      ],
      messages: [],
    };
    writeSharedBoard(initial);
    return initial;
  }
  const parsed = JSON.parse(fs.readFileSync(BOARD_JSON_PATH, 'utf8')) as SharedSpaceBoard;
  return parsed;
}

export function writeSharedBoard(board: SharedSpaceBoard) {
  ensureSharedDir();
  board.updatedAt = new Date().toISOString();
  fs.writeFileSync(BOARD_JSON_PATH, JSON.stringify(board, null, 2), 'utf8');

  const mdLines: string[] = [
    '# لوحة المساحة المشتركة — مداد الرحمن & OpenCode',
    '',
    '> متزامنة تلقائياً مع `/.midad-shared/board.json`',
    '',
    '## المؤشرات (Markers)',
    '',
  ];
  for (const marker of board.markers) {
    mdLines.push(`- **[${marker.status}] ${marker.title}** (\`${marker.owner}\`): ${marker.note}`);
  }
  mdLines.push('', '## الرسائل المشتركة', '');
  for (const msg of board.messages) {
    mdLines.push(`- **${msg.author}** (\`${msg.model}\` · \`${msg.createdAt}\`):`);
    mdLines.push(`  ${msg.content.replace(/\n/g, '\n  ')}`);
  }
  mdLines.push('');
  fs.writeFileSync(BOARD_MD_PATH, mdLines.join('\n'), 'utf8');
  emitRuntimeEvent('shared_space.updated', `تم تحديث المساحة المشتركة (${board.messages.length} رسالة)`);
}

export function addSharedMessage(input: {
  author: string;
  role: 'user' | 'assistant' | 'system';
  model: string;
  content: string;
  tags?: string[];
}): SharedSpaceBoard {
  const safeModel = isGeminiModel(input.model) ? runtimeState.settings.selectedModel : input.model;
  const board = readSharedBoard();
  board.messages.push({
    id: randomUUID(),
    author: input.author || 'مستخدم محلي',
    role: input.role || 'user',
    model: safeModel,
    content: input.content,
    tags: Array.isArray(input.tags) ? input.tags : [],
    createdAt: new Date().toISOString(),
  });
  writeSharedBoard(board);
  return board;
}

export function upsertSharedMarker(marker: Partial<SharedSpaceMarker> & { title: string }): SharedSpaceBoard {
  const board = readSharedBoard();
  const idx = marker.id ? board.markers.findIndex((m) => m.id === marker.id) : -1;
  const nextMarker: SharedSpaceMarker = {
    id: marker.id || `marker-${Date.now()}`,
    title: marker.title,
    status: marker.status || 'active',
    owner: marker.owner || 'User',
    note: marker.note || '',
  };
  if (idx >= 0) {
    board.markers[idx] = nextMarker;
  } else {
    board.markers.push(nextMarker);
  }
  writeSharedBoard(board);
  return board;
}

export function deleteSharedMarker(markerId: string): SharedSpaceBoard {
  const board = readSharedBoard();
  board.markers = board.markers.filter((m) => m.id !== markerId);
  writeSharedBoard(board);
  return board;
}

// Check if a TCP port on 127.0.0.1 is already open
function checkTcpPort(host: string, port: number, timeoutMs = 600): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      settled = true;
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.once('error', () => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(false);
      }
    });
    socket.connect(port, host);
  });
}

async function probeOpenCodeServe(baseUrl: string): Promise<boolean> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const resp = await fetch(`${clean}/global/health`, { signal: ctrl.signal }).catch(() => null);
    clearTimeout(timer);
    return Boolean(resp && resp.ok);
  } catch {
    return false;
  }
}

// Local OpenCode server runs strictly via `opencode serve` on 127.0.0.1:4096

let lastServeDiagnostic = '';

function isWritableDir(dirPath?: string): boolean {
  if (!dirPath || dirPath === '/') return false;
  try {
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function isElfExecutable(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    const real = fs.realpathSync(filePath);
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size < 1024 * 1024) return false;
    const fd = fs.openSync(real, 'r');
    try {
      const buf = Buffer.alloc(4);
      fs.readSync(fd, buf, 0, 4, 0);
      return buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

async function extractArchivedOpenCodeInNode(): Promise<string | null> {
  const pkgNames = [
    'opencode-linux-x64-baseline',
    'opencode-linux-x64',
    'opencode-linux-x64-baseline-musl',
    'opencode-linux-x64-musl',
    'opencode-linux-arm64',
    'opencode-linux-arm64-musl',
  ];
  for (const pkg of pkgNames) {
    const binDir = path.join(PROJECT_ROOT, 'node_modules', pkg, 'bin');
    const xzPath = path.join(binDir, 'opencode.bin.xz');
    const gzPath = path.join(binDir, 'opencode.bin.gz');
    const archivePath = fs.existsSync(xzPath) ? xzPath : fs.existsSync(gzPath) ? gzPath : null;
    if (!archivePath) continue;

    const cacheDir = path.join(process.env.TMPDIR || '/tmp', 'midad-opencode-cache');
    const cachedBin = path.join(cacheDir, 'opencode');
    const stampPath = path.join(cacheDir, '.stamp');
    const expectedStamp = String(fs.statSync(archivePath).size);
    if (
      isElfExecutable(cachedBin) &&
      fs.existsSync(stampPath) &&
      fs.readFileSync(stampPath, 'utf8').trim() === expectedStamp
    ) {
      return cachedBin;
    }

    fs.mkdirSync(cacheDir, { recursive: true });
    const tmpBin = path.join(cacheDir, `opencode.tmp.${process.pid}`);
    if (archivePath.endsWith('.xz')) {
      const tmpExtractDir = fs.mkdtempSync(path.join(cacheDir, 'extract-'));
      try {
        const sz = await SevenZip({ print: () => {}, printErr: () => {} });
        sz.FS.mkdir('/src');
        sz.FS.mkdir('/dst');
        sz.FS.mount(sz.NODEFS, { root: binDir }, '/src');
        sz.FS.mount(sz.NODEFS, { root: tmpExtractDir }, '/dst');
        sz.callMain(['e', '-y', '-o/dst', `/src/${path.basename(archivePath)}`]);
        const extractedFiles = fs.readdirSync(tmpExtractDir);
        if (extractedFiles.length === 0) {
          throw new Error(`No output extracted from ${path.basename(archivePath)}`);
        }
        fs.renameSync(path.join(tmpExtractDir, extractedFiles[0]), tmpBin);
      } finally {
        fs.rmSync(tmpExtractDir, { recursive: true, force: true });
      }
    } else {
      await pipeline(fs.createReadStream(archivePath), zlib.createGunzip(), fs.createWriteStream(tmpBin, { mode: 0o755 }));
    }
    fs.chmodSync(tmpBin, 0o755);
    fs.renameSync(tmpBin, cachedBin);
    fs.writeFileSync(stampPath, expectedStamp, 'utf8');
    return cachedBin;
  }
  return null;
}

async function resolveOpenCodeBinary(): Promise<string | null> {
  const candidates = [
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-x64-baseline', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-x64', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-x64-baseline-musl', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-x64-musl', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-arm64', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-linux-arm64-musl', 'bin', 'opencode'),
    path.join(PROJECT_ROOT, 'node_modules', 'opencode-ai', 'bin', 'opencode.exe'),
    path.join(PROJECT_ROOT, 'node_modules', '.bin', 'opencode'),
  ];

  // 1. Prefer real ELF binaries directly (never triggers python3/shell wrappers)
  for (const candidate of candidates) {
    if (isElfExecutable(candidate)) {
      return candidate;
    }
  }

  // 2. If cached node_modules contains opencode.bin.xz / opencode.bin.gz, extract directly in Node.js (no python3/xz CLI needed)
  try {
    const extracted = await extractArchivedOpenCodeInNode();
    if (extracted) {
      return extracted;
    }
  } catch (err) {
    lastServeDiagnostic = err instanceof Error ? err.message : String(err);
  }

  // 3. Fall back to existing path or global PATH
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return new Promise((resolve) => {
    const p = spawn('which', ['opencode'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => {
      out += d.toString();
    });
    p.on('exit', (code) => {
      const found = out.trim();
      resolve(code === 0 && found ? found : null);
    });
    p.on('error', () => resolve(null));
  });
}

const remoteSessionMap = new Map<string, string>();

export function prepareOpenCodeRuntime(): void {
  ensureSharedDir();
  readSharedBoard();
}

let activeInitPromise: Promise<void> | null = null;

export async function initOpenCodeRuntime(appPort?: number): Promise<void> {
  if (typeof appPort === 'number' && appPort > 0) {
    lastKnownAppPort = appPort;
  }
  if (activeInitPromise) {
    return activeInitPromise;
  }

  activeInitPromise = (async () => {
    prepareOpenCodeRuntime();

    const cleanupCli = () => {
      if (runtimeState.cliProcess && !runtimeState.cliProcess.killed) {
        runtimeState.cliProcess.kill('SIGTERM');
      }
    };
    process.once('SIGTERM', cleanupCli);
    process.once('SIGINT', cleanupCli);

    const portOpen = await checkTcpPort(runtimeState.localServeHost, runtimeState.localServePort);
    if (portOpen) {
      const isCli = await probeOpenCodeServe(`http://${runtimeState.localServeHost}:${runtimeState.localServePort}`);
      runtimeState.localServeAlive = isCli;
      runtimeState.externalCliDetected = isCli;
      runtimeState.mode = isCli ? 'external-serve' : 'offline';
      if (isCli) {
        emitRuntimeEvent(
          'opencode.connected',
          `تم الاتصال بخادم OpenCode المحلي على http://${runtimeState.localServeHost}:${runtimeState.localServePort}`,
        );
      }
    } else if (process.env.OPENCODE_AUTO_START !== 'false') {
      const opencodeBin = await resolveOpenCodeBinary();
      if (opencodeBin) {
        try {
          const childEnv: Record<string, string | undefined> = { ...process.env };
          delete childEnv.GEMINI_API_KEY;
          delete childEnv.GOOGLE_GENERATIVE_AI_API_KEY;
          delete childEnv.GOOGLE_API_KEY;
          delete childEnv.PORT;
          delete childEnv.HOST;
          delete childEnv.NODE_OPTIONS;

          if (!isWritableDir(childEnv.HOME)) {
            const xdgBase = '/tmp/midad-opencode-home';
            fs.mkdirSync(xdgBase, { recursive: true });
            childEnv.HOME = xdgBase;
          }
          const xdgRoot = childEnv.HOME as string;
          if (!isWritableDir(childEnv.XDG_DATA_HOME)) {
            childEnv.XDG_DATA_HOME = path.join(xdgRoot, '.local', 'share');
            fs.mkdirSync(childEnv.XDG_DATA_HOME, { recursive: true });
          }
          if (!isWritableDir(childEnv.XDG_CONFIG_HOME)) {
            childEnv.XDG_CONFIG_HOME = path.join(xdgRoot, '.config');
            fs.mkdirSync(childEnv.XDG_CONFIG_HOME, { recursive: true });
          }
          if (!isWritableDir(childEnv.XDG_CACHE_HOME)) {
            childEnv.XDG_CACHE_HOME = path.join(xdgRoot, '.cache');
            fs.mkdirSync(childEnv.XDG_CACHE_HOME, { recursive: true });
          }
          if (!isWritableDir(childEnv.XDG_STATE_HOME)) {
            childEnv.XDG_STATE_HOME = path.join(xdgRoot, '.local', 'state');
            fs.mkdirSync(childEnv.XDG_STATE_HOME, { recursive: true });
          }

          lastServeDiagnostic = '';
          const logPath = '/tmp/opencode-serve-4096.log';
          const logOut = fs.openSync(logPath, 'a');
          const proc = spawn(
            opencodeBin,
            ['serve', '--hostname', runtimeState.localServeHost, '--port', String(runtimeState.localServePort)],
            {
              cwd: PROJECT_ROOT,
              env: childEnv,
              stdio: ['ignore', 'pipe', 'pipe'],
            },
          );
          const appendProcLog = (chunk: Buffer) => {
            const text = chunk.toString('utf8');
            try {
              fs.writeSync(logOut, text);
            } catch {
              // ignore log write failure
            }
            const trimmed = text.trim();
            if (trimmed) {
              lastServeDiagnostic = trimmed.slice(-400);
            }
          };
          proc.stdout?.on('data', appendProcLog);
          proc.stderr?.on('data', appendProcLog);

          runtimeState.cliProcess = proc;
          runtimeState.mode = 'managed-serve';
          runtimeState.externalCliDetected = true;

          let procExited = false;
          proc.on('exit', (code, signal) => {
            procExited = true;
            try {
              fs.closeSync(logOut);
            } catch {
              // ignore
            }
            if (!lastServeDiagnostic && (code !== 0 || signal)) {
              lastServeDiagnostic = `opencode exited (code=${code ?? 'null'}, signal=${signal ?? 'none'})`;
            }
            runtimeState.cliProcess = null;
            runtimeState.localServeAlive = false;
            runtimeState.mode = 'offline';
          });

          // Wait up to 25s for opencode serve bind on 127.0.0.1:4096
          const localUrl = `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`;
          let ready = false;
          for (let i = 0; i < 100; i++) {
            if (procExited) break;
            ready = await probeOpenCodeServe(localUrl);
            if (ready || procExited) break;
            await new Promise((r) => setTimeout(r, 250));
          }

          if (ready && !procExited) {
            runtimeState.localServeAlive = true;
            emitRuntimeEvent(
              'opencode.managed_cli_started',
              `تم تشغيل خادم OpenCode المحلي على ${localUrl}`,
            );
          } else {
            runtimeState.mode = 'offline';
            runtimeState.localServeAlive = false;
          }
        } catch (err) {
          lastServeDiagnostic = err instanceof Error ? err.message : String(err);
          runtimeState.mode = 'offline';
          runtimeState.localServeAlive = false;
        }
      } else {
        lastServeDiagnostic = 'opencode binary not found in node_modules or PATH';
        runtimeState.mode = 'offline';
        runtimeState.localServeAlive = false;
      }
    }

    if (runtimeState.localServeAlive) {
      await getOpenCodeModels(true).catch(() => undefined);
    }
  })();

  return activeInitPromise;
}

function isLocalServeTarget(targetOrigin: string): boolean {
  try {
    const u = new URL(targetOrigin);
    const localPort = String(runtimeState.localServePort);
    const urlPort = u.port || (u.protocol === 'https:' ? '443' : '80');
    return (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && urlPort === localPort;
  } catch {
    return false;
  }
}

export async function ensureLocalOpenCodeServeReady(targetOrigin?: string): Promise<boolean> {
  const localUrl = `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`;
  const checkUrl = (targetOrigin || runtimeState.settings.serverUrl || localUrl).replace(/\/+$/, '');
  if (await probeOpenCodeServe(checkUrl)) {
    runtimeState.localServeAlive = true;
    runtimeState.externalCliDetected = true;
    if (runtimeState.mode === 'offline') {
      runtimeState.mode = runtimeState.cliProcess ? 'managed-serve' : 'external-serve';
    }
    return true;
  }

  if (activeInitPromise) {
    await activeInitPromise.catch(() => undefined);
    if (await probeOpenCodeServe(checkUrl)) {
      runtimeState.localServeAlive = true;
      return true;
    }
  }

  if (isLocalServeTarget(checkUrl) && process.env.OPENCODE_AUTO_START !== 'false') {
    activeInitPromise = null;
    await initOpenCodeRuntime(lastKnownAppPort).catch(() => undefined);
    if (runtimeState.localServeAlive) {
      void ensureMidadMcpRegistered(lastKnownAppPort);
      return true;
    }
  }

  return false;
}

export async function connectLocalOpenCodeServer(serverUrlInput?: string) {
  const targetUrl = (serverUrlInput || `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`).trim();
  const parsed = validateServerUrl(targetUrl, true);
  const cleanUrl = parsed.origin;

  let healthy = await probeOpenCodeServe(cleanUrl);
  if (!healthy && isLocalServeTarget(cleanUrl)) {
    healthy = await ensureLocalOpenCodeServeReady(cleanUrl);
  }
  runtimeState.settings.serverUrl = cleanUrl;
  persistSettings();

  if (healthy) {
    runtimeState.localServeAlive = true;
    runtimeState.externalCliDetected = true;
    runtimeState.mode = runtimeState.cliProcess ? 'managed-serve' : 'external-serve';
    emitRuntimeEvent('opencode.reconnected', `تم الربط بنجاح مع خادم OpenCode على ${cleanUrl}`);
    void ensureMidadMcpRegistered(lastKnownAppPort);
    const models = await getOpenCodeModels(true);
    return {
      ok: true,
      connected: true,
      serverUrl: cleanUrl,
      mode: runtimeState.mode,
      modelsCount: models.models.length,
    };
  }

  runtimeState.localServeAlive = false;
  runtimeState.mode = 'offline';
  return {
    ok: false,
    connected: false,
    serverUrl: cleanUrl,
    mode: runtimeState.mode,
    error: `تعذر الوصول إلى خادم OpenCode على ${cleanUrl}. تأكد من تشغيل opencode serve --hostname ${runtimeState.localServeHost} --port ${runtimeState.localServePort}.${lastServeDiagnostic ? ` (${lastServeDiagnostic})` : ''}`,
  };
}

// Live OpenCode Models Fetcher strictly from local 127.0.0.1:4096 (filters out ALL Gemini models)
export async function getOpenCodeModels(forceRefresh = false): Promise<{
  models: OpenCodeModelInfo[];
  source: string;
  fetchedAt: string;
  excludedGeminiCount: number;
  selectedModel: string;
}> {
  const ageMs = Date.now() - new Date(runtimeState.modelsFetchedAt).getTime();
  if (!forceRefresh && runtimeState.cachedModels.length > 0 && ageMs < 60_000) {
    return {
      models: runtimeState.cachedModels,
      source: runtimeState.modelsSource,
      fetchedAt: runtimeState.modelsFetchedAt,
      excludedGeminiCount: runtimeState.excludedGeminiCount,
      selectedModel: runtimeState.settings.selectedModel,
    };
  }

  const collected = new Map<string, OpenCodeModelInfo>();
  let excludedGemini = 0;
  let activeSource = 'offline-4096';

  const registerModel = (raw: Partial<OpenCodeModelInfo> & { id: string }) => {
    const id = String(raw.id || '').trim();
    if (!id) return;
    if (isGeminiModel(id, raw.provider) || isGeminiModel(raw.name, raw.provider)) {
      excludedGemini += 1;
      return;
    }
    if (!collected.has(id)) {
      collected.set(id, {
        id,
        name: raw.name || id,
        provider: raw.provider || 'opencode',
        contextLength: raw.contextLength,
        free: raw.free,
        reasoning: raw.reasoning,
        source: raw.source || activeSource,
      });
    }
  };

  // Wait briefly for initial background boot if still starting
  if (!runtimeState.localServeAlive && activeInitPromise) {
    await Promise.race([activeInitPromise.catch(() => undefined), new Promise((r) => setTimeout(r, 8000))]);
  }

  // Fetch live models directly from local OpenCode server (127.0.0.1:4096/provider)
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    const serveUrl = (
      runtimeState.settings.serverUrl || `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`
    ).replace(/\/+$/, '');
    const resp = await fetch(`${serveUrl}/provider`, {
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (resp.ok) {
      const data = (await resp.json()) as {
        all?: Array<{
          id?: string;
          models?: Record<
            string,
            {
              id?: string;
              name?: string;
              limit?: { context?: number };
              reasoning?: boolean;
              cost?: { input?: number; output?: number };
            }
          >;
        }>;
      };
      if (Array.isArray(data.all)) {
        activeSource = 'live-local-4096';
        runtimeState.localServeAlive = true;
        const priorityProviders = ['opencode', 'freemodel'];
        const orderedProviders = [
          ...data.all.filter((p) => p.id && priorityProviders.includes(p.id)),
          ...data.all.filter((p) => !p.id || !priorityProviders.includes(p.id)),
        ];
        for (const prov of orderedProviders) {
          const provId = prov.id || 'opencode';
          const modelsObj = prov.models || {};
          for (const [key, val] of Object.entries(modelsObj)) {
            const isFree =
              provId === 'opencode' ||
              provId === 'freemodel' ||
              (val.cost?.input ?? 1) === 0 ||
              key.endsWith('-free');
            registerModel({
              id: val.id || key,
              name: val.name || key,
              provider: provId,
              contextLength: val.limit?.context,
              free: isFree,
              reasoning: val.reasoning,
              source: 'live-local-4096',
            });
          }
        }
      }
    }
  } catch {
    // 127.0.0.1:4096 unreachable
  }

  const modelsList = Array.from(collected.values())
    .filter((m) => !isGeminiModel(m.id, m.provider))
    .sort((a, b) => {
      const aScore = (a.provider === 'opencode' ? 4 : 0) + (a.free ? 2 : 0);
      const bScore = (b.provider === 'opencode' ? 4 : 0) + (b.free ? 2 : 0);
      return bScore - aScore;
    });

  if (modelsList.length > 0 || runtimeState.cachedModels.length === 0) {
    runtimeState.cachedModels = modelsList;
  }
  runtimeState.modelsFetchedAt = new Date().toISOString();
  runtimeState.modelsSource = activeSource;
  runtimeState.excludedGeminiCount = excludedGemini;

  if (isGeminiModel(runtimeState.settings.selectedModel)) {
    runtimeState.settings.selectedModel = runtimeState.cachedModels[0]?.id || 'big-pickle';
    persistSettings();
  }

  emitRuntimeEvent('models.refreshed', `تم تحديث قائمة النماذج من 127.0.0.1:4096 (${runtimeState.cachedModels.length} نموذجاً خالياً من Gemini)`);

  return {
    models: runtimeState.cachedModels,
    source: activeSource,
    fetchedAt: runtimeState.modelsFetchedAt,
    excludedGeminiCount: excludedGemini,
    selectedModel: runtimeState.settings.selectedModel,
  };
}

export function getStatusSnapshot() {
  return {
    healthy: true,
    port: Number(process.env.PORT || 3000),
    mode: runtimeState.mode,
    localServerUrl: `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`,
    configuredServerUrl: runtimeState.settings.serverUrl,
    localServeAlive: runtimeState.localServeAlive,
    externalCliDetected: runtimeState.externalCliDetected,
    geminiDisabled: true,
    settings: runtimeState.settings,
    modelsCount: runtimeState.cachedModels.length,
    modelsSource: runtimeState.modelsSource,
    sessionsCount: runtimeState.sessions.size,
    pendingPermissionsCount: Array.from(runtimeState.permissions.values()).filter((p) => p.status === 'pending').length,
  };
}

export function updateRuntimeSettings(patch: Partial<OpenCodeRuntimeSettings>): OpenCodeRuntimeSettings {
  if (patch.selectedModel !== undefined) {
    runtimeState.settings.selectedModel = assertNonGeminiModel(patch.selectedModel);
  }
  if (patch.agent !== undefined) {
    runtimeState.settings.agent = patch.agent;
  }
  if (patch.serverUrl !== undefined) {
    const parsed = validateServerUrl(patch.serverUrl, true);
    runtimeState.settings.serverUrl = parsed.origin;
  }
  if (typeof patch.requireToolApproval === 'boolean') {
    runtimeState.settings.requireToolApproval = patch.requireToolApproval;
  }
  if (typeof patch.enableWebSearch === 'boolean') {
    runtimeState.settings.enableWebSearch = patch.enableWebSearch;
  }
  if (typeof patch.enableDeepThinking === 'boolean') {
    runtimeState.settings.enableDeepThinking = patch.enableDeepThinking;
  }
  if (typeof patch.enableTools === 'boolean') {
    runtimeState.settings.enableTools = patch.enableTools;
  }
  persistSettings();
  emitRuntimeEvent('settings.updated', `تم تحديث النموذج النشط إلى ${runtimeState.settings.selectedModel}`);
  return runtimeState.settings;
}

export function createOrGetSession(sessionId?: string, agent?: AgentRole, model?: string): OpenCodeSession {
  const safeModel = model ? assertNonGeminiModel(model) : runtimeState.settings.selectedModel;
  if (sessionId && runtimeState.sessions.has(sessionId)) {
    const existing = runtimeState.sessions.get(sessionId)!;
    existing.model = safeModel;
    if (agent) existing.agent = agent;
    return existing;
  }
  const id = sessionId || `ses_${randomUUID().slice(0, 8)}`;
  const session: OpenCodeSession = {
    id,
    title: 'جلسة OpenCode محلية',
    agent: agent || runtimeState.settings.agent,
    model: safeModel,
    status: 'idle',
    messages: [],
    todos: [
      {
        id: 'todo-1',
        content: 'تشغيل المنصة محلياً على المنفذ 3000 وربط 127.0.0.1:4096',
        status: 'completed',
        priority: 'high',
      },
      {
        id: 'todo-2',
        content: 'تنفيذ الطلبات حصرياً عبر النموذج المختار بدون Gemini',
        status: 'in_progress',
        priority: 'high',
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  runtimeState.sessions.set(id, session);
  emitRuntimeEvent('session.created', `تم إنشاء جلسة جديدة (${id})`, id);
  return session;
}

export function listSessions(): OpenCodeSession[] {
  return Array.from(runtimeState.sessions.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

export function getSessionById(id: string): OpenCodeSession | undefined {
  return runtimeState.sessions.get(id);
}

export function listPermissions(): OpenCodePermissionRequest[] {
  return Array.from(runtimeState.permissions.values());
}

async function forwardPermissionReplyToServe(
  serveBase: string,
  remoteSesId: string,
  permId: string,
  replyVal: 'once' | 'always' | 'reject',
): Promise<void> {
  // Prefer OpenCode v1.19+ v2 permission reply endpoint, fallback to legacy endpoints
  const v2 = await fetch(
    `${serveBase}/api/session/${encodeURIComponent(remoteSesId)}/permission/${encodeURIComponent(permId)}/reply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: replyVal }),
    },
  ).catch(() => null);
  if (v2 && v2.ok) return;

  const v1Global = await fetch(`${serveBase}/permission/${encodeURIComponent(permId)}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response: replyVal }),
  }).catch(() => null);
  if (v1Global && v1Global.ok) return;

  await fetch(`${serveBase}/session/${encodeURIComponent(remoteSesId)}/permissions/${encodeURIComponent(permId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ response: replyVal }),
  }).catch(() => undefined);
}

export async function resolvePermission(
  id: string,
  decision: PermissionDecision,
): Promise<{ permission: OpenCodePermissionRequest | null; autoApprovedIds: string[]; addedRule?: AlwaysPermissionRule }> {
  const result = resolveBlockingPermission(id, decision, runtimeState.permissions, emitRuntimeEvent);
  const perm = result.permission;
  if (!perm) return result;

  // If permission came from external/managed `opencode serve` on 4096, forward primary + auto-approved decisions
  if (runtimeState.mode === 'external-serve' || runtimeState.mode === 'managed-serve') {
    const serveBase = validateServerUrl(
      runtimeState.settings.serverUrl || `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`,
      true,
    ).origin;
    const responseVal: 'once' | 'always' | 'reject' =
      decision === 'always' ? 'always' : decision === 'denied' ? 'reject' : 'once';

    if (perm.source === 'external-4096') {
      const remoteSesId = remoteSessionMap.get(perm.sessionId) || perm.sessionId;
      await forwardPermissionReplyToServe(serveBase, remoteSesId, id, responseVal);
    }

    for (const autoId of result.autoApprovedIds) {
      const otherPerm = runtimeState.permissions.get(autoId);
      if (otherPerm?.source === 'external-4096') {
        const otherRemoteSesId = remoteSessionMap.get(otherPerm.sessionId) || otherPerm.sessionId;
        await forwardPermissionReplyToServe(serveBase, otherRemoteSesId, autoId, 'always');
      }
    }
  }

  return result;
}

export function listEvents(): OpenCodeEventRecord[] {
  return runtimeState.events;
}

// Execute expanded built-in tools (workspace, git, diagnostics, web, device bridge, connected apps, islamic)
export async function executeWorkspaceTool(
  tool: string,
  args: Record<string, unknown>,
  options: {
    sessionId?: string;
    bypassApproval?: boolean;
    onPartUpdate?: (part: OpenCodeToolPart) => void;
    onEmitPermission?: (perm: OpenCodePermissionRequest) => void;
    onEmitDeviceCall?: (call: DeviceBridgeCallEvent) => void;
    signal?: AbortSignal;
    step?: number;
  } = {},
): Promise<OpenCodeToolPart> {
  const session = options.sessionId ? createOrGetSession(options.sessionId) : createOrGetSession();
  return executeExpandedOpenCodeTool(tool, args, {
    sessionId: session.id,
    selectedModel: session.model || runtimeState.settings.selectedModel,
    requireToolApproval: runtimeState.settings.requireToolApproval,
    permissionsMap: runtimeState.permissions,
    sessionTodos: session.todos,
    onTodosUpdated: (nextTodos) => {
      session.todos = nextTodos;
      session.updatedAt = new Date().toISOString();
    },
    readSharedBoardFn: readSharedBoard,
    addSharedMessageFn: addSharedMessage,
    emitEvent: emitRuntimeEvent,
    onPartUpdate: options.onPartUpdate,
    onEmitPermission: options.onEmitPermission,
    onEmitDeviceCall: options.onEmitDeviceCall,
    signal: options.signal,
    step: options.step,
    bypassApproval: options.bypassApproval,
  });
}

// Run bash command inside PROJECT_ROOT with server secrets stripped from child env
export function runSafeLocalBash(command: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanEnv = { ...process.env };
    delete cleanEnv.GEMINI_API_KEY;

    const child = spawn('bash', ['-lc', command], {
      cwd: PROJECT_ROOT,
      env: cleanEnv,
    });

    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('انتهت مهلة تنفيذ الأمر (20 ثانية).'));
    }, 20000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (stdout.length > 32000) stdout = stdout.slice(0, 32000) + '\n... [truncated]';
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 16000) stderr = stderr.slice(0, 16000) + '\n... [truncated]';
    });
    child.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timeout);
      const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
      resolve(combined || `(exit code ${code ?? 0})`);
    });
  });
}

function sendSse(res: Response, eventName: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
}

function upsertAssistantPart(assistantMsg: ChatMessage, part: OpenCodeToolPart) {
  const existing = assistantMsg.parts || [];
  const idx = existing.findIndex((p) => p.id === part.id);
  if (idx >= 0) {
    existing[idx] = part;
    assistantMsg.parts = [...existing];
  } else {
    assistantMsg.parts = [...existing, part];
  }
}

// Streaming splitter for <think>...</think> / <thought>...</thought> blocks inside delta.content
class ThinkTagStreamSplitter {
  private buffer = '';
  private insideThink = false;

  push(chunk: string): { thinking: string; text: string } {
    this.buffer += chunk;
    let thinking = '';
    let text = '';

    while (this.buffer.length > 0) {
      if (this.insideThink) {
        const closeThink = this.buffer.search(/<\/think>|<\/thought>/i);
        if (closeThink >= 0) {
          const match = this.buffer.match(/<\/think>|<\/thought>/i)!;
          thinking += this.buffer.slice(0, closeThink);
          this.buffer = this.buffer.slice(closeThink + match[0].length);
          this.insideThink = false;
        } else {
          // Hold back potential partial closing tag
          const partialIdx = this.buffer.lastIndexOf('<');
          if (partialIdx >= 0 && this.buffer.length - partialIdx < 12) {
            thinking += this.buffer.slice(0, partialIdx);
            this.buffer = this.buffer.slice(partialIdx);
          } else {
            thinking += this.buffer;
            this.buffer = '';
          }
          break;
        }
      } else {
        const openMatch = this.buffer.match(/<think>|<thought>/i);
        if (openMatch && typeof openMatch.index === 'number') {
          text += this.buffer.slice(0, openMatch.index);
          this.buffer = this.buffer.slice(openMatch.index + openMatch[0].length);
          this.insideThink = true;
        } else {
          const partialIdx = this.buffer.lastIndexOf('<');
          if (partialIdx >= 0 && this.buffer.length - partialIdx < 10) {
            text += this.buffer.slice(0, partialIdx);
            this.buffer = this.buffer.slice(partialIdx);
          } else {
            text += this.buffer;
            this.buffer = '';
          }
          break;
        }
      }
    }

    return { thinking, text };
  }

  flush(): { thinking: string; text: string } {
    const out = this.insideThink ? { thinking: this.buffer, text: '' } : { thinking: '', text: this.buffer };
    this.buffer = '';
    return out;
  }
}

// Handle direct local slash commands inside chat/console
async function tryHandleLocalWorkspaceCommand(
  userText: string,
  session: OpenCodeSession,
  res: Response,
  assistantMsg: ChatMessage,
  signal?: AbortSignal,
): Promise<boolean> {
  const trimmed = userText.trim();
  const cmdMatch = trimmed.match(/^\/(read|grep|ls|bash|shared|status|git|diag|apps|tools)\b\s*(.*)$/is);
  if (!cmdMatch) return false;

  const cmd = cmdMatch[1].toLowerCase();
  const arg = cmdMatch[2].trim();

  if (cmd === 'status') {
    const snap = getStatusSnapshot();
    const reply = [
      '### حالة الحاوية المحلية والخادم',
      `- **المنصة**: تعمل محلياً على المنفذ \`${snap.port}\``,
      `- **خادم OpenCode**: \`${snap.localServerUrl}\` (${snap.localServeAlive ? 'نشط' : 'متوقف'}) · الوضع: \`${snap.mode}\``,
      `- **النموذج المختار**: \`${session.model}\``,
      `- **الأدوات المتاحة**: ${getExpandedToolsCatalog().length} أداة مدمجة (Workspace + Web + Device Bridge + Apps + القرآن والسنة)`,
      `- **حظر نماذج Gemini**: مفعّل بصرامة`,
      `- **عدد النماذج المتاحة**: ${snap.modelsCount}`,
    ].join('\n');
    assistantMsg.content = reply;
    sendSse(res, 'text', { type: 'text', text: reply });
    return true;
  }

  if (cmd === 'tools') {
    const cat = getExpandedToolsCatalog();
    const reply = [
      `### قائمة الأدوات المدمجة (${cat.length} أداة)`,
      ...cat.map((t) => `- \`${t.name}\` (${t.category}) — ${t.titleAr}${t.requiresPermission ? ' 🔒' : ''}`),
    ].join('\n');
    assistantMsg.content = reply;
    sendSse(res, 'text', { type: 'text', text: reply });
    return true;
  }

  const toolMap: Record<string, string> = {
    read: 'read',
    ls: 'list_dir',
    grep: 'grep',
    bash: 'bash',
    shared: 'shared_space',
    git: 'git',
    diag: 'diagnostics',
    apps: 'app_list_connections',
  };

  const tool = toolMap[cmd];
  const input: Record<string, unknown> =
    cmd === 'read' || cmd === 'ls'
      ? { path: arg || '.' }
      : cmd === 'grep'
      ? { pattern: arg || 'opencode', path: '.' }
      : cmd === 'bash'
      ? { command: arg }
      : cmd === 'git'
      ? { action: arg || 'status' }
      : cmd === 'shared'
      ? { action: arg ? 'post' : 'read', content: arg }
      : {};

  const part = await executeWorkspaceTool(tool, input, {
    sessionId: session.id,
    signal,
    onPartUpdate: (updatedPart) => {
      upsertAssistantPart(assistantMsg, updatedPart);
      sendSse(res, 'event', { type: 'event', part: updatedPart, todos: session.todos });
    },
    onEmitPermission: (perm) => {
      sendSse(res, 'permission', { type: 'permission', permission: perm });
    },
    onEmitDeviceCall: (call) => {
      sendSse(res, 'device_call', { type: 'device_call', call });
    },
  });

  upsertAssistantPart(assistantMsg, part);
  sendSse(res, 'event', { type: 'event', part, todos: session.todos });

  const reply =
    part.status === 'error'
      ? `**تعذر التنفيذ:** ${part.output}`
      : `\`\`\`\n${part.output || ''}\n\`\`\``;
  assistantMsg.content = reply;
  sendSse(res, 'text', { type: 'text', text: reply });
  return true;
}

// --- Active Stream Bindings & Midad MCP Server Bridge for `opencode serve` ---
interface ActiveStreamBinding {
  id: string;
  session: OpenCodeSession;
  res: Response;
  assistantMsg: ChatMessage;
  signal: AbortSignal;
  createdAt: number;
  isRealExternalServe: boolean;
}

const activeStreamBindings = new Map<string, ActiveStreamBinding>();

function getMostRecentActiveStream(): ActiveStreamBinding | undefined {
  let latest: ActiveStreamBinding | undefined;
  for (const b of activeStreamBindings.values()) {
    if (!b.res.writableEnded && !b.signal.aborted) {
      if (!latest || b.createdAt > latest.createdAt) latest = b;
    }
  }
  return latest;
}

const CLI_NATIVE_TOOL_NAMES = new Set([
  'read',
  'write',
  'edit',
  'bash',
  'glob',
  'grep',
  'list_dir',
  'todoread',
]);

function getMcpExposedToolsCatalog() {
  return getExpandedToolsCatalog().filter((t) => !CLI_NATIVE_TOOL_NAMES.has(t.name));
}

let lastKnownAppPort = Number(process.env.PORT || 3000);

export async function ensureMidadMcpRegistered(appPort: number): Promise<{ registered: boolean; error?: string }> {
  lastKnownAppPort = appPort;
  const isRealServe = runtimeState.mode === 'external-serve' || runtimeState.mode === 'managed-serve';
  if (!isRealServe) {
    return { registered: false };
  }

  try {
    const serveBase = validateServerUrl(
      runtimeState.settings.serverUrl || `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`,
      true,
    ).origin;
    const mcpUrl = `http://127.0.0.1:${appPort}/api/opencode/mcp`;
    const resp = await fetch(`${serveBase}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'midad_tools',
        config: {
          type: 'remote',
          url: mcpUrl,
          enabled: true,
          oauth: false,
          timeout: 120000,
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return { registered: false, error: `HTTP ${resp.status}: ${txt}` };
    }
    emitRuntimeEvent(
      'opencode.mcp_registered',
      `تم ربط ${getMcpExposedToolsCatalog().length} أداة إضافية (الجهاز + التطبيقات + القرآن والسنة) بخادم OpenCode عبر MCP`,
    );
    return { registered: true };
  } catch (err) {
    return { registered: false, error: err instanceof Error ? err.message : 'Failed to register MCP' };
  }
}

export async function handleMidadMcpRequest(req: Request, res: Response): Promise<void> {
  if (req.method === 'DELETE') {
    res.status(204).end();
    return;
  }
  if (req.method === 'GET') {
    res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed; use POST for JSON-RPC.' } });
    return;
  }

  const body = (req.body || {}) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, any>;
  };
  const rpcId = body.id ?? null;
  const method = String(body.method || '');

  if (method === 'initialize') {
    res.json({
      jsonrpc: '2.0',
      id: rpcId,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: 'midad_tools',
          version: '1.0.0',
        },
      },
    });
    return;
  }

  if (method === 'notifications/initialized' || method.startsWith('notifications/')) {
    res.status(202).end();
    return;
  }

  if (method === 'ping') {
    res.json({ jsonrpc: '2.0', id: rpcId, result: {} });
    return;
  }

  if (method === 'tools/list') {
    const tools = getMcpExposedToolsCatalog().map((t) => ({
      name: t.name,
      description: `${t.titleAr} — ${t.description}`,
      inputSchema: t.parameters,
    }));
    res.json({ jsonrpc: '2.0', id: rpcId, result: { tools } });
    return;
  }

  if (method === 'tools/call') {
    const toolName = String(body.params?.name || '').trim();
    const args =
      body.params?.arguments && typeof body.params.arguments === 'object'
        ? (body.params.arguments as Record<string, unknown>)
        : {};

    const active = getMostRecentActiveStream();
    const fallbackSession = active?.session || createOrGetSession();

    try {
      const part = await executeExpandedOpenCodeTool(toolName, args, {
        sessionId: fallbackSession.id,
        selectedModel: fallbackSession.model || runtimeState.settings.selectedModel,
        requireToolApproval: runtimeState.settings.requireToolApproval,
        permissionsMap: runtimeState.permissions,
        sessionTodos: fallbackSession.todos,
        onTodosUpdated: (nextTodos) => {
          fallbackSession.todos = nextTodos;
          fallbackSession.updatedAt = new Date().toISOString();
        },
        readSharedBoardFn: readSharedBoard,
        addSharedMessageFn: addSharedMessage,
        emitEvent: emitRuntimeEvent,
        onPartUpdate: (updatedPart) => {
          if (active && !active.res.writableEnded && !active.isRealExternalServe) {
            upsertAssistantPart(active.assistantMsg, updatedPart);
            sendSse(active.res, 'event', { type: 'event', part: updatedPart, todos: fallbackSession.todos });
          }
        },
        onEmitPermission: (perm) => {
          if (active && !active.res.writableEnded) {
            sendSse(active.res, 'permission', { type: 'permission', permission: perm });
          }
        },
        onEmitDeviceCall: (devCall) => {
          if (active && !active.res.writableEnded) {
            sendSse(active.res, 'device_call', { type: 'device_call', call: devCall });
          }
        },
        onWebSources: (srcs) => {
          if (active && !active.res.writableEnded) {
            const existingUrls = new Set((active.assistantMsg.sources || []).map((s) => s.url));
            const added = srcs.filter((s) => !existingUrls.has(s.url));
            if (added.length > 0) {
              active.assistantMsg.sources = [...(active.assistantMsg.sources || []), ...added];
              sendSse(active.res, 'sources', { type: 'sources', sources: active.assistantMsg.sources });
            }
          }
        },
        signal: active?.signal,
      });

      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          content: [{ type: 'text', text: part.output || 'تم التنفيذ.' }],
          isError: part.status === 'error',
        },
      });
    } catch (err) {
      res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          content: [{ type: 'text', text: err instanceof Error ? err.message : 'فشل تنفيذ الأداة.' }],
          isError: true,
        },
      });
    }
    return;
  }

  res.json({
    jsonrpc: '2.0',
    id: rpcId,
    error: { code: -32601, message: `Unsupported MCP method: ${method}` },
  });
}

// Primary SSE Stream handler for both Midad Al Rahman Chat and OpenCode Console
export async function handleOpenCodeStream(
  payload: {
    sessionId?: string;
    agent?: AgentRole;
    model?: string;
    messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
    enableWebSearch?: boolean;
    enableDeepThinking?: boolean;
    enableTools?: boolean;
  },
  res: Response,
  _req?: Request,
) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  let selectedModel: string;
  try {
    selectedModel = assertNonGeminiModel(payload.model || runtimeState.settings.selectedModel);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'نموذج غير مسموح.';
    sendSse(res, 'error', { type: 'error', status: 400, message });
    res.end();
    return;
  }

  runtimeState.settings.selectedModel = selectedModel;
  if (payload.agent) runtimeState.settings.agent = payload.agent;
  persistSettings();

  const session = createOrGetSession(payload.sessionId, payload.agent, selectedModel);
  session.status = 'streaming';
  session.updatedAt = new Date().toISOString();

  const lastUserMsg = [...(payload.messages || [])].reverse().find((m) => m.role === 'user');
  if (lastUserMsg) {
    session.messages.push({
      id: randomUUID(),
      role: 'user',
      content: lastUserMsg.content,
      model: selectedModel,
      agent: session.agent,
      createdAt: new Date().toISOString(),
    });
    if (session.messages.length === 1) {
      session.title = lastUserMsg.content.slice(0, 48);
    }
  }

  const assistantMsg: ChatMessage = {
    id: randomUUID(),
    role: 'assistant',
    content: '',
    thinking: '',
    model: selectedModel,
    agent: session.agent,
    parts: [],
    sources: [],
    createdAt: new Date().toISOString(),
  };
  session.messages.push(assistantMsg);

  const isLocalServeReady = runtimeState.mode === 'external-serve' || runtimeState.mode === 'managed-serve';

  const streamBindingId = `stream_${randomUUID().slice(0, 8)}`;
  activeStreamBindings.set(streamBindingId, {
    id: streamBindingId,
    session,
    res,
    assistantMsg,
    signal: abortController.signal,
    createdAt: Date.now(),
    isRealExternalServe: isLocalServeReady,
  });

  sendSse(res, 'meta', {
    type: 'meta',
    sessionId: session.id,
    serverUrl: runtimeState.settings.serverUrl,
    mode: runtimeState.mode,
    agent: session.agent,
    model: selectedModel,
  });

  emitRuntimeEvent('stream.started', `بدء البث عبر النموذج ${selectedModel}`, session.id);

  try {
    // 1. Direct workspace slash commands
    if (
      lastUserMsg &&
      (await tryHandleLocalWorkspaceCommand(lastUserMsg.content, session, res, assistantMsg, abortController.signal))
    ) {
      session.status = 'idle';
      session.updatedAt = new Date().toISOString();
      sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, todos: session.todos });
      res.end();
      return;
    }

    const connectedApps = listConnectedApps();
    const appsHint =
      connectedApps.length > 0
        ? `التطبيقات المتصلة المتاحة للمستخدم (${connectedApps.length}): ${connectedApps
            .map((a) => `[id=${a.id}, name="${a.name}", category=${a.category}, enabled=${a.enabled}]`)
            .join(' | ')}.`
        : 'لا توجد تطبيقات خارجية مسجلة حالياً في سجل التطبيقات (يمكن استدعاء app_list_connections للتحقق).';

    const toolsEnabled = payload.enableTools !== false;
    const webSearchEnabled = Boolean(payload.enableWebSearch);
    const totalToolsCount = getExpandedToolsCatalog().length;

    const systemPrompt = [
      `أنت وكيل «مداد الرحمن» المتقدم في بيئة OpenCode المحلية (الوكيل: ${session.agent} | النموذج: ${selectedModel}).`,
      `أجب باللغة العربية الفصحى الواضحة وبأسلوب هندسي احترافي.`,
      payload.enableDeepThinking
        ? 'فعّل التفكير التحليلي العميق واشرح خطوات التحقق والمنطق قبل النتيجة النهائية.'
        : '',
      toolsEnabled
        ? `لديك وصول فعلي ومباشر إلى ${totalToolsCount} أداة مدمجة (بما في ذلك أدوات midad_tools عبر MCP): قراءة/تعديل/بحث ملفات المشروع، git، diagnostics (tsc)، طرفية bash، فحص موارد النظام system_metrics، المساحة المشتركة shared_space، البحث في الويب وجلب الروابط، أدوات القرآن الكريم والسنة النبوية، أدوات الوصول لجهاز المستخدم (device_system_info, device_clipboard, device_location, device_notify, device_pick_files, device_download_file, device_capture_snapshot, device_open_url)، وأدوات التطبيقات المتصلة وMCP (app_list_connections, app_http_call, app_mcp_call, app_launch). استخدم الأدوات الفعلية ولا تخمّن محتوى الملفات أو الجهاز أبداً.`
        : '',
      appsHint,
    ]
      .filter(Boolean)
      .join(' ');

    const serveBase = validateServerUrl(
      runtimeState.settings.serverUrl || `http://${runtimeState.localServeHost}:${runtimeState.localServePort}`,
      true,
    ).origin;

    await ensureLocalOpenCodeServeReady(serveBase);

    // 2. Connect strictly to local `opencode serve` on 127.0.0.1:4096 via /session + /event SSE + /session/:id/message
    let remoteSessionId = remoteSessionMap.get(session.id);
      if (!remoteSessionId) {
        const alwaysRules = listAlwaysRules();
        const sessionPermissionRules: Array<{ permission: string; pattern: string; action: 'ask' | 'allow' | 'deny' }> =
          runtimeState.settings.requireToolApproval
            ? [
                { permission: 'bash', pattern: '*', action: 'ask' },
                { permission: 'edit', pattern: '*', action: 'ask' },
                { permission: 'external_directory', pattern: '*', action: 'ask' },
                { permission: 'webfetch', pattern: '*', action: 'ask' },
                ...alwaysRules.map((r) => ({
                  permission: r.tool === 'write' || r.tool === 'multi_edit' ? 'edit' : r.tool,
                  pattern: r.scopePattern || '*',
                  action: 'allow' as const,
                })),
              ]
            : [
                { permission: 'bash', pattern: '*', action: 'allow' },
                { permission: 'edit', pattern: '*', action: 'allow' },
                { permission: 'webfetch', pattern: '*', action: 'allow' },
              ];

        const createdResp = await fetch(`${serveBase}/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: session.title,
            permission: sessionPermissionRules,
          }),
          signal: abortController.signal,
        }).catch(() => null);

        if (createdResp && createdResp.ok) {
          const remoteSession = (await createdResp.json()) as { id: string };
          remoteSessionId = remoteSession.id;
          remoteSessionMap.set(session.id, remoteSessionId);
        }
      }

      if (remoteSessionId) {
        const targetMessageUrl = `${serveBase}/session/${remoteSessionId}/message`;
        const matchedModelInfo = runtimeState.cachedModels.find((m) => m.id === selectedModel);
        const providerID = matchedModelInfo?.provider || 'opencode';

        // Subscribe to upstream SSE `/event` concurrently so tool calls, reasoning, deltas, and permissions appear LIVE
        const eventAbort = new AbortController();
        const upstreamPartsSeen = new Map<string, { textLen: number; thinkLen: number; type?: string; startedAt?: string; startedMs?: number }>();
        const userMessageIds = new Set<string>();
        const assistantMessageIds = new Set<string>();
        const textThinkSplitter = new ThinkTagStreamSplitter();
        let stepCounter = 0;

        const pumpUpstreamEvents = (async () => {
          try {
            const evResp = await fetch(`${serveBase}/event`, {
              headers: { Accept: 'text/event-stream' },
              signal: eventAbort.signal,
            });
            if (!evResp.ok || !evResp.body) return;
            const reader = evResp.body.getReader();
            const decoder = new TextDecoder();
            let buf = '';
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += decoder.decode(value, { stream: true });
              const blocks = buf.split(/\r?\n\r?\n/);
              buf = blocks.pop() || '';
              for (const blk of blocks) {
                const lines = blk.split(/\r?\n/);
                let evType = 'message';
                const dataLines: string[] = [];
                for (const l of lines) {
                  if (l.startsWith('event:')) evType = l.slice(6).trim();
                  else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim());
                }
                if (dataLines.length === 0) continue;
                try {
                  const ev = JSON.parse(dataLines.join('\n')) as {
                    type?: string;
                    properties?: Record<string, any>;
                  };
                  const kind = ev.type || evType;
                  const props = ev.properties || (ev as Record<string, any>);
                  const sid = props.sessionID || props.part?.sessionID;
                  if (sid && sid !== remoteSessionId) continue;

                  if (kind === 'message.updated' && props.info?.id) {
                    const infoId = String(props.info.id);
                    if (props.info.role === 'user') userMessageIds.add(infoId);
                    else if (props.info.role === 'assistant') assistantMessageIds.add(infoId);
                    continue;
                  }

                  if (kind === 'permission.updated' || kind === 'permission.asked') {
                    const permId = String(props.id || randomUUID());
                    const toolName = String(props.permission || props.type || 'bash');
                    const patternsArr = Array.isArray(props.patterns)
                      ? props.patterns.map((x: unknown) => String(x))
                      : typeof props.pattern === 'string'
                      ? [props.pattern]
                      : [];
                    const alwaysArr = Array.isArray(props.always) ? props.always.map((x: unknown) => String(x)) : [];
                    const commandOrPath =
                      patternsArr[0] ||
                      String(props.metadata?.command || props.metadata?.filepath || props.title || toolName);

                    if (!runtimeState.settings.requireToolApproval || isAlwaysAllowed(toolName, commandOrPath)) {
                      await forwardPermissionReplyToServe(
                        serveBase,
                        remoteSessionId,
                        permId,
                        !runtimeState.settings.requireToolApproval ? 'once' : 'always',
                      );
                      continue;
                    }

                    const perm: OpenCodePermissionRequest = {
                      id: permId,
                      sessionId: session.id,
                      tool: toolName,
                      title: String(props.title || `موافقة مطلوبة (${toolName})`),
                      detail: String(props.message || props.metadata?.description || props.title || `يطلب الوكيل إذنك لتشغيل الأداة ${toolName}.`),
                      commandOrPath,
                      pattern: alwaysArr[0] || derivePermissionPattern(toolName, commandOrPath),
                      status: 'pending',
                      source: 'external-4096',
                      createdAt: new Date().toISOString(),
                    };
                    runtimeState.permissions.set(perm.id, perm);
                    emitRuntimeEvent('permission.requested', perm.title, session.id, perm);
                    sendSse(res, 'permission', { type: 'permission', permission: perm });
                  } else if (kind === 'permission.replied') {
                    const reqId = String(props.requestID || props.id || '');
                    const existing = runtimeState.permissions.get(reqId);
                    if (existing && existing.status === 'pending') {
                      const reply = String(props.reply || 'once');
                      existing.status = reply === 'reject' ? 'denied' : 'approved';
                      existing.decision = reply === 'always' ? 'always' : reply === 'reject' ? 'denied' : 'once';
                      emitRuntimeEvent('permission.resolved', `تم حسم صلاحية ${existing.tool}`, session.id, existing);
                    }
                  } else if (kind === 'message.part.delta') {
                    const msgId = String(props.messageID || '');
                    if (!msgId || userMessageIds.has(msgId) || !assistantMessageIds.has(msgId)) continue;
                    const pid = String(props.partID || '');
                    const field = String(props.field || 'text');
                    const delta = typeof props.delta === 'string' ? props.delta : '';
                    if (!delta) continue;
                    const seen = upstreamPartsSeen.get(pid) || { textLen: 0, thinkLen: 0 };
                    if (seen.type === 'reasoning' || field === 'thinking' || field === 'reasoning') {
                      seen.thinkLen += delta.length;
                      upstreamPartsSeen.set(pid, seen);
                      assistantMsg.thinking = (assistantMsg.thinking || '') + delta;
                      sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: delta });
                    } else if (field === 'text') {
                      seen.textLen += delta.length;
                      upstreamPartsSeen.set(pid, seen);
                      const split = textThinkSplitter.push(delta);
                      if (split.thinking) {
                        assistantMsg.thinking = (assistantMsg.thinking || '') + split.thinking;
                        sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: split.thinking });
                      }
                      if (split.text) {
                        assistantMsg.content += split.text;
                        sendSse(res, 'text', { type: 'text', text: split.text });
                      }
                    }
                  } else if (kind === 'message.part.updated' && props.part) {
                    const p = props.part;
                    const msgId = String(p.messageID || props.messageID || '');
                    if (!msgId || userMessageIds.has(msgId) || !assistantMessageIds.has(msgId)) continue;
                    const pid = String(p.id || randomUUID());
                    const prev = upstreamPartsSeen.get(pid) || {
                      textLen: 0,
                      thinkLen: 0,
                      type: String(p.type || ''),
                      startedAt: new Date().toISOString(),
                      startedMs: Date.now(),
                    };
                    prev.type = String(p.type || prev.type || '');
                    upstreamPartsSeen.set(pid, prev);

                    if (p.type === 'step-start') {
                      stepCounter += 1;
                      const label = `جولة تنفيذ الوكيل (${stepCounter}) · ${selectedModel}`;
                      sendSse(res, 'step', { type: 'step', step: stepCounter, label });
                      emitRuntimeEvent('stream.step', label, session.id);
                    } else if (p.type === 'reasoning') {
                      const full = String(p.text || p.thinking || '');
                      if (full.length > prev.thinkLen) {
                        const delta = full.slice(prev.thinkLen);
                        prev.thinkLen = full.length;
                        upstreamPartsSeen.set(pid, prev);
                        assistantMsg.thinking = (assistantMsg.thinking || '') + delta;
                        sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: delta });
                      }
                    } else if (p.type === 'tool' && p.tool) {
                      const st = p.state?.status;
                      const mappedStatus: OpenCodeToolPart['status'] =
                        st === 'completed'
                          ? 'completed'
                          : st === 'error'
                          ? 'error'
                          : 'running';
                      const rawOutput =
                        p.state?.output ??
                        p.state?.error ??
                        p.state?.metadata?.output;
                      const rawName = String(p.tool).replace(/^midad_tools_/, '');
                      const toolPart: OpenCodeToolPart = {
                        id: pid,
                        tool: rawName,
                        label: p.state?.title ? `${rawName}: ${p.state.title}` : rawName,
                        status: mappedStatus,
                        input: p.state?.input || {},
                        output: rawOutput !== undefined && rawOutput !== null ? String(rawOutput) : undefined,
                        step: stepCounter || 1,
                        startedAt: prev.startedAt || new Date().toISOString(),
                        finishedAt: mappedStatus === 'completed' || mappedStatus === 'error' ? new Date().toISOString() : undefined,
                        durationMs:
                          mappedStatus === 'completed' || mappedStatus === 'error'
                            ? Date.now() - (prev.startedMs || Date.now())
                            : undefined,
                      };
                      upsertAssistantPart(assistantMsg, toolPart);
                      sendSse(res, 'event', { type: 'event', part: toolPart, todos: session.todos });
                      if (mappedStatus === 'completed' || mappedStatus === 'error') {
                        emitRuntimeEvent(`tool.${rawName}`, toolPart.output?.slice(0, 140) || rawName, session.id, toolPart);
                      }
                    } else if (p.type === 'text' && typeof p.text === 'string') {
                      if (p.text.length > prev.textLen) {
                        const delta = p.text.slice(prev.textLen);
                        prev.textLen = p.text.length;
                        upstreamPartsSeen.set(pid, prev);
                        const split = textThinkSplitter.push(delta);
                        if (split.thinking) {
                          assistantMsg.thinking = (assistantMsg.thinking || '') + split.thinking;
                          sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: split.thinking });
                        }
                        if (split.text) {
                          assistantMsg.content += split.text;
                          sendSse(res, 'text', { type: 'text', text: split.text });
                        }
                      }
                    }
                  }
                } catch {
                  // ignore non-json upstream event
                }
              }
            }
          } catch {
            // aborted cleanly
          }
        })();

        try {
          // Wait briefly for /event SSE connection to subscribe before posting message
          await new Promise((r) => setTimeout(r, 120));
          sendSse(res, 'step', { type: 'step', step: 1, label: `تشغيل الوكيل عبر ${serveBase}` });
          const msgBody: Record<string, unknown> = {
            model: { providerID, modelID: selectedModel },
            agent: session.agent,
            system: systemPrompt,
            parts: [{ type: 'text', text: lastUserMsg?.content || '' }],
          };
          if (!toolsEnabled) {
            msgBody.tools = {
              bash: false,
              read: false,
              write: false,
              edit: false,
              glob: false,
              grep: false,
              list: false,
              webfetch: false,
              websearch: false,
            };
          } else if (webSearchEnabled) {
            msgBody.tools = { webfetch: true, websearch: true };
          }

          const msgResp = await fetch(targetMessageUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(msgBody),
            signal: abortController.signal,
          });

          if (!msgResp.ok) {
            const errBody = await msgResp.text().catch(() => '');
            let parsedMsg = errBody;
            try {
              const j = JSON.parse(errBody);
              parsedMsg = j?.error?.message || j?.error || j?.message || errBody;
            } catch {
              // raw
            }
            const diagnostic = `تعذر تنفيذ الطلب عبر ${targetMessageUrl} (HTTP ${msgResp.status}): ${parsedMsg || msgResp.statusText}`;
            session.status = 'error';
            session.lastError = diagnostic;
            assistantMsg.content = diagnostic;
            emitRuntimeEvent('stream.error', diagnostic, session.id);
            sendSse(res, 'error', { type: 'error', status: msgResp.status, message: diagnostic, model: selectedModel, serverUrl: serveBase });
            sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, error: diagnostic });
            res.end();
            return;
          }

          const data = (await msgResp.json()) as {
            info?: { error?: { name?: string; data?: { message?: string }; message?: string } };
            parts?: Array<{
              id?: string;
              type: string;
              text?: string;
              thinking?: string;
              tool?: string;
              state?: { status?: string; input?: Record<string, unknown>; output?: string; error?: string };
            }>;
          };

          if (data.info?.error) {
            const errMsg =
              data.info.error.data?.message || data.info.error.message || data.info.error.name || 'خطأ من خادم OpenCode المحلي';
            session.status = 'error';
            session.lastError = errMsg;
            assistantMsg.content = errMsg;
            emitRuntimeEvent('stream.error', errMsg, session.id);
            sendSse(res, 'error', { type: 'error', status: 500, message: errMsg, model: selectedModel, serverUrl: serveBase });
            sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, error: errMsg });
            res.end();
            return;
          }

          // Allow any trailing /event SSE chunks to drain briefly, then flush remaining buffer
          await new Promise((r) => setTimeout(r, 80));
          const flushedText = textThinkSplitter.flush();
          if (flushedText.thinking) {
            assistantMsg.thinking = (assistantMsg.thinking || '') + flushedText.thinking;
            sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: flushedText.thinking });
          }
          if (flushedText.text) {
            assistantMsg.content += flushedText.text;
            sendSse(res, 'text', { type: 'text', text: flushedText.text });
          }

          // Flush any parts not yet streamed via /event
          for (const p of data.parts || []) {
            if (p.type === 'reasoning' && (p.thinking || p.text) && !assistantMsg.thinking) {
              const t = p.thinking || p.text || '';
              assistantMsg.thinking = t;
              sendSse(res, 'thinkingDelta', { type: 'thinkingDelta', text: t });
            } else if (p.type === 'tool' && p.tool) {
              const pid = p.id || randomUUID();
              const rawName = String(p.tool).replace(/^midad_tools_/, '');
              const existing = (assistantMsg.parts || []).find((x) => x.id === pid);
              if (!existing) {
                const tp: OpenCodeToolPart = {
                  id: pid,
                  tool: rawName,
                  label: rawName,
                  status: p.state?.status === 'error' ? 'error' : 'completed',
                  input: p.state?.input || {},
                  output: p.state?.output || p.state?.error,
                  startedAt: new Date().toISOString(),
                  finishedAt: new Date().toISOString(),
                };
                upsertAssistantPart(assistantMsg, tp);
                sendSse(res, 'event', { type: 'event', part: tp, todos: session.todos });
              }
            } else if (p.text && !assistantMsg.content) {
              assistantMsg.content += p.text;
              sendSse(res, 'text', { type: 'text', text: p.text });
            }
          }

          session.status = 'idle';
          session.updatedAt = new Date().toISOString();
          emitRuntimeEvent('stream.completed', `اكتملت الاستجابة من ${targetMessageUrl} عبر ${selectedModel}`, session.id);
          sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, todos: session.todos });
          res.end();
          return;
        } finally {
          eventAbort.abort();
          await pumpUpstreamEvents.catch(() => undefined);
        }
      }

    // Local OpenCode server on 127.0.0.1:4096 unavailable
    const offlineDiagnostic = `تعذر الاتصال بخادم OpenCode المحلي على ${serveBase}. تأكد من تشغيله عبر: opencode serve --hostname ${runtimeState.localServeHost} --port ${runtimeState.localServePort}${lastServeDiagnostic ? ` (${lastServeDiagnostic})` : ''}`;
    session.status = 'error';
    session.lastError = offlineDiagnostic;
    assistantMsg.content = offlineDiagnostic;
    emitRuntimeEvent('stream.error', offlineDiagnostic, session.id);
    sendSse(res, 'error', { type: 'error', status: 503, message: offlineDiagnostic, model: selectedModel, serverUrl: serveBase });
    sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, error: offlineDiagnostic });
    res.end();
  } catch (err) {
    if (abortController.signal.aborted) {
      session.status = 'idle';
      session.updatedAt = new Date().toISOString();
      res.end();
      return;
    }
    const diagnostic =
      err instanceof Error
        ? `تعذر إتمام الطلب عبر النموذج «${selectedModel}»: ${err.message}`
        : 'حدث خطأ غير متوقع أثناء الاتصال بالنموذج.';
    session.status = 'error';
    session.lastError = diagnostic;
    assistantMsg.content = assistantMsg.content || diagnostic;
    emitRuntimeEvent('stream.error', diagnostic, session.id);
    sendSse(res, 'error', { type: 'error', status: 502, message: diagnostic, model: selectedModel });
    sendSse(res, 'done', { type: 'done', sessionId: session.id, message: assistantMsg, error: diagnostic });
    res.end();
  } finally {
    activeStreamBindings.delete(streamBindingId);
  }
}
