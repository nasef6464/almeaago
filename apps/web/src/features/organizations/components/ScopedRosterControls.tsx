import type { ScopedStudentPage } from '../hooks/useScopedStudentPage';

export function ScopedRosterControls({roster,classLabel,searchLabel,hideClassSelector=false}:{roster:ScopedStudentPage;classLabel:string;searchLabel:string;hideClassSelector?:boolean}){
 return <div className="mb-3 space-y-2">
  <div className={hideClassSelector?"grid gap-2":"grid gap-2 sm:grid-cols-2"}>
   {!hideClassSelector&&<label className="text-xs font-bold text-slate-700">{classLabel}<select aria-label={classLabel} value={roster.classId} onChange={e=>roster.selectClass(e.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">اختر فصلًا</option>{roster.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
   <label className="text-xs font-bold text-slate-700">{searchLabel}<input type="search" dir="auto" aria-label={searchLabel} placeholder="اسم الطالب أو بريده" value={roster.query} maxLength={120} onChange={e=>roster.search(e.target.value)} disabled={!roster.selectedClass} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm disabled:opacity-50"/></label>
  </div>
  {roster.tooLong&&<p role="alert" className="text-xs text-rose-700">اكتب اسمًا أو بريدًا أقصر (حد البحث 120 بايت).</p>}
  {roster.total!==undefined&&<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><p>المعروض {roster.students.length} من {roster.total} طالبًا في نتائج البحث.</p>{(roster.page>1||roster.hasMore)&&<nav aria-label="صفحات الطلاب" className="flex items-center gap-2"><button type="button" aria-label="الصفحة السابقة للطلاب" disabled={roster.page===1} onClick={roster.previous} className="rounded-lg border px-3 py-2 font-bold disabled:opacity-40">السابق</button><span>صفحة {roster.page}</span><button type="button" aria-label="الصفحة التالية للطلاب" disabled={!roster.hasMore} onClick={roster.next} className="rounded-lg border px-3 py-2 font-bold disabled:opacity-40">التالي</button></nav>}</div>}
 </div>;
}
