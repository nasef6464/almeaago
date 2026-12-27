import { AlertCircle, Archive, CheckCircle2, Trash2, X } from 'lucide-react';
import type { QuestionCollection } from '../api/questionbank-client';

type QuestionBulkActionsProps = {
  hasCurrentResults: boolean;
  isAdmin: boolean;
  selectedCount: number;
  banks: QuestionCollection[];
  bulkBankId: string;
  setBulkBankId: (value: string) => void;
  pending: string;
  onApproveSelected: () => void | Promise<void>;
  onRejectSelected: () => void;
  onDeleteSelected: () => void | Promise<void>;
  onArchiveSelected: () => void | Promise<void>;
  onBankMembershipChange: (operation: 'add' | 'remove') => void | Promise<void>;
  onClearSelection: () => void;
};

export function QuestionBulkActions({
  hasCurrentResults,
  isAdmin,
  selectedCount,
  banks,
  bulkBankId,
  setBulkBankId,
  pending,
  onApproveSelected,
  onRejectSelected,
  onDeleteSelected,
  onArchiveSelected,
  onBankMembershipChange,
  onClearSelection,
}: QuestionBulkActionsProps) {
  if (!hasCurrentResults || selectedCount === 0) return null;
  return (
    <>
      {isAdmin && banks.length > 0 && (
        <section aria-label="إدارة بنوك الأسئلة المحددة" className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
          <label className="text-xs font-bold">البنك المستهدف للمحدد
            <select className="ms-2 rounded-lg border p-2" value={banks.some(b=>b.id===bulkBankId)?bulkBankId:''}
                onChange={e=>setBulkBankId(e.target.value)}>
              <option value="">اختر بنكًا</option>
              {banks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          {(['add','remove'] as const).map(operation=><button type="button" key={operation}
            disabled={Boolean(pending)||selectedCount>100||!banks.some(b=>b.id===bulkBankId)}
            className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50"
            onClick={()=>void onBankMembershipChange(operation)}>{operation==='add'?'أضف المحدد للبنك':'أزل المحدد من البنك'}</button>)}
          <p className="text-xs text-slate-600">تعديل العضوية فقط، من غير حذف السؤال أو تغيير الاختبارات القديمة.</p>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-indigo-600 text-white text-xs font-black shadow-xs">
              {selectedCount}
            </span>
            <span className="text-sm font-black text-indigo-950">أسئلة تم تحديدها</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <>
                <button
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={()=>void onApproveSelected()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shadow-xs cursor-pointer"
                >
                  <CheckCircle2 size={15} /> اعتماد جماعي ({selectedCount})
                </button>
                <button
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={onRejectSelected}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors shadow-xs cursor-pointer"
                >
                  <AlertCircle size={15} /> رفض جماعي ({selectedCount})
                </button>
                <button
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={()=>void onDeleteSelected()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors shadow-xs cursor-pointer"
                  title="حذف نهائي للأسئلة غير المرتبطة"
                >
                  <Trash2 size={15} /> حذف نهائي ({selectedCount})
                </button>
                <button
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={()=>void onArchiveSelected()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-700 text-white text-xs font-bold hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
                  title="أرشفة جميع الأسئلة المحددة"
                >
                  <Archive size={15} /> أرشفة جماعية ({selectedCount})
                </button>
              </>
            )}
            <button
              type="button"
              disabled={Boolean(pending)}
              onClick={onClearSelection}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X size={14} /> إلغاء التحديد
            </button>
          </div>
        </div>
    </>
  );
}
