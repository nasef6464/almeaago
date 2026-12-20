import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { ReportingOverview } from '../../reporting/api/reporting-types';
import type { SchoolClass, SchoolContext } from '../api/organizations-client';
import type { DirectorSectionID } from '../components/SchoolDirectorSectionNav';

export function useDirectorReports(
  selectedSchool: SchoolContext | undefined,
  section: DirectorSectionID,
  classes: SchoolClass[],
  activeSchoolId: RefObject<string>,
  schoolVisitEpoch: RefObject<number>,
) {
  const [, setReportingOverview] = useState<ReportingOverview | null>(null);
  const [classOverviews, setClassOverviews] = useState<Record<string, ReportingOverview>>({});
  const overviewReportReadEpoch = useRef(0);
  const classOverviewReadEpoch = useRef(0);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++overviewReportReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setReportingOverview(null);
    if(section!=='overview'||!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_REPORTS_AGGREGATE_VIEW'))return ()=>controller.abort();
    reportingClient.overview({schoolId:requestedSchool},controller.signal).then(res=>{
      if(controller.signal.aborted||epoch!==overviewReportReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setReportingOverview(res);
    }).catch(()=>{
      // Overview benchmark row degrades gracefully to غير مقاس بعد if aggregate overview read fails.
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.permissions,section,activeSchoolId,schoolVisitEpoch]);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++classOverviewReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setClassOverviews({});
    if(section!=='overview'||!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_REPORTS_AGGREGATE_VIEW')||classes.length===0){
      return ()=>controller.abort();
    }
    Promise.all(
      classes.map(async cls=>{
        try{
          const res=await reportingClient.overview({schoolId:requestedSchool,classId:cls.id},controller.signal);
          return [cls.id,res] as const;
        }catch{
          return null;
        }
      }),
    ).then(entries=>{
      if(controller.signal.aborted||epoch!==classOverviewReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      const next:Record<string,ReportingOverview>={};
      for(const entry of entries){
        if(entry)next[entry[0]]=entry[1];
      }
      setClassOverviews(next);
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.permissions,section,classes,activeSchoolId,schoolVisitEpoch]);

  const resetReports = useCallback(() => {
    ++overviewReportReadEpoch.current;
    ++classOverviewReadEpoch.current;
    setReportingOverview(null);
    setClassOverviews({});
  }, []);

  return { classOverviews, resetReports };
}
