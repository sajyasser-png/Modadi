import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ExternalLink, Play } from 'lucide-react';

interface RichMediaPreviewProps {
  content: string;
}

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      return u.searchParams.get('v');
    }
    if (u.hostname === 'youtu.be') {
      return u.pathname.replace('/', '') || null;
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function RichMediaPreview({ content }: RichMediaPreviewProps) {
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [activeEmbedId, setActiveEmbedId] = useState<string | null>(null);

  const ytUrls = Array.from(content.matchAll(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=[\w-]+|youtu\.be\/[\w-]+)/gi)).map(
    (m) => m[0],
  );
  const ytIds = Array.from(new Set(ytUrls.map(extractYouTubeId).filter((v): v is string => Boolean(v))));

  const handleCopy = (codeText: string) => {
    navigator.clipboard?.writeText(codeText);
    setCopiedCode(codeText);
    setTimeout(() => setCopiedCode(null), 1600);
  };

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            if (!isSafeHttpUrl(href)) return <span>{children}</span>;
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 underline underline-offset-4 hover:text-emerald-500"
              >
                <span>{children}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            );
          },
          pre: ({ children }) => <div className="my-1.5">{children}</div>,
          code: ({ className, children }) => {
            const raw = String(children).replace(/\n$/, '');
            const isBlock = Boolean(className) || raw.includes('\n');
            if (!isBlock) {
              return (
                <code
                  dir="ltr"
                  className="px-1 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 font-mono text-[11px]"
                >
                  {raw}
                </code>
              );
            }
            return (
              <div dir="ltr" className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 overflow-hidden">
                <div className="flex items-center justify-between px-2.5 py-1 border-b border-slate-800 bg-slate-900/90 text-[11px] text-slate-400">
                  <span className="font-mono">{className?.replace('language-', '') || 'code'}</span>
                  <button
                    type="button"
                    onClick={() => handleCopy(raw)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer"
                  >
                    {copiedCode === raw ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCode === raw ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                </div>
                <pre className="p-2.5 overflow-x-auto text-[11px] font-mono leading-5">
                  <code>{raw}</code>
                </pre>
              </div>
            );
          },
          ul: ({ children }) => <ul className="list-disc pr-4 space-y-0.5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pr-4 space-y-0.5">{children}</ol>,
          h1: ({ children }) => <h1 className="text-base font-bold text-slate-900 dark:text-white mt-2 mb-0.5">{children}</h1>,
          h2: ({ children }) => <h2 className="text-sm font-bold text-slate-900 dark:text-white mt-2 mb-0.5">{children}</h2>,
          h3: ({ children }) => <h3 className="text-[13px] font-semibold text-slate-900 dark:text-white mt-1.5 mb-0.5">{children}</h3>,
          p: ({ children }) => <p className="whitespace-pre-wrap">{children}</p>,
        }}
      >
        {content}
      </ReactMarkdown>

      {ytIds.length > 0 && (
        <div className="grid grid-cols-1 gap-3 pt-2">
          {ytIds.map((id) => (
            <div key={id} className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-950">
              {activeEmbedId === id ? (
                <iframe
                  title={`YouTube ${id}`}
                  src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1`}
                  className="w-full aspect-video"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveEmbedId(id)}
                  className="w-full flex items-center justify-between px-4 py-3 text-right text-slate-200 hover:bg-slate-900 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Play className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-xs font-mono" dir="ltr">
                      youtube.com/watch?v={id}
                    </span>
                  </div>
                  <span className="text-xs text-emerald-400">تشغيل المعاينة</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
