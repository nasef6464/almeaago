import { useState } from 'react';
import { ClassroomPrivateStudentResponses } from './ClassroomPrivateStudentResponses';
import { Hand, UserCheck } from 'lucide-react';
import type { RosterMember } from '../../../organizations/api/organizations-client';
import type { ClassroomAttendance, ClassroomAttendanceStatus } from '../../api/classroom-types';

const attendanceLabel: Record<ClassroomAttendanceStatus, string> = {
  present: 'حاضر',
  late: 'متأخر',
  absent: 'غائب',
  excused: 'بعذر',
};

interface ClassroomAttendanceSectionProps {
  attendance: ClassroomAttendance;
  rosterById: Map<string, RosterMember>;
  raisedHands: string[];
  busy: string;
  onOpenRosterDrawer: () => void;
  onLowerStudentHand: (studentId: string) => void;
  onChangeAttendance: (studentId: string, status: ClassroomAttendanceStatus) => void;
}

export function ClassroomAttendanceSection({
  attendance,
  rosterById,
  raisedHands,
  busy,
  onOpenRosterDrawer,
  onLowerStudentHand,
  onChangeAttendance,
}: ClassroomAttendanceSectionProps) {
  const [selected,setSelected]=useState('');
  return (
    <section data-testid="classroom-attendance" className="rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="text-emerald-600" size={19} />
            <h2 className="text-lg font-black">الحضور الذكي</h2>
          </div>
          <p className="mt-1 text-xs font-bold text-gray-500">
            الانضمام قبل أول نشر = حاضر؛ بعد أول نشر = متأخر. يمكن للمعلم تصحيح الحالة، حتى لطالب لم ينضم بعد.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-black">
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">
            حاضر {attendance.present}
          </span>
          <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-700">
            متأخر {attendance.late}
          </span>
          <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700">
            غائب {attendance.absent}
          </span>
          <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-700">
            بعذر {attendance.excused}
          </span>
          <button
            type="button"
            onClick={onOpenRosterDrawer}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100"
          >
            إدارة الكشف {raisedHands.length > 0 ? `(✋ ${raisedHands.length})` : ''}
          </button>
        </div>
      </div>

      {raisedHands.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs font-black text-amber-900">
          <Hand size={15} className="animate-bounce" />
          <span>طلبات مشاركة ({raisedHands.length}):</span>
          {raisedHands.map((studentId) => (
            <button
              key={studentId}
              type="button"
              onClick={() => onLowerStudentHand(studentId)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              {rosterById.get(studentId)?.name || studentId}
              <span>✕</span>
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {attendance.rows.map((row) => {
          const student = rosterById.get(row.studentId);
          return (
            <div
              key={row.studentId}
              className="flex items-center justify-between gap-3 rounded-2xl border p-3"
            >
              <div className="min-w-0">
                <div className="truncate font-black">{student?.name || row.studentId}</div>
                {row.joinedAt&&<button type="button" aria-label={'تفاصيل إجابات '+(student?.name||row.studentId)} aria-expanded={selected===row.studentId} onClick={()=>setSelected(selected===row.studentId?'':row.studentId)} className="mt-1 text-xs font-bold text-indigo-700">تفاصيل الإجابات الخاصة</button>}
                <div className="mt-1 text-[11px] font-bold text-gray-400">
                  {row.joinedAt
                    ? 'انضم ' +
                      new Date(row.joinedAt).toLocaleTimeString('ar-SA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'لم ينضم'}
                  {row.joinedMethod ? ' · ' + row.joinedMethod : ''}
                </div>
              </div>
              <select
                aria-label={'حضور ' + (student?.name || row.studentId)}
                value={row.attendanceStatus}
                disabled={busy === 'attendance:' + row.studentId}
                onChange={(e) =>
                  onChangeAttendance(row.studentId, e.target.value as ClassroomAttendanceStatus)
                }
                className="rounded-xl border p-2 text-xs font-black"
              >
                {Object.entries(attendanceLabel).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
      {selected&&attendance.rows.some(row=>row.studentId===selected)&&<ClassroomPrivateStudentResponses key={attendance.sessionId+':'+selected} sessionId={attendance.sessionId} studentId={selected} studentName={rosterById.get(selected)?.name||'الطالب'} onClose={()=>setSelected('')}/>}
    </section>
  );
}
