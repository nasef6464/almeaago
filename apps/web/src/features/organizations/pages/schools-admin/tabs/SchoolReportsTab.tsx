import { useEffect,useState } from 'react';
import { Check, Printer, Download } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { organizationsClient,type SchoolContractData,type SchoolSummary } from '../../../api/organizations-client';
import { ALL_CONTRACT_MODULES } from '../../../utils/schoolContractModules';

type ReportData={
 school:SchoolSummary;students:number|null;teachers:number|null;supervisors:number|null;
 directorReady:boolean|null;contract:SchoolContractData|null|undefined;
};
const value=(number:number|null|undefined)=>number===null||number===undefined?'غير متاح':String(number);
const readiness=(known:boolean|null)=>known===null?'غير متاح':known?'مكتمل':'غير مكتمل';

function csvField(value:string){
 const safe=/^[\s\uFEFF]*[=+@-]/.test(value)||/^[\t\r\n]/.test(value)?"'"+value:value;
 return `"${safe.replace(/"/g,'""')}"`;
}

export function SchoolReportsTab() {
 const {selectedSchool,activeSchoolIdRef,setActiveTab}=useSchoolsAdmin();
 const [report,setReport]=useState<ReportData|null>(null);
 const [loading,setLoading]=useState(true);
 const [revision,setRevision]=useState(0);
 const [error,setError]=useState('');
 const schoolId=selectedSchool?.id||'';
 useEffect(()=>{
  if(!schoolId)return;
  const abort=new AbortController();
  setLoading(true);setReport(null);setError('');
  const supervisors=async()=>{
    let count=0,seen=0,expected:number|undefined;
    for(let page=1;;page++){
      const result=await organizationsClient.supervisorPlacements(schoolId,page,abort.signal);
      expected??=result.total;
      if(result.total!==expected)throw new Error('changed supervisor roster');
      count+=result.supervisors.filter(item=>item.scope!=='none').length;
      seen+=result.supervisors.length;
      if(seen===expected)return count;
      if(!result.supervisors.length||seen>expected)throw new Error('incomplete supervisor roster');
    }
  };
  void Promise.allSettled([
    organizationsClient.school(schoolId),
    organizationsClient.roster(schoolId,{role:'student',isActive:true,limit:1},abort.signal),
    organizationsClient.roster(schoolId,{role:'teacher',isActive:true,limit:1},abort.signal),
    supervisors(),
    organizationsClient.directors(schoolId,abort.signal),
    organizationsClient.contract(schoolId,abort.signal),
  ]).then(([school,students,teachers,supervisor,directors,contract])=>{
    if(abort.signal.aborted||activeSchoolIdRef.current!==schoolId)return;
    if(school.status!=='fulfilled'||school.value.school.id!==schoolId){setError('تعذر التحقق من بيانات المدرسة.');setLoading(false);return;}
    setReport({
      school:school.value.school,
      students:students.status==='fulfilled'?students.value.pagination.total:null,
      teachers:teachers.status==='fulfilled'?teachers.value.pagination.total:null,
      supervisors:supervisor.status==='fulfilled'?supervisor.value:null,
      directorReady:directors.status==='fulfilled'?directors.value.directors.some(item=>item.membership.status==='active'&&item.user.status==='active'):null,
      contract:contract.status==='fulfilled'?contract.value.contract:contract.reason?.status===404?null:undefined,
    });
    setLoading(false);
  });
  return()=>abort.abort();
 },[schoolId,revision]);
 const contract=report?.contract;
 const now=Date.now();
 const contractReady=contract===undefined?null:Boolean(contract?.status==='active'&&(!contract.validFrom||Date.parse(contract.validFrom)<=now)&&(!contract.validUntil||Date.parse(contract.validUntil)>=now));
 const rows: [string,string][] = report?[
  ['اسم المدرسة',report.school.name],['رمز المدرسة',report.school.code],
  ['حالة المدرسة',report.school.status==='active'?'نشطة':report.school.status==='archived'?'مؤرشفة':'غير نشطة'],
  ['الفصول النشطة',value(report.school.stats?.classesCount)],['الطلاب النشطون',value(report.students)],
  ['المعلمون النشطون',value(report.teachers)],['تكليفات المشرفين',value(report.supervisors)],
  ['القيادة المدرسية',readiness(report.directorReady)],['العقد',readiness(contractReady)],
  ['المقاعد المتعاقد عليها',value(contract?.metadata?.maxSeats)],['الفصول المتعاقد عليها',value(contract?.metadata?.maxClasses)],
  ['الوحدات المحددة في العقد',contract?contract.modules.map(code=>ALL_CONTRACT_MODULES.find(item=>item.id===code)?.title||code).join('، '):'غير متاح'],
  ['أكواد الوصول المتاحة',value(report.school.stats?.activeAccessCodesCount)],
  ['الباقات النشطة',value(report.school.stats?.activePackagesCount)],
 ]:[];
 function exportReport(){
  if(!report||activeSchoolIdRef.current!==schoolId)return;
  const csv='\uFEFF'+[['البند','القيمة'],...rows,['تاريخ الاستخراج',new Date().toISOString()]].map(row=>row.map(csvField).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  const link=document.createElement('a');link.href=url;link.download=`school-report-${report.school.code}.csv`;link.click();URL.revokeObjectURL(url);
 }
 return <div className="space-y-6">
  <style>{`@media print { body * {visibility:hidden!important} #school-handover-report,#school-handover-report *{visibility:visible!important} #school-handover-report{position:absolute!important;inset:0!important;width:100%!important;background:white!important;color:black!important;padding:16px!important;} #school-handover-report .no-print{display:none!important} }`}</style>
  <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
   <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div><h2 className="text-lg font-black text-gray-900">تقارير التسليم والجاهزية التشغيلية (Handover)</h2><p className="text-xs font-bold text-gray-500">وثيقة مبنية على بيانات المدرسة الحالية، دون كلمات المرور أو رموز الوصول السرية.</p></div>
    <div className="flex flex-wrap gap-2">
     <button type="button" onClick={()=>setRevision(value=>value+1)} disabled={loading} className="min-h-10 rounded-lg border px-3 text-xs font-bold">تحديث التقرير</button>
     <button type="button" onClick={()=>window.print()} disabled={loading||!report} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50"><Printer size={15}/>طباعة وثيقة التسليم</button>
     <button type="button" onClick={exportReport} disabled={loading||!report} className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-black disabled:opacity-50"><Download size={15}/>تصدير تقرير المدرسة CSV</button>
    </div>
   </div>
   {loading&&<p role="status">جارٍ تحميل التقرير...</p>}
   {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
   <section id="school-handover-report" aria-label="وثيقة تسليم المدرسة" className="rounded-2xl border bg-gray-50 p-5 space-y-4">
    <h3 className="text-base font-black">وثيقة تسليم المدرسة {report?.school.name||selectedSchool?.name}</h3>
    <p className="text-xs text-gray-500">بيانات المدرسة وحسابات القيادة المدرسية</p>
    {report&&<dl className="grid gap-2 sm:grid-cols-2">
     {rows.map(([label,text])=><div key={label} className="rounded-lg border bg-white p-3"><dt className="text-xs text-gray-500">{label}</dt><dd aria-label={label} className="break-words text-sm font-bold">{text}</dd></div>)}
    </dl>}
    <div className="grid gap-2 sm:grid-cols-2 text-xs font-bold text-gray-600">
     {[
      ['الفصول الدراسية وقوائم الطلاب المسجلين',!report||report.students===null?null:Boolean(report.students>0&&(report.school.stats?.classesCount??0)>0)],
      ['أكواد التفعيل ورابط الوصول السريع',!report?null:Boolean((report.school.stats?.activeAccessCodesCount??0)>0)],
      ['صلاحيات المشرفين والمعلمين الأكاديمية',!report||report.teachers===null||report.supervisors===null?null:report.teachers>0||report.supervisors>0],
     ].map(([label,complete])=><div key={String(label)} className="flex items-center gap-2"><Check size={14} className={complete?'text-emerald-600':'text-gray-400'}/><span>{label}: {readiness(complete as boolean|null)}</span></div>)}
    </div>
    <div className="no-print flex flex-wrap gap-2">
     <button type="button" onClick={()=>setActiveTab('classes')} className="min-h-10 rounded-lg border px-3 text-xs">فتح كشف الطلاب للتصدير</button>
     <button type="button" onClick={()=>setActiveTab('packages')} className="min-h-10 rounded-lg border px-3 text-xs">فتح كشف أكواد الباقات</button>
     <button type="button" onClick={()=>setActiveTab('relations')} className="min-h-10 rounded-lg border px-3 text-xs">مراجعة تكليفات الكادر</button>
    </div>
   </section>
  </div>
 </div>;
}
