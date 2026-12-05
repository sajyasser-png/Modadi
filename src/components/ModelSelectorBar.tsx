import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, RefreshCw, Search } from 'lucide-react';
import type { OpenCodeModelInfo } from '../services/aiService';

interface ModelSelectorBarProps {
  models: OpenCodeModelInfo[];
  selectedModel: string;
  modelsSource: string;
  refreshing: boolean;
  onSelectModel: (modelId: string) => void;
  onRefreshModels: () => void;
}

export function ModelSelectorBar({
  models,
  selectedModel,
  modelsSource,
  refreshing,
  onSelectModel,
  onRefreshModels,
}: ModelSelectorBarProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q),
    );
  }, [models, query]);

  const activeInfo = models.find((m) => m.id === selectedModel);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {/* Unified Slim Segmented Control: Model Dropdown + Inline Refresh */}
      <div className="inline-flex items-center h-6.5 rounded-md border border-slate-200 dark:border-slate-700/90 bg-slate-50/90 dark:bg-slate-900/90 overflow-hidden transition-colors focus-within:border-emerald-500/60">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={`النموذج: ${activeInfo ? activeInfo.id : selectedModel} (${models.length})`}
          className="inline-flex items-center justify-between gap-1.5 h-full px-2 max-w-[155px] sm:max-w-[195px] text-[11px] font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
        >
          <span className="truncate font-mono" dir="ltr">
            {activeInfo ? activeInfo.id : selectedModel}
          </span>
          <ChevronDown className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
        </button>

        <div className="w-px h-3.5 bg-slate-200 dark:bg-slate-700/80 shrink-0" />

        <button
          type="button"
          onClick={onRefreshModels}
          disabled={refreshing}
          title={refreshing ? 'تحديث...' : `تحديث النماذج (${models.length})`}
          aria-label="تحديث النماذج"
          className="inline-flex items-center justify-center w-6.5 h-full text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin text-emerald-500' : ''}`} />
        </button>
      </div>

      {/* Dropdown Menu */}
      {open && (
        <div className="absolute left-0 sm:right-0 sm:left-auto top-full mt-1 w-72 max-w-[calc(100vw-1.5rem)] rounded-lg border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#0E1420] shadow-xl z-50 overflow-hidden">
          <div className="p-2 border-b border-slate-200 dark:border-slate-800 space-y-1">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="بحث نموذج..."
                className="w-full h-7 pr-8 pl-2 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center justify-between px-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>{filtered.length} / {models.length}</span>
              <span dir="ltr">{modelsSource}</span>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {filtered.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-500">لا توجد نتائج</div>
            ) : (
              filtered.map((m) => {
                const active = m.id === selectedModel;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(m.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer ${
                      active ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0 text-left" dir="ltr">
                      <div className="text-xs font-mono font-medium truncate">{m.id}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {m.provider} {m.free ? '· free' : ''} {m.reasoning ? '· reasoning' : ''}
                      </div>
                    </div>
                    {active && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
