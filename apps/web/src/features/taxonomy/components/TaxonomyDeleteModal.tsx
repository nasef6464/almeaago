import { Archive } from 'lucide-react';

type TaxonomyDeleteConfirm = {
  open: boolean;
  type: 'path' | 'level' | 'subject' | 'skill';
  id: string;
  name: string;
  action?: 'delete';
};

type TaxonomyDeleteModalProps = {
  deleteConfirm: TaxonomyDeleteConfirm;
  typeLabel: string;
  error: string;
  pending: string;
  onCancel: () => void;
  onArchiveInstead: () => void | Promise<void>;
  onConfirm: () => void | Promise<void>;
};

export function TaxonomyDeleteModal({
  deleteConfirm,
  typeLabel,
  error,
  pending,
  onCancel,
  onArchiveInstead,
  onConfirm,
}: TaxonomyDeleteModalProps) {
  return (
    <div role="dialog" aria-modal="true" aria-label={`تأكيد ${deleteConfirm.action === 'delete' ? 'حذف' : 'أرشفة'} ${typeLabel}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Archive size={24} />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900">تأكيد {deleteConfirm.action === 'delete' ? 'حذف' : 'أرشفة'} {typeLabel}</h3>
            <p className="text-xs text-slate-500 font-bold mt-0.5">«{deleteConfirm.name}»</p>
          </div>
        </div>
        <p className="text-xs leading-6 text-slate-600 font-medium">
          {deleteConfirm.action === 'delete' ? `سيُحذف ${typeLabel} نهائيًا إذا لم تكن له بيانات مرتبطة. إذا وُجدت ارتباطات فلن يتم الحذف، ويمكنك استخدام الأرشفة.` : `سيتم نقل ${typeLabel} إلى الأرشيف وإخفاؤه عن الطلاب والزوار، مع الحفاظ على البيانات.`}
        </p>
        {error ? <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</div> : null}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t">
          <button
            type="button"
            disabled={!!pending}
            onClick={onCancel}
            className="rounded-xl border px-4 py-2 text-xs font-black text-slate-600 hover:bg-slate-50"
          >
            إلغاء
          </button>
          {deleteConfirm.action === 'delete' ? (
            <button
              type="button"
              disabled={!!pending}
              onClick={() => void onArchiveInstead()}
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-black text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              أرشفة {typeLabel} بدلاً من الحذف
            </button>
          ) : null}
          <button
            type="button"
            disabled={!!pending}
            onClick={() => void onConfirm()}
            className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleteConfirm.action === 'delete' ? 'تأكيد الحذف النهائي' : 'تأكيد الأرشفة'}
          </button>
        </div>
      </div>
    </div>
  );
}
