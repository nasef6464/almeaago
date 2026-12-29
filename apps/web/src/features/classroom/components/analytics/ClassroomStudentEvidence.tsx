import { useState } from 'react';
import type { ClassroomReport } from '../../api/classroom-types';
import { optionLabel } from '../../../../shared/questionPresentation';
import { skillEvidence, type StudentEvidence } from './studentReportEvidence';

export function ClassroomStudentEvidence({students, questions, names, restricted=false}: {
  students: StudentEvidence[] | null; questions:ClassroomReport['questions']; names:Record<string,string>;restricted?:boolean;
}) {
  const [selected,setSelected] = useState('');
  if (restricted) return <p className="rounded-2xl border p-4 text-sm">عرض الإجابات الفردية يتطلب صلاحية التقارير التفصيلية.</p>;
  if (students === null) return <p className="rounded-2xl border p-4 text-sm">هذا التقرير القديم لا يحتوي على إجابات فردية محفوظة؛ لا يمكن استنتاج أداء طالب بعينه من إجمالي الفصل.</p>;
  const student = students.find(row=>row.attendance.studentId===selected);
  return <section className="space-y-3 rounded-3xl border bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
    <h3 className="font-black">أداء كل طالب في الحصة</h3>
    <p className="text-xs text-slate-500">الدقة من الإجابات المسجلة فقط. الأسئلة المنشورة قبل انضمام الطالب لا تُحتسب كمتروكة دون دليل.</p>
    <div className="overflow-x-auto">
      <table className="w-full text-right text-xs">
        <thead><tr className="border-b"><th className="p-2">الطالب</th><th>أجاب</th><th>صحيح</th><th>خطأ</th><th>متروك</th><th>الدقة</th><th>التفاصيل</th></tr></thead>
        <tbody>{students.map(row=><tr key={row.attendance.studentId} className="border-b">
          <th className="p-2">{row.attendance.studentName || row.attendance.studentId}</th>
          <td>{row.answered}</td><td>{row.correct}</td><td>{row.wrong}</td><td>{row.unanswered}</td><td>{row.answered? Math.round(row.correct/row.answered*100)+'%':'—'}</td>
          <td><button type="button" className="rounded-lg p-2 font-bold text-indigo-600" aria-expanded={selected===row.attendance.studentId} onClick={()=>setSelected(selected===row.attendance.studentId?'':row.attendance.studentId)}>عرض</button></td>
        </tr>)}</tbody>
      </table>
    </div>
    {student && <div className="space-y-3 rounded-2xl border p-3">
      <h4 className="font-bold">{student.attendance.studentName || student.attendance.studentId}</h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {questions.map(q=>{
          const response=student.responses.get(q.ordinal);
          return <div className="rounded-xl border p-2 text-xs" key={q.ordinal}>
            <span className="font-bold">السؤال {q.ordinal+1}: </span>
            {response ? (response.correct?'صحيح':'خطأ')+' · الخيار '+optionLabel(response.selectedOptionIndex) : student.eligible.has(q.ordinal)?'لم يجب':'غير محسوب (لم يثبت التعرّض للسؤال)'}
          </div>;
        })}
      </div>
      <h5 className="text-sm font-bold">أدلة المهارات</h5>
      {skillEvidence([student],questions,names).map(skill=><div className="text-xs" key={skill.skillId}>{skill.skillName}: {skill.correctCount}/{skill.totalQuestions} · {skill.totalQuestions<3?'أدلة غير كافية':skill.isWeak?'يحتاج متابعة':'لا يظهر ضعف وفق العينة الحالية'}</div>)}
      {!student.answered&&<p className="text-xs text-slate-500">لا توجد إجابات مسجلة لتقييم المهارات.</p>}
    </div>}
  </section>;
}
