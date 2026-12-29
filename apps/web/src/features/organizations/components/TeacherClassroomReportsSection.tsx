import { ClassroomPeriodReport } from '../../classroom/components/analytics/ClassroomPeriodReport';
import { ClassroomHistoryReport } from '../../classroom/components/analytics/ClassroomHistoryReport';

interface Props{
 schoolId:string;
 assignments:Array<{assignmentId:string;classId:string;className:string;subjectId?:string;subjectName?:string;studentCount:number}>;
 initialClassId?:string;
 onPrepareIntervention?:(skillOrClass:string)=>void;
}
export function TeacherClassroomReportsSection({schoolId,assignments,initialClassId,onPrepareIntervention}:Props){
 const classes=[...new Map(assignments.map(a=>[a.classId,{id:a.classId,name:a.className}])).values()];
 const subjects=[...new Map(assignments.filter(a=>a.subjectId).map(a=>[a.subjectId!,{id:a.subjectId!,name:a.subjectName||'المادة'}])).values()];
 return <div className="space-y-4" dir="rtl">
  <ClassroomHistoryReport key={schoolId+':'+(initialClassId||'')} schoolId={schoolId} classes={classes} subjects={subjects} initialClassId={initialClassId} canExport/>
  <ClassroomPeriodReport key={schoolId} schoolId={schoolId} classes={classes} subjects={subjects}/>
  {onPrepareIntervention&&<button onClick={()=>onPrepareIntervention('المهارات المستهدفة')} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white">إعداد تدريب علاجي من بنك الأسئلة</button>}
 </div>;
}
