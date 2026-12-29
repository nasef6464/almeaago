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
  const [classOverviews, setClassOverviews] = useState<Record<string, ReportingOverview>>({});
  const classOverviewReadEpoch = useRef(0);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++classOverviewReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setClassOverviews({});
    if(section!=='overview'||!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_REPORTS_AGGREGATE_VIEW')||classes.length===0){
      return ()=>controller.abort();
    }
    // Query the existing per-class projection with bounded concurrency.
    // A school with many classes must not fan out all reads at once.
    const load = async () => {
      const next: Record<string, ReportingOverview> = {};
      const isCurrent = () => !controller.signal.aborted && epoch === classOverviewReadEpoch.current
        && activeSchoolId.current === requestedSchool && schoolVisitEpoch.current === visit;
      for (let offset = 0; offset < classes.length && isCurrent(); offset += 4) {
        const entries = await Promise.all(classes.slice(offset, offset + 4).map(async cls => {
          try {
            const res = await reportingClient.overview({ schoolId: requestedSchool, classId: cls.id }, controller.signal);
            return [cls.id, res] as const;
          } catch {
            return null;
          }
        }));
        if (!isCurrent()) return;
        for (const entry of entries) if (entry) next[entry[0]] = entry[1];
        setClassOverviews({ ...next });
      }
    };
    void load();
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.permissions,section,classes,activeSchoolId,schoolVisitEpoch]);

  const resetReports = useCallback(() => {
    ++classOverviewReadEpoch.current;
    setClassOverviews({});
  }, []);

  return { classOverviews, resetReports };
}
