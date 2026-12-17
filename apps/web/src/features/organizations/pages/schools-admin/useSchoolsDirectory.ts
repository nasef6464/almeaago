import { useEffect, useMemo, useState } from 'react';
import { organizationsClient, type SchoolSummary } from '../../api/organizations-client';
import { getSchoolStats } from './schoolsAdminUtils';

export type SchoolsDirectoryState = ReturnType<typeof useSchoolsDirectory>;

export function useSchoolsDirectory() {
  const [schools, setSchools] = useState<SchoolSummary[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');

  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'near_ready' | 'needs_setup'>('all');

  const loadSchools = async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await organizationsClient.schools();
        if (res && res.schools) {
          setSchools(res.schools);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تحميل قائمة المدارس';
        setError(msg);
      } finally {
        setLoading(false);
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
