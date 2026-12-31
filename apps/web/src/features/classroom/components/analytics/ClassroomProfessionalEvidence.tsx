import { createPortal } from 'react-dom';
import type { ProfessionalEvidence } from './classroomProfessionalEvidenceModel';

const printId='classroom-professional-evidence-print';
const dateLabel=(value:string|null)=>value?new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(new Date(value)):'غير مسجل';
function EvidenceSheet({evidence,className,subjectName}:{evidence:ProfessionalEvidence;className:string;subjectName:string}){
 const metrics=[
  ['مدة الحصة (دقيقة)',evidence.durationMinutes??'غير مقاسة'],['الطلاب المتوقعون',evidence.expected],
  ['الطلاب المنضمون',evidence.joined],['الحضور',evidence.present],['المتأخرون',evidence.late],
  ['الغائبون',evidence.absent],['المعذورون',evidence.excused],['عدد الإجابات',evidence.responses],
  ['الأسئلة المنشورة',evidence.publishedQuestions],['إصدارات الأسئلة المميزة',evidence.questionVersions],
 ];
 const sources=[['معرف الحصة',evidence.sessionId],['معرف المدرسة',evidence.schoolId],['معرف الفصل',evidence.classId],['معرف المادة',evidence.subjectId],['معرف المعلم',evidence.teacherId]];
 return <article dir="rtl" className="space-y-4 rounded-xl border bg-white p-4 text-right text-slate-900">
  <header className="border-b pb-3"><p className="text-xs font-bold text-indigo-700">المئة · ملف الإنجاز المهني</p><h4 className="text-lg font-black">شاهد مهني للحصة</h4><p className="text-sm">{className} · {subjectName}</p></header>
  <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
   <div><dt className="font-bold">بداية الحصة</dt><dd>{dateLabel(evidence.startedAt)}</dd></div>
   <div><dt className="font-bold">نهاية الحصة</dt><dd>{dateLabel(evidence.endedAt)}</dd></div>
   <div><dt className="font-bold">وقت حفظ التقرير النهائي</dt><dd>{dateLabel(evidence.finalizedAt)}</dd></div>
   <div><dt className="font-bold">التوقيت</dt><dd>الرياض (UTC+3)</dd></div>
  </dl>
  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{metrics.map(([label,value])=><div key={label} className="rounded-lg border p-2"><dt className="text-xs font-bold">{label}</dt><dd className="mt-1 text-lg font-black">{value}</dd></div>)}</dl>
  <section aria-label="مصدر الشاهد" className="space-y-2 border-t pt-3 text-xs">
   <h5 className="font-black">المصدر: التقرير النهائي المحفوظ للحصة</h5>
   <dl className="grid gap-2 sm:grid-cols-2">{sources.map(([label,value])=><div key={label} className="min-w-0"><dt className="font-bold">{label}</dt><dd className="break-all" dir="ltr">{value}</dd></div>)}</dl>
   <p>وقت تثبيت المصدر (ISO 8601): <bdi dir="ltr">{evidence.finalizedAt}</bdi></p>
   <p>شاهد على تنفيذ الحصة، وليس شهادة اعتماد أو مقياسًا للإتقان. يحتوي على مجاميع دون أسماء الطلاب أو إجاباتهم؛ يظل مستندًا خاصًا بالمدرسة.</p>
  </section>
 </article>;
}
export function ClassroomProfessionalEvidence({evidence,className,subjectName,canExport,onBack}:{evidence:ProfessionalEvidence;className:string;subjectName:string;canExport:boolean;onBack:()=>void}){
 return <section aria-label="شاهد مهني للحصة" className="space-y-3">
  <div className="flex flex-wrap gap-2">
   <button type="button" className="rounded-lg border px-3 py-2 text-sm font-bold" onClick={onBack}>العودة لتقرير الحصة</button>
   {canExport&&<button type="button" className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-bold text-white" onClick={()=>window.print()}>طباعة الشاهد / PDF</button>}
  </div>
  <EvidenceSheet evidence={evidence} className={className} subjectName={subjectName}/>
  {canExport&&createPortal(<div id={printId} className="hidden">
   <style>{`@media print { @page { size:A4; margin:12mm; } html,body {color-scheme:light!important;background:#fff!important;color:#111!important} #${printId} article, #${printId} article * {color:#111!important;background-color:transparent!important;border-color:#d1d5db!important} #${printId} article {background-color:#fff!important} body > :not(#${printId}) { display:none!important } #${printId} { display:block!important; width:100%!important; color:#111!important; background:#fff!important; } #${printId} article { border:0!important; padding:0!important; } #${printId} dl > div {break-inside:avoid} }`}</style>
   <EvidenceSheet evidence={evidence} className={className} subjectName={subjectName}/>
  </div>,document.body)}
 </section>;
}
