import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useSchoolsAdmin } from './SchoolsAdminContext';

export function SchoolsAdminFeedback() {
  const { error, setError, notice, setNotice } = useSchoolsAdmin();

  return (
    <>
    {error && (
            <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
              <div className="flex items-center gap-2">
                <AlertCircle size={18} className="shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
              <button onClick={() => setError(null)} className="rounded-lg p-1 hover:bg-rose-100">
                <X size={16} />
              </button>
            </div>
          )}
    {notice && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                <span>{notice}</span>
              </div>
              <button onClick={() => setNotice(null)} className="rounded-lg p-1 hover:bg-emerald-100">
                <X size={16} />
              </button>
            </div>
          )}
    </>
  );
}
