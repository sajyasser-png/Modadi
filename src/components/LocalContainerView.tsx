import { useState } from 'react';
import { Check, Copy, Link2, Server } from 'lucide-react';
import type { RuntimeStatus } from '../services/aiService';

interface LocalContainerViewProps {
  status: RuntimeStatus | null;
  connecting: boolean;
  connectMessage: string | null;
  onConnectLocal: (url: string) => void;
}

export function LocalContainerView({
  status,
  connecting,
  connectMessage,
  onConnectLocal,
}: LocalContainerViewProps) {
  const [serverUrl, setServerUrl] = useState(status?.configuredServerUrl || 'http://127.0.0.1:4096');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copySnippet = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const composeSnippet = `docker compose up --build`;
  const localScriptSnippet = `PORT=3000 OPENCODE_HOST=127.0.0.1 OPENCODE_PORT=4096 bash start-local.sh`;
  const cliServeSnippet = `opencode serve --hostname 127.0.0.1 --port 4096`;

  return (
    <div className="space-y-3.5">
      {/* Live Container Ports & 127.0.0.1:4096 Binding */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-emerald-500 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              الحاوية المحلية وخادم OpenCode
            </h2>
          </div>
          <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
            mode: {status?.mode || 'offline'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] space-y-0.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">منفذ المنصة</div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums" dir="ltr">
              http://127.0.0.1:{status?.port || 3000}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400">نشط</div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] space-y-0.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">خادم OpenCode</div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums" dir="ltr">
              {status?.localServerUrl || 'http://127.0.0.1:4096'}
            </div>
            <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
              {status?.localServeAlive ? 'متصل' : 'بانتظار الربط'}
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] space-y-0.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">النماذج المحلية</div>
            <div className="text-sm font-mono font-bold text-slate-900 dark:text-white tabular-nums" dir="ltr">
              {status?.modelsCount ?? 0} Models
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              المصدر: {status?.modelsSource || 'live-local-4096'}
            </div>
          </div>
        </div>

        {/* Connect Local URL Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onConnectLocal(serverUrl);
          }}
          className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            dir="ltr"
            placeholder="http://127.0.0.1:4096"
            className="flex-1 min-w-[220px] h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={connecting}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{connecting ? 'ربط...' : 'ربط 4096'}</span>
          </button>
        </form>

        {connectMessage && (
          <div className="text-xs text-emerald-600 dark:text-emerald-400">{connectMessage}</div>
        )}
      </div>

      {/* Container & Local Launch Commands */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5">
        <h3 className="text-xs font-bold text-slate-900 dark:text-white">
          أوامر التشغيل المحلي
        </h3>
        <div className="space-y-2">
          {[
            { id: 'compose', label: 'Docker Compose', cmd: composeSnippet },
            { id: 'script', label: 'تشغيل مباشر (start-local.sh)', cmd: localScriptSnippet },
            { id: 'cli', label: 'خادم OpenCode المستقل', cmd: cliServeSnippet },
          ].map((item) => (
            <div
              key={item.id}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D131F] flex flex-wrap items-center justify-between gap-2"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className="font-mono text-[11px] text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                  {item.cmd}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copySnippet(item.id, item.cmd)}
                className="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-200/50 dark:hover:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
              >
                {copiedKey === item.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copiedKey === item.id ? 'نسخ' : 'نسخ'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
