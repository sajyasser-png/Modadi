import fs from 'node:fs';
import path from 'node:path';
import { SHARED_DIR } from './opencodeRuntime.ts';

export const CHAT_LOGS_PATH = path.join(SHARED_DIR, 'chat-logs.json');

export type ChatLogWorkspace =
  | 'gemini-chat'
  | 'midad'
  | 'quran-assistant'
  | 'sunnah-assistant'
  | 'live-studio';

export interface StoredChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  model?: string;
  agent?: string;
  createdAt: string;
  attachmentsMeta?: Array<{ name: string; mimeType: string }>;
  toolInvocations?: Array<{
    callId: string;
    name: string;
    label: string;
    args?: Record<string, unknown>;
    status: 'running' | 'done' | 'error';
    durationMs?: number;
    summary?: string;
  }>;
  codeBlocks?: Array<{
    phase: 'code' | 'result';
    language?: string;
    code?: string;
    outcome?: string;
    output?: string;
  }>;
  grounding?: {
    webSources: Array<{ title: string; uri: string }>;
    searchQueries: string[];
    urlContexts: Array<{ url: string; status: string }>;
    mapPlaces: Array<{ title: string; uri: string; snippet?: string }>;
  };
  artifacts?: Array<{
    id: string;
    kind: string;
    title: string;
    mimeType?: string;
    text?: string;
    meta?: Record<string, unknown>;
    dataUrl?: string;
  }>;
  parts?: Array<{
    id: string;
    tool: string;
    status: string;
    input?: Record<string, unknown>;
    output?: string;
  }>;
  sources?: Array<{ title: string; url: string; snippet?: string }>;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    thoughtTokens?: number;
    totalTokens?: number;
    durationMs?: number;
  };
}

export interface ConversationLogRecord {
  id: string;
  workspace: ChatLogWorkspace;
  title: string;
  customTitle?: boolean;
  pinned?: boolean;
  model: string;
  agent?: string;
  contextLabel?: string;
  messagesCount: number;
  totalTokens: number;
  toolCallsCount: number;
  createdAt: string;
  updatedAt: string;
  messages: StoredChatMessage[];
}

interface ChatLogsFile {
  version: number;
  updatedAt: string;
  logs: ConversationLogRecord[];
}

function ensureDir(): void {
  if (!fs.existsSync(SHARED_DIR)) {
    fs.mkdirSync(SHARED_DIR, { recursive: true });
  }
}

function sanitizeStoredMessages(messages: unknown[]): StoredChatMessage[] {
  if (!Array.isArray(messages)) return [];
  return messages.slice(-120).map((raw: any) => {
    const attachmentsMeta = Array.isArray(raw?.attachmentsMeta)
      ? raw.attachmentsMeta.slice(0, 8)
      : Array.isArray(raw?.attachments)
      ? raw.attachments.slice(0, 8).map((a: any) => ({
          name: String(a?.name || 'file'),
          mimeType: String(a?.mimeType || 'application/octet-stream'),
        }))
      : undefined;

    const artifacts = Array.isArray(raw?.artifacts)
      ? raw.artifacts.slice(0, 8).map((art: any) => ({
          id: String(art?.id || ''),
          kind: String(art?.kind || 'research'),
          title: String(art?.title || ''),
          mimeType: art?.mimeType ? String(art.mimeType) : undefined,
          text: typeof art?.text === 'string' ? art.text.slice(0, 4000) : undefined,
          meta: art?.meta && typeof art.meta === 'object' ? art.meta : undefined,
          // Keep small inline media URLs safely capped under 180KB so log JSON remains snappy
          dataUrl:
            typeof art?.dataUrl === 'string' && art.dataUrl.length <= 180_000
              ? art.dataUrl
              : undefined,
        }))
      : undefined;

    return {
      id: String(raw?.id || `msg-${Date.now()}`),
      role: raw?.role === 'assistant' || raw?.role === 'system' ? raw.role : 'user',
      content: String(raw?.content || '').slice(0, 40_000),
      thinking: typeof raw?.thinking === 'string' && raw.thinking ? raw.thinking.slice(0, 20_000) : undefined,
      model: typeof raw?.model === 'string' ? raw.model : undefined,
      agent: typeof raw?.agent === 'string' ? raw.agent : undefined,
      createdAt: typeof raw?.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
      attachmentsMeta,
      toolInvocations: Array.isArray(raw?.toolInvocations) ? raw.toolInvocations.slice(0, 30) : undefined,
      codeBlocks: Array.isArray(raw?.codeBlocks) ? raw.codeBlocks.slice(0, 20) : undefined,
      grounding: raw?.grounding && typeof raw.grounding === 'object' ? raw.grounding : undefined,
      artifacts,
      parts: Array.isArray(raw?.parts) ? raw.parts.slice(0, 20) : undefined,
      sources: Array.isArray(raw?.sources) ? raw.sources.slice(0, 20) : undefined,
      usage: raw?.usage && typeof raw.usage === 'object' ? raw.usage : undefined,
    };
  });
}

function readLogsFile(): ChatLogsFile {
  ensureDir();
  try {
    if (fs.existsSync(CHAT_LOGS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CHAT_LOGS_PATH, 'utf8')) as Partial<ChatLogsFile>;
      if (Array.isArray(parsed.logs)) {
        return {
          version: Number(parsed.version || 1),
          updatedAt: String(parsed.updatedAt || new Date().toISOString()),
          logs: parsed.logs,
        };
      }
    }
  } catch {
    // recover gracefully
  }
  return { version: 1, updatedAt: new Date().toISOString(), logs: [] };
}

function writeLogsFile(data: ChatLogsFile): void {
  ensureDir();
  const tmpPath = `${CHAT_LOGS_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, CHAT_LOGS_PATH);
}

export function listChatLogs(params?: { workspace?: string; q?: string }): ConversationLogRecord[] {
  const file = readLogsFile();
  let list = [...file.logs];

  const ws = String(params?.workspace || '').trim();
  if (ws && ws !== 'all') {
    if (ws === 'islamic-assistant') {
      list = list.filter((l) => l.workspace === 'quran-assistant' || l.workspace === 'sunnah-assistant');
    } else {
      list = list.filter((l) => l.workspace === ws);
    }
  }

  const q = String(params?.q || '').trim().toLowerCase();
  if (q) {
    list = list.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        (l.contextLabel || '').toLowerCase().includes(q) ||
        l.model.toLowerCase().includes(q) ||
        l.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }

  list.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
  return list;
}

export function upsertChatLog(input: {
  id?: string;
  workspace: ChatLogWorkspace;
  title?: string;
  model?: string;
  agent?: string;
  contextLabel?: string;
  messages: unknown[];
}): ConversationLogRecord {
  const file = readLogsFile();
  const now = new Date().toISOString();
  const cleanMessages = sanitizeStoredMessages(input.messages);

  const firstUser = cleanMessages.find((m) => m.role === 'user')?.content?.trim() || '';
  const derivedTitle =
    (typeof input.title === 'string' && input.title.trim()) ||
    firstUser.split('\n')[0].slice(0, 72) ||
    'محادثة جديدة';

  const totalTokens = cleanMessages.reduce((acc, m) => acc + Number(m.usage?.totalTokens || 0), 0);
  const toolCallsCount = cleanMessages.reduce(
    (acc, m) => acc + Number(m.toolInvocations?.length || 0) + Number(m.parts?.length || 0),
    0,
  );

  const id =
    typeof input.id === 'string' && input.id.trim()
      ? input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '')
      : `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const existingIdx = file.logs.findIndex((l) => l.id === id);
  const existing = existingIdx >= 0 ? file.logs[existingIdx] : null;
  const resolvedTitle =
    existing?.customTitle && !input.title
      ? existing.title
      : derivedTitle;

  const record: ConversationLogRecord = {
    id,
    workspace: input.workspace,
    title: resolvedTitle,
    customTitle: existing?.customTitle,
    pinned: existing?.pinned,
    model: String(input.model || 'gemini-4-hydrogen'),
    agent: input.agent ? String(input.agent) : undefined,
    contextLabel: input.contextLabel ? String(input.contextLabel).slice(0, 120) : undefined,
    messagesCount: cleanMessages.length,
    totalTokens,
    toolCallsCount,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    messages: cleanMessages,
  };

  if (existingIdx >= 0) {
    file.logs[existingIdx] = record;
  } else {
    file.logs.unshift(record);
  }

  // Keep most recent 200 conversation logs
  file.logs = file.logs.slice(0, 200);
  file.updatedAt = now;
  writeLogsFile(file);
  return record;
}

export function patchChatLogById(
  id: string,
  patch: { pinned?: boolean; title?: string },
): ConversationLogRecord | null {
  const file = readLogsFile();
  const idx = file.logs.findIndex((l) => l.id === id);
  if (idx < 0) return null;

  const current = file.logs[idx];
  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim()
      ? patch.title.trim().slice(0, 120)
      : current.title;

  const updated: ConversationLogRecord = {
    ...current,
    pinned: typeof patch.pinned === 'boolean' ? patch.pinned : current.pinned,
    title: nextTitle,
    customTitle:
      typeof patch.title === 'string' && patch.title.trim() ? true : current.customTitle,
    updatedAt: new Date().toISOString(),
  };

  file.logs[idx] = updated;
  file.updatedAt = updated.updatedAt;
  writeLogsFile(file);
  return updated;
}

export function deleteChatLogById(id: string): { deleted: boolean; remaining: number } {
  const file = readLogsFile();
  const before = file.logs.length;
  file.logs = file.logs.filter((l) => l.id !== id);
  if (file.logs.length !== before) {
    file.updatedAt = new Date().toISOString();
    writeLogsFile(file);
  }
  return { deleted: file.logs.length !== before, remaining: file.logs.length };
}

export function clearChatLogs(workspace?: string): { deletedCount: number; remaining: number } {
  const file = readLogsFile();
  const before = file.logs.length;
  const ws = String(workspace || '').trim();
  if (!ws || ws === 'all') {
    file.logs = [];
  } else if (ws === 'islamic-assistant') {
    file.logs = file.logs.filter((l) => l.workspace !== 'quran-assistant' && l.workspace !== 'sunnah-assistant');
  } else {
    file.logs = file.logs.filter((l) => l.workspace !== ws);
  }
  const deletedCount = before - file.logs.length;
  if (deletedCount > 0) {
    file.updatedAt = new Date().toISOString();
    writeLogsFile(file);
  }
  return { deletedCount, remaining: file.logs.length };
}
