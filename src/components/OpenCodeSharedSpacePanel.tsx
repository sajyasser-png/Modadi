import { useEffect, useState } from 'react';
import { Bookmark, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import {
  deleteSharedMarker,
  fetchSharedBoard,
  postSharedMessage,
  upsertSharedMarker,
  type SharedSpaceBoard,
} from '../services/aiService';
import { RichMediaPreview } from './RichMediaPreview';

interface OpenCodeSharedSpacePanelProps {
  selectedModel: string;
}

export function OpenCodeSharedSpacePanel({ selectedModel }: OpenCodeSharedSpacePanelProps) {
  const [board, setBoard] = useState<SharedSpaceBoard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [author, setAuthor] = useState('المطور المحلي');
  const [messageInput, setMessageInput] = useState('');
  const [markerTitle, setMarkerTitle] = useState('');
  const [markerNote, setMarkerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadBoard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSharedBoard();
      setBoard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل المساحة المشتركة.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBoard();
  }, []);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await postSharedMessage({
        author,
        role: 'user',
        model: selectedModel,
        content: messageInput.trim(),
        tags: ['shared'],
      });
      setBoard(updated);
      setMessageInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر نشر الرسالة.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddMarker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markerTitle.trim() || submitting) return;
    setSubmitting(true);
    try {
      const updated = await upsertSharedMarker({
        title: markerTitle.trim(),
        note: markerNote.trim(),
        owner: author,
        status: 'active',
      });
      setBoard(updated);
      setMarkerTitle('');
      setMarkerNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة المؤشر.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMarker = async (markerId: string) => {
    if (!board) return;
    const found = board.markers.find((m) => m.id === markerId);
    if (!found) return;
    const nextStatus = found.status === 'active' ? 'resolved' : 'active';
    const updated = await upsertSharedMarker({ ...found, status: nextStatus });
    setBoard(updated);
  };

  const handleDeleteMarker = async (markerId: string) => {
    const updated = await deleteSharedMarker(markerId);
    setBoard(updated);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
      {/* Shared Feed */}
      <div className="lg:col-span-8 flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">المساحة المشتركة</h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
              board.json ↔ SHARED_BOARD.md
            </p>
          </div>
          <button
            type="button"
            onClick={loadBoard}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>مزامنة</span>
          </button>
        </div>

        {error && (
          <div className="px-3.5 py-1.5 bg-red-500/10 border-b border-red-500/20 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <div className="flex-1 max-h-[400px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 p-3.5 space-y-2.5">
          {loading && !board ? (
            <p className="text-xs text-slate-500">جاري التحميل...</p>
          ) : board && board.messages.length > 0 ? (
            board.messages.map((msg) => (
              <div key={msg.id} className="pt-2.5 first:pt-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{msg.author}</span>
                  <span>·</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
                    {msg.model}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums" dir="ltr">
                    {new Date(msg.createdAt).toLocaleTimeString('ar-EG')}
                  </span>
                </div>
                <RichMediaPreview content={msg.content} />
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-500">لا توجد رسائل بعد.</p>
          )}
        </div>

        <form onSubmit={handleSendMessage} className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="الاسم"
              className="w-36 h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate" dir="ltr">
              {selectedModel}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder="أضف ملاحظة مشتركة..."
              className="flex-1 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
            />
            <button
              type="submit"
              disabled={submitting || !messageInput.trim()}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>نشر</span>
            </button>
          </div>
        </form>
      </div>

      {/* Markers Column */}
      <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3">
        <div className="flex items-center gap-1.5">
          <Bookmark className="w-3.5 h-3.5 text-emerald-500" />
          <h3 className="text-xs font-bold text-slate-900 dark:text-white">المؤشرات (Markers)</h3>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto">
          {board?.markers.map((marker) => (
            <div
              key={marker.id}
              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131F] space-y-1"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleMarker(marker.id)}
                  className="text-right font-semibold text-xs text-slate-900 dark:text-slate-100 hover:text-emerald-500 transition-colors cursor-pointer"
                >
                  {marker.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMarker(marker.id)}
                  className="text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
                  aria-label="حذف"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {marker.note && <p className="text-[11px] text-slate-600 dark:text-slate-400">{marker.note}</p>}
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span>{marker.status === 'resolved' ? 'مكتمل' : 'نشط'}</span>
                <span>·</span>
                <span>{marker.owner}</span>
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddMarker} className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <input
            type="text"
            value={markerTitle}
            onChange={(e) => setMarkerTitle(e.target.value)}
            placeholder="عنوان المؤشر"
            className="w-full h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={markerNote}
            onChange={(e) => setMarkerNote(e.target.value)}
            placeholder="ملاحظة (اختياري)"
            className="w-full h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!markerTitle.trim() || submitting}
            className="w-full inline-flex items-center justify-center gap-1 h-7 px-3 rounded-md border border-emerald-500/40 bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>إضافة مؤشر</span>
          </button>
        </form>
      </div>
    </div>
  );
}
