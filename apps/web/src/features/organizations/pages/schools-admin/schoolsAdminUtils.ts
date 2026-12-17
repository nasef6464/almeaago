import type { SchoolSummary } from '../../api/organizations-client';

export const ALL_CONTRACT_PATHS = [
  { id: 'qudurat_general', name: 'القدرات العامة (علمي وأدبي)', badge: 'قدرات' },
  { id: 'tahsili_science', name: 'التحصيلي العلمي (رياضيات، فيزياء، كيمياء، أحياء)', badge: 'تحصيلي علمي' },
  { id: 'tahsili_arts', name: 'التحصيلي الأدبي', badge: 'تحصيلي أدبي' },
  { id: 'nafis_national', name: 'اختبارات نافس الوطنية (جودة التعليم)', badge: 'نافس' },
] as const;

export interface SchoolPortfolioStats {
  classesCount: number;
  studentsCount: number;
  teachersCount: number;
  supervisorsCount: number;
  packagesCount: number;
  readinessScore: number;
  readinessStatus: 'ready' | 'near_ready' | 'needs_setup';
}

export function getSchoolStats(school: SchoolSummary): SchoolPortfolioStats {
  const raw = school.stats;
  const classesCount = raw?.classesCount ?? 0;
  const studentsCount = raw?.studentsCount ?? 0;
  const teachersCount = raw?.teachersCount ?? 0;
  const supervisorsCount = raw?.supervisorsCount ?? 0;
  const packagesCount = raw?.activePackagesCount ?? 0;
  const activeAccessCodesCount = raw?.activeAccessCodesCount ?? 0;
  const hasActiveContract = raw?.contractStatus === 'active';
  const checks = [
    classesCount > 0,
    studentsCount > 0,
    teachersCount > 0 || supervisorsCount > 0,
    hasActiveContract || packagesCount > 0,
    activeAccessCodesCount > 0,
  ];
  const readinessScore = checks.filter(Boolean).length * 20;
  const readinessStatus: 'ready' | 'near_ready' | 'needs_setup' =
    readinessScore >= 80 ? 'ready' : readinessScore >= 40 ? 'near_ready' : 'needs_setup';
  return { classesCount, studentsCount, teachersCount, supervisorsCount, packagesCount, readinessScore, readinessStatus };
}

export function filterSchools(schools: SchoolSummary[], search: string, statusFilter: 'all' | 'ready' | 'near_ready' | 'needs_setup') {
  return schools.filter((s) => {
    const matchesSearch =
      search.trim() === '' ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.code.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (statusFilter === 'all') return true;
    return getSchoolStats(s).readinessStatus === statusFilter;
  });
}

export function summarizePortfolio(schools: SchoolSummary[]) {
  let ready = 0; let nearReady = 0; let needsSetup = 0; let totalStudents = 0; let totalClasses = 0;
  schools.forEach((s) => {
    const stats = getSchoolStats(s);
    if (stats.readinessStatus === 'ready') ready++;
    else if (stats.readinessStatus === 'near_ready') nearReady++;
    else needsSetup++;
    totalStudents += stats.studentsCount;
    totalClasses += stats.classesCount;
  });
  return { total: schools.length, ready, nearReady, needsSetup, totalStudents, totalClasses };
}
