import type { RecentlyUnlinkedStudent } from '../api/parents-types';

function date(value: string) {
  return new Date(value).toLocaleDateString('ar-SA', { year: 'numeric', month: 'short', day: 'numeric' });
}

type RecentlyUnlinkedChildrenProps = {
  items: RecentlyUnlinkedStudent[];
  busyId: string;
  onUndo: (studentId: string) => void;
  variant: 'empty' | 'link';
};

export function RecentlyUnlinkedChildren({ items, busyId, onUndo, variant }: RecentlyUnlinkedChildrenProps) {
  if (items.length === 0) return null;

  if (variant === 'empty') {
    return (
      <div className="mx-auto mt-6 max-w-md space-y-3 text-right">
        <h3 className="text-xs font-black text-amber-900">أبناء أُلغي ربطهم مؤخرًا ويمكن التراجع خلال 7 أيام:</h3>
        {items.map((child) => (
          <div key={child.studentId} className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <div>
              <div className="text-xs font-black text-slate-900">{child.name}</div>
              <div className="text-[11px] font-bold text-slate-500">يمكن التراجع حتى {date(child.undoUntil)}</div>
            </div>
            <button
              type="button"
              disabled={busyId === child.studentId}
              onClick={() => onUndo(child.studentId)}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              {busyId === child.studentId ? 'جاري الاستعادة...' : 'التراجع واستعادة الربط'}
            </button>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
      <h3 className="text-xs font-black text-amber-900">أبناء أُلغي ربطهم مؤخرًا ويمكن التراجع:</h3>
      <div className="divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white">
        {items.map((child) => (
          <div key={child.studentId} className="flex items-center justify-between gap-3 p-3">
            <div>
              <div className="text-xs font-black text-slate-900">{child.name}</div>
              <div className="text-[11px] font-bold text-slate-500">يمكن التراجع حتى {date(child.undoUntil)}</div>
            </div>
            <button
              type="button"
              disabled={busyId === child.studentId}
              onClick={() => onUndo(child.studentId)}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              {busyId === child.studentId ? 'جاري الاستعادة...' : 'التراجع واستعادة الربط'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
