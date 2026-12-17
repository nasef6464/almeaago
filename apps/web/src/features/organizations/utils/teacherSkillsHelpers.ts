import type { LearningEvidenceReport, LearningEvidenceStatus } from '../../learning/api/learning-client.ts';

export const EVIDENCE_STATUS_LABELS: Record<LearningEvidenceStatus, { label: string; badgeClass: string }> = {
  ready: { label: 'جاهز', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  developing: { label: 'قيد التطور', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  support: { label: 'يحتاج دعم', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  insufficient: { label: 'شواهد غير كافية', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  unmeasured: { label: 'غير مقاس', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export interface TeacherAtRiskStudent {
  id: string;
  name: string;
  score: number;
  status: string;
  class: string;
}

export interface TeacherSkillRow {
  id: string;
  skill: string;
  pathId: string;
  pathName: string;
  subjectName: string;
  gradeName: string;
  classId: string;
  className: string;
  masterySum: number;
  masteryCount: number;
  mastery: number;
  attempts: number;
  atRiskStudents: TeacherAtRiskStudent[];
}

export interface TeacherSkillFilters {
  level: 'all' | 'critical' | 'watch' | 'mastered';
  pathId: string;
  subjectName: string;
  classId: string;
  gradeName: string;
  studentId: string;
  searchQuery: string;
}

/**
 * Aggregates student-level learning evidence into per-skill mastery & at-risk rows.
 */
export function buildTeacherSkills(
  evidenceReport: LearningEvidenceReport | null,
  evidenceSubjectId: string,
  evidenceSubjects: Array<[string, string]>,
  evidenceClassId: string,
  teacherClasses: Array<{ id: string; name: string }>,
): TeacherSkillRow[] {
  if (!evidenceReport?.students?.length) return [];

  const bySkill = new Map<string, Omit<TeacherSkillRow, 'mastery'>>();
  const subjectName = evidenceSubjects.find(([id]) => id === evidenceSubjectId)?.[1] || 'المادة';
  const className = teacherClasses.find((item) => item.id === evidenceClassId)?.name || 'الفصول المسندة';

  for (const student of evidenceReport.students) {
    for (const sk of student.skills || []) {
      const existing = bySkill.get(sk.id) ?? {
        id: sk.id,
        skill: sk.name,
        pathId: 'qudrat',
        pathName: 'المسار الأكاديمي',
        subjectName,
        gradeName: className,
        classId: evidenceClassId,
        className,
        masterySum: 0,
        masteryCount: 0,
        attempts: 0,
        atRiskStudents: [],
      };
      existing.attempts += sk.questions || 0;
      if (typeof sk.accuracy === 'number') {
        existing.masterySum += sk.accuracy;
        existing.masteryCount += 1;
      }
      if (sk.status === 'support' || sk.status === 'insufficient') {
        existing.atRiskStudents.push({
          id: student.id,
          name: student.name,
          score: sk.accuracy ?? 0,
          status: EVIDENCE_STATUS_LABELS[sk.status].label,
          class: className,
        });
      }
      bySkill.set(sk.id, existing);
    }
  }

  return Array.from(bySkill.values()).map((item) => ({
    ...item,
    mastery: item.masteryCount > 0 ? Math.round(item.masterySum / item.masteryCount) : 0,
  }));
}

/**
 * Filters aggregated teacher skills by mastery band, scope, student, and search query.
 */
export function filterTeacherSkills(skills: TeacherSkillRow[], filters: TeacherSkillFilters): TeacherSkillRow[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return skills.filter((sk) => {
    if (filters.level === 'critical' && sk.mastery >= 60) return false;
    if (filters.level === 'watch' && (sk.mastery < 60 || sk.mastery >= 75)) return false;
    if (filters.level === 'mastered' && sk.mastery < 75) return false;
    if (filters.pathId !== 'all' && sk.pathId !== filters.pathId) return false;
    if (filters.subjectName !== 'all' && !sk.subjectName.includes(filters.subjectName)) return false;
    if (filters.classId !== 'all' && sk.classId !== filters.classId && sk.className !== filters.classId) return false;
    if (filters.gradeName !== 'all' && !sk.gradeName.includes(filters.gradeName)) return false;
    if (filters.studentId !== 'all' && !sk.atRiskStudents.some((st) => st.id === filters.studentId)) return false;
    if (q) {
      const matchName = sk.skill.toLowerCase().includes(q);
      const matchSubject = sk.subjectName.toLowerCase().includes(q);
      const matchClass = sk.className.toLowerCase().includes(q);
      if (!matchName && !matchSubject && !matchClass) return false;
    }
    return true;
  });
}
