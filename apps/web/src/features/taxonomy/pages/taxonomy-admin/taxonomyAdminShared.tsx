import type { TaxonomyStatus } from '../../api/taxonomy-admin-client';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function StatusSelect({
  value,
  onChange,
  label,
}: {
  value: TaxonomyStatus;
  onChange: (value: TaxonomyStatus) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as TaxonomyStatus)}
      className="rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-black shadow-xs focus:border-indigo-500 focus:outline-hidden"
    >
      <option value="active">نشط</option>
      <option value="inactive">غير نشط</option>
      <option value="archived">مؤرشف</option>
    </select>
  );
}

export function TaxonomyFeedbackBanners() {
  const { error, notice, isPathModalOpen, isLevelModalOpen, isSubjectModalOpen, isPackageModalOpen, deleteConfirm } = useTaxonomyAdmin();
  return (
    <>
      {error && !isPathModalOpen && !isLevelModalOpen && !isSubjectModalOpen && !isPackageModalOpen && !deleteConfirm?.open ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 font-bold text-rose-700">{error}</div>
      ) : null}
      {notice ? <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-700">{notice}</div> : null}
    </>
  );
}
