import { useState } from 'react';
import { LiveSessionsManager } from './LiveSessionsManager';
import { ClassroomHistoryReport } from '../../classroom/components/analytics/ClassroomHistoryReport';
import { ClassroomPeriodReport } from '../../classroom/components/analytics/ClassroomPeriodReport';
import type { SchoolClass } from '../api/organizations-client';

export function SupervisorClassroomSection({schoolId,classes}:{schoolId:string;classes:SchoolClass[]}){
 const [tab,setTab]=useState<'live'|'history'>('live');
 return <section aria-label="الحصص التفاعلية المباشرة" className="space-y-3">
  <h2 className="text-lg font-black">الحصص التفاعلية المباشرة</h2>
  <div className="flex flex-wrap gap-2">
   <button type="button" aria-pressed={tab==='live'} className={`rounded-xl border px-4 py-2 text-sm font-bold ${tab==='live'?'bg-indigo-600 text-white':'bg-white'}`} onClick={()=>setTab('live')}>القائمة الحالية</button>
   <button type="button" aria-pressed={tab==='history'} className={`rounded-xl border px-4 py-2 text-sm font-bold ${tab==='history'?'bg-indigo-600 text-white':'bg-white'}`} onClick={()=>setTab('history')}>الحصص الماضية والتقارير</button>
  </div>
  {tab==='live'?<LiveSessionsManager schoolId={schoolId}/>:<>
   <ClassroomHistoryReport schoolId={schoolId} classes={classes}/>
   <ClassroomPeriodReport schoolId={schoolId} classes={classes}/>
  </>}
 </section>;
}
