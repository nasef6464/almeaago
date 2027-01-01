import { useEffect, useState, type ReactNode } from 'react';

/**
 * Incremental render window for long fetched lists (fetchAllPages can
 * return up to ~1000 rows): only the first `pageSize` rows mount, with an
 * explicit "show more" button for the rest, instead of mounting every row
 * at once. Data stays fully loaded; this bounds DOM/render cost only.
 */
export function WindowedList<T>({
  items,
  pageSize = 50,
  moreClassName = '',
  children,
}: {
  items: T[];
  pageSize?: number;
  /** Extra classes for the show-more button, e.g. grid column span. */
  moreClassName?: string;
  children: (item: T) => ReactNode;
}) {
  const [visible, setVisible] = useState(pageSize);
  const idOf = (item: T | undefined) => (item as { id?: string } | undefined)?.id ?? '';
  const identity = `${items.length}:${idOf(items[0])}:${idOf(items[items.length - 1])}`;
  useEffect(() => {
    setVisible(pageSize);
  }, [identity, pageSize]);
  const shown = items.slice(0, visible);
  return (
    <>
      {shown.map((item) => children(item))}
      {visible < items.length ? (
        <button
          type="button"
          onClick={() => setVisible((v) => v + pageSize)}
          className={`w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-100 ${moreClassName}`}
        >
          عرض المزيد ({items.length - visible} متبقٍ من {items.length})
        </button>
      ) : null}
    </>
  );
}
