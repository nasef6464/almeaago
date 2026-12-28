import { useEffect, useState } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';

export function useTeacherAssessments(schoolId?: string) {
  const [result,setResult]=useState<{schoolId:string;count:string}>();
  useEffect(()=>{
    if(!schoolId)return;
    const controller=new AbortController();
    assessmentClient.list({schoolId,limit:100,page:1},controller.signal)
      .then(data=>{if(!controller.signal.aborted)setResult({schoolId,count:String(data.items.length)+(data.hasMore?'+':'')});})
      .catch(()=>{if(!controller.signal.aborted)setResult({schoolId,count:'غير متاح'});});
    return()=>controller.abort();
  },[schoolId]);
  return result?.schoolId===schoolId?result?.count??'—':'—';
}
