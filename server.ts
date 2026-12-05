import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Modality, ThinkingLevel, type LiveServerMessage } from '@google/genai';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  clearRuntimeGeminiApiKey,
  fetchAllGeminiProviderModels,
  getGeminiApiKeyStatus,
  getGeminiBetaClient,
  getGeminiTaskSettings,
  resetGeminiTaskSettings,
  runGeminiTaskTest,
  setRuntimeGeminiApiKey,
  updateGeminiTaskSettings,
} from './server/geminiConfig.ts';
import {
  clearChatLogs,
  deleteChatLogById,
  listChatLogs,
  patchChatLogById,
  upsertChatLog,
  type ChatLogWorkspace,
} from './server/chatLogsStore.ts';
import { handleGeminiAllToolsSseStream } from './server/geminiAllToolsChat.ts';
import { createIslamicApiRouter } from './server/islamicApiRoutes.ts';
import {
  addSharedMessage,
  connectLocalOpenCodeServer,
  createOrGetSession,
  deleteSharedMarker,
  ensureMidadMcpRegistered,
  executeWorkspaceTool,
  getExpandedToolsCatalog,
  getOpenCodeModels,
  getSessionById,
  getStatusSnapshot,
  handleMidadMcpRequest,
  handleOpenCodeStream,
  initOpenCodeRuntime,
  isGeminiModel,
  listAlwaysRules,
  listEvents,
  listPermissions,
  listSessions,
  prepareOpenCodeRuntime,
  PROJECT_ROOT,
  readSharedBoard,
  registerDeviceBridgeResult,
  removeAlwaysRule,
  resolvePermission,
  resolveSafeProjectPath,
  runSafeLocalBash,
  subscribeEvents,
  updateRuntimeSettings,
  UPLOADS_DIR,
  upsertSharedMarker,
  type AgentRole,
  type PermissionDecision,
} from './server/opencodeRuntime.ts';
import {
  deleteConnectedApp,
  listConnectedApps,
  testConnectedApp,
  upsertConnectedApp,
} from './server/opencodeAppsStore.ts';

dotenv.config();

function sanitizeTextForTts(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' مقطع برمجي ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function bootstrap() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          origin.startsWith('http://localhost:') ||
          origin.startsWith('http://127.0.0.1:') ||
          origin.includes('.run.app')
        ) {
          return callback(null, true);
        }
        return callback(null, true);
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '250mb' }));
  app.use(express.urlencoded({ extended: true, limit: '250mb' }));

  // Prepare shared workspace files synchronously; launch OpenCode server asynchronously after HTTP port binds
  prepareOpenCodeRuntime();

  const rawAppUrl = process.env.APP_URL || '';
  const PLATFORM_DEV_URL =
    process.env.DEV_APP_URL ||
    (rawAppUrl.includes('ais-dev-')
      ? rawAppUrl
      : rawAppUrl.includes('ais-pre-')
        ? rawAppUrl.replace('ais-pre-', 'ais-dev-')
        : 'https://ais-dev-tipwapgjvvfu2c55j3crqu-512021432755.europe-west1.run.app');
  const PLATFORM_PRE_URL =
    process.env.SHARED_APP_URL ||
    (rawAppUrl.includes('ais-pre-')
      ? rawAppUrl
      : PLATFORM_DEV_URL.includes('ais-dev-')
        ? PLATFORM_DEV_URL.replace('ais-dev-', 'ais-pre-')
        : 'https://ais-pre-tipwapgjvvfu2c55j3crqu-512021432755.europe-west1.run.app');
  const SERVER_STARTED_AT = new Date().toISOString();
  let cacheEpoch = Date.now();
  let lastCachePurgedAt = SERVER_STARTED_AT;

  app.use((req, res, next) => {
    if (
      req.path.startsWith('/api/') ||
      req.path === '/' ||
      req.path === '/index.html' ||
      req.path === '/manifest.webmanifest' ||
      req.path === '/sw.js' ||
      req.path === '/registerSW.js'
    ) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // --- Health & Runtime Status ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ...getStatusSnapshot(),
      cacheEpoch,
      lastCachePurgedAt,
      nodeEnv: process.env.NODE_ENV || 'development',
    });
  });

  app.get('/api/platform/meta', async (_req, res) => {
    const distExists = fs.existsSync(path.join(PROJECT_ROOT, 'dist', 'index.html'));
    const probeUrl = async (target: string) => {
      try {
        const r = await fetch(target, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(5000) });
        return {
          url: target,
          status: r.status,
          reachable: r.status >= 200 && r.status < 400,
          cacheControl: r.headers.get('cache-control') || null,
        };
      } catch (err) {
        return {
          url: target,
          status: 0,
          reachable: false,
          error: err instanceof Error ? err.message : 'Unreachable',
        };
      }
    };

    const [devCheck, preCheck] = await Promise.all([probeUrl(PLATFORM_DEV_URL), probeUrl(PLATFORM_PRE_URL)]);

    res.json({
      ok: true,
      name: 'مداد الرحمن',
      version: '2.0.0',
      environment: process.env.NODE_ENV || 'development',
      startedAt: SERVER_STARTED_AT,
      cacheEpoch,
      lastCachePurgedAt,
      distBuilt: distExists,
      urls: {
        local: `http://127.0.0.1:${port}`,
        opencodeServe: getStatusSnapshot().localServerUrl,
        dev: PLATFORM_DEV_URL,
        pre: PLATFORM_PRE_URL,
      },
      probes: {
        dev: devCheck,
        pre: preCheck,
      },
      assets: {
        icons: ['/icon.svg', '/pwa-192x192.png', '/pwa-512x512.png', '/pwa-maskable-512x512.png', '/apple-touch-icon.png', '/favicon.ico'],
        ogBanner: '/og-banner.jpg',
        screenshots: [
          { title: 'القرآن بالتجويد الملون والحرمين', url: '/screenshots/quran-workspace.png', kind: 'desktop' },
          { title: 'بيئة OpenCode والبث المباشر SSE', url: '/screenshots/opencode-cockpit.png', kind: 'desktop' },
          { title: 'الموسوعة والأذكار والمسبحة', url: '/screenshots/islamic-encyclopedia.png', kind: 'desktop' },
          { title: 'واجهة الهاتف الداكنة (حقيقية)', url: '/screenshots/mobile-dark.jpg', kind: 'mobile' },
          { title: 'واجهة الهاتف الفاتحة (حقيقية)', url: '/screenshots/mobile-light.jpg', kind: 'mobile' },
        ],
      },
    });
  });

  app.post('/api/cache/purge', async (_req, res) => {
    cacheEpoch = Date.now();
    lastCachePurgedAt = new Date().toISOString();
    try {
      await getOpenCodeModels(true);
    } catch {
      // non-fatal
    }
    res.setHeader('Clear-Site-Data', '"cache"');
    res.json({
      ok: true,
      cacheEpoch,
      purgedAt: lastCachePurgedAt,
      message: 'تم تصفير ذاكرة التخزين المؤقت للخادم وإصدار حقبة مزامنة جديدة.',
    });
  });

  app.get('/api/opencode/status', (_req, res) => {
    res.json(getStatusSnapshot());
  });

  // --- Models (Live fetching, zero Gemini models) ---
  app.get('/api/opencode/models', async (req, res) => {
    const force = req.query.refresh === '1' || req.query.force === 'true';
    try {
      const result = await getOpenCodeModels(force);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'فشل جلب نماذج OpenCode.',
      });
    }
  });

  // --- Settings Sync ---
  app.get('/api/opencode/settings', (_req, res) => {
    res.json(getStatusSnapshot().settings);
  });

  app.post('/api/opencode/settings', (req, res) => {
    try {
      if (req.body?.selectedModel && isGeminiModel(String(req.body.selectedModel))) {
        res.status(400).json({
          error: 'تم رفض النموذج: نماذج Gemini محظورة نهائياً في هذه المنصة.',
        });
        return;
      }
      const updated = updateRuntimeSettings(req.body || {});
      res.json({ ok: true, settings: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'تعذر تحديث الإعدادات.',
      });
    }
  });

  // --- Connect / Reconnect Local 127.0.0.1:4096 OpenCode Server ---
  app.post('/api/opencode/connect-local', async (req, res) => {
    try {
      const serverUrl = typeof req.body?.serverUrl === 'string' ? req.body.serverUrl : undefined;
      const result = await connectLocalOpenCodeServer(serverUrl);
      res.status(result.ok ? 200 : 502).json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'فشل الربط بالخادم المحلي.',
      });
    }
  });

  // --- OpenCode SSE Stream & Fallback Polling ---
  app.post('/api/opencode/stream', async (req, res) => {
    req.setTimeout(0);
    const body = req.body || {};
    if (body.model && isGeminiModel(String(body.model))) {
      res.status(400).json({
        error: 'تم رفض الطلب: نماذج Gemini محظورة نهائياً ولا يُسمح باستخدامها أو التحويل إليها.',
      });
      return;
    }

    await handleOpenCodeStream(
      {
        sessionId: body.sessionId,
        agent: body.agent as AgentRole | undefined,
        model: body.model,
        messages: Array.isArray(body.messages) ? body.messages : [],
        enableWebSearch: Boolean(body.enableWebSearch),
        enableDeepThinking: Boolean(body.enableDeepThinking),
        enableTools: body.enableTools !== false,
      },
      res,
      req,
    );
  });

  // --- Sessions ---
  app.get('/api/opencode/sessions', (_req, res) => {
    res.json({ sessions: listSessions() });
  });

  app.post('/api/opencode/sessions', (req, res) => {
    try {
      const session = createOrGetSession(req.body?.sessionId, req.body?.agent, req.body?.model);
      res.json({ session });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء الجلسة.' });
    }
  });

  app.get('/api/opencode/sessions/:id', (req, res) => {
    const session = getSessionById(req.params.id);
    if (!session) {
      res.status(404).json({ error: 'الجلسة غير موجودة.' });
      return;
    }
    res.json({ session });
  });

  // --- Expanded Tools Catalog & Execution ---
  app.get('/api/opencode/tools/catalog', (_req, res) => {
    const tools = getExpandedToolsCatalog();
    res.json({ ok: true, count: tools.length, tools });
  });

  app.post('/api/opencode/tools/execute', async (req, res) => {
    const { tool, input, sessionId, permissionId } = req.body || {};
    const catalog = getExpandedToolsCatalog();
    if (!tool || !catalog.some((t) => t.name === tool)) {
      res.status(400).json({ error: 'أداة غير مدعومة.' });
      return;
    }
    const bypassApproval = Boolean(
      permissionId && listPermissions().find((p) => p.id === permissionId && p.status === 'approved'),
    );
    const part = await executeWorkspaceTool(String(tool), input || {}, {
      sessionId,
      bypassApproval,
    });
    res.json({ part });
  });

  app.post('/api/opencode/terminal', async (req, res) => {
    const command = typeof req.body?.command === 'string' ? req.body.command.trim() : '';
    const permissionGranted = Boolean(req.body?.permissionGranted);
    if (!command) {
      res.status(400).json({ error: 'يرجى إدخال أمر طرفية.' });
      return;
    }
    try {
      const part = await executeWorkspaceTool(
        'bash',
        { command },
        { sessionId: req.body?.sessionId, bypassApproval: permissionGranted },
      );
      res.json({
        ok: part.status === 'completed',
        output: part.output,
        part,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'فشل تنفيذ الأمر.' });
    }
  });

  // --- Permissions & Always Rules ---
  app.get('/api/opencode/permissions', (_req, res) => {
    res.json({ permissions: listPermissions(), alwaysRules: listAlwaysRules() });
  });

  app.get('/api/opencode/permissions/always', (_req, res) => {
    res.json({ ok: true, rules: listAlwaysRules() });
  });

  app.delete('/api/opencode/permissions/always/:id', (req, res) => {
    const result = removeAlwaysRule(req.params.id);
    res.json({ ok: true, ...result, rules: listAlwaysRules() });
  });

  app.post('/api/opencode/permissions/:id/resolve', async (req, res) => {
    const raw = String(req.body?.decision || 'denied');
    const decision: PermissionDecision =
      raw === 'always' ? 'always' : raw === 'approved' || raw === 'once' ? 'approved' : 'denied';
    const resolved = await resolvePermission(req.params.id, decision);
    if (!resolved.permission) {
      res.status(404).json({ error: 'طلب الصلاحية غير موجود.' });
      return;
    }
    res.json({
      ok: true,
      permission: resolved.permission,
      autoApprovedIds: resolved.autoApprovedIds,
      addedRule: resolved.addedRule,
      alwaysRules: listAlwaysRules(),
    });
  });

  // --- Streamable HTTP MCP Endpoint exposing all Midad Device/Apps/Islamic/System tools to opencode serve ---
  app.all('/api/opencode/mcp', (req, res) => {
    void handleMidadMcpRequest(req, res);
  });

  // --- User Device Bridge Callback ---
  app.post('/api/opencode/device-bridge/:callId/result', (req, res) => {
    const { callId } = req.params;
    const body = req.body || {};
    const accepted = registerDeviceBridgeResult(callId, {
      ok: Boolean(body.ok),
      data: body.data,
      error: typeof body.error === 'string' ? body.error : undefined,
    });
    res.json({ ok: true, accepted });
  });

  // --- Connected Apps & MCP Registry ---
  app.get('/api/opencode/apps', (_req, res) => {
    res.json({ ok: true, apps: listConnectedApps() });
  });

  app.post('/api/opencode/apps', (req, res) => {
    try {
      const appRecord = upsertConnectedApp(req.body || {});
      res.json({ ok: true, app: appRecord, apps: listConnectedApps() });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر حفظ التطبيق.' });
    }
  });

  app.delete('/api/opencode/apps/:id', (req, res) => {
    const result = deleteConnectedApp(req.params.id);
    res.json({ ok: true, ...result, apps: listConnectedApps() });
  });

  app.post('/api/opencode/apps/:id/test', async (req, res) => {
    try {
      const testRes = await testConnectedApp(req.params.id);
      res.json(testRes);
    } catch (err) {
      res.status(404).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر اختبار التطبيق.' });
    }
  });

  // --- Events Bus (REST + SSE) ---
  app.get('/api/opencode/events', (_req, res) => {
    res.json({ events: listEvents(), permissions: listPermissions(), alwaysRules: listAlwaysRules() });
  });

  app.get('/api/opencode/events/stream', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        events: listEvents().slice(0, 30),
        permissions: listPermissions(),
        alwaysRules: listAlwaysRules(),
      })}\n\n`,
    );
    subscribeEvents(res);
  });

  // --- Shared Space (.midad-shared/board.json + SHARED_BOARD.md) ---
  app.get('/api/shared-space', (_req, res) => {
    res.json(readSharedBoard());
  });

  app.post('/api/shared-space/messages', (req, res) => {
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content) {
      res.status(400).json({ error: 'محتوى الرسالة مطلوب.' });
      return;
    }
    const model = typeof req.body?.model === 'string' ? req.body.model : getStatusSnapshot().settings.selectedModel;
    if (isGeminiModel(model)) {
      res.status(400).json({ error: 'نماذج Gemini محظورة نهائياً.' });
      return;
    }
    const board = addSharedMessage({
      author: typeof req.body?.author === 'string' ? req.body.author : 'مستخدم محلي',
      role: req.body?.role === 'assistant' || req.body?.role === 'system' ? req.body.role : 'user',
      model,
      content,
      tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
    });
    res.json(board);
  });

  app.post('/api/shared-space/markers', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'عنوان المؤشر مطلوب.' });
      return;
    }
    const board = upsertSharedMarker({
      id: typeof req.body?.id === 'string' ? req.body.id : undefined,
      title,
      status: req.body?.status === 'pending' || req.body?.status === 'resolved' ? req.body.status : 'active',
      owner: typeof req.body?.owner === 'string' ? req.body.owner : 'User',
      note: typeof req.body?.note === 'string' ? req.body.note : '',
    });
    res.json(board);
  });

  app.delete('/api/shared-space/markers/:id', (req, res) => {
    res.json(deleteSharedMarker(req.params.id));
  });

  // --- File Upload API (base64 or raw JSON payload up to 250MB) ---
  app.post('/api/upload', (req, res) => {
    try {
      const filename = path.basename(String(req.body?.filename || `upload_${Date.now()}.bin`)).replace(/[^a-zA-Z0-9._-]/g, '_');
      const dataBase64 = typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64 : '';
      const textContent = typeof req.body?.contentText === 'string' ? req.body.contentText : '';
      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      const target = path.resolve(UPLOADS_DIR, `${Date.now()}_${filename}`);
      if (!target.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'اسم ملف غير صالح.' });
        return;
      }
      if (dataBase64) {
        fs.writeFileSync(target, Buffer.from(dataBase64, 'base64'));
      } else {
        fs.writeFileSync(target, textContent, 'utf8');
      }
      res.json({
        ok: true,
        path: path.relative(PROJECT_ROOT, target),
        filename,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'فشل رفع الملف.' });
    }
  });

  // --- Safe Workspace File Read Endpoint ---
  app.get('/api/workspace/file', (req, res) => {
    try {
      const rel = String(req.query.path || 'package.json');
      const target = resolveSafeProjectPath(rel);
      const stat = fs.statSync(target);
      if (stat.isDirectory()) {
        const entries = fs.readdirSync(target, { withFileTypes: true }).map((e) => ({
          name: e.name,
          isDirectory: e.isDirectory(),
        }));
        res.json({ isDirectory: true, path: rel, entries });
        return;
      }
      res.json({ isDirectory: false, path: rel, content: fs.readFileSync(target, 'utf8').slice(0, 50000) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر قراءة الملف.' });
    }
  });

  // --- Gemini Provider All-Models Catalog & Task Settings ---
  app.get('/api/gemini/models', async (_req, res) => {
    try {
      const catalog = await fetchAllGeminiProviderModels();
      res.json({
        ok: true,
        ...catalog,
        settings: getGeminiTaskSettings(),
      });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'تعذر جلب قائمة نماذج Gemini من المزوّد.';
      const isAuthError =
        rawMessage.includes('PERMISSION_DENIED') ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('401') ||
        rawMessage.includes('403');
      res.status(isAuthError ? 403 : 500).json({
        ok: false,
        error: isAuthError
          ? 'تم رفض مفتاح Gemini API أو أنه غير صالح. يرجى التحقق من GEMINI_API_KEY في Settings > Secrets.'
          : rawMessage,
      });
    }
  });

  app.get('/api/gemini/settings', (_req, res) => {
    const keyStatus = getGeminiApiKeyStatus();
    res.json({
      ok: true,
      configured: keyStatus.configured,
      keyStatus,
      settings: getGeminiTaskSettings(),
    });
  });

  app.post('/api/gemini/settings', (req, res) => {
    const updated = updateGeminiTaskSettings(req.body || {});
    res.json({ ok: true, settings: updated });
  });

  app.post('/api/gemini/settings/reset', (_req, res) => {
    const reset = resetGeminiTaskSettings();
    res.json({ ok: true, settings: reset });
  });

  app.post('/api/gemini/api-key', async (req, res) => {
    try {
      const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : '';
      const keyStatus = await setRuntimeGeminiApiKey(apiKey);
      res.json({ ok: true, configured: keyStatus.configured, keyStatus });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر اعتماد مفتاح Gemini API.',
      });
    }
  });

  app.delete('/api/gemini/api-key', (_req, res) => {
    const keyStatus = clearRuntimeGeminiApiKey();
    res.json({ ok: true, configured: keyStatus.configured, keyStatus });
  });

  // --- Persistent Conversation Logs ---
  app.get('/api/chat-logs', (req, res) => {
    try {
      const workspace = typeof req.query.workspace === 'string' ? req.query.workspace : 'all';
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const logs = listChatLogs({ workspace, q });
      res.json({ ok: true, count: logs.length, logs });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر قراءة السجلات.' });
    }
  });

  app.post('/api/chat-logs', (req, res) => {
    try {
      const body = req.body || {};
      const validWorkspaces = ['gemini-chat', 'midad', 'quran-assistant', 'sunnah-assistant', 'live-studio'];
      const workspace: ChatLogWorkspace = validWorkspaces.includes(body.workspace)
        ? body.workspace
        : 'gemini-chat';
      const log = upsertChatLog({
        id: typeof body.id === 'string' ? body.id : undefined,
        workspace,
        title: typeof body.title === 'string' ? body.title : undefined,
        model: typeof body.model === 'string' ? body.model : undefined,
        agent: typeof body.agent === 'string' ? body.agent : undefined,
        contextLabel: typeof body.contextLabel === 'string' ? body.contextLabel : undefined,
        messages: Array.isArray(body.messages) ? body.messages : [],
      });
      res.json({ ok: true, log });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر حفظ السجل.' });
    }
  });

  app.patch('/api/chat-logs/:id', (req, res) => {
    try {
      const body = req.body || {};
      const patch: { pinned?: boolean; title?: string } = {};
      if (typeof body.pinned === 'boolean') patch.pinned = body.pinned;
      if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
      const updated = patchChatLogById(req.params.id, patch);
      if (!updated) {
        return res.status(404).json({ ok: false, error: 'السجل غير موجود.' });
      }
      res.json({ ok: true, log: updated });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر تحديث السجل.' });
    }
  });

  app.delete('/api/chat-logs/:id', (req, res) => {
    try {
      const result = deleteChatLogById(req.params.id);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر حذف السجل.' });
    }
  });

  app.delete('/api/chat-logs', (req, res) => {
    try {
      const workspace = typeof req.query.workspace === 'string' ? req.query.workspace : 'all';
      const result = clearChatLogs(workspace);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'تعذر مسح السجلات.' });
    }
  });

  app.post('/api/gemini/task-test', async (req, res) => {
    try {
      const model = typeof req.body?.model === 'string' ? req.body.model : '';
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
      const result = await runGeminiTaskTest(model, prompt);
      res.json({ ok: true, ...result });
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : 'تعذر اختبار النموذج المختار.';
      const isAuthError =
        rawMessage.includes('PERMISSION_DENIED') ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('401') ||
        rawMessage.includes('403');
      res.status(isAuthError ? 403 : 500).json({
        ok: false,
        error: isAuthError
          ? 'تم رفض مفتاح Gemini API. يرجى التحقق من المفتاح في الإعدادات.'
          : rawMessage,
      });
    }
  });

  // --- Gemini All-Tools Advanced Chat (Professional SSE) ---
  app.post('/api/gemini/tools-chat/stream', async (req, res) => {
    req.setTimeout(0);
    const body = req.body || {};
    await handleGeminiAllToolsSseStream(
      {
        model: typeof body.model === 'string' ? body.model : undefined,
        thinkingLevel: typeof body.thinkingLevel === 'string' ? body.thinkingLevel : undefined,
        systemInstruction: typeof body.systemInstruction === 'string' ? body.systemInstruction : undefined,
        enabledTools: body.enabledTools && typeof body.enabledTools === 'object' ? body.enabledTools : undefined,
        enabledIslamicTools:
          body.enabledIslamicTools && typeof body.enabledIslamicTools === 'object'
            ? body.enabledIslamicTools
            : undefined,
        userLocation: body.userLocation && typeof body.userLocation === 'object' ? body.userLocation : undefined,
        messages: Array.isArray(body.messages) ? body.messages : [],
      },
      req,
      res,
    );
  });

  // --- Gemini TTS Server Proxy Route (Audio Generation Only) ---
  app.post('/api/gemini/tts', async (req, res) => {
    try {
      const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const cleanText = sanitizeTextForTts(rawText) || rawText;
      if (!cleanText) {
        res.status(400).json({ ok: false, error: 'النص مطلوب لتشغيل القارئ الصوتي.' });
        return;
      }

      const client = getGeminiBetaClient();
      if (!client) {
        res.status(500).json({
          ok: false,
          error: 'مفتاح Gemini API غير مضبوط في الخادم. يرجى إضافته من الإعدادات أو ضبط GEMINI_API_KEY.',
        });
        return;
      }

      const geminiSettings = getGeminiTaskSettings();
      const requestedVoice =
        typeof req.body?.voiceName === 'string' && req.body.voiceName.trim()
          ? req.body.voiceName.trim()
          : geminiSettings.ttsVoice || 'Kore';
      const voiceName = requestedVoice;
      const primaryModel =
        typeof req.body?.model === 'string' && req.body.model.trim()
          ? req.body.model.trim()
          : geminiSettings.ttsPrimaryModel || 'gemini-3.8-flash-tts';
      const fallbackModel = geminiSettings.ttsFallbackModel || 'gemini-3.8-flash-lite-tts';

      const generateAudioForModel = async (model: string) => {
        const response = await client.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: 'Clear, natural Arabic reading',
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const audioPart = response.candidates?.[0]?.content?.parts?.find((part) => Boolean(part.inlineData?.data));
        const audioBase64 = audioPart?.inlineData?.data;
        if (!audioBase64) {
          throw new Error(`النموذج ${model} لم يرجع بيانات صوتية.`);
        }
        return {
          audioBase64,
          mimeType: audioPart?.inlineData?.mimeType || 'audio/wav',
          model,
        };
      };

      let result: { audioBase64: string; mimeType: string; model: string };
      try {
        result = await generateAudioForModel(primaryModel);
      } catch (primaryErr) {
        if (fallbackModel && fallbackModel !== primaryModel) {
          console.warn(`Primary TTS model ${primaryModel} failed, falling back to ${fallbackModel}:`, primaryErr);
          result = await generateAudioForModel(fallbackModel);
        } else {
          throw primaryErr;
        }
      }

      res.json({
        ok: true,
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        model: result.model,
        voiceName,
      });
    } catch (err) {
      console.error('[Gemini TTS] Audio generation failed:', err);
      const rawMessage = err instanceof Error ? err.message : 'فشل توليد الصوت من Gemini TTS.';
      const isAuthError =
        rawMessage.includes('PERMISSION_DENIED') ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('401') ||
        rawMessage.includes('403');
      res.status(isAuthError ? 403 : 500).json({
        ok: false,
        error: isAuthError
          ? 'تم رفض مفتاح Gemini API أو أنه غير صالح. يرجى التحقق من GEMINI_API_KEY في Settings > Secrets.'
          : rawMessage,
      });
    }
  });

  // --- Gemini Live Status Endpoint ---
  app.get('/api/gemini/live/status', (_req, res) => {
    const geminiSettings = getGeminiTaskSettings();
    const keyStatus = getGeminiApiKeyStatus();
    res.json({
      ok: true,
      configured: keyStatus.configured,
      keyStatus,
      models: {
        chat: geminiSettings.liveChatModel,
        translate: geminiSettings.liveTranslateModel,
      },
      settings: geminiSettings,
    });
  });

  // --- Islamic & Quranic Workspaces REST API ---
  app.use('/api/islamic', createIslamicApiRouter());

  const httpServer = http.createServer(app);

  // --- Vite Middleware (Dev) or Static Dist (Prod) ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(PROJECT_ROOT, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (staticRes, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('.webmanifest')
          ) {
            staticRes.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            staticRes.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            staticRes.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server: httpServer,
          port: 0,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const liveWss = new WebSocketServer({ noServer: true });

  const sendWsJson = (ws: WebSocket, payload: Record<string, unknown>) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  liveWss.on('connection', async (clientWs, req) => {
    const parsedUrl = new URL(req.url || '/api/gemini/live', 'http://localhost');
    const mode = parsedUrl.searchParams.get('mode') === 'translate' ? 'translate' : 'chat';
    const targetLanguage = (parsedUrl.searchParams.get('targetLanguage') || 'en').slice(0, 16);
    const geminiSettings = getGeminiTaskSettings();
    const requestedVoice =
      parsedUrl.searchParams.get('voiceName') ||
      (mode === 'translate' ? geminiSettings.liveTranslateVoice || 'mirror' : geminiSettings.liveChatVoice || 'Zephyr');

    const liveClient = getGeminiBetaClient();
    if (!liveClient) {
      sendWsJson(clientWs, {
        type: 'error',
        message: 'مفتاح Gemini API غير مضبوط في الخادم. يرجى إضافته من الإعدادات أو ضبط GEMINI_API_KEY.',
      });
      clientWs.close();
      return;
    }

    const requestedModel = parsedUrl.searchParams.get('model')?.trim();
    const modelName =
      requestedModel ||
      (mode === 'translate'
        ? geminiSettings.liveTranslateModel || 'gemini-4-live-translate'
        : geminiSettings.liveChatModel || 'gemini-4-live');
    let clientClosed = false;
    let liveSession: Awaited<ReturnType<typeof liveClient.live.connect>> | null = null;

    clientWs.on('close', () => {
      clientClosed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close error
      }
      liveSession = null;
    });

    clientWs.on('message', (raw) => {
      if (!liveSession || clientClosed) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          data?: string;
          text?: string;
          mimeType?: string;
        };
        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (mode === 'chat' && msg.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: msg.mimeType || 'image/jpeg' },
          });
        } else if (mode === 'chat' && msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendRealtimeInput({
            text: msg.text.trim(),
          });
        }
      } catch {
        // ignore malformed frames
      }
    });

    try {
      const liveConfig: Record<string, unknown> =
        mode === 'translate'
          ? {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              translationConfig: {
                targetLanguageCode: targetLanguage,
                echoTargetLanguage: false,
              },
              ...(requestedVoice && requestedVoice !== 'mirror'
                ? {
                    speechConfig: {
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: requestedVoice } },
                    },
                  }
                : {}),
            }
          : {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: requestedVoice || 'Zephyr',
                  },
                },
              },
              systemInstruction:
                'أنت مساعد صوتي طبيعي وذكي في منصة مداد الرحمن. استجب بإيجاز ووضوح وبنبرة طبيعية باللغة التي يتحدث بها المستخدم، وعلّق بدقة عند استلام لقطات كاميرا في الوقت الفعلي.',
            };

      const session = await liveClient.live.connect({
        model: modelName,
        config: liveConfig as any,
        callbacks: {
          onopen: () => {
            sendWsJson(clientWs, {
              type: 'ready',
              model: modelName,
              mode,
              targetLanguage: mode === 'translate' ? targetLanguage : undefined,
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientClosed) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendWsJson(clientWs, {
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              sendWsJson(clientWs, {
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendWsJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }
            if (content?.interrupted) {
              sendWsJson(clientWs, { type: 'interrupted' });
            }
            if (content?.turnComplete) {
              sendWsJson(clientWs, { type: 'turnComplete' });
            }
          },
          onerror: (err: unknown) => {
            console.error(`[Gemini Live ${modelName}] Session error:`, err);
            const rawErr = err instanceof Error ? err.message : 'حدث خطأ في جلسة Gemini Live.';
            sendWsJson(clientWs, { type: 'error', message: rawErr });
          },
          onclose: (event: { reason?: string; code?: number }) => {
            if (!clientClosed) {
              sendWsJson(clientWs, {
                type: 'closed',
                code: event?.code,
                reason: event?.reason || '',
              });
              clientWs.close();
            }
          },
        },
      });

      if (clientClosed) {
        session.close();
        return;
      }
      liveSession = session;
    } catch (err) {
      console.error(`[Gemini Live ${modelName}] Connection failed:`, err);
      const rawMessage = err instanceof Error ? err.message : 'تعذر بدء جلسة Gemini Live.';
      const isAuthError =
        rawMessage.includes('PERMISSION_DENIED') ||
        rawMessage.includes('API_KEY_INVALID') ||
        rawMessage.includes('401') ||
        rawMessage.includes('403');
      sendWsJson(clientWs, {
        type: 'error',
        message: isAuthError
          ? 'تم رفض مفتاح Gemini API. يرجى التحقق من GEMINI_API_KEY في Settings > Secrets.'
          : rawMessage,
      });
      clientWs.close();
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/api/gemini/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    }
  });

  function listenWithRetry(currentPort: number, attempts = 0): void {
    const onListening = () => {
      console.log(`[Midad Local] Server running on http://127.0.0.1:${currentPort} (bound ${host}:${currentPort})`);
      void initOpenCodeRuntime(currentPort)
        .then(() => ensureMidadMcpRegistered(currentPort))
        .then((res) => {
          if (res.registered) {
            console.log(`[Midad MCP] Registered midad_tools with OpenCode serve on http://127.0.0.1:4096/mcp -> port ${currentPort}`);
          } else if (res.error) {
            console.warn(`[Midad MCP] Could not register midad_tools:`, res.error);
          }
        })
        .catch((err) => {
          console.warn('[Midad Local] Background OpenCode init error:', err instanceof Error ? err.message : err);
        });
    };

    const onError = (err: any) => {
      httpServer.removeListener('listening', onListening);
      if (err && err.code === 'EADDRINUSE' && attempts < 5) {
        console.warn(`[Midad Local] Port ${currentPort} is in use, trying port ${currentPort + 1} ...`);
        listenWithRetry(currentPort + 1, attempts + 1);
      } else {
        console.error(`[Midad Local] Server error on port ${currentPort}:`, err);
        process.exit(1);
      }
    };

    httpServer.once('listening', onListening);
    httpServer.once('error', onError);
    httpServer.listen(currentPort, host);
  }

  listenWithRetry(port);
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
