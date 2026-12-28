import type { TaxonomyCore } from '../../content/api/content-types.ts';
import type { LearningEvidenceReport, LearningEvidenceSkill, LearningEvidenceStatus } from '../../learning/api/learning-client.ts';

export const EVIDENCE_STATUS_LABELS: Record<LearningEvidenceStatus, { label: string; badgeClass: string }> = {
  ready: { label: 'مستوى جيد في العينة', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  developing: { label: 'قيد التطور', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  support: { label: 'يحتاج دعم', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  insufficient: { label: 'شواهد غير كافية', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  unmeasured: { label: 'غير مقاس', badgeClass: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export interface TeacherSkillStudentEvidence {
  id: string;
  name: string;
  accuracy: number | null;
  answered: number;
  correct: number;
  status: LearningEvidenceStatus;
}

type SkillScope = {
  id: string;
  skill: string;
  pathId: string;
  pathName: string;
  subjectId: string;
  subjectName: string;
  gradeName: string;
  classId: string;
  className: string;
};

export interface TeacherSkillRow extends SkillScope {
  accuracy: number | null;
  answered: number;
  correct: number;
  pageStudents: number;
  missingStudents: number;
  studentEvidence: TeacherSkillStudentEvidence[];
  supportStudents: TeacherSkillStudentEvidence[];
  insufficientStudents: TeacherSkillStudentEvidence[];
  unmeasuredStudents: TeacherSkillStudentEvidence[];
  developingStudents: TeacherSkillStudentEvidence[];
  readyStudents: TeacherSkillStudentEvidence[];
}

export interface TeacherSkillFilters {
  level: 'all' | LearningEvidenceStatus;
  pathId: string;
  subjectName: string;
  classId: string;
  gradeName: string;
  studentId: string;
  searchQuery: string;
}

export function formatSkillAccuracy(accuracy: number | null): string {
  return accuracy === null ? '—' : `${accuracy}%`;
}

function rawAccuracy(correct: number, answered: number): number | null {
  return answered > 0 ? Math.round(correct * 1000 / answered) / 10 : null;
}

function observedSkill(sk: LearningEvidenceSkill, policy: LearningEvidenceReport['policy']): Omit<TeacherSkillStudentEvidence, 'id' | 'name'> {
  // A missing accuracy may represent incomplete evidence. Do not convert
  // those rows to zero or fill in a numerator from a rounded percentage.
  const valid = Number.isInteger(sk.questions) && sk.questions > 0
    && Number.isInteger(sk.correct) && sk.correct >= 0 && sk.correct <= sk.questions
    && typeof sk.accuracy === 'number' && Number.isFinite(sk.accuracy) && sk.accuracy >= 0 && sk.accuracy <= 100
    && sk.status !== 'unmeasured';
  if (!valid) {
    return { accuracy: null, answered: 0, correct: 0, status: sk.status === 'unmeasured' || sk.questions === 0 ? 'unmeasured' : 'insufficient' };
  }
  const completeForSignal = policy && Number.isInteger(policy.minimumAnswers) && policy.minimumAnswers > 0
    && Number.isFinite(policy.supportBelow) && Number.isFinite(policy.readyFrom)
    && policy.supportBelow >= 0 && policy.readyFrom <= 100 && policy.supportBelow < policy.readyFrom
    && sk.questions >= policy.minimumAnswers && sk.status !== 'insufficient';
  const exactPercent = sk.correct * 100 / sk.questions;
  const status: LearningEvidenceStatus = !completeForSignal ? 'insufficient'
    : exactPercent < policy.supportBelow ? 'support'
      : exactPercent >= policy.readyFrom ? 'ready' : 'developing';
  return { accuracy: rawAccuracy(sk.correct, sk.questions), answered: sk.questions, correct: sk.correct, status };
}

function summarize(scope: SkillScope, samples: TeacherSkillStudentEvidence[], pageStudents: number): TeacherSkillRow {
  const answered = samples.reduce((total, item) => total + item.answered, 0);
  const correct = samples.reduce((total, item) => total + item.correct, 0);
  return {
    ...scope, accuracy: rawAccuracy(correct, answered), answered, correct,
    pageStudents, missingStudents: Math.max(0, pageStudents - samples.length), studentEvidence: samples,
    supportStudents: samples.filter(item => item.status === 'support'),
    insufficientStudents: samples.filter(item => item.status === 'insufficient'),
    unmeasuredStudents: samples.filter(item => item.status === 'unmeasured'),
    developingStudents: samples.filter(item => item.status === 'developing'),
    readyStudents: samples.filter(item => item.status === 'ready'),
  };
}

/** Descriptive answer accuracy for the returned (bounded) student page, not class mastery. */
export function buildTeacherSkills(
  evidenceReport: LearningEvidenceReport | null,
  evidenceSubjectId: string,
  evidenceSubjects: Array<[string, string]>,
  evidenceClassId: string,
  teacherClasses: Array<{ id: string; name: string }>,
  taxonomy?: TaxonomyCore | null,
): TeacherSkillRow[] {
  if (!evidenceReport?.students?.length || evidenceReport.subjectId !== evidenceSubjectId) return [];
  const subject = taxonomy?.subjects.find(item => item.id === evidenceReport.subjectId);
  const path = taxonomy?.paths.find(item => item.id === subject?.pathId);
  const level = taxonomy?.levels?.find(item => item.id === subject?.levelId && item.pathId === subject?.pathId);
  const subjectName = subject?.name || evidenceSubjects.find(([id]) => id === evidenceReport.subjectId)?.[1] || 'المادة المسندة';
  const className = teacherClasses.find(item => item.id === evidenceClassId)?.name || 'الفصول المسندة';
  const skills = new Map<string, { scope: SkillScope; students: Map<string, TeacherSkillStudentEvidence> }>();
  const pageStudents = new Set(evidenceReport.students.map(student => student.id)).size;

  for (const student of evidenceReport.students) {
    for (const sk of student.skills || []) {
      const item = skills.get(sk.id) ?? {
        scope: {
          id: sk.id, skill: sk.name, subjectId: evidenceReport.subjectId, subjectName,
          pathId: subject?.pathId || '', pathName: path?.name || 'المسار غير متاح',
          gradeName: level?.name || '', classId: evidenceClassId, className,
        },
        students: new Map<string, TeacherSkillStudentEvidence>(),
      };
      item.students.set(student.id, { id: student.id, name: student.name, ...observedSkill(sk, evidenceReport.policy) });
      skills.set(sk.id, item);
    }
  }
  return [...skills.values()].map(item => summarize(item.scope, [...item.students.values()], pageStudents));
}

/** Student filter recomputes raw measures for that student; absent rows are not evidence. */
export function filterTeacherSkills(skills: TeacherSkillRow[], filters: TeacherSkillFilters): TeacherSkillRow[] {
  const q = filters.searchQuery.trim().toLowerCase();
  return skills.flatMap((original) => {
    const selection = filters.studentId === 'all' ? original.studentEvidence
      : original.studentEvidence.filter(student => student.id === filters.studentId);
    if (!selection.length) return [];
    const skill = filters.studentId === 'all' ? original : summarize(original, selection, 1);
    if (filters.level !== 'all' && !selection.some(student => student.status === filters.level)) return [];
    if (filters.pathId !== 'all' && skill.pathId !== filters.pathId) return [];
    if (filters.subjectName !== 'all' && skill.subjectName !== filters.subjectName) return [];
    if (filters.classId !== 'all' && skill.classId !== filters.classId) return [];
    if (filters.gradeName !== 'all' && skill.gradeName !== filters.gradeName) return [];
    if (q && ![skill.skill, skill.subjectName, skill.className, skill.pathName].some(value => value.toLowerCase().includes(q))) return [];
    return [skill];
  });
}
