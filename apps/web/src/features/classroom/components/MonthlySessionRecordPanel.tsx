import { useEffect, useState } from 'react';
import { classroomClient } from '../api/classroom-client';
import type { MonthlySessionRecord } from '../api/classroom-types';

const attendanceLabel: Record<string, string> = {
  present: 'حاضر', late: 'متأخر', absent: 'غائب', excused: 'بعذر',
};

function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value || '';
  const month = parts.find((part) => part.type === 'month')?.value || '';
  return `${year}-${month}`;
}

function accuracy(value: number | null): string {
  return value === null ? 'لا إجابات بعد' : `${value}%`;
}

export function MonthlySessionRecordPanel({ studentId, studentName }: {
  studentId: string;
  studentName?: string;
}) {
  const [month, setMonth] = useState(currentMonth);
  const [record, setRecord] = useState<MonthlySessionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentId || !/^\d{4}-\d{2}$/.test(month)) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    classroomClient.monthlyRecord(studentId, month, controller.signal)
      .then((result) => setRecord(result.record))
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setRecord(null);
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل سجل الحصص الشهري');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [studentId, month]);

  return (
    <section aria-label="سجل الحصص الذكية الشهري" className="rounded-3xl border border-emerald-100 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900">سجل الحصص الذكية الشهري{studentName ? ` — ${studentName}` : ''}</h2>
          <p className="mt-1 text-xs font-bold leading-6 text-slate-500">
            شغل الحصص الذكية فقط، منفصل عن تقارير الاختبارات وعن الشغل المستقل على المنصة.
          </p>
        </div>
        <label className="text-xs font-black text-slate-600">
          الشهر
          <input
            aria-label="شهر سجل الحصص"
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="mt-1 block min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold"
          />
        </label>
      </div>

      {loading ? <p className="mt-5 text-sm font-bold text-slate-500">جاري تحميل سجل الحصص…</p> : null}
      {error ? <p role="alert" className="mt-5 rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p> : null}

      {record && !loading ? (
        <div className="mt-5 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['حصص حضرها', record.sessionsAttended],
              ['أسئلة أجابها', record.questionsAnswered],
              ['إجابات صحيحة', record.correctAnswers],
              ['الدقة', accuracy(record.accuracy)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-emerald-50/70 p-4">
                <div className="text-xs font-black text-emerald-700">{label}</div>
                <div className="mt-2 text-2xl font-black text-slate-900">{value}</div>
              </div>
            ))}
          </div>
          <p className="text-xs font-bold text-slate-500">
            الحضور: حاضر {record.presentCount} · متأخر {record.lateCount} · غائب {record.absentCount} · بعذر {record.excusedCount}
          </p>

          {record.sessions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-5 text-sm font-bold text-slate-500">
              لا حصص ذكية منتهية في هذا الشهر.
            </p>
          ) : (
            <>
              <div>
                <h3 className="font-black text-slate-900">المهارات عبر الشهر</h3>
                {record.skills.length === 0 ? (
                  <p className="mt-2 text-sm font-bold text-slate-500">لا أسئلة مرتبطة بمهارة رئيسية بعد.</p>
                ) : (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {record.skills.map((skill) => (
                      <article key={skill.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <b className="text-sm text-slate-900">{skill.skillName}</b>
                          <span className="text-sm font-black text-emerald-700">{accuracy(skill.accuracy)}</span>
                        </div>
                        <p className="mt-2 text-xs font-bold text-slate-500">
                          {skill.correct} صحيحة من {skill.answered} سؤالًا في {skill.sessions} حصة
                        </p>
                        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${skill.accuracy ?? 0}%` }} />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-black text-slate-900">التقدم يومًا بيوم</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {record.dailyTrend.map((day) => (
                    <span key={day.date} className="rounded-xl bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800">
                      {day.date}: {day.sessions} حصة · {day.correct}/{day.answered} · {accuracy(day.accuracy)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="min-w-[640px] w-full text-right text-sm">
                  <thead className="bg-slate-50 text-xs font-black text-slate-500">
                    <tr>
                      <th className="p-3">التاريخ</th><th className="p-3">المادة والفصل</th>
                      <th className="p-3">الحضور</th><th className="p-3">الأسئلة</th><th className="p-3">الدقة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {record.sessions.map((session) => (
                      <tr key={session.sessionId}>
                        <td className="p-3 font-bold">{session.startedAt ? new Date(session.startedAt).toLocaleDateString('ar-SA', { timeZone: 'Asia/Riyadh' }) : '—'}</td>
                        <td className="p-3">{session.subjectName || 'حصة ذكية'}{session.className ? ` · ${session.className}` : ''}</td>
                        <td className="p-3">{attendanceLabel[session.attendanceStatus] || session.attendanceStatus}</td>
                        <td className="p-3">{session.correct} صحيحة من {session.answered}</td>
                        <td className="p-3 font-black text-emerald-700">{accuracy(session.accuracy)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
