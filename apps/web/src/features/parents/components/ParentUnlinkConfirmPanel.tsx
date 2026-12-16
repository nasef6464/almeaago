type UnlinkTarget = {
  studentId: string;
  name: string;
};

type ParentUnlinkConfirmPanelProps = {
  target: UnlinkTarget;
  confirmName: string;
  onConfirmNameChange: (value: string) => void;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ParentUnlinkConfirmPanel({
  target,
  confirmName,
  onConfirmNameChange,
  busy,
  onConfirm,
  onCancel,
}: ParentUnlinkConfirmPanelProps) {
  const nameMatches = confirmName.trim() === target.name.trim();
  return (
    <div role="alertdialog" aria-label="تأكيد إلغاء الربط" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-3">
      <h3 className="text-xs font-black text-rose-800">تأكيد إلغاء ربط {target.name}</h3>
      <p className="text-xs font-bold text-rose-700 leading-relaxed">
        لن يتم إلغاء الربط إلا بعد كتابة اسم الابن كما هو ظاهر: <strong>{target.name}</strong>.
        وبعد الإلغاء يمكنك التراجع واستعادة الربط كما كان خلال 7 أيام.
      </p>
      <input
        value={confirmName}
        onChange={(e) => onConfirmNameChange(e.target.value)}
        placeholder="اكتب اسم الابن للتأكيد"
        aria-label="اسم الابن للتأكيد"
        className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-bold text-slate-900"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !nameMatches}
          onClick={onConfirm}
          className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
        >
          {busy ? 'جاري الإلغاء...' : 'تأكيد إلغاء الربط'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-black text-slate-700"
        >
          تراجع عن الإجراء
        </button>
      </div>
    </div>
  );
}
