import { useState } from 'react';
import { Check, CheckCheck, ChevronDown, ChevronUp, ShieldAlert, ShieldCheck, Trash2, X } from 'lucide-react';
import type { AlwaysPermissionRule, OpenCodePermissionRequest } from '../services/aiService';

interface OpenCodePermissionsBannerProps {
  permissions: OpenCodePermissionRequest[];
  alwaysRules?: AlwaysPermissionRule[];
  requireToolApproval: boolean;
  onToggleApprovalMode: (nextValue: boolean) => void;
  onResolve: (id: string, decision: 'approved' | 'always' | 'denied') => void;
  onRemoveAlwaysRule?: (ruleId: string) => void;
  compact?: boolean;
}

export function OpenCodePermissionsBanner({
  permissions,
  alwaysRules = [],
  requireToolApproval,
  onToggleApprovalMode,
  onResolve,
  onRemoveAlwaysRule,
  compact = false,
}: OpenCodePermissionsBannerProps) {
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const pending = permissions.filter((p) => p.status === 'pending');

  if (compact && pending.length === 0 && alwaysRules.length === 0) {
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#0D131F]/85 text-[11px]">
        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          <span className="font-medium text-slate-700 dark:text-slate-200">حارس الأذونات</span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span>{requireToolApproval ? 'يسأل قبل التنفيذ الحساس' : 'موافقة تلقائية'}</span>
        </div>
        <button
          type="button"
          onClick={() => onToggleApprovalMode(!requireToolApproval)}
          className={`h-6 px-2 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
            requireToolApproval
              ? 'bg-emerald-600/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          {requireToolApproval ? 'طلب الإذن: مفعّل' : 'طلب الإذن: تلقائي'}
        </button>
      </div>
    );
  }

  return (
    <div
      className={`border transition-colors px-3 py-2 space-y-2 ${
        compact ? 'border-x-0 border-t-0 rounded-none' : 'rounded-xl'
      } ${
        pending.length > 0
          ? 'border-amber-400/70 dark:border-amber-500/50 bg-amber-50/90 dark:bg-amber-950/35 shadow-sm'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs min-w-0">
          {pending.length > 0 ? (
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 animate-pulse shrink-0" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          )}
          <span className="font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            شريط الأذونات (Permission)
          </span>
          {pending.length > 0 && (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums whitespace-nowrap">
              {pending.length} طلب بانتظار قرارك
            </span>
          )}
          {alwaysRules.length > 0 && (
            <button
              type="button"
              onClick={() => setRulesExpanded((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>قواعد «دائماً» ({alwaysRules.length})</span>
              {rulesExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onToggleApprovalMode(!requireToolApproval)}
          className={`h-6.5 px-2.5 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            requireToolApproval
              ? 'bg-emerald-600/10 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          {requireToolApproval ? 'الموافقة للأدوات: مفعّل' : 'الموافقة للأدوات: تلقائي'}
        </button>
      </div>

      {pending.length > 0 && (
        <div className="divide-y divide-amber-200/80 dark:divide-amber-500/20 border-t border-amber-200/80 dark:border-amber-500/25 pt-1.5 max-h-60 overflow-y-auto">
          {pending.map((perm) => (
            <div key={perm.id} className="py-2 flex flex-wrap items-center justify-between gap-2.5">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-bold text-amber-800 dark:text-amber-300">{perm.title}</span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                    {perm.tool}
                  </span>
                  {perm.pattern && (
                    <>
                      <span className="text-slate-400" aria-hidden="true">·</span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400" dir="ltr">
                        scope: {perm.pattern}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-700 dark:text-slate-300 font-mono truncate max-w-2xl" dir="ltr">
                  {perm.commandOrPath || perm.detail}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onResolve(perm.id, 'approved')}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>سماح</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResolve(perm.id, 'always')}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  title="سماح دائم لهذه الأداة والنطاق مستقبلاً"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>دائماً</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResolve(perm.id, 'denied')}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-red-300 dark:border-red-500/40 bg-white dark:bg-slate-900 hover:bg-red-50 dark:hover:bg-red-500/15 text-red-700 dark:text-red-300 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>رفض</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {rulesExpanded && alwaysRules.length > 0 && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1 max-h-40 overflow-y-auto">
          <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            قواعد السماح الدائم الفعّالة:
          </div>
          {alwaysRules.map((rule) => (
            <div
              key={rule.id}
              className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-[11px]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-semibold text-sky-600 dark:text-sky-400" dir="ltr">
                  {rule.tool}
                </span>
                <span className="font-mono text-slate-500 dark:text-slate-400 truncate" dir="ltr">
                  ({rule.scopePattern})
                </span>
              </div>
              {onRemoveAlwaysRule && (
                <button
                  type="button"
                  onClick={() => onRemoveAlwaysRule(rule.id)}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
                  title="إلغاء القاعدة الدائمة"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>إلغاء</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
