import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import {
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
  type Tool,
} from '@google/genai';
import { getGeminiBetaClient, getGeminiTaskSettings } from './geminiConfig.ts';
import {
  addSharedMessage,
  PROJECT_ROOT,
  readSharedBoard,
  resolveSafeProjectPath,
  upsertSharedMarker,
  validateServerUrl,
} from './opencodeRuntime.ts';
import {
  ALL_ISLAMIC_TOOL_KEYS,
  buildIslamicFunctionDeclarations,
  executeQuranSunnahTool,
  ISLAMIC_TOOL_LABELS_AR,
  isIslamicToolEnabled,
  isIslamicToolFunction,
  type IslamicToolKey,
} from './quranSunnahTools.ts';

export type GeminiToolKey =
  | 'googleSearch'
  | 'urlContext'
  | 'codeExecution'
  | 'googleMaps'
  | 'generateImage'
  | 'generateMusic'
  | 'generateVideo'
  | 'synthesizeSpeech'
  | 'embedContent'
  | 'calibratedDecision'
  | 'deepResearch'
  | 'antigravityAgent'
  | 'workspaceTools';

export const ALL_GEMINI_TOOL_KEYS: GeminiToolKey[] = [
  'googleSearch',
  'urlContext',
  'codeExecution',
  'googleMaps',
  'generateImage',
  'generateMusic',
  'generateVideo',
  'synthesizeSpeech',
  'embedContent',
  'calibratedDecision',
  'deepResearch',
  'antigravityAgent',
  'workspaceTools',
];

export interface GeminiToolsChatAttachment {
  name: string;
  mimeType: string;
  dataBase64: string;
}

export interface GeminiToolsChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
  attachments?: GeminiToolsChatAttachment[];
}

export interface GeminiToolsChatRequest {
  model?: string;
  thinkingLevel?: string;
  systemInstruction?: string;
  enabledTools?: Partial<Record<GeminiToolKey, boolean>>;
  enabledIslamicTools?: Partial<Record<IslamicToolKey, boolean>>;
  userLocation?: { latitude: number; longitude: number };
  messages: GeminiToolsChatMessageInput[];
}

export interface ChatArtifactPayload {
  id: string;
  kind: 'image' | 'audio' | 'video' | 'decision' | 'embedding' | 'map' | 'research';
  title: string;
  mimeType?: string;
  dataUrl?: string;
  text?: string;
  meta?: Record<string, unknown>;
}

const TOOL_LABELS_AR: Record<string, string> = {
  googleSearch: 'بحث Google المباشر',
  google_search_grounding: 'بحث Google المباشر',
  urlContext: 'تحليل الروابط (URL Context)',
  codeExecution: 'تنفيذ بايثون (Code Execution)',
  google_maps_grounding: 'خرائط Google والأماكن',
  generate_image: 'توليد وتعديل الصور (Nano Banana)',
  generate_music_lyria: 'تأليف الموسيقى (Lyria)',
  generate_video_omni: 'توليد الفيديو (Omni Flash)',
  synthesize_speech_tts: 'القارئ الصوتي (Gemini TTS)',
  compute_embeddings: 'التضمين الدلالي (Embeddings)',
  calibrated_decision: 'تقييم القرارات (Decisions API)',
  run_deep_research_agent: 'وكيل البحث العميق (Deep Research)',
  run_antigravity_agent: 'وكيل Antigravity',
  workspace_read_or_grep: 'قراءة والبحث في ملفات المشروع',
  web_search: 'بحث الويب المباشر (web_search)',
  fetch: 'جلب صفحة أو رابط (fetch)',
  read_file: 'قراءة ملف (read_file)',
  list_files: 'استعراض الملفات (list_files)',
  grep_search: 'البحث في الشيفرة (grep_search)',
  shared_space: 'المساحة المشتركة (shared_space)',
  get_current_time: 'الوقت والتاريخ (get_current_time)',
  calculate: 'حاسبة رياضية (calculate)',
  ...ISLAMIC_TOOL_LABELS_AR,
};

function isEnabled(map: Partial<Record<GeminiToolKey, boolean>> | undefined, key: GeminiToolKey): boolean {
  if (!map) return true;
  return map[key] !== false;
}

function buildFunctionDeclarations(enabledTools: Partial<Record<GeminiToolKey, boolean>> | undefined): FunctionDeclaration[] {
  const decls: FunctionDeclaration[] = [];

  if (isEnabled(enabledTools, 'googleSearch')) {
    decls.push({
      name: 'google_search_grounding',
      description:
        'Search the live web using Google Search grounding for recent events, facts, news, prices, or citations.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Clear web search query.' },
        },
        required: ['query'],
      },
    });
  }

  if (isEnabled(enabledTools, 'googleMaps')) {
    decls.push({
      name: 'google_maps_grounding',
      description:
        'Search real-world places, restaurants, landmarks, addresses, distances, and reviews via Google Maps grounding.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Natural language places/geography search query.' },
          latitude: { type: Type.NUMBER, description: 'Optional latitude near user.' },
          longitude: { type: Type.NUMBER, description: 'Optional longitude near user.' },
        },
        required: ['query'],
      },
    });
  }

  if (isEnabled(enabledTools, 'generateImage')) {
    decls.push({
      name: 'generate_image',
      description:
        'Generate a new image from a text prompt using Gemini image models (gemini-3.1-flash-lite-image or gemini-nano-banana-2.1).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING, description: 'Detailed visual description for image generation.' },
          aspectRatio: {
            type: Type.STRING,
            description: 'Aspect ratio: 1:1, 16:9, 9:16, 4:3, or 3:4.',
          },
          highQuality: {
            type: Type.BOOLEAN,
            description: 'Set true for gemini-nano-banana-2.1 high-resolution generation.',
          },
        },
        required: ['prompt'],
      },
    });
  }

  if (isEnabled(enabledTools, 'generateMusic')) {
    decls.push({
      name: 'generate_music_lyria',
      description: 'Generate an original music track (and optional lyrics) using Lyria.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING, description: 'Musical style, mood, instruments, and tempo.' },
          fullTrack: { type: Type.BOOLEAN, description: 'False for 30s clip (default), true for full track.' },
        },
        required: ['prompt'],
      },
    });
  }

  if (isEnabled(enabledTools, 'generateVideo')) {
    decls.push({
      name: 'generate_video_omni',
      description: 'Generate a short video clip from a text prompt using gemini-omni-1.2-flash.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          prompt: { type: Type.STRING, description: 'Cinematic video scene prompt.' },
          aspectRatio: { type: Type.STRING, description: '16:9 or 9:16.' },
          duration: { type: Type.STRING, description: 'Duration like 5s or 10s.' },
        },
        required: ['prompt'],
      },
    });
  }

  if (isEnabled(enabledTools, 'synthesizeSpeech')) {
    decls.push({
      name: 'synthesize_speech_tts',
      description: 'Generate spoken audio narration (WAV) from text using Gemini TTS.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING, description: 'Text to read aloud.' },
          voiceName: { type: Type.STRING, description: 'Optional prebuilt voice ID such as Kore, Zephyr, Puck.' },
        },
        required: ['text'],
      },
    });
  }

  if (isEnabled(enabledTools, 'embedContent')) {
    decls.push({
      name: 'compute_embeddings',
      description:
        'Compute semantic vector embeddings with gemini-embedding-2 for a text, or compare cosine similarity between two texts.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          textA: { type: Type.STRING, description: 'Primary text to embed.' },
          textB: { type: Type.STRING, description: 'Optional second text to compute cosine similarity.' },
        },
        required: ['textA'],
      },
    });
  }

  if (isEnabled(enabledTools, 'calibratedDecision')) {
    decls.push({
      name: 'calibrated_decision',
      description:
        'Run calibrated yes/no (noul), single-select (choice), or rubric scoring (score) evaluation using gemini-decision-1.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          inputText: { type: Type.STRING, description: 'Context/input text to evaluate.' },
          questionType: { type: Type.STRING, description: 'One of: noul, choice, score.' },
          instructions: { type: Type.STRING, description: 'Exact evaluation question.' },
          optionsJson: {
            type: Type.STRING,
            description:
              'Optional JSON string for choice criteria object {key: desc} or score array [level1, level2, ...].',
          },
        },
        required: ['inputText', 'questionType', 'instructions'],
      },
    });
  }

  if (isEnabled(enabledTools, 'deepResearch')) {
    decls.push({
      name: 'run_deep_research_agent',
      description:
        'Delegate an exhaustive multi-source research synthesis task to the Deep Research Agent (deep-research-preview-04-2026).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Comprehensive research question or brief.' },
        },
        required: ['query'],
      },
    });
  }

  if (isEnabled(enabledTools, 'antigravityAgent')) {
    decls.push({
      name: 'run_antigravity_agent',
      description:
        'Delegate complex sandboxed coding or autonomous multi-step problem solving to Antigravity Agent (antigravity-preview-09-2026).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          task: { type: Type.STRING, description: 'Task description for the autonomous agent.' },
        },
        required: ['task'],
      },
    });
  }

  if (isEnabled(enabledTools, 'workspaceTools')) {
    decls.push({
      name: 'workspace_read_or_grep',
      description: 'List directory contents, read a workspace file, or search text inside project source files.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'list | read | grep' },
          targetPath: { type: Type.STRING, description: 'Relative workspace path (e.g. package.json or src).' },
          pattern: { type: Type.STRING, description: 'Text pattern when action is grep.' },
        },
        required: ['action'],
      },
    });
  }

  return decls;
}

function buildFallbackFunctionDeclarations(
  enabledTools: Partial<Record<GeminiToolKey, boolean>> | undefined,
  all13Disabled: boolean,
): FunctionDeclaration[] {
  const decls: FunctionDeclaration[] = [];

  if (all13Disabled || !isEnabled(enabledTools, 'googleSearch')) {
    decls.push({
      name: 'web_search',
      description:
        'Search the live web for up-to-date information, news, documentation, or facts and return titles, URLs, and snippets.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          query: { type: Type.STRING, description: 'Search query in Arabic or English.' },
          maxResults: { type: Type.INTEGER, description: 'Maximum number of results to return (1-10, default 6).' },
        },
        required: ['query'],
      },
    });

    decls.push({
      name: 'get_current_time',
      description: 'Get the current server date and time in ISO, UTC, and requested IANA time zone.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          timeZone: { type: Type.STRING, description: 'Optional IANA time zone such as Asia/Riyadh or UTC.' },
        },
      },
    });
  }

  if (all13Disabled || !isEnabled(enabledTools, 'urlContext')) {
    decls.push({
      name: 'fetch',
      description:
        'Fetch an http:// or https:// web page, API endpoint, or JSON/text resource and return its extracted readable content and status.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING, description: 'Full http:// or https:// URL to fetch.' },
          method: { type: Type.STRING, description: 'Optional HTTP method: GET (default) or HEAD.' },
          maxChars: { type: Type.INTEGER, description: 'Maximum characters to return (default 12000, max 30000).' },
        },
        required: ['url'],
      },
    });
  }

  if (all13Disabled || !isEnabled(enabledTools, 'workspaceTools')) {
    decls.push({
      name: 'read_file',
      description: 'Read a file inside the local project workspace (with optional line range).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          path: { type: Type.STRING, description: 'Relative workspace file path (e.g. package.json or src/App.tsx).' },
          startLine: { type: Type.INTEGER, description: 'Optional 1-based start line.' },
          endLine: { type: Type.INTEGER, description: 'Optional 1-based end line.' },
        },
        required: ['path'],
      },
    });

    decls.push({
      name: 'list_files',
      description: 'List files and directories inside the local project workspace.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          path: { type: Type.STRING, description: 'Relative directory path (defaults to ".").' },
          recursive: { type: Type.BOOLEAN, description: 'Set true to recursively list files.' },
        },
      },
    });

    decls.push({
      name: 'grep_search',
      description: 'Search for a text pattern inside local project workspace source files.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          pattern: { type: Type.STRING, description: 'Text substring to search for (case-insensitive).' },
          path: { type: Type.STRING, description: 'Optional relative directory or file path (defaults to ".").' },
        },
        required: ['pattern'],
      },
    });

    decls.push({
      name: 'shared_space',
      description: 'Read or update the shared workspace board (.midad-shared/board.json) messages and markers.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: 'read | post_message | upsert_marker' },
          content: { type: Type.STRING, description: 'Message content when action is post_message.' },
          title: { type: Type.STRING, description: 'Marker title when action is upsert_marker.' },
          status: { type: Type.STRING, description: 'active | pending | resolved when action is upsert_marker.' },
          note: { type: Type.STRING, description: 'Marker note when action is upsert_marker.' },
        },
        required: ['action'],
      },
    });
  }

  if (all13Disabled || !isEnabled(enabledTools, 'codeExecution')) {
    decls.push({
      name: 'calculate',
      description:
        'Evaluate a mathematical expression safely (supports +, -, *, /, %, ^, parentheses, sqrt, abs, round, floor, ceil, sin, cos, tan, log, log10, exp, pow, min, max, pi, e).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          expression: { type: Type.STRING, description: 'Math expression to compute.' },
        },
        required: ['expression'],
      },
    });
  }

  return decls;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCharCode(code) : '';
    });
}

function extractReadableTextFromHtml(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|hr)\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|aside|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title, text };
}

function unwrapDuckDuckGoUrl(rawHref: string): string {
  const decoded = decodeHtmlEntities(rawHref).trim();
  const normalized = decoded.startsWith('//') ? `https:${decoded}` : decoded;
  try {
    const parsed = new URL(normalized, 'https://duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    if (uddg) return decodeURIComponent(uddg);
    return parsed.toString();
  } catch {
    return normalized;
  }
}

async function performServerWebSearch(
  query: string,
  maxResults = 6,
): Promise<{
  results: Array<{ title: string; url: string; snippet: string }>;
  engine: string;
}> {
  const limit = Math.max(1, Math.min(10, Math.floor(maxResults || 6)));
  const results: Array<{ title: string; url: string; snippet: string }> = [];
  const seenUrls = new Set<string>();

  const pushResult = (title: string, url: string, snippet: string) => {
    const cleanUrl = url.trim();
    if (!cleanUrl || (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://'))) return;
    if (seenUrls.has(cleanUrl)) return;
    seenUrls.add(cleanUrl);
    results.push({
      title: decodeHtmlEntities(title.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) || cleanUrl,
      url: cleanUrl,
      snippet: decodeHtmlEntities(snippet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()),
    });
  };

  // 1. DuckDuckGo HTML Search
  try {
    const resp = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (resp.ok) {
      const html = await resp.text();
      const blocks = html.split(/<div[^>]+class="[^"]*result__body[^"]*"[^>]*>/i).slice(1);
      for (const block of blocks) {
        if (results.length >= limit) break;
        const linkMatch = block.match(/<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        const snipMatch = block.match(/<(?:a|div)[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
        const url = unwrapDuckDuckGoUrl(linkMatch[1]);
        pushResult(linkMatch[2], url, snipMatch ? snipMatch[1] : '');
      }
      if (results.length > 0) {
        return { results: results.slice(0, limit), engine: 'duckduckgo-html' };
      }
    }
  } catch {
    // continue to fallbacks
  }

  // 2. DuckDuckGo Instant Answer API
  try {
    const resp = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      {
        headers: { Accept: 'application/json', 'User-Agent': 'Midad-WebSearch/1.0' },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (resp.ok) {
      const data = (await resp.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string; Topics?: Array<{ Text?: string; FirstURL?: string }> }>;
      };
      if (data.AbstractURL && data.AbstractText) {
        pushResult(data.Heading || query, data.AbstractURL, data.AbstractText);
      }
      for (const topic of data.RelatedTopics || []) {
        if (results.length >= limit) break;
        if (topic.FirstURL && topic.Text) {
          pushResult(topic.Text.slice(0, 80), topic.FirstURL, topic.Text);
        } else if (Array.isArray(topic.Topics)) {
          for (const sub of topic.Topics) {
            if (results.length >= limit) break;
            if (sub.FirstURL && sub.Text) {
              pushResult(sub.Text.slice(0, 80), sub.FirstURL, sub.Text);
            }
          }
        }
      }
    }
  } catch {
    // continue to Wikipedia fallback
  }

  // 3. Wikipedia Search API (Arabic + English)
  if (results.length < limit) {
    const hasArabic = /[\u0600-\u06FF]/.test(query);
    const langs = hasArabic ? ['ar', 'en'] : ['en', 'ar'];
    for (const lang of langs) {
      if (results.length >= limit) break;
      try {
        const apiUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query,
        )}&srlimit=${limit}&format=json&utf8=1`;
        const resp = await fetch(apiUrl, {
          headers: { Accept: 'application/json', 'User-Agent': 'Midad-WebSearch/1.0' },
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            query?: { search?: Array<{ title: string; snippet?: string; pageid?: number }> };
          };
          for (const item of json.query?.search || []) {
            if (results.length >= limit) break;
            const pageUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`;
            pushResult(item.title, pageUrl, item.snippet || '');
          }
        }
      } catch {
        // ignore wiki error
      }
    }
  }

  return {
    results: results.slice(0, limit),
    engine: results.length > 0 ? 'web-search-fallback' : 'none',
  };
}

function evaluateMathExpression(expr: string): number {
  const cleaned = expr.trim();
  if (!cleaned || cleaned.length > 500) {
    throw new Error('التعبير الرياضي فارغ أو طويل جداً.');
  }

  type Token =
    | { type: 'num'; value: number }
    | { type: 'ident'; value: string }
    | { type: 'op'; value: string }
    | { type: 'paren'; value: '(' | ')' }
    | { type: 'comma' };

  const tokens: Token[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const match = cleaned.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!match) throw new Error(`رقم غير صالح قرب "${cleaned.slice(i, i + 10)}"`);
      tokens.push({ type: 'num', value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const match = cleaned.slice(i).match(/^[a-zA-Z_][a-zA-Z0-9_]*/);
      if (!match) throw new Error(`معرّف غير صالح قرب "${ch}"`);
      tokens.push({ type: 'ident', value: match[0].toLowerCase() });
      i += match[0].length;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    if ('+-*/%^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`رمز غير مدعوم في التعبير الرياضي: "${ch}"`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpr = (): number => parseAddSub();

  const parseAddSub = (): number => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseMulDiv = (): number => {
    let left = parsePower();
    while (peek()?.type === 'op' && (peek() as { value: string }).value.match(/^[*/%]$/)) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) throw new Error('القسمة على صفر غير مسموحة.');
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek()?.type === 'op' && ((peek() as { value: string }).value === '+' || (peek() as { value: string }).value === '-')) {
      const op = (consume() as { value: string }).value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    const tok = peek();
    if (!tok) throw new Error('تعبير رياضي غير مكتمل.');

    if (tok.type === 'num') {
      consume();
      return tok.value;
    }

    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const val = parseExpr();
      const closing = consume();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new Error('قوس إغلاق مفقود.');
      }
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.value;
      if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
        consume();
        const fnArgs: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          while (true) {
            fnArgs.push(parseExpr());
            if (peek()?.type === 'comma') {
              consume();
            } else {
              break;
            }
          }
        }
        const closing = consume();
        if (!closing || closing.type !== 'paren' || closing.value !== ')') {
          throw new Error(`قوس إغلاق مفقود للدالة ${name}`);
        }
        const fns: Record<string, (...a: number[]) => number> = {
          sqrt: (x) => Math.sqrt(x),
          abs: (x) => Math.abs(x),
          round: (x) => Math.round(x),
          floor: (x) => Math.floor(x),
          ceil: (x) => Math.ceil(x),
          sin: (x) => Math.sin(x),
          cos: (x) => Math.cos(x),
          tan: (x) => Math.tan(x),
          asin: (x) => Math.asin(x),
          acos: (x) => Math.acos(x),
          atan: (x) => Math.atan(x),
          log: (x) => Math.log(x),
          ln: (x) => Math.log(x),
          log10: (x) => Math.log10(x),
          log2: (x) => Math.log2(x),
          exp: (x) => Math.exp(x),
          pow: (a, b) => Math.pow(a, b),
          min: (...a) => Math.min(...a),
          max: (...a) => Math.max(...a),
        };
        const fn = fns[name];
        if (!fn) throw new Error(`دالة غير معروفة: ${name}`);
        return fn(...fnArgs);
      }

      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (name === 'tau') return Math.PI * 2;
      throw new Error(`ثابت غير معروف: ${name}`);
    }

    throw new Error('صيغة تعبير رياضي غير صالحة.');
  };

  const result = parseExpr();
  if (pos < tokens.length) {
    throw new Error('رموز إضافية غير متوقعة في نهاية التعبير.');
  }
  if (!Number.isFinite(result)) {
    throw new Error('النتيجة الرياضية غير منتهية أو غير معرّفة.');
  }
  return result;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('403')) {
    return 'تم رفض المفتاح أو تنقصه الصلاحيات لهذه الميزة. يرجى التحقق من GEMINI_API_KEY في Settings > Secrets.';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'تم تجاوز حد الحصة (Quota) لهذا النموذج. قد يتطلب مفتاحاً مدفوعاً في Settings > Secrets.';
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return `النموذج المطلوب غير متاح حالياً عبر هذه الواجهة: ${raw}`;
  }
  return raw;
}

async function executeOrchestratorFunction(
  name: string,
  args: Record<string, unknown>,
  userLocation?: { latitude: number; longitude: number },
): Promise<{
  responsePayload: Record<string, unknown>;
  summary: string;
  artifact?: ChatArtifactPayload;
  mapPlaces?: Array<{ title: string; uri: string; snippet?: string }>;
  webSources?: Array<{ title: string; uri: string }>;
  urlContexts?: Array<{ url: string; status: string }>;
  searchQueries?: string[];
  error?: string;
}> {
  if (isIslamicToolFunction(name)) {
    return await executeQuranSunnahTool(name, args, userLocation);
  }

  // --- Standard Local/Server Tools (available even when all 13 Gemini tools are disabled) ---
  if (name === 'web_search') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('يرجى تحديد نص البحث في web_search.');
    const maxResults = typeof args.maxResults === 'number' ? args.maxResults : 6;
    const { results, engine } = await performServerWebSearch(query, maxResults);
    const webSources = results.map((r) => ({ title: r.title, uri: r.url }));
    return {
      responsePayload: {
        ok: true,
        query,
        engine,
        count: results.length,
        results,
      },
      summary: `نتائج web_search (${results.length} نتيجة عبر ${engine})`,
      webSources,
      searchQueries: [query],
    };
  }

  if (name === 'fetch') {
    const rawUrl = String(args.url || '').trim();
    if (!rawUrl) throw new Error('الرابط مطلوب لأداة fetch.');
    const parsed = validateServerUrl(rawUrl, false);
    const method = String(args.method || 'GET').toUpperCase() === 'HEAD' ? 'HEAD' : 'GET';
    const maxChars = Math.max(500, Math.min(30000, Number(args.maxChars || 12000)));

    const resp = await fetch(parsed.toString(), {
      method,
      headers: {
        'User-Agent': 'Midad-Workspace-Fetcher/1.0',
        Accept: 'text/html,application/json,text/plain,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });

    // Re-validate final URL after any redirects against SSRF
    validateServerUrl(resp.url || parsed.toString(), false);

    const contentType = resp.headers.get('content-type') || 'text/plain';
    const finalUrl = resp.url || parsed.toString();

    if (method === 'HEAD') {
      return {
        responsePayload: {
          ok: resp.ok,
          status: resp.status,
          statusText: resp.statusText,
          url: finalUrl,
          contentType,
          contentLength: resp.headers.get('content-length') || undefined,
        },
        summary: `فحص HEAD للرابط (${resp.status})`,
        urlContexts: [{ url: finalUrl, status: resp.ok ? 'SUCCESS' : `HTTP_${resp.status}` }],
      };
    }

    const rawText = (await resp.text()).slice(0, 1_500_000);
    let title = '';
    let content = rawText;

    if (contentType.toLowerCase().includes('html')) {
      const extracted = extractReadableTextFromHtml(rawText);
      title = extracted.title;
      content = extracted.text;
    } else if (contentType.toLowerCase().includes('json')) {
      try {
        content = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        content = rawText;
      }
    }

    const truncated = content.length > maxChars;
    const clippedContent = content.slice(0, maxChars);

    return {
      responsePayload: {
        ok: resp.ok,
        status: resp.status,
        statusText: resp.statusText,
        url: finalUrl,
        contentType,
        title: title || undefined,
        content: clippedContent,
        truncated,
      },
      summary: `تم جلب ${finalUrl} (${resp.status} · ${clippedContent.length} حرفاً)`,
      urlContexts: [{ url: finalUrl, status: resp.ok ? 'SUCCESS' : `HTTP_${resp.status}` }],
    };
  }

  if (name === 'read_file') {
    const rel = String(args.path || 'package.json').trim();
    const resolved = resolveSafeProjectPath(rel);
    if (!fs.existsSync(resolved)) {
      throw new Error(`الملف غير موجود: ${rel}`);
    }
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      const entries = fs.readdirSync(resolved, { withFileTypes: true }).slice(0, 100).map((e) => ({
        name: e.name,
        type: e.isDirectory() ? 'dir' : 'file',
      }));
      return {
        responsePayload: { ok: true, isDirectory: true, path: rel, entries },
        summary: `استعراض المجلد ${rel} (${entries.length} عنصر)`,
      };
    }
    const lines = fs.readFileSync(resolved, 'utf8').split('\n');
    const startLine = Math.max(1, Number(args.startLine || 1));
    const endLine = Math.min(lines.length, Number(args.endLine || Math.min(lines.length, startLine + 249)));
    const slice = lines.slice(startLine - 1, endLine).join('\n').slice(0, 20000);
    return {
      responsePayload: {
        ok: true,
        path: path.relative(PROJECT_ROOT, resolved) || rel,
        totalLines: lines.length,
        startLine,
        endLine,
        content: slice,
      },
      summary: `قراءة ${rel} (أسطر ${startLine}-${endLine})`,
    };
  }

  if (name === 'list_files') {
    const rel = String(args.path || '.').trim();
    const recursive = Boolean(args.recursive);
    const resolved = resolveSafeProjectPath(rel);
    if (!fs.existsSync(resolved)) {
      throw new Error(`المسار غير موجود: ${rel}`);
    }
    const entries: Array<{ path: string; type: 'dir' | 'file' }> = [];
    const walk = (dir: string) => {
      if (entries.length >= 120) return;
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === 'dist' || e.name === '.git') continue;
        const full = path.join(dir, e.name);
        const relItem = path.relative(PROJECT_ROOT, full) || e.name;
        entries.push({ path: relItem, type: e.isDirectory() ? 'dir' : 'file' });
        if (entries.length >= 120) return;
        if (recursive && e.isDirectory()) {
          walk(full);
        }
      }
    };
    walk(resolved);
    return {
      responsePayload: { ok: true, root: rel, count: entries.length, entries },
      summary: `قائمة الملفات في ${rel} (${entries.length} عنصر)`,
    };
  }

  if (name === 'grep_search') {
    const pattern = String(args.pattern || '').trim().toLowerCase();
    if (!pattern) throw new Error('نص البحث مطلوب لأداة grep_search.');
    const rel = String(args.path || '.').trim();
    const resolved = resolveSafeProjectPath(rel);
    const hits: Array<{ file: string; line: number; text: string }> = [];
    const scanFile = (filePath: string) => {
      if (hits.length >= 40) return;
      try {
        const lines = fs.readFileSync(filePath, 'utf8').split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(pattern)) {
            hits.push({
              file: path.relative(PROJECT_ROOT, filePath),
              line: i + 1,
              text: lines[i].trim().slice(0, 160),
            });
            if (hits.length >= 40) return;
          }
        }
      } catch {
        // skip unreadable file
      }
    };
    const walk = (dir: string) => {
      if (hits.length >= 40) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|js|jsx|json|css|md|html|yml|yaml|sh)$/i.test(entry.name)) {
          scanFile(full);
        }
      }
    };
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      scanFile(resolved);
    } else {
      walk(resolved);
    }
    return {
      responsePayload: { ok: true, pattern, count: hits.length, hits },
      summary: `نتائج grep_search: ${hits.length} مطابقة للنمط "${pattern}"`,
    };
  }

  if (name === 'shared_space') {
    const action = String(args.action || 'read').trim();
    if (action === 'post_message') {
      const content = String(args.content || '').trim();
      if (!content) throw new Error('محتوى الرسالة مطلوب للنشر في المساحة المشتركة.');
      const board = addSharedMessage({
        author: 'Gemini',
        role: 'assistant',
        model: getGeminiTaskSettings().taskExecutionModel,
        content,
        tags: ['gemini'],
      });
      return {
        responsePayload: { ok: true, messagesCount: board.messages.length, updatedAt: board.updatedAt },
        summary: `تم النشر في المساحة المشتركة (${board.messages.length} رسالة)`,
      };
    }
    if (action === 'upsert_marker') {
      const title = String(args.title || '').trim();
      if (!title) throw new Error('عنوان المؤشر مطلوب.');
      const status =
        args.status === 'pending' || args.status === 'resolved' ? args.status : 'active';
      const board = upsertSharedMarker({
        title,
        status,
        owner: 'Gemini',
        note: String(args.note || ''),
      });
      return {
        responsePayload: { ok: true, markersCount: board.markers.length, updatedAt: board.updatedAt },
        summary: `تم تحديث مؤشر المساحة المشتركة (${title})`,
      };
    }
    const board = readSharedBoard();
    return {
      responsePayload: { ok: true, board },
      summary: `قراءة المساحة المشتركة (${board.markers.length} مؤشر · ${board.messages.length} رسالة)`,
    };
  }

  if (name === 'get_current_time') {
    const now = new Date();
    const tz = typeof args.timeZone === 'string' && args.timeZone.trim() ? args.timeZone.trim() : 'UTC';
    let formatted = now.toISOString();
    try {
      formatted = new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
        timeZone: tz,
        dateStyle: 'full',
        timeStyle: 'long',
      }).format(now);
    } catch {
      formatted = now.toUTCString();
    }
    return {
      responsePayload: {
        ok: true,
        iso: now.toISOString(),
        unixMs: now.getTime(),
        timeZone: tz,
        formatted,
      },
      summary: `الوقت الحالي (${tz}): ${formatted}`,
    };
  }

  if (name === 'calculate') {
    const expression = String(args.expression || '').trim();
    const value = evaluateMathExpression(expression);
    return {
      responsePayload: { ok: true, expression, result: value },
      summary: `${expression} = ${value}`,
    };
  }

  const client = getGeminiBetaClient();
  if (!client) {
    throw new Error('مفتاح Gemini API غير مضبوط في الخادم. يرجى إضافته من الإعدادات أو ضبط GEMINI_API_KEY.');
  }
  const settings = getGeminiTaskSettings();

  if (name === 'google_search_grounding') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('يرجى تحديد نص البحث في Google.');
    const resp = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: query,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    const groundingMeta: any = resp.candidates?.[0]?.groundingMetadata;
    const chunks = groundingMeta?.groundingChunks ?? [];
    const webSources = chunks
      .map((c: any) => (c?.web?.uri ? { title: String(c.web.title || c.web.uri), uri: String(c.web.uri) } : null))
      .filter((x: any): x is { title: string; uri: string } => Boolean(x));
    const searchQueries = Array.isArray(groundingMeta?.webSearchQueries)
      ? groundingMeta.webSearchQueries.map(String)
      : [query];

    return {
      responsePayload: {
        answer: resp.text || '',
        sources: webSources,
      },
      summary: `نتائج Google Search (${webSources.length} مصدراً)`,
      webSources,
      searchQueries,
    };
  }

  if (name === 'google_maps_grounding') {
    const query = String(args.query || '').trim();
    if (!query) throw new Error('يرجى تحديد نص البحث لخرائط Google.');
    const lat = typeof args.latitude === 'number' ? args.latitude : userLocation?.latitude;
    const lng = typeof args.longitude === 'number' ? args.longitude : userLocation?.longitude;

    const resp = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: query,
      config: {
        tools: [{ googleMaps: {} }],
        ...(typeof lat === 'number' && typeof lng === 'number'
          ? {
              toolConfig: {
                retrievalConfig: {
                  latLng: { latitude: lat, longitude: lng },
                },
              },
            }
          : {}),
      },
    });

    const chunks = resp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const mapPlaces = chunks
      .map((c: any) => {
        if (!c?.maps) return null;
        const snippet = c.maps.placeAnswerSources?.reviewSnippets?.[0]?.content;
        return {
          title: String(c.maps.title || 'موقع على الخريطة'),
          uri: String(c.maps.uri || ''),
          snippet: snippet ? String(snippet) : undefined,
        };
      })
      .filter((x): x is { title: string; uri: string; snippet: string | undefined } => Boolean(x && x.uri));

    return {
      responsePayload: {
        answer: resp.text || '',
        places: mapPlaces,
      },
      summary: `تم العثور على ${mapPlaces.length} موقعاً عبر خرائط Google`,
      mapPlaces,
      artifact: {
        id: `art-map-${Date.now()}`,
        kind: 'map',
        title: `نتائج خرائط Google: ${query}`,
        text: resp.text || '',
        meta: { places: mapPlaces },
      },
    };
  }

  if (name === 'generate_image') {
    const prompt = String(args.prompt || '').trim();
    if (!prompt) throw new Error('وصف الصورة مطلوب.');
    const aspectRatio = String(args.aspectRatio || '1:1');
    const model = args.highQuality ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

    const resp = await client.models.generateContent({
      model,
      contents: { parts: [{ text: prompt }] },
      config: {
        imageConfig: {
          aspectRatio,
          ...(model === 'gemini-nano-banana-2.1' ? { imageSize: '1K' } : {}),
        },
      },
    });

    let dataUrl = '';
    let mimeType = 'image/png';
    let caption = '';
    for (const part of resp.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data && !dataUrl) {
        mimeType = part.inlineData.mimeType || 'image/png';
        dataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
      } else if (part.text) {
        caption += part.text;
      }
    }
    if (!dataUrl) {
      throw new Error(`النموذج ${model} لم يُرجع صورة.`);
    }

    return {
      responsePayload: {
        ok: true,
        model,
        aspectRatio,
        caption: caption || 'تم توليد الصورة بنجاح وعرضها للمستخدم.',
      },
      summary: `تم توليد صورة (${model} · ${aspectRatio})`,
      artifact: {
        id: `art-img-${Date.now()}`,
        kind: 'image',
        title: prompt.slice(0, 80),
        mimeType,
        dataUrl,
        text: caption || undefined,
        meta: { model, aspectRatio },
      },
    };
  }

  if (name === 'generate_music_lyria') {
    const prompt = String(args.prompt || '').trim();
    if (!prompt) throw new Error('وصف المقطوعة الموسيقية مطلوب.');
    const model = args.fullTrack ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
    const stream = await client.models.generateContentStream({
      model,
      contents: prompt,
    });
    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';
    for await (const chunk of stream) {
      for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) lyrics += part.text;
      }
    }
    if (audioChunks.length === 0) {
      throw new Error(`النموذج ${model} لم يرجع بيانات صوتية.`);
    }
    const dataUrl = `data:${mimeType};base64,${Buffer.concat(audioChunks).toString('base64')}`;
    return {
      responsePayload: { ok: true, model, mimeType, lyrics },
      summary: `تم تأليف المقطوعة الصوتية عبر ${model}`,
      artifact: {
        id: `art-music-${Date.now()}`,
        kind: 'audio',
        title: `مقطوعة Lyria: ${prompt.slice(0, 60)}`,
        mimeType,
        dataUrl,
        text: lyrics || undefined,
        meta: { model },
      },
    };
  }

  if (name === 'generate_video_omni') {
    const prompt = String(args.prompt || '').trim();
    if (!prompt) throw new Error('وصف الفيديو مطلوب.');
    const aspect_ratio = args.aspectRatio === '9:16' ? '9:16' : '16:9';
    const duration = typeof args.duration === 'string' && /^\d+s$/.test(args.duration) ? args.duration : '5s';
    const interaction = await client.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: prompt,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio,
          duration,
          resolution: '720p',
        } as any,
      },
      { timeout: 300000 },
    );
    const videoPart = interaction.output_video;
    if (!videoPart?.data) {
      throw new Error('لم يُرجع نموذج Omni فيديو جاهز.');
    }
    const mimeType = videoPart.mime_type || 'video/mp4';
    const dataUrl = `data:${mimeType};base64,${videoPart.data}`;
    return {
      responsePayload: { ok: true, model: 'gemini-omni-1.2-flash', aspect_ratio, duration },
      summary: `تم توليد فيديو (${duration} · ${aspect_ratio})`,
      artifact: {
        id: `art-vid-${Date.now()}`,
        kind: 'video',
        title: prompt.slice(0, 70),
        mimeType,
        dataUrl,
        meta: { model: 'gemini-omni-1.2-flash', aspect_ratio, duration },
      },
    };
  }

  if (name === 'synthesize_speech_tts') {
    const text = String(args.text || '').trim();
    if (!text) throw new Error('النص المطلوب تحويله لكلام فارغ.');
    const voiceName = String(args.voiceName || settings.ttsVoice || 'Kore');
    const primaryModel = settings.ttsPrimaryModel || 'gemini-3.8-flash-tts';
    const fallbackModel = settings.ttsFallbackModel || 'gemini-3.8-flash-lite-tts';

    const synth = async (model: string) => {
      const resp = await client.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text }] }],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
        },
      });
      const audioPart = resp.candidates?.[0]?.content?.parts?.find((p) => Boolean(p.inlineData?.data));
      if (!audioPart?.inlineData?.data) throw new Error(`لا توجد بيانات صوتية من ${model}`);
      return {
        model,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
        base64: audioPart.inlineData.data,
      };
    };

    let audioRes;
    try {
      audioRes = await synth(primaryModel);
    } catch {
      audioRes = await synth(fallbackModel);
    }
    const dataUrl = `data:${audioRes.mimeType};base64,${audioRes.base64}`;
    return {
      responsePayload: { ok: true, model: audioRes.model, voiceName },
      summary: `تم توليد مقطع صوتي بصوت ${voiceName}`,
      artifact: {
        id: `art-tts-${Date.now()}`,
        kind: 'audio',
        title: `نطق صوتي (${voiceName})`,
        mimeType: audioRes.mimeType,
        dataUrl,
        text,
        meta: { model: audioRes.model, voiceName },
      },
    };
  }

  if (name === 'compute_embeddings') {
    const textA = String(args.textA || '').trim();
    const textB = typeof args.textB === 'string' ? args.textB.trim() : '';
    if (!textA) throw new Error('النص الأول مطلوب لحساب التضمين.');
    const [resA, resB] = await Promise.all([
      client.models.embedContent({ model: 'gemini-embedding-2', contents: textA }),
      textB ? client.models.embedContent({ model: 'gemini-embedding-2', contents: textB }) : Promise.resolve(null),
    ]);
    const vecA = resA.embeddings?.[0]?.values ?? [];
    const vecB = resB?.embeddings?.[0]?.values ?? [];
    const similarity = textB && vecA.length && vecB.length ? cosineSimilarity(vecA, vecB) : undefined;
    return {
      responsePayload: {
        model: 'gemini-embedding-2',
        dimensions: vecA.length,
        sampleValues: vecA.slice(0, 8),
        similarity,
      },
      summary:
        typeof similarity === 'number'
          ? `تشابه المتجهات: ${(similarity * 100).toFixed(2)}% (${vecA.length} بُعد)`
          : `تم حساب متجه التضمين (${vecA.length} بُعد)`,
      artifact: {
        id: `art-emb-${Date.now()}`,
        kind: 'embedding',
        title: 'تحليل التضمين الدلالي (gemini-embedding-2)',
        meta: {
          dimensions: vecA.length,
          similarity,
          preview: vecA.slice(0, 8).map((n) => Number(n.toFixed(4))),
        },
      },
    };
  }

  if (name === 'calibrated_decision') {
    const inputText = String(args.inputText || '').trim();
    const instructions = String(args.instructions || '').trim();
    const qType = args.questionType === 'choice' || args.questionType === 'score' ? args.questionType : 'noul';
    if (!inputText || !instructions) throw new Error('النص والتعليمات مطلوبان لأداة القرار.');

    let questionSpec: Record<string, unknown> = { type: qType, instructions };
    if (qType === 'choice') {
      let criteria: Record<string, string> = { option_a: 'الخيار الأول', option_b: 'الخيار الثاني' };
      if (typeof args.optionsJson === 'string' && args.optionsJson.trim()) {
        try {
          const parsed = JSON.parse(args.optionsJson);
          if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') criteria = parsed;
        } catch {
          // keep default
        }
      }
      questionSpec = { type: 'choice', instructions, criteria };
    } else if (qType === 'score') {
      let criteria: string[] = ['منخفض', 'متوسط', 'مرتفع'];
      if (typeof args.optionsJson === 'string' && args.optionsJson.trim()) {
        try {
          const parsed = JSON.parse(args.optionsJson);
          if (Array.isArray(parsed) && parsed.length >= 2) criteria = parsed.map(String);
        } catch {
          // keep default
        }
      }
      questionSpec = { type: 'score', instructions, criteria };
    }

    const decisionRes = await client.decisions.create({
      model: 'gemini-decision-1',
      input: inputText,
      questions: {
        evaluation: questionSpec as any,
      },
    });

    const ans = decisionRes.answers?.evaluation;
    return {
      responsePayload: { model: 'gemini-decision-1', answer: ans ?? null },
      summary: `تقييم القرار عبر gemini-decision-1`,
      artifact: {
        id: `art-dec-${Date.now()}`,
        kind: 'decision',
        title: instructions,
        meta: { answer: ans ?? null },
      },
    };
  }

  if (name === 'run_deep_research_agent' || name === 'run_antigravity_agent') {
    const isResearch = name === 'run_deep_research_agent';
    const agentModel = isResearch ? 'deep-research-preview-04-2026' : 'antigravity-preview-09-2026';
    const prompt = String(args.query || args.task || '').trim();
    if (!prompt) throw new Error('يرجى تمرير نص المهمة للوكيل.');

    const interaction = await client.interactions.create(
      {
        model: agentModel,
        input: prompt,
        ...(isResearch ? {} : { environment: 'remote' }),
      } as any,
      { timeout: 180000 },
    );

    let fullOutput = '';
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const c of step.content ?? []) {
          if (c.type === 'text' && c.text) fullOutput += c.text;
        }
      }
    }
    if (!fullOutput && interaction.output_text) {
      fullOutput = interaction.output_text;
    }

    return {
      responsePayload: { model: agentModel, output: fullOutput.slice(0, 12000) },
      summary: `اكتمل تنفيذ الوكيل (${agentModel})`,
      artifact: {
        id: `art-agent-${Date.now()}`,
        kind: 'research',
        title: isResearch ? 'تقرير البحث العميق' : 'مخرجات وكيل Antigravity',
        text: fullOutput,
        meta: { model: agentModel, stepsCount: interaction.steps?.length ?? 0 },
      },
    };
  }

  if (name === 'workspace_read_or_grep') {
    const action = String(args.action || 'list');
    const rel = String(args.targetPath || '.');
    const resolved = resolveSafeProjectPath(rel);

    if (action === 'list') {
      const entries = fs.readdirSync(resolved, { withFileTypes: true }).slice(0, 80).map((e) => ({
        name: e.name,
        type: e.isDirectory() ? 'dir' : 'file',
      }));
      return {
        responsePayload: { path: path.relative(PROJECT_ROOT, resolved) || '.', entries },
        summary: `استعراض ${entries.length} عنصر في ${rel}`,
      };
    }

    if (action === 'read') {
      const stat = fs.statSync(resolved);
      if (stat.isDirectory()) {
        throw new Error('المسار المحدد مجلد وليس ملفاً.');
      }
      const text = fs.readFileSync(resolved, 'utf8').slice(0, 20000);
      return {
        responsePayload: { path: rel, content: text },
        summary: `قراءة الملف ${rel} (${text.length} حرفاً)`,
      };
    }

    // grep inside src/ or targetPath
    const pattern = String(args.pattern || '').toLowerCase();
    if (!pattern) throw new Error('نص البحث مطلوب لعملية grep.');
    const hits: Array<{ file: string; line: number; text: string }> = [];
    const walk = (dir: string) => {
      if (hits.length >= 30) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|js|json|css|md)$/i.test(entry.name)) {
          const lines = fs.readFileSync(full, 'utf8').split('\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(pattern)) {
              hits.push({ file: path.relative(PROJECT_ROOT, full), line: i + 1, text: lines[i].trim().slice(0, 140) });
              if (hits.length >= 30) return;
            }
          }
        }
      }
    };
    const rootTarget = fs.statSync(resolved).isDirectory() ? resolved : PROJECT_ROOT;
    walk(rootTarget);
    return {
      responsePayload: { pattern, count: hits.length, hits },
      summary: `تم العثور على ${hits.length} مطابقة للنمط "${pattern}"`,
    };
  }

  throw new Error(`أداة غير معروفة: ${name}`);
}

function resolveThinkingLevel(model: string, levelStr?: string): ThinkingLevel | undefined {
  const lower = model.toLowerCase();
  if (!lower.includes('gemini-4') && !lower.includes('gemini-3')) return undefined;
  if (!levelStr || levelStr === 'auto') return undefined;
  const upper = levelStr.toUpperCase();
  if (upper === 'XHIGH') {
    if (lower.includes('gemini-4-neon') || lower.includes('gemini-4-hydrogen')) {
      return 'XHIGH' as ThinkingLevel;
    }
    return ThinkingLevel.HIGH;
  }
  if (upper === 'HIGH') return ThinkingLevel.HIGH;
  if (upper === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (upper === 'LOW') return ThinkingLevel.LOW;
  if (upper === 'MINIMAL') {
    if (lower.includes('gemini-4-hydrogen') || lower.includes('gemini-4-neon') || lower.includes('gemini-4-carbon') || lower.includes('gemini-4-argon')) {
      return ThinkingLevel.LOW;
    }
    return ThinkingLevel.MINIMAL;
  }
  return undefined;
}

export async function handleGeminiAllToolsSseStream(
  payload: GeminiToolsChatRequest,
  req: Request,
  res: Response,
): Promise<void> {
  // Professional SSE Headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let seq = 0;
  let closed = false;
  const abortController = new AbortController();

  const writeSse = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    seq += 1;
    res.write(`id: ${seq}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(`: keepalive ${Date.now()}\n\n`);
    }
  }, 12000);

  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      clearInterval(heartbeat);
      abortController.abort();
    }
  });

  const startedAt = Date.now();
  const requestId = `gchat-${startedAt}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    const client = getGeminiBetaClient();
    if (!client) {
      writeSse('error', {
        code: 'MISSING_API_KEY',
        message: 'مفتاح Gemini API غير مضبوط في الخادم. يرجى إضافته من الإعدادات أو ضبط GEMINI_API_KEY.',
      });
      writeSse('done', { requestId, finishedAt: new Date().toISOString(), totalDurationMs: Date.now() - startedAt, toolCallsCount: 0 });
      clearInterval(heartbeat);
      res.end();
      return;
    }

    const settings = getGeminiTaskSettings();
    const model = (payload.model || settings.taskExecutionModel || 'gemini-4-hydrogen').trim();
    const enabledTools = payload.enabledTools;

    const activeToolNames = ALL_GEMINI_TOOL_KEYS.filter((k) => isEnabled(enabledTools, k));
    const all13Disabled = activeToolNames.length === 0;

    // Build Tools Array (Built-ins + Function Declarations for active Gemini Tools + Fallback Standard Tools when 13 tools are disabled)
    const modelLower = model.toLowerCase();
    const isGemma = modelLower.includes('gemma');
    const supportsBuiltIns =
      !isGemma &&
      (modelLower.includes('gemini-4') ||
        modelLower.includes('gemini-3') ||
        modelLower.includes('gemini-2.5') ||
        modelLower.includes('gemini-flash') ||
        modelLower.includes('gemini-pro'));

    const tools: Tool[] = [];
    if (supportsBuiltIns) {
      if (isEnabled(enabledTools, 'urlContext')) tools.push({ urlContext: {} });
      if (isEnabled(enabledTools, 'codeExecution')) tools.push({ codeExecution: {} });
    }

    const geminiFnDeclarations = isGemma ? [] : buildFunctionDeclarations(enabledTools);
    const fallbackFnDeclarations = isGemma ? [] : buildFallbackFunctionDeclarations(enabledTools, all13Disabled);
    const islamicFnDeclarations = isGemma ? [] : buildIslamicFunctionDeclarations(payload.enabledIslamicTools);
    const fnDeclarations = [...geminiFnDeclarations, ...fallbackFnDeclarations, ...islamicFnDeclarations];
    if (fnDeclarations.length > 0) {
      tools.push({ functionDeclarations: fnDeclarations });
    }

    const fallbackToolNames = fallbackFnDeclarations.map((d) => d.name).filter((n): n is string => Boolean(n));
    const activeIslamicToolKeys = ALL_ISLAMIC_TOOL_KEYS.filter((k) =>
      isIslamicToolEnabled(payload.enabledIslamicTools, k),
    );
    const activeIslamicToolNames = islamicFnDeclarations.map((d) => d.name).filter((n): n is string => Boolean(n));

    writeSse('session_start', {
      requestId,
      model,
      enabledTools: activeToolNames,
      enabledIslamicTools: activeIslamicToolNames,
      fallbackTools: fallbackToolNames,
      all13Disabled,
      thinkingLevel: payload.thinkingLevel || 'auto',
      startedAt: new Date().toISOString(),
    });

    // Special direct route if the user manually picked a Managed Agent (Antigravity / Deep Research) as the chat model
    if (model.includes('antigravity') || model.includes('deep-research')) {
      const lastUser = [...(payload.messages || [])].reverse().find((m) => m.role === 'user');
      const stream = await client.interactions.create({
        model,
        input: lastUser?.content || '',
        stream: true,
        ...(model.includes('antigravity') ? { environment: 'remote' } : {}),
      } as any);

      for await (const event of stream as unknown as AsyncIterable<any>) {
        if (closed) break;
        if (event.event_type === 'step.delta') {
          if (event.delta?.type === 'text' && event.delta.text) {
            writeSse('text_delta', { text: event.delta.text });
          } else if (event.delta?.type === 'thought' && event.delta.text) {
            writeSse('thought_delta', { text: event.delta.text });
          }
        } else if (event.event_type === 'step.start') {
          writeSse('tool_call', {
            callId: event.step?.id || `step-${Date.now()}`,
            name: event.step?.type || 'agent_step',
            label: event.step?.type || 'خطوة الوكيل',
            args: {},
          });
        } else if (event.event_type === 'interaction.completed') {
          writeSse('usage', {
            totalTokens: event.interaction?.usage?.total_tokens ?? 0,
            durationMs: Date.now() - startedAt,
            stepCount: 1,
          });
        }
      }

      writeSse('done', {
        requestId,
        finishedAt: new Date().toISOString(),
        totalDurationMs: Date.now() - startedAt,
        toolCallsCount: 0,
      });
      clearInterval(heartbeat);
      res.end();
      return;
    }

    const hasServerBuiltIns =
      supportsBuiltIns &&
      (isEnabled(enabledTools, 'urlContext') || isEnabled(enabledTools, 'codeExecution'));

    const contents: Content[] = (payload.messages || []).map((msg) => {
      const parts: Part[] = [];
      if (msg.attachments?.length) {
        for (const att of msg.attachments) {
          if (att.dataBase64 && att.mimeType) {
            parts.push({
              inlineData: {
                data: att.dataBase64,
                mimeType: att.mimeType,
              },
            });
          }
        }
      }
      if (msg.content?.trim()) {
        parts.push({ text: msg.content });
      }
      return {
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const thinkingLevel = resolveThinkingLevel(model, payload.thinkingLevel);
    const capabilityLines: string[] = [];
    if (isEnabled(enabledTools, 'googleSearch')) {
      capabilityLines.push('- ابحث في الويب مباشرة عبر google_search_grounding للمعلومات الحديثة والروابط.');
    } else if (fallbackToolNames.includes('web_search')) {
      capabilityLines.push('- ابحث في الويب مباشرة عبر أداة web_search للحصول على أحدث المعلومات والروابط.');
    }
    if (isEnabled(enabledTools, 'urlContext')) {
      capabilityLines.push('- اقرأ محتوى الروابط مباشرة عبر urlContext.');
    } else if (fallbackToolNames.includes('fetch')) {
      capabilityLines.push('- اجلب واقرأ أي صفحة ويب أو واجهة برمجية (http/https) مباشرة عبر أداة fetch.');
    }
    if (isEnabled(enabledTools, 'codeExecution')) {
      capabilityLines.push('- نفّذ الحسابات ومعالجة البيانات عبر codeExecution (Python).');
    } else if (fallbackToolNames.includes('calculate')) {
      capabilityLines.push('- نفّذ الحسابات الرياضية بدقة عبر أداة calculate.');
    }
    if (isEnabled(enabledTools, 'googleMaps')) {
      capabilityLines.push('- استدعِ خرائط Google للأماكن والمواقع عبر google_maps_grounding.');
    }
    if (
      isEnabled(enabledTools, 'generateImage') ||
      isEnabled(enabledTools, 'generateMusic') ||
      isEnabled(enabledTools, 'generateVideo') ||
      isEnabled(enabledTools, 'synthesizeSpeech')
    ) {
      capabilityLines.push(
        '- استدعِ أدوات الوسائط المفعّلة (generate_image / generate_music_lyria / generate_video_omni / synthesize_speech_tts) عند الحاجة.',
      );
    }
    if (
      isEnabled(enabledTools, 'embedContent') ||
      isEnabled(enabledTools, 'calibratedDecision') ||
      isEnabled(enabledTools, 'deepResearch') ||
      isEnabled(enabledTools, 'antigravityAgent')
    ) {
      capabilityLines.push(
        '- استدعِ الأدوات التحليلية والوكلاء المفعّلين (compute_embeddings / calibrated_decision / run_deep_research_agent / run_antigravity_agent).',
      );
    }
    if (isEnabled(enabledTools, 'workspaceTools')) {
      capabilityLines.push('- افحص ملفات المشروع عبر workspace_read_or_grep.');
    } else if (fallbackToolNames.includes('read_file')) {
      capabilityLines.push(
        '- استعرض واقرأ وابحث في ملفات المشروع والمساحة المشتركة عبر read_file و list_files و grep_search و shared_space.',
      );
    }
    if (fallbackToolNames.includes('get_current_time')) {
      capabilityLines.push('- احصل على التاريخ والوقت الحاليين عبر get_current_time.');
    }
    if (activeIslamicToolNames.length > 0) {
      capabilityLines.push(
        `- أدوات القرآن الكريم والسنة النبوية (مفتوحة المصدر) المفعّلة في هذه الجلسة (${activeIslamicToolKeys.length} أداة): ${activeIslamicToolNames.join('، ')}. استخدمها للتحقق من الآيات والتفسير والقراءات والإعراب والحديث والأذكار ومواقيت الصلاة والقبلة والأسماء الحسنى، واذكر اسم السورة ورقم الآية أو الكتاب ورقم الحديث والدرجة بدقة تامة دون اختلاق نصوص شرعية.`,
      );
    }

    const systemInstruction =
      payload.systemInstruction?.trim() ||
      `أنت المساعد الذكي في منصة مداد الرحمن ولديك صلاحية استدعاء الأدوات التالية المتاحة لك في هذه الجلسة:
${capabilityLines.join('\n')}
عند استلام نتائج أي أداة، قدّم إجابة عربية واضحة ودقيقة ومنسقة، واذكر المصادر والروابط الموثوقة أو مراجع القرآن والسنة الدقيقة.`;

    const maxTurns = 6;
    let totalToolCalls = 0;
    let cumulativeInputTokens = 0;
    let cumulativeOutputTokens = 0;
    let cumulativeThoughtTokens = 0;

    for (let step = 1; step <= maxTurns; step++) {
      if (closed) break;
      writeSse('turn_start', { step, model });

      const config: Record<string, unknown> = {
        systemInstruction,
        ...(tools.length > 0 ? { tools } : {}),
        ...(hasServerBuiltIns && fnDeclarations.length > 0
          ? { toolConfig: { includeServerSideToolInvocations: true } }
          : {}),
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
      };

      const stream = await client.models.generateContentStream({
        model,
        contents,
        config: config as any,
      });

      const modelParts: Part[] = [];
      const pendingFunctionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
      const webSourcesMap = new Map<string, { title: string; uri: string }>();
      const searchQueriesSet = new Set<string>();
      const urlContextsList: Array<{ url: string; status: string }> = [];

      for await (const chunk of stream) {
        if (closed) break;
        const candidate = chunk.candidates?.[0];
        const parts = candidate?.content?.parts ?? [];

        for (const part of parts) {
          modelParts.push(part);

          if ((part as any).thought && part.text) {
            writeSse('thought_delta', { text: part.text });
          } else if (part.text) {
            writeSse('text_delta', { text: part.text });
          }

          if (part.executableCode) {
            writeSse('code_execution', {
              phase: 'code',
              language: part.executableCode.language || 'PYTHON',
              code: part.executableCode.code || '',
            });
          }

          if (part.codeExecutionResult) {
            writeSse('code_execution', {
              phase: 'result',
              outcome: part.codeExecutionResult.outcome || 'OUTCOME_OK',
              output: part.codeExecutionResult.output || '',
            });
          }

          if (part.functionCall?.name) {
            pendingFunctionCalls.push({
              id: part.functionCall.id,
              name: part.functionCall.name,
              args: (part.functionCall.args as Record<string, unknown>) || {},
            });
          }
        }

        const groundingMeta: any = candidate?.groundingMetadata;
        if (groundingMeta) {
          if (Array.isArray(groundingMeta.webSearchQueries)) {
            for (const q of groundingMeta.webSearchQueries) {
              if (q) searchQueriesSet.add(String(q));
            }
          }
          if (Array.isArray(groundingMeta.groundingChunks)) {
            for (const ch of groundingMeta.groundingChunks) {
              if (ch?.web?.uri) {
                webSourcesMap.set(String(ch.web.uri), {
                  title: String(ch.web.title || ch.web.uri),
                  uri: String(ch.web.uri),
                });
              }
            }
          }
        }

        const urlMeta: any = (candidate as any)?.urlContextMetadata;
        if (urlMeta?.urlMetadata && Array.isArray(urlMeta.urlMetadata)) {
          for (const u of urlMeta.urlMetadata) {
            if (u?.retrievedUrl) {
              urlContextsList.push({
                url: String(u.retrievedUrl),
                status: String(u.urlRetrievalStatus || 'SUCCESS'),
              });
            }
          }
        }

        if (chunk.usageMetadata) {
          cumulativeInputTokens = chunk.usageMetadata.promptTokenCount ?? cumulativeInputTokens;
          cumulativeOutputTokens += chunk.usageMetadata.candidatesTokenCount ?? 0;
          cumulativeThoughtTokens += (chunk.usageMetadata as any).thoughtsTokenCount ?? 0;
        }
      }

      if (webSourcesMap.size > 0 || searchQueriesSet.size > 0 || urlContextsList.length > 0) {
        writeSse('grounding', {
          webSources: Array.from(webSourcesMap.values()),
          searchQueries: Array.from(searchQueriesSet),
          urlContexts: urlContextsList,
          mapPlaces: [],
        });
      }

      if (pendingFunctionCalls.length === 0) {
        break;
      }

      // Preserve exact model turn (including thoughtSignature & server-side toolCall parts)
      contents.push({ role: 'model', parts: modelParts });

      const functionResponseParts: Part[] = [];
      for (const fnCall of pendingFunctionCalls) {
        if (closed) break;
        totalToolCalls += 1;
        const callId = fnCall.id || `call-${Date.now()}-${totalToolCalls}`;
        const label = TOOL_LABELS_AR[fnCall.name] || fnCall.name;

        writeSse('tool_call', {
          callId,
          name: fnCall.name,
          label,
          args: fnCall.args,
        });

        const toolStart = Date.now();
        try {
          const outcome = await executeOrchestratorFunction(fnCall.name, fnCall.args, payload.userLocation);
          if (outcome.artifact) {
            writeSse('artifact', outcome.artifact);
          }
          if (
            (outcome.mapPlaces && outcome.mapPlaces.length > 0) ||
            (outcome.webSources && outcome.webSources.length > 0) ||
            (outcome.urlContexts && outcome.urlContexts.length > 0)
          ) {
            writeSse('grounding', {
              webSources: outcome.webSources || [],
              searchQueries: outcome.searchQueries || [],
              urlContexts: outcome.urlContexts || [],
              mapPlaces: outcome.mapPlaces || [],
            });
          }
          writeSse('tool_result', {
            callId,
            name: fnCall.name,
            label,
            status: 'done',
            durationMs: Date.now() - toolStart,
            summary: outcome.summary,
          });
          functionResponseParts.push({
            functionResponse: {
              id: fnCall.id,
              name: fnCall.name,
              response: outcome.responsePayload,
            },
          });
        } catch (toolErr) {
          const errMsg = formatGeminiErrorMessage(toolErr);
          writeSse('tool_result', {
            callId,
            name: fnCall.name,
            label,
            status: 'error',
            durationMs: Date.now() - toolStart,
            summary: errMsg,
          });
          functionResponseParts.push({
            functionResponse: {
              id: fnCall.id,
              name: fnCall.name,
              response: { ok: false, error: errMsg },
            },
          });
        }
      }

      contents.push({ role: 'user', parts: functionResponseParts });
    }

    const usagePayload = {
      inputTokens: cumulativeInputTokens,
      outputTokens: cumulativeOutputTokens,
      thoughtTokens: cumulativeThoughtTokens,
      totalTokens: cumulativeInputTokens + cumulativeOutputTokens + cumulativeThoughtTokens,
      durationMs: Date.now() - startedAt,
    };
    writeSse('usage', usagePayload);
    writeSse('done', {
      requestId,
      finishedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startedAt,
      toolCallsCount: totalToolCalls,
      usage: usagePayload,
    });
  } catch (err) {
    writeSse('error', {
      code: 'GEMINI_STREAM_ERROR',
      message: formatGeminiErrorMessage(err),
    });
    writeSse('done', {
      requestId,
      finishedAt: new Date().toISOString(),
      totalDurationMs: Date.now() - startedAt,
      toolCallsCount: 0,
    });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  }
}
