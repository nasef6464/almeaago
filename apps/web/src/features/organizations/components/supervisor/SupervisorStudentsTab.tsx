import { SupervisorEnrollmentPanel } from './SupervisorEnrollmentPanel';
import { Loader2 } from 'lucide-react';
import type { RosterMember, SchoolClass } from '../../api/organizations-client';
import { SUPERVISOR_PAGE_SIZE } from '../../hooks/useSupervisorDashboard';

interface SupervisorStudentsTabProps {
  schoolId: string;
  userId?: string;
  transferNotice: { schoolId: string; owner: string; failed: boolean; text: string } | null;
  classLoadFailed?: boolean;
  onRetryClasses: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  rosterBusy: boolean;
  rosterError: string;
  onRetryRoster: () => void;
  visibleRoster: RosterMember[];
  classes: SchoolClass[];
  transferPending: string;
  onMoveStudent: (member: RosterMember, fromClassId: string, destination: SchoolClass) => void;
  onSelectStudent: (userId: string) => void;
  total: number;
  page: number;
  onLoadMore: () => void;
  onResetPage: () => void;
}

export function SupervisorStudentsTab({
  schoolId,
  userId,
  transferNotice,
  classLoadFailed,
  onRetryClasses,
  search,
  onSearchChange,
  rosterBusy,
  rosterError,
  onRetryRoster,
  visibleRoster,
  classes,
  transferPending,
  onMoveStudent,
  onSelectStudent,
  total,
  page,
  onLoadMore,
  onResetPage,
}: SupervisorStudentsTabProps) {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold">تعلم الطلاب وجاهزيتهم</h2>
      <SupervisorEnrollmentPanel key={schoolId+userId} schoolId={schoolId} classes={classes} onAdded={onRetryRoster}/>
      {transferNotice?.schoolId === schoolId && transferNotice.owner === userId ? (
        <p
          role={transferNotice.failed ? 'alert' : 'status'}
          className={`rounded-xl border p-3 text-sm font-bold ${
            transferNotice.failed
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {transferNotice.text}
        </p>
      ) : null}
      {classLoadFailed ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          تعذر تحميل الفصول المتاحة للنقل.
          <button type="button" className="ms-3 font-bold underline" onClick={onRetryClasses}>
            إعادة تحميل الفصول
          </button>
        </div>
      ) : null}
      <label className="block text-sm font-bold">
        بحث عن طالب
        <input
          aria-label="بحث عن طالب"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          className="mt-2 block w-full rounded-xl border border-gray-300 p-2 sm:max-w-md"
          placeholder="اسم الطالب أو البريد الإلكتروني"
        />
      </label>
      {rosterBusy ? (
        <div className="flex items-center gap-2 text-sm">
          <Loader2 size={16} className="animate-spin" />
          جاري تحميل الطلاب...
        </div>
      ) : null}
      {rosterError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">
          {rosterError}
          <button type="button" onClick={onRetryRoster} className="ms-3 rounded-lg border px-3 py-1">
            إعادة المحاولة
          </button>
        </div>
      ) : null}
      {!rosterBusy && !rosterError && !visibleRoster.length ? (
        <p className="text-sm text-gray-500">لا يوجد طلاب ضمن نطاق الإشراف الحالي.</p>
      ) : null}
      {visibleRoster.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[320px] text-right text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="p-3">اسم الطالب</th>
                <th className="p-3">البريد الإلكتروني</th>
                <th className="p-3">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {visibleRoster.map((member) => {
                const source =
                  member.classIds?.length === 1
                    ? classes.find((item) => item.id === member.classIds[0])
                    : undefined;
                return (
                  <tr key={member.userId} className="border-t">
                    <td className="p-3 font-bold">{member.name}</td>
                    <td className="p-3">{member.email}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {source && classes.length > 1 ? (
                          <select
                            aria-label={`نقل الطالب ${member.name} إلى فصل آخر`}
                            value={source.id}
                            disabled={Boolean(transferPending) || rosterBusy}
                            onChange={(event) => {
                              const destination = classes.find((item) => item.id === event.target.value);
                              if (destination && destination.id !== source.id) {
                                onMoveStudent(member, source.id, destination);
                              }
                            }}
                            className="max-w-40 rounded-lg border border-gray-300 bg-gray-50 p-1.5 text-xs font-bold"
                          >
                            {classes.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                                {item.id === source.id ? ' (حالي)' : ''}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onSelectStudent(member.userId)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100"
                        >
                          ملف الطالب
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {total > SUPERVISOR_PAGE_SIZE && !rosterError ? (
        <div role="group" aria-label="عرض الطلاب" className="flex flex-wrap items-center justify-center gap-3 py-3 text-sm">
          <span className="text-gray-500">
            عرض {visibleRoster.length} من {total}
          </span>
          {visibleRoster.length < total ? (
            <button
              type="button"
              disabled={rosterBusy}
              onClick={onLoadMore}
              className="rounded-xl bg-indigo-50 px-4 py-2 font-bold text-indigo-700 disabled:opacity-40"
            >
              عرض المزيد
            </button>
          ) : null}
          {page > 1 ? (
            <button type="button" onClick={onResetPage} className="rounded-xl border px-4 py-2 font-bold">
              عرض أقل
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
