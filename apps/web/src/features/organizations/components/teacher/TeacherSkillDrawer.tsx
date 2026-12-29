import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { buildTeacherSupportGroup, type TeacherSupportGroup } from '../../utils/teacherSupportGroup';
import {
  EVIDENCE_STATUS_LABELS,
  formatSkillAccuracy,
  type TeacherSkillRow,
} from '../../utils/teacherSkillsHelpers';

export function TeacherSkillDrawer({ skill, onClose, onCreateRemedialQuiz, onSelectSupportGroup }: {
  skill: TeacherSkillRow;
  onClose: () => void;
  onSelectSupportGroup?: (group: TeacherSupportGroup) => void;
  onCreateRemedialQuiz: (title: string, className: string, skillId?: string) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const handleEscape = (event:KeyboardEvent) => { if(event.key==='Escape')onClose(); };
    window.addEventListener('keydown',handleEscape);
    return () => window.removeEventListener('keydown',handleEscape);
  },[onClose]);

  const group = buildTeacherSupportGroup(skill);
  const canPrepare = Boolean(skill.classId && skill.supportStudents.length);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
      <section role="dialog" aria-modal="true" aria-label={`شواهد مهارة ${skill.skill}`} className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-black text-indigo-700">شواهد الطلاب المعروضة</span>
            <h3 className="text-base font-black text-slate-900 mt-1">{skill.skill}</h3>
            <p className="text-xs text-slate-500 mt-1">
              {skill.subjectName} · {skill.className} · دقة الإجابات: {formatSkillAccuracy(skill.accuracy)}
            </p>
            <p className="text-xs text-slate-600 mt-1">{skill.accuracy===null ? 'لا توجد دقة قابلة للحساب في الشواهد المعروضة.' : `${skill.correct} صحيحة من ${skill.answered} إجابة محفوظة.`}</p>
          </div>
          <button ref={closeRef} type="button" aria-label="إغلاق شواهد المهارة" onClick={onClose} className="rounded-xl p-2 text-slate-500 hover:bg-slate-100">
            <X size={18}/>
          </button>
        </div>

        {skill.supportStudents.length===0 && (
          <p className="rounded-xl border bg-slate-50 p-3 text-xs text-slate-700">
            لا توجد إشارة دعم مستوفية لحد الشواهد في النتائج المعروضة. لا يعني ذلك إتقان جميع الطلاب للمهارة.
          </p>
        )}
        <ul className="space-y-2 max-h-72 overflow-y-auto">
          {skill.studentEvidence.map(student=>{
            const status=EVIDENCE_STATUS_LABELS[student.status];
            return <li key={student.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
              <div>
                <h4 className="text-xs font-black text-slate-900">{student.name}</h4>
                <p className="text-xs text-slate-600 mt-1">{student.accuracy===null?'لا توجد دقة قابلة للحساب':`${student.correct} صحيحة من ${student.answered} إجابة · الدقة ${formatSkillAccuracy(student.accuracy)}`}</p>
              </div>
              <span className={`rounded-lg px-2 py-1 text-xs font-black border ${status.badgeClass}`}>{status.label}</span>
            </li>;
          })}
        </ul>
        {skill.missingStudents>0 && <p className="text-xs text-slate-600">لم تظهر أدلة لهذه المهارة لدى {skill.missingStudents} من طلاب الصفحة؛ قد تكون خارج البيانات المعروضة، ولا نحسبهم ضعفاء أو غير مقاسين تلقائيًا.</p>}
        <div className="flex flex-col items-start gap-3 border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-600">إشارات الدعم: {skill.supportStudents.length} · شواهد غير كافية: {skill.insufficientStudents.length} · غير مقاس: {skill.unmeasuredStudents.length}</span>
          {group && onSelectSupportGroup && <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
            <p className="text-sm font-black text-indigo-900">مجموعة دعم مقترحة ({group.students.length})</p>
            <p className="text-xs text-indigo-900">من الصفحة الحالية فقط، وفق الشواهد الكافية. لا تشمل ناقصي الشواهد أو غير المقاسين. راجع الطلاب ثم اختر تدريبًا منشورًا مناسبًا لنفس المادة.</p>
            <button type="button" className="rounded-xl bg-indigo-700 px-4 py-3 text-xs font-black text-white" onClick={() => {onSelectSupportGroup(group); onClose();}}>تكليف مجموعة الدعم بتدريب منشور</button>
          </div>}
          {canPrepare ? <button type="button" onClick={() => {
            onCreateRemedialQuiz(`تدريب علاجي: ${skill.skill}`, skill.className, skill.id);
            onClose();
          }} className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-black text-white">
            فتح إعداد تدريب للفصل على المهارة
          </button> : <p className="text-xs text-slate-500">{skill.supportStudents.length ? 'حدد فصلًا فعليًا قبل إعداد تدريب علاجي موجّه.' : 'يمكن إعداد تدريب مراجعة عام، لكن لا توجد هنا شواهد كافية لتوصية علاجية موجّهة.'}</p>}
        </div>
      </section>
    </div>
  );
}
