import type { ClassroomLivePoll } from '../../api/classroom-types';

interface ClassroomLivePollBannerProps {
  activePoll: ClassroomLivePoll;
  busy: boolean;
  onClosePoll: () => void;
}

export function ClassroomLivePollBanner({
  activePoll,
  busy,
  onClosePoll,
}: ClassroomLivePollBannerProps) {
  return (
    <section
      data-testid="classroom-live-poll"
      className="rounded-3xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm space-y-2"
    >
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-black text-amber-900">التصويت السريع المباشر</h2>
          <div className="text-[11px] font-bold text-amber-700">
            إجمالي الأصوات: {activePoll.totalVotes || 0}
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClosePoll}
          className="rounded-lg border bg-white px-2.5 py-1 text-xs font-bold disabled:opacity-50"
        >
          إغلاق التصويت
        </button>
      </div>
      <p className="text-sm font-bold text-slate-900">{activePoll.prompt}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {activePoll.options.map((opt, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between rounded-xl border bg-white px-3 py-2 text-xs font-bold"
          >
            <span>{opt}</span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-black text-amber-900">
              {activePoll.counts?.[String(idx)] || 0}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
