import { useSupervisorTestsModel } from './SupervisorTestsContext';
import type { SupervisorTestsStatusFilter } from './useSupervisorTestsDataState';

export function SupervisorTestsFilters(){
 const {tabFilter,setTabFilter,pathFilter,setPathFilter,subjectFilter,setSubjectFilter,classFilter,setClassFilter,statusFilter,setStatusFilter,searchQuery,setSearchQuery,classes,pathOptions,subjectOptions,hasActiveFilters,resetFilters}=useSupervisorTestsModel();
 const selectClass="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-sm font-bold";
 return <section aria-label="تصفية الاختبارات" className="rounded-2xl border bg-white p-4 space-y-3">
  <div className="flex flex-wrap gap-2">
   {([{id:'all',label:'الكل'},{id:'test',label:'اختبارات مدرسية'},{id:'mock',label:'محاكيات مدرسية'},{id:'drill',label:'تدريبات علاجية'}] as const).map(item=><button key={item.id} type="button" aria-pressed={tabFilter===item.id} onClick={()=>setTabFilter(item.id)} className={`rounded-xl px-3 py-2 text-xs font-bold ${tabFilter===item.id?'bg-indigo-600 text-white':'bg-slate-100 text-slate-700'}`}>{item.label}</button>)}
  </div>
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
   <label className="text-xs font-bold">المسار<select className={selectClass} value={pathFilter} onChange={e=>{setPathFilter(e.target.value);setSubjectFilter('all');}}><option value="all">كل المسارات</option>{pathOptions.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label className="text-xs font-bold">المادة<select className={selectClass} value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="all">كل المواد</option>{subjectOptions.filter(s=>pathFilter==='all'||s.pathId===pathFilter).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label className="text-xs font-bold">الفصل<select className={selectClass} value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option value="all">كل الفصول</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label className="text-xs font-bold">الحالة<select className={selectClass} value={statusFilter} onChange={e=>setStatusFilter(e.target.value as SupervisorTestsStatusFilter)}><option value="all">كل الحالات</option><option value="draft">مسودة</option><option value="pending_review">قيد المراجعة</option><option value="approved">معتمد</option><option value="rejected">مرفوض</option><option value="archived">مؤرشف</option></select></label>
  </div>
  <div className="flex flex-wrap items-center gap-2">
   <input aria-label="بحث الاختبارات بالعنوان أو الكود" type="search" className="min-w-0 flex-1 rounded-xl border p-2 text-sm" placeholder="ابحث بالعنوان أو الكود…" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/>
   {hasActiveFilters&&<button onClick={resetFilters} className="rounded-lg border px-3 py-2 text-xs font-bold">إعادة ضبط الفلاتر</button>}
  </div>
 </section>;
}
