import { useEffect, useMemo, useRef, useState } from 'react';
import { organizationsClient, type SchoolSummary } from '../../api/organizations-client';
import { getSchoolStats } from './schoolsAdminUtils';

export type SchoolsDirectoryState = ReturnType<typeof useSchoolsDirectory>;

export function useSchoolsDirectory() {
  const [schools, setSchools] = useState<SchoolSummary[]>([]);
  const version=useRef(0);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');

  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'near_ready' | 'needs_setup'>('all');

  const loadSchools = async () => {
      const requestVersion=++version.current;
      try {
        setLoading(true);
        setError(null);
        const all:SchoolSummary[]=[];
        const ids=new Set<string>();
        let total:number|undefined;
        for(let page=1;;page++){
          const res=await organizationsClient.schools(undefined,page);
          if(version.current!==requestVersion)return;
          total??=res.pagination?.total??res.schools.length;
          if((res.pagination&&res.pagination.total!==total)||res.schools.some(s=>ids.has(s.id)))throw new Error('تغيّرت قائمة المدارس أثناء التحميل. أعد المحاولة.');
          for(const school of res.schools){ids.add(school.id);all.push(school);}
          if(all.length===total)break;
          if(!res.schools.length||all.length>total)throw new Error('تعذّر تحميل جميع المدارس.');
        }
        setSchools(all);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تحميل قائمة المدارس';
        if(version.current===requestVersion)setError(msg);
      } finally {
        if(version.current===requestVersion)setLoading(false);
      }
    };

  useEffect(() => {
      void loadSchools();
    }, []);

  const filteredSchools = useMemo(() => {
      return schools.filter((s) => {
        const matchesSearch =
          search.trim() === '' ||
          s.name.toLowerCase().includes(search.toLowerCase()) ||
          s.code.toLowerCase().includes(search.toLowerCase());

        if (!matchesSearch) return false;

        if (statusFilter === 'all') return true;
        const stats = getSchoolStats(s);
        return stats.readinessStatus === statusFilter;
      });
    }, [schools, search, statusFilter]);

  const portfolioSummary = useMemo(() => {
      let ready = 0;
      let nearReady = 0;
      let needsSetup = 0;
      let totalStudents = 0;
      let totalClasses = 0;

      schools.forEach((s) => {
        const stats = getSchoolStats(s);
        if (stats.readinessStatus === 'ready') ready++;
        else if (stats.readinessStatus === 'near_ready') nearReady++;
        else needsSetup++;

        totalStudents += stats.studentsCount;
        totalClasses += stats.classesCount;
      });

      return {
        total: schools.length,
        ready,
        nearReady,
        needsSetup,
        totalStudents,
        totalClasses,
      };
    }, [schools]);

  return {
    schools,
    setSchools,
    loading,
    setLoading,
    error,
    setError,
    notice,
    setNotice,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    loadSchools,
    filteredSchools,
    portfolioSummary,
  };
}
