interface PagerProps {
  label: string;
  page: number;
  busy: boolean;
  hasMore: boolean;
  onChange: (page: number) => void;
}

export function ParentPager({ label, page, busy, hasMore, onChange }: PagerProps) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 p-4 text-sm font-bold">
      <button type="button" disabled={page === 1 || busy} onClick={() => onChange(page - 1)} className="rounded-xl border px-4 py-2 disabled:opacity-50">السابق</button>
      <span aria-live="polite">صفحة {page}</span>
      <button type="button" disabled={busy || !hasMore} onClick={() => onChange(page + 1)} className="rounded-xl border px-4 py-2 disabled:opacity-50">التالي</button>
    </nav>
  );
}
