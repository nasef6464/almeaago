import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { clampPage, defaultScrollLabel, isRowActivationKey, nextSort, sortRows, type SortState, type SortValue } from './dataTableLogic';

/**
 * The one shared data table for ALMEAA (owner unification rule: fix once).
 *
 * Opt-in capabilities, so migrating a manual table changes no behaviour:
 * - sorting only for columns marked `sortable` (client-side unless the caller
 *   controls `sort` + `onSortChange`, e.g. server-side ordering);
 * - pagination only when `pagination` is passed (controlled, server or client);
 * - loading / error / empty states render inside the table frame, or replace
 *   it when the caller supplies `loadingContent` / `emptyMode="replace"`.
 * RTL-first: logical alignment (`text-start`), pagination chevrons follow
 * `direction`, and the scroll region is keyboard-focusable on small screens.
 */
export interface DataTableColumn<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => SortValue;
  className?: string;
  headerClassName?: string;
  /** Render body cells as <th scope="row"> (row header, as in legacy tables). */
  rowHeader?: boolean;
  /** Cell direction override, e.g. LTR codes inside an RTL table. */
  dir?: 'rtl' | 'ltr';
}

export interface DataTablePagination {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Summary node; defaults to "الصفحة X من Y". */
  summary?: ReactNode;
  prevLabel?: string;
  nextLabel?: string;
  disabled?: boolean;
  /** `spread`: prev | summary | next. `grouped`: summary, then prev+next together. */
  layout?: 'spread' | 'grouped';
  showIcons?: boolean;
  className?: string;
  buttonClassName?: string;
  summaryClassName?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Accessible name: rendered as a visually hidden caption. */
  caption: string;
  direction?: 'rtl' | 'ltr';
  loading?: boolean;
  /** Replaces the table while loading (e.g. a skeleton). */
  loadingContent?: ReactNode;
  loadingMessage?: string;
  /** Shown when there are no rows and no error. `null` renders no state row. */
  emptyContent?: ReactNode;
  emptyMode?: 'row' | 'replace';
  /** Shown when there are no rows; takes precedence over `emptyContent`. */
  errorContent?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  stateCellClassName?: string;
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (sort: SortState) => void;
  pagination?: DataTablePagination;
  /** Extra footer (e.g. load-more) rendered under the table, before pagination. */
  footer?: ReactNode;
  containerClassName?: string;
  scrollClassName?: string;
  /**
   * Accessible name for the horizontal scroll region (focusable + labelled).
   * Defaults to the caption plus a scroll hint; pass `false` to opt out.
   */
  scrollLabel?: string | false;
  tableClassName?: string;
  theadClassName?: string;
  tbodyClassName?: string;
  rowClassName?: string | ((row: T) => string);
  headerRowClassName?: string;
  onRowClick?: (row: T) => void;
  /** Accessible name for a clickable row, e.g. (row) => `اختيار ${row.name}`. */
  rowClickLabel?: string | ((row: T) => string);
  /** Full-width group/header row: return content to span all columns, else null. */
  fullWidthRow?: (row: T) => ReactNode | null;
  fullWidthRowClassName?: string;
  /** <tfoot> content (e.g. a call-to-action row under a comparison matrix). */
  tableFooter?: ReactNode;
}

const DEFAULT_BUTTON =
  'inline-flex min-h-10 items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 font-bold text-slate-700 hover:bg-gray-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  direction = 'rtl',
  loading = false,
  loadingContent,
  loadingMessage = 'جارٍ التحميل...',
  emptyContent = 'لا توجد بيانات.',
  emptyMode = 'row',
  errorContent,
  onRetry,
  retryLabel = 'إعادة المحاولة',
  stateCellClassName = 'p-8 text-center text-gray-500 dark:text-slate-400',
  sort: controlledSort,
  defaultSort = null,
  onSortChange,
  pagination,
  footer,
  containerClassName = 'overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900',
  scrollClassName = 'overflow-x-auto',
  scrollLabel = defaultScrollLabel(caption),
  tableClassName = 'w-full text-start text-xs',
  theadClassName = 'border-b border-gray-100 bg-gray-50 text-[11px] font-black text-gray-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400',
  tbodyClassName = 'divide-y divide-gray-100 font-bold text-gray-700 dark:divide-slate-800 dark:text-slate-300',
  rowClassName = 'hover:bg-gray-50/50 dark:hover:bg-slate-800/50',
  headerRowClassName,
  onRowClick,
  rowClickLabel,
  fullWidthRow,
  fullWidthRowClassName,
  tableFooter,
}: DataTableProps<T>) {
  const [internalSort, setInternalSort] = useState<SortState | null>(defaultSort);
  const sort = controlledSort !== undefined ? controlledSort : internalSort;

  const visibleRows = useMemo(() => {
    // Controlled sort means the caller owns ordering (server-side): never reorder.
    if (!sort || onSortChange) return rows;
    const column = columns.find((item) => item.id === sort.columnId && item.sortable && item.sortValue);
    return column?.sortValue ? sortRows(rows, column.sortValue, sort.direction) : rows;
  }, [rows, columns, sort, onSortChange]);

  function toggleSort(columnId: string) {
    const next = nextSort(sort, columnId);
    if (controlledSort === undefined && !onSortChange) setInternalSort(next);
    onSortChange?.(next);
  }

  const showLoadingReplace = loading && loadingContent !== undefined;
  const showEmptyReplace = !loading && rows.length === 0 && !errorContent && emptyMode === 'replace';
  const PrevIcon = direction === 'rtl' ? ChevronRight : ChevronLeft;
  const NextIcon = direction === 'rtl' ? ChevronLeft : ChevronRight;

  return (
    <div className={containerClassName} aria-busy={loading || undefined}>
      {showLoadingReplace ? (
        <div role="status" aria-label={loadingMessage}>{loadingContent}</div>
      ) : showEmptyReplace ? (
        emptyContent
      ) : (
        <div
          className={scrollClassName}
          {...(scrollLabel ? { tabIndex: 0, role: 'region', 'aria-label': scrollLabel } : {})}
        >
          <table className={tableClassName} dir={direction}>
            <caption className="sr-only">{caption}</caption>
            <thead className={theadClassName}>
              <tr className={headerRowClassName}>
                {columns.map((column) => {
                  const active = sort?.columnId === column.id;
                  return (
                    <th
                      key={column.id}
                      scope="col"
                      aria-sort={column.sortable ? (active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                      className={column.headerClassName ?? 'p-3'}
                    >
                      {column.sortable ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(column.id)}
                          aria-label={`فرز حسب ${typeof column.header === 'string' ? column.header : column.id}`}
                          className="inline-flex min-h-6 items-center gap-1 font-black hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {column.header}
                          {active ? (sort.direction === 'asc' ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />) : <ArrowUpDown size={12} aria-hidden className="opacity-50" />}
                        </button>
                      ) : (
                        column.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className={tbodyClassName}>
              {visibleRows.length === 0 && !loading && !errorContent && emptyContent === null ? null : visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className={stateCellClassName}>
                    {loading ? (
                      <span role="status">{loadingMessage}</span>
                    ) : errorContent ? (
                      <span role="alert">
                        {errorContent}
                        {onRetry ? (
                          <button type="button" onClick={onRetry} className={`${DEFAULT_BUTTON} ms-3`}>{retryLabel}</button>
                        ) : null}
                      </span>
                    ) : (
                      emptyContent
                    )}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const groupContent = fullWidthRow?.(row);
                  const baseRowClassName = typeof rowClassName === 'function' ? rowClassName(row) : rowClassName;
                  return (
                    <tr
                      key={rowKey(row)}
                      className={onRowClick ? `${baseRowClassName} cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-indigo-500` : baseRowClassName}
                      tabIndex={onRowClick ? 0 : undefined}
                      aria-label={onRowClick && rowClickLabel ? (typeof rowClickLabel === 'function' ? rowClickLabel(row) : rowClickLabel) : undefined}
                      onClick={onRowClick ? (event) => {
                        // Nested controls keep their own action; the row
                        // action fires only for clicks on the row itself.
                        if ((event.target as HTMLElement).closest('a, button, input, select, textarea, [role="button"]')) return;
                        onRowClick(row);
                      } : undefined}
                      onKeyDown={onRowClick ? (event) => {
                        if (event.target !== event.currentTarget || !isRowActivationKey(event.key)) return;
                        event.preventDefault();
                        onRowClick(row);
                      } : undefined}
                    >
                      {groupContent !== null && groupContent !== undefined ? (
                        <td colSpan={columns.length} className={fullWidthRowClassName}>{groupContent}</td>
                      ) : (
                        columns.map((column) =>
                          column.rowHeader ? (
                            <th key={column.id} scope="row" dir={column.dir} className={column.className ?? 'p-3'}>{column.cell(row)}</th>
                          ) : (
                            <td key={column.id} dir={column.dir} className={column.className ?? 'p-3'}>{column.cell(row)}</td>
                          ),
                        )
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
            {tableFooter ? <tfoot>{tableFooter}</tfoot> : null}
          </table>
        </div>
      )}
      {footer}
      {pagination ? (
        <nav
          aria-label="تنقل بين الصفحات"
          className={pagination.className ?? 'flex items-center justify-between gap-3 p-3 text-xs'}
        >
          {pagination.layout === 'grouped' ? (
            <>
              <div className={pagination.summaryClassName} aria-live="polite">
                {pagination.summary ?? `الصفحة ${pagination.page} من ${pagination.totalPages}`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.disabled || pagination.page <= 1}
                  onClick={() => pagination.onPageChange(clampPage(pagination.page - 1, pagination.totalPages))}
                  className={pagination.buttonClassName ?? DEFAULT_BUTTON}
                >
                  {pagination.showIcons ? <PrevIcon size={14} aria-hidden /> : null}
                  {pagination.prevLabel ?? 'السابق'}
                </button>
                <button
                  type="button"
                  disabled={pagination.disabled || pagination.page >= pagination.totalPages}
                  onClick={() => pagination.onPageChange(clampPage(pagination.page + 1, pagination.totalPages))}
                  className={pagination.buttonClassName ?? DEFAULT_BUTTON}
                >
                  {pagination.nextLabel ?? 'التالي'}
                  {pagination.showIcons ? <NextIcon size={14} aria-hidden /> : null}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={pagination.disabled || pagination.page <= 1}
                onClick={() => pagination.onPageChange(clampPage(pagination.page - 1, pagination.totalPages))}
                className={pagination.buttonClassName ?? DEFAULT_BUTTON}
              >
                {pagination.showIcons ? <PrevIcon size={14} aria-hidden /> : null}
                {pagination.prevLabel ?? 'السابق'}
              </button>
              <span className={pagination.summaryClassName} aria-live="polite">
                {pagination.summary ?? `الصفحة ${pagination.page} من ${pagination.totalPages}`}
              </span>
              <button
                type="button"
                disabled={pagination.disabled || pagination.page >= pagination.totalPages}
                onClick={() => pagination.onPageChange(clampPage(pagination.page + 1, pagination.totalPages))}
                className={pagination.buttonClassName ?? DEFAULT_BUTTON}
              >
                {pagination.nextLabel ?? 'التالي'}
                {pagination.showIcons ? <NextIcon size={14} aria-hidden /> : null}
              </button>
            </>
          )}
        </nav>
      ) : null}
    </div>
  );
}
