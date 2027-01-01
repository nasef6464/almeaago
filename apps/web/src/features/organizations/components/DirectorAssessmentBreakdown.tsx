import type {DirectorAssessmentMeasuredDimension,DirectorAssessmentReport} from '../api/organizations-client';
import { DataTable } from '../../../shared/components/DataTable';

function DimensionTable({label,items}:{label:string;items:DirectorAssessmentMeasuredDimension[]}){
  if(!items.length)return null;
  return <section className="space-y-2">
    <h5 className="text-sm font-black text-slate-800">{label}</h5>
    <DataTable
      caption={label}
      containerClassName=""
      scrollClassName="overflow-x-auto rounded-xl border"
      tableClassName="w-full text-right text-xs"
      theadClassName="bg-slate-50"
      tbodyClassName=""
      rowClassName="border-t"
      rows={items}
      rowKey={(item)=>item.id}
      columns={[
        {id:'name',header:'التصنيف',headerClassName:'p-2 whitespace-nowrap',className:'p-2 min-w-28',rowHeader:true,cell:(item)=>item.name||'تصنيف غير مسمى'},
        {id:'evidence',header:'نتائج موثقة',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.evidenceAttempts},
        {id:'answered',header:'أجاب',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.answered},
        {id:'correct',header:'صحيح',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.correctAnswers},
        {id:'wrong',header:'خطأ',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.wrongAnswers},
        {id:'unanswered',header:'متروك',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.unanswered},
        {id:'accuracy',header:'الدقة الخام',headerClassName:'p-2 whitespace-nowrap',className:'',cell:(item)=>item.accuracy===null?'—':Math.round(item.accuracy)+'%'},
      ]}
    />
  </section>;
}
export function DirectorAssessmentBreakdown({report}:{report:DirectorAssessmentReport}) {
  return <div className="min-w-0 space-y-4" dir="rtl">
    <p className="text-sm text-slate-600">المادة أولًا، ثم الأقسام والمهارات. الدقة من الإجابات المسجلة فقط ولا تمثل درجة قياس رسمية أو حكم إتقان مستقل.</p>
    {report.subjects.length===0&&report.subjectBreakdowns.length===0?
      <p className="rounded-xl border border-dashed p-4 text-sm text-slate-500">لا توجد بيانات مواد مصنفة في النتائج المحفوظة.</p>:
      <>
        <DimensionTable label="المواد" items={report.subjects}/>
        {report.subjectBreakdowns.map(group=><details key={group.subject.id} className="rounded-xl border p-3">
          <summary className="cursor-pointer font-bold">{group.subject.name} • التفاصيل</summary>
          <div className="mt-3 space-y-3"><DimensionTable label="الأقسام" items={group.sections}/><DimensionTable label="المهارات" items={group.skills}/></div>
        </details>)}
        {report.subjectBreakdowns.length===0&&<><DimensionTable label="الأقسام المسجلة" items={report.sections}/><DimensionTable label="المهارات المسجلة" items={report.skills}/></>}
      </>}
    {Object.entries({المواد:report.coverage.subjects,الأقسام:report.coverage.sections,المهارات:report.coverage.skills}).map(([label,coverage])=>coverage&&!coverage.complete?
      <p key={label} className="text-xs text-amber-800">تغطية {label}: {coverage.withEvidence} من {coverage.completed} نتيجة؛ الأدلة الناقصة لا تُحسب صفرًا{coverage.questionsExpected!==undefined?` (${coverage.questionsWithEvidence??0}/${coverage.questionsExpected} سؤالًا موثقًا)`:''}.</p>:null)}
  </div>;
}
