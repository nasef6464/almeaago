import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsSummary(){
 const {assessments,page,hasMore,loading,setPage,retryList,error}=useSupervisorTestsModel();
 return <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-xs font-bold">
  <span>{loading?'جارٍ التحميل…':error?'القائمة غير متاحة':`الصفحة ${page} · ${assessments.length} اختبارًا في الصفحة`}</span>
  <div className="flex gap-2">
   <button disabled={page<2||loading} onClick={()=>setPage(page-1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">السابق</button>
   <button disabled={!hasMore||loading} onClick={()=>setPage(page+1)} className="rounded-lg border px-3 py-2 disabled:opacity-40">التالي</button>
   {error&&<button onClick={retryList} className="rounded-lg border px-3 py-2">إعادة المحاولة</button>}
  </div>
 </div>;
}
