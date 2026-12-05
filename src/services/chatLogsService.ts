export type ChatLogWorkspace =
  | 'gemini-chat'
  | 'midad'
  | 'quran-assistant'
  | 'sunnah-assistant'
  | 'live-studio';

export type ChatLogWorkspaceFilter =
  | 'all'
  | 'gemini-chat'
  | 'midad'
  | 'islamic-assistant'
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

export async function fetchChatLogs(params?: {
  workspace?: ChatLogWorkspaceFilter;
  q?: string;
}): Promise<ConversationLogRecord[]> {
  const sp = new URLSearchParams();
  if (params?.workspace && params.workspace !== 'all') {
    sp.set('workspace', params.workspace);
  }
  if (params?.q && params.q.trim()) {
    sp.set('q', params.q.trim());
  }
  const qs = sp.toString();
  const resp = await fetch(`/api/chat-logs${qs ? `?${qs}` : ''}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر قراءة سجلات المحادثات.');
  }
  return Array.isArray(json.logs) ? (json.logs as ConversationLogRecord[]) : [];
}

export async function upsertChatLog(input: {
  id?: string;
  workspace: ChatLogWorkspace;
  title?: string;
  model?: string;
  agent?: string;
  contextLabel?: string;
  messages: unknown[];
}): Promise<ConversationLogRecord> {
  const resp = await fetch('/api/chat-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر حفظ سجل المحادثة.');
  }
  return json.log as ConversationLogRecord;
}

export async function patchChatLog(
  id: string,
  patch: { pinned?: boolean; title?: string },
): Promise<ConversationLogRecord> {
  const resp = await fetch(`/api/chat-logs/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(patch),
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر تحديث السجل.');
  }
  return json.log as ConversationLogRecord;
}

export async function deleteChatLog(id: string): Promise<{ deleted: boolean; remaining: number }> {
  const resp = await fetch(`/api/chat-logs/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر حذف السجل.');
  }
  return { deleted: Boolean(json.deleted), remaining: Number(json.remaining || 0) };
}

export async function clearAllChatLogs(
  workspace: ChatLogWorkspaceFilter = 'all',
): Promise<{ deletedCount: number; remaining: number }> {
  const sp = new URLSearchParams();
  if (workspace && workspace !== 'all') {
    sp.set('workspace', workspace);
  }
  const qs = sp.toString();
  const resp = await fetch(`/api/chat-logs${qs ? `?${qs}` : ''}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const json = await resp.json();
  if (!resp.ok || !json.ok) {
    throw new Error(json.error || 'تعذر مسح السجلات.');
  }
  return { deletedCount: Number(json.deletedCount || 0), remaining: Number(json.remaining || 0) };
}

const WORKSPACE_AR_LABELS: Record<string, string> = {
  'gemini-chat': 'محادثة Gemini',
  midad: 'OpenCode',
  'quran-assistant': 'مساعد القرآن',
  'sunnah-assistant': 'مساعد السنة والموسوعة',
  'live-studio': 'الصوت المباشر',
};

export function buildChatLogMarkdown(log: ConversationLogRecord): string {
  const lines: string[] = [
    `# ${log.title}`,
    `- القسم: ${WORKSPACE_AR_LABELS[log.workspace] || log.workspace}`,
    `- النموذج: ${log.model}`,
    log.contextLabel ? `- السياق: ${log.contextLabel}` : '',
    `- التحديث: ${new Date(log.updatedAt).toLocaleString('ar-EG')}`,
    `- عدد الرسائل: ${log.messagesCount} · الرموز: ${log.totalTokens}`,
    '',
    '---',
    '',
  ].filter(Boolean);

  for (const m of log.messages) {
    const roleLabel = m.role === 'user' ? 'المستخدم' : m.role === 'assistant' ? 'المساعد' : 'النظام';
    lines.push(`### ${roleLabel} (${new Date(m.createdAt).toLocaleTimeString('ar-EG')})`);
    if (m.thinking) {
      lines.push(`<details><summary>مسار التفكير</summary>\n\n${m.thinking}\n\n</details>`);
    }
    lines.push(m.content || '');
    if (m.toolInvocations && m.toolInvocations.length > 0) {
      lines.push(`\n**الأدوات:** ${m.toolInvocations.map((t) => `${t.label} (${t.status})`).join('، ')}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}
