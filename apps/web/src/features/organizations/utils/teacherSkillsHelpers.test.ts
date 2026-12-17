import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTeacherSkills, filterTeacherSkills } from './teacherSkillsHelpers.ts';
import type { LearningEvidenceReport } from '../../learning/api/learning-client.ts';

const sampleReport: LearningEvidenceReport = {
  source: 'school_assessment',
  schoolId: 'sch-1',
  subjectId: 'subj-1',
  classId: 'cls-1',
  days: 30,
  page: 1,
  limit: 30,
  total: 2,
  hasMore: false,
  summary: { ready: 1, developing: 0, support: 1, insufficient: 0, unmeasured: 0 },
  students: [
    {
      id: 'st-1',
      name: 'أحمد',
      status: 'support',
      avgAccuracy: 50,
      skills: [
        { id: 'sk-1', name: 'الكسور', questions: 4, accuracy: 50, status: 'support' },
        { id: 'sk-2', name: 'الهندسة', questions: 6, accuracy: 90, status: 'ready' },
      ],
    },
    {
      id: 'st-2',
      name: 'سارة',
      status: 'ready',
      avgAccuracy: 90,
      skills: [
        { id: 'sk-1', name: 'الكسور', questions: 4, accuracy: 90, status: 'ready' },
      ],
    },
  ],
};

test('buildTeacherSkills aggregates mastery and tracks at-risk students per skill', () => {
  const skills = buildTeacherSkills(
    sampleReport,
    'subj-1',
    [['subj-1', 'الرياضيات']],
    'cls-1',
    [{ id: 'cls-1', name: 'ثالث أ' }],
  );
  assert.equal(skills.length, 2);
  const fractions = skills.find((s) => s.id === 'sk-1');
  assert.ok(fractions);
  assert.equal(fractions.mastery, 70);
  assert.equal(fractions.attempts, 8);
  assert.equal(fractions.atRiskStudents.length, 1);
  assert.equal(fractions.atRiskStudents[0]?.name, 'أحمد');
});

test('filterTeacherSkills filters by mastery band, student, and search query', () => {
  const skills = buildTeacherSkills(
    sampleReport,
    'subj-1',
    [['subj-1', 'الرياضيات']],
    'cls-1',
    [{ id: 'cls-1', name: 'ثالث أ' }],
  );

  const watchOnly = filterTeacherSkills(skills, {
    level: 'watch',
    pathId: 'all',
    subjectName: 'all',
    classId: 'all',
    gradeName: 'all',
    studentId: 'all',
    searchQuery: '',
  });
  assert.equal(watchOnly.length, 1);
  assert.equal(watchOnly[0]?.id, 'sk-1');

  const searchGeometry = filterTeacherSkills(skills, {
    level: 'all',
    pathId: 'all',
    subjectName: 'all',
    classId: 'all',
    gradeName: 'all',
    studentId: 'all',
    searchQuery: 'الهندسة',
  });
  assert.equal(searchGeometry.length, 1);
  assert.equal(searchGeometry[0]?.id, 'sk-2');
});
