import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  History,
  MessageSquare,
  Pencil,
  Pin,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildChatLogMarkdown,
  clearAllChatLogs,
  deleteChatLog,
  fetchChatLogs,
  patchChatLog,
  type ChatLogWorkspaceFilter,
  type ConversationLogRecord,
} from '../services/chatLogsService';
import { RichMediaPreview } from './RichMediaPreview';

interface ConversationLogsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  defaultWorkspace?: ChatLogWorkspaceFilter;
  onRestoreLog?: (log: ConversationLogRecord) => void;
  activeLogId?: string;
}

const WORKSPACE_LABELS: Record<string, string> = {
  'gemini-chat': 'محادثة Gemini',
  midad: 'OpenCode',
  'quran-assistant': 'مساعد القرآن',
  'sunnah-assistant': 'مساعد السنة والموسوعة',
  'live-studio': 'الصوت المباشر',
};

const FILTER_TABS: Array<{ id: ChatLogWorkspaceFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'gemini-chat', label: 'Gemini' },
  { id: 'midad', label: 'OpenCode' },
  { id: 'islamic-assistant', label: 'مساعد القرآن والسنة' },
  { id: 'live-studio', label: 'الصوت المباشر' },
];

export function ConversationLogsDrawer({
  isOpen,
  onClose,
  defaultWorkspace = 'all',
  onRestoreLog,
  activeLogId,
}: ConversationLogsDrawerProps) {
  const [workspaceFilter, setWorkspaceFilter] = useState<ChatLogWorkspaceFilter>(defaultWorkspace);
  const [searchQuery, setSearchQuery] = useState('');
  const [logs, setLogs] = useState<ConversationLogRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Explicit In-App Confirmation States (never window.confirm)
  const [pendingDeleteLog, setPendingDeleteLog] = useState<ConversationLogRecord | null>(null);
  const [pendingClearAll, setPendingClearAll] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState('');
  const [savingMetaId, setSavingMetaId] = useState<string | null>(null);

  const loadLogs = async (ws = workspaceFilter, q = searchQuery) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchChatLogs({ workspace: ws, q });
      setLogs(list);
      setSelectedId((prev) => {
        if (prev && list.some((l) => l.id === prev)) return prev;
        if (activeLogId && list.some((l) => l.id === activeLogId)) return activeLogId;
        return list[0]?.id ?? null;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل السجلات.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setWorkspaceFilter(defaultWorkspace);
    setPendingDeleteLog(null);
    setPendingClearAll(false);
    void loadLogs(defaultWorkspace, searchQuery);
  }, [isOpen, defaultWorkspace]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      void loadLogs(workspaceFilter, searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [workspaceFilter, searchQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDeleteLog) setPendingDeleteLog(null);
        else if (pendingClearAll) setPendingClearAll(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, pendingDeleteLog, pendingClearAll, onClose]);

  if (!isOpen) return null;

  const selectedLog = logs.find((l) => l.id === selectedId) || null;

  const confirmSingleDelete = async () => {
    if (!pendingDeleteLog) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await deleteChatLog(pendingDeleteLog.id);
      const removedId = pendingDeleteLog.id;
      setPendingDeleteLog(null);
      setLogs((prev) => {
        const next = prev.filter((l) => l.id !== removedId);
        if (selectedId === removedId) {
          setSelectedId(next[0]?.id ?? null);
        }
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف السجل.');
    } finally {
      setDeleting(false);
    }
  };

  const confirmBulkClear = async () => {
    setDeleting(true);
    setErrorMsg(null);
    try {
      await clearAllChatLogs(workspaceFilter);
      setPendingClearAll(false);
      await loadLogs(workspaceFilter, searchQuery);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر مسح السجلات.');
    } finally {
      setDeleting(false);
    }
  };

  const handleTogglePin = async (log: ConversationLogRecord) => {
    setSavingMetaId(log.id);
    setErrorMsg(null);
    try {
      const updated = await patchChatLog(log.id, { pinned: !log.pinned });
      setLogs((prev) => {
        const next = prev.map((item) => (item.id === updated.id ? updated : item));
        next.sort((a, b) => {
          const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
          if (pinDiff !== 0) return pinDiff;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
        return next;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تثبيت السجل.');
    } finally {
      setSavingMetaId(null);
    }
  };

  const handleSaveRename = async (log: ConversationLogRecord) => {
    const clean = editingTitleValue.trim();
    if (!clean || clean === log.title) {
      setEditingTitleId(null);
      return;
    }
    setSavingMetaId(log.id);
    setErrorMsg(null);
    try {
      const updated = await patchChatLog(log.id, { title: clean });
      setLogs((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingTitleId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعادة تسمية السجل.');
    } finally {
      setSavingMetaId(null);
    }
  };

  const totalMessagesSum = logs.reduce((acc, l) => acc + (l.messagesCount || 0), 0);
  const totalTokensSum = logs.reduce((acc, l) => acc + (l.totalTokens || 0), 0);

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#0B101B] border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-5xl h-[86vh] overflow-hidden shadow-2xl flex flex-col relative">
        {/* Top Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#0B101B] shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              سجلات المحادثات والرسائل المحفوظة
            </h2>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {logs.length} سجل · {totalMessagesSum} رسالة
              {totalTokensSum > 0 ? ` · ${totalTokensSum.toLocaleString('en-US')} رمز` : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPendingDeleteLog(null);
                  setPendingClearAll(true);
                }}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>مسح السجلات</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadLogs(workspaceFilter, searchQuery)}
              disabled={loading}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="تحديث السجلات"
              aria-label="تحديث السجلات"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-500' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1422] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {FILTER_TABS.map((tab) => {
              const active = workspaceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceFilter(tab.id)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث داخل الرسائل والعناوين..."
              className="w-full h-7.5 pr-8 pl-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Explicit In-App Delete Confirmation Banner */}
        {(pendingDeleteLog || pendingClearAll) && (
          <div className="px-4 py-2.5 border-b border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs text-red-800 dark:text-red-200 font-semibold">
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              <span>
                {pendingDeleteLog
                  ? `تأكيد حذف المحادثة "${pendingDeleteLog.title}" نهائياً؟ لا يمكن التراجع.`
                  : `تأكيد مسح جميع السجلات المعروضة (${logs.length} سجل) نهائياً؟ لا يمكن التراجع.`}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPendingDeleteLog(null);
                  setPendingClearAll(false);
                }}
                disabled={deleting}
                className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[11px] font-medium cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void (pendingDeleteLog ? confirmSingleDelete() : confirmBulkClear())}
                disabled={deleting}
                className="inline-flex items-center gap-1 h-7 px-3 rounded-md bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>{deleting ? 'جاري الحذف...' : pendingDeleteLog ? 'تأكيد الحذف' : 'تأكيد المسح النهائي'}</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="px-4 py-2 bg-red-50 dark:bg-red-500/10 border-b border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Split Master/Detail View */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Logs List */}
          <aside className="md:col-span-5 lg:col-span-4 border-b md:border-b-0 md:border-l border-slate-200 dark:border-slate-800 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 max-h-56 md:max-h-none">
            {loading && logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">جاري تحميل السجلات...</div>
            ) : logs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                <MessageSquare className="w-6 h-6 mx-auto text-slate-400" />
                <div>لا توجد محادثات محفوظة مطابقة.</div>
              </div>
            ) : (
              logs.map((log) => {
                const active = log.id === selectedId;
                return (
                  <div
                    key={log.id}
                    onClick={() => setSelectedId(log.id)}
                    className={`p-3 cursor-pointer transition-colors space-y-1.5 ${
                      active
                        ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-r-2 border-r-emerald-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {log.pinned && (
                          <Pin className="w-3 h-3 text-amber-500 shrink-0 fill-amber-500/30" />
                        )}
                        <div className="font-semibold text-xs text-slate-900 dark:text-white line-clamp-1">
                          {log.title}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleTogglePin(log);
                          }}
                          disabled={savingMetaId === log.id}
                          className={`inline-flex items-center justify-center w-6 h-6 rounded hover:bg-amber-100 dark:hover:bg-amber-500/20 cursor-pointer ${
                            log.pinned ? 'text-amber-500' : 'text-slate-400 hover:text-amber-600'
                          }`}
                          title={log.pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}
                          aria-label={log.pinned ? `إلغاء تثبيت ${log.title}` : `تثبيت ${log.title}`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingClearAll(false);
                            setPendingDeleteLog(log);
                          }}
                          className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          title="حذف السجل"
                          aria-label={`حذف ${log.title}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {WORKSPACE_LABELS[log.workspace] || log.workspace}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono truncate max-w-[120px]" dir="ltr">
                        {log.model}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{log.messagesCount} رسالة</span>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        <span>{new Date(log.updatedAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}</span>
                      </span>
                      {log.totalTokens > 0 && <span>{log.totalTokens.toLocaleString('en-US')} رمز</span>}
                    </div>
                  </div>
                );
              })
            )}
          </aside>

          {/* Detail Inspector */}
          <div className="md:col-span-7 lg:col-span-8 flex flex-col min-h-0 overflow-hidden bg-slate-50/40 dark:bg-[#070A0F]">
            {!selectedLog ? (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 p-6">
                اختر محادثة من القائمة لاستعراض تفاصيلها الكاملة.
              </div>
            ) : (
              <>
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {editingTitleId === selectedLog.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveRename(selectedLog);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={editingTitleValue}
                          onChange={(e) => setEditingTitleValue(e.target.value)}
                          autoFocus
                          maxLength={120}
                          className="h-7 px-2 rounded-md border border-emerald-500 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white flex-1 min-w-0 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={savingMetaId === selectedLog.id}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                          title="حفظ الاسم"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTitleId(null)}
                          className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          title="إلغاء"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {selectedLog.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTitleId(selectedLog.id);
                            setEditingTitleValue(selectedLog.title);
                          }}
                          className="inline-flex items-center justify-center w-5 h-5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-emerald-600 cursor-pointer shrink-0"
                          title="إعادة تسمية السجل"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{WORKSPACE_LABELS[selectedLog.workspace] || selectedLog.workspace}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono" dir="ltr">{selectedLog.model}</span>
                      {selectedLog.contextLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400">{selectedLog.contextLabel}</span>
                        </>
                      )}
                      {selectedLog.toolCallsCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{selectedLog.toolCallsCount} أداة</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {onRestoreLog && (
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreLog(selectedLog);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>استعادة ومتابعة</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${selectedLog.id}.md`,
                          buildChatLogMarkdown(selectedLog),
                          'text/markdown;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                      title="تصدير Markdown"
                    >
                      <Download className="w-3 h-3" />
                      <span>MD</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        downloadFile(
                          `${selectedLog.id}.json`,
                          JSON.stringify(selectedLog, null, 2),
                          'application/json;charset=utf-8',
                        )
                      }
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] cursor-pointer"
                      title="تصدير JSON"
                    >
                      <Download className="w-3 h-3" />
                      <span>JSON</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPendingClearAll(false);
                        setPendingDeleteLog(selectedLog);
                      }}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 text-[11px] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>

                {/* Full Messages Thread */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
                  {selectedLog.messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <article
                        key={msg.id}
                        className={`p-3 rounded-xl border text-xs space-y-2 ${
                          isUser
                            ? 'border-emerald-500/25 bg-emerald-50/70 dark:bg-emerald-500/[0.06]'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131F]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100 dark:border-slate-800/70 text-[11px]">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            {isUser ? (
                              <Bot className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Sparkles className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            )}
                            <span>{isUser ? 'أنت' : 'المساعد'}</span>
                            <span className="text-[10px] font-mono font-normal text-slate-400" dir="ltr">
                              {new Date(msg.createdAt).toLocaleTimeString('ar-EG', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {msg.usage?.totalTokens ? (
                              <span className="text-[10px] font-normal text-slate-400 tabular-nums">
                                · {msg.usage.totalTokens} رمز
                              </span>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(msg.content || '');
                              setCopiedId(msg.id);
                              setTimeout(() => setCopiedId(null), 1300);
                            }}
                            className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            title="نسخ"
                          >
                            {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                          </button>
                        </div>

                        {msg.attachmentsMeta && msg.attachmentsMeta.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono" dir="ltr">
                            {msg.attachmentsMeta.map((att, idx) => (
                              <span key={idx} className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                                {att.name} ({att.mimeType})
                              </span>
                            ))}
                          </div>
                        )}

                        {msg.thinking && (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedThinking((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                              }
                              className="w-full px-2.5 py-1 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-400 cursor-pointer"
                            >
                              <span>مسار التفكير</span>
                              {expandedThinking[msg.id] ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                            {expandedThinking[msg.id] && (
                              <div className="px-2.5 pb-2 pt-1.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-40 overflow-y-auto">
                                {msg.thinking}
                              </div>
                            )}
                          </div>
                        )}

                        {msg.toolInvocations && msg.toolInvocations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            {msg.toolInvocations.map((t) => (
                              <span
                                key={t.callId}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                              >
                                <Wrench className="w-2.5 h-2.5 text-emerald-500" />
                                <span>{t.label}</span>
                                <span className="opacity-70">({t.status})</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {msg.content && <RichMediaPreview content={msg.content} />}

                        {msg.grounding && msg.grounding.webSources?.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5 text-[10px]">
                            {msg.grounding.webSources.slice(0, 6).map((w) => (
                              <a
                                key={w.uri}
                                href={w.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-600 dark:text-emerald-400 hover:underline truncate max-w-[200px]"
                              >
                                {w.title || w.uri}
                              </a>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
