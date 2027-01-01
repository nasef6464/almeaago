import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ParentChildSummary } from '../../api/parents-types';
import { ParentChildSelector } from '../ParentChildSelector';
import {
  classroomClient,
  type ParentClassroomSession,
} from '../../../classroom/api/classroom-client';
import { joinMethodLabel } from '../../../classroom/utils/classroomJoinMethod';

const attendanceLabel: Record<string, string> = {
  present: 'حاضر',
  late: 'متأخر',
  absent: 'غائب',
  excused: 'بعذر',
};

export function ParentClassroomTab({
  children,
  selectedId,
  onSelect,
}: {
  children: ParentChildSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const [rows, setRows] = useState<ParentClassroomSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const hasChild = Boolean(selectedId && children.some((c) => c.studentId === selectedId));

  useEffect(() => {
    setRows([]);
    setError('');
    if (!hasChild) return;
    const controller = new AbortController();
    setLoading(true);
    classroomClient
      .parentSessions(selectedId, controller.signal)
      .then((res) => setRows(res.sessions))
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'تعذر تحميل حصص الابن');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [hasChild, selectedId]);

  return (
    <section
      aria-labelledby="parent-classroom-heading"
      className="rounded-3xl border border-slate-100 bg-white shadow-xs animate-fade-in"
    >
      <div className="border-b border-slate-100 p-5 sm:p-6">
        <h2 id="parent-classroom-heading" className="text-xl font-black text-slate-900">
          حصص الفصل الذكي
        </h2>
        <p className="mt-1 text-xs font-bold text-slate-500">
          حضور ابنك وإجاباته في الحصص المنتهية آخر 60 يومًا؛ بلا إجابات زملائه أو مفاتيح إجابة.
        </p>
        <ParentChildSelector children={children} selectedId={selectedId} onSelect={onSelect} />
      </div>
      <div className="p-5 sm:p-6">
        {!hasChild ? (
          <p className="text-center text-sm font-bold text-slate-500">اختر ابنًا مرتبطًا لعرض حصصه.</p>
        ) : loading ? (
          <p className="text-center text-sm font-bold text-slate-500">
            <Loader2 className="mx-auto mb-2 animate-spin" /> جاري تحميل الحصص...
          </p>
        ) : error ? (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</p>
        ) : rows.length === 0 ? (
          <p className="text-center text-sm font-bold text-slate-500">لا حصص منتهية لابنك في آخر 60 يومًا.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.sessionId} className="rounded-2xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-black">
                    {row.subjectName || 'حصة'} · {row.className}
                  </div>
                  <span
                    className={
                      'rounded-full px-3 py-1 text-xs font-black ' +
                      (row.joined ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')
                    }
                  >
                    {attendanceLabel[row.attendanceStatus] || row.attendanceStatus}
                  </span>
                </div>
                <div className="mt-1 text-xs font-bold text-slate-500">
                  {row.schoolName} · المعلم {row.teacherName}
                  {row.joined && row.joinedMethod ? ` · ${joinMethodLabel(row.joinedMethod)}` : ''}
                  {row.endedAt ? ` · ${new Date(row.endedAt).toLocaleString('ar-SA')}` : ''}
                </div>
                <div className="mt-2 text-sm font-bold">
                  أجاب {row.answered} من {row.questions} سؤالًا، منها {row.correct} صحيحة
                  {row.answered > 0
                    ? ` (${Math.round((row.correct / row.answered) * 100)}٪ من إجاباته)`
                    : ''}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
