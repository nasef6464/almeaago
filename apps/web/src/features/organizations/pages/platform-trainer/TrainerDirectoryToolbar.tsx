import { useRef } from 'react';
import type { TrainerDirectoryControls } from './useTrainerDirectory';

const buttonClass = 'min-h-11 rounded-xl border border-slate-200 px-4 text-indigo-700 hover:bg-indigo-50 disabled:text-slate-400';

export function TrainerDirectoryToolbar({ label, controls }: {
  label: string;
  controls: TrainerDirectoryControls;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { page, loading, failed, tooLong, search, setSearch, setPage, hasMore, count, refresh } = controls;
  return (
    <div className="space-y-3 rounded-3xl bg-white p-4 text-sm font-bold text-slate-700 shadow-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          بحث في {label}
          <input type="search" dir="auto" ref={input} value={search} aria-invalid={tooLong}
            onChange={event => setSearch(event.target.value)}
            className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3" />
        </label>
        {search && (
          <button type="button" className={buttonClass} onClick={() => { setSearch(''); input.current?.focus(); }}>
            مسح البحث
          </button>
        )}
      </div>
      {tooLong && <p role="alert" className="text-rose-700">نص البحث طويل. استخدم كلمات أقل.</p>}
      {failed && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-rose-700">تعذر تحميل {label}.</p>
          <button type="button" className={buttonClass} onClick={() => { refresh(); input.current?.focus(); }}>
            إعادة المحاولة
          </button>
        </div>
      )}
      <nav aria-label={`صفحات ${label}`} className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={buttonClass} disabled={loading || page <= 1}
          onClick={() => setPage(page - 1)}>السابق</button>
        <span role="status" aria-atomic="true" className="text-xs">
          الصفحة {page}{loading ? ' · جارٍ التحميل' : failed || tooLong ? '' : ` · النتائج: ${count}`}
        </span>
        <button type="button" className={buttonClass} disabled={!hasMore || loading}
          onClick={() => setPage(page + 1)}>التالي</button>
      </nav>
    </div>
  );
}
