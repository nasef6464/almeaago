import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  mapAssessmentSummary,
  resolveTeacherComposeScope,
  workflowActionFor,
} from './supervisorTestsManagerLogic.ts';

const paths = [
  { id: 'path-other', name: 'مسار آخر' },
  { id: 'path-mine', name: 'مساري' },
  { id: 'path-mine-2', name: 'مساري الثاني' },
];
const subjects = [
  { id: 'subject-other', pathId: 'path-other', name: 'مادة غير مسندة' },
  { id: 'subject-mine', pathId: 'path-mine', name: 'مادتي' },
  { id: 'subject-mine-2', pathId: 'path-mine-2', name: 'مادتي الثانية' },
  { id: 'subject-same-path-unassigned', pathId: 'path-mine', name: 'مادة بنفس المسار غير مسندة' },
];

test('teacher compose scope is limited to assigned subjects and defaults to first assignment', () => {
  const scope = resolveTeacherComposeScope(
    [{ subjectId: 'subject-mine-2' }, { subjectId: 'subject-mine' }, { subjectId: 'subject-mine-2' }],
    paths,
    subjects,
  );
  assert.equal(scope.hasAssignment, true);
  assert.deepEqual(scope.pathOptions.map((p) => p.id), ['path-mine-2', 'path-mine']);
  assert.deepEqual(scope.subjectOptions.map((s) => s.id), ['subject-mine-2', 'subject-mine']);
  assert.equal(scope.defaultPathId, 'path-mine-2');
  assert.equal(scope.defaultSubjectId, 'subject-mine-2');
});

test('teacher with no assignment gets an empty scope (no picker request may be made)', () => {
  const scope = resolveTeacherComposeScope([], paths, subjects);
  assert.equal(scope.hasAssignment, false);
  assert.deepEqual(scope.pathOptions, []);
  assert.deepEqual(scope.subjectOptions, []);
  assert.equal(scope.defaultPathId, '');
  assert.equal(scope.defaultSubjectId, '');
});

test('teacher assignment whose subject is missing from taxonomy does not fall back to taxonomy first item', () => {
  const scope = resolveTeacherComposeScope([{ subjectId: 'subject-unknown' }], paths, subjects);
  assert.equal(scope.hasAssignment, false);
  assert.equal(scope.defaultPathId, '');
  assert.equal(scope.defaultSubjectId, '');
});

test('summary mapping carries question count, time limit and target classes from the list payload', () => {
  const item = mapAssessmentSummary({
    id: 'a1',
    code: 'C1',
    title: 'اختبار',
    kind: 'normal',
    workflowStatus: 'approved',
    revision: 3,
    isPublished: true,
    pathId: 'path-mine',
    subjectId: 'subject-mine',
    questionCount: 12,
    timeLimitSeconds: 2700,
    targetClassNames: ['أول ثانوي أ', 'أول ثانوي ب'],
  });
  assert.equal(item.totalQuestions, 12);
  assert.equal(item.durationMinutes, 45);
  assert.deepEqual(item.targetClassNames, ['أول ثانوي أ', 'أول ثانوي ب']);
  assert.equal(item.className, 'أول ثانوي أ، أول ثانوي ب');
});

test('summary mapping shows not-targeted instead of inventing all classes, and keeps zero questions honest', () => {
  const item = mapAssessmentSummary({
    id: 'a2',
    code: 'C2',
    title: 'مسودة',
    kind: 'normal',
    workflowStatus: 'draft',
    isPublished: false,
    questionCount: 0,
    timeLimitSeconds: null,
    targetClassNames: [],
  });
  assert.equal(item.totalQuestions, 0);
  assert.equal(item.durationMinutes, undefined);
  assert.equal(item.className, 'غير مستهدف لفصل');
});

test('workflow action never jumps draft or rejected straight to approved/published', () => {
  for (const status of ['draft', 'rejected']) {
    const action = workflowActionFor(status);
    assert.ok(action);
    assert.equal(action.nextStatus, 'pending_review');
    assert.equal(action.publish, false);
    assert.match(action.confirmText, /قيد المراجعة/);
    assert.match(action.confirmText, /لن يُنشر/);
  }
});

test('workflow action for pending review names approval and publication effect', () => {
  const action = workflowActionFor('pending_review');
  assert.ok(action);
  assert.equal(action.nextStatus, 'approved');
  assert.equal(action.publish, true);
  assert.match(action.confirmText, /اعتماد/);
  assert.match(action.confirmText, /نشر/);
});

test('workflow action for approved names unpublishing effect', () => {
  const action = workflowActionFor('approved');
  assert.ok(action);
  assert.equal(action.nextStatus, 'draft');
  assert.equal(action.publish, false);
  assert.match(action.confirmText, /إيقاف نشره|إلغاء نشره/);
});

test('manager wiring: teacher assignments prop, status badge is not a button, explicit confirmed action', () => {
  const managerPage = readFileSync(new URL('./SupervisorTestsManager.tsx', import.meta.url), 'utf8');
  const managerModuleFiles = readdirSync(new URL('./supervisor-tests/', import.meta.url))
    .filter((file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !file.endsWith('.test.ts'))
    .sort();
  const manager = [
    managerPage,
    ...managerModuleFiles.map((file) => readFileSync(new URL(`./supervisor-tests/${file}`, import.meta.url), 'utf8')),
  ].join('\n');
  const teacherPage = readFileSync(new URL('../pages/TeacherWorkspacePage.tsx', import.meta.url), 'utf8');
  assert.match(manager, /teacherAssignments/);
  assert.match(teacherPage, /teacherAssignments=\{selectedSchool\?\.assignments/);
  // No badge-button toggling workflow on click.
  assert.doesNotMatch(manager, /onClick=\{\(\) => void toggleWorkflowStatus\(quiz\)\}/);
  assert.match(manager, /data-testid="workflow-status-badge"/);
  assert.match(manager, /workflowConfirm/);
  assert.match(manager, /disabled=\{workflowBusyId === quiz\.id\}/);
  // Card must not invent "all classes" for an untargeted test.
  assert.doesNotMatch(manager, /quiz\.className \|\| 'كل الفصول'/);
  assert.doesNotMatch(manager, /quiz\.className \|\| 'جميع الفصول'/);
  // Teacher with no assignment sees a clear Arabic message.
  assert.match(manager, /لا يوجد إسناد مادة/);
});

test('supervisor dashboard has an explicit logout button with error handling', () => {
  const page = readFileSync(new URL('../pages/SupervisorDashboardPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /تسجيل الخروج/);
  assert.match(page, /signOut/);
  assert.match(page, /logoutError/);
  assert.match(page, /disabled=\{logoutBusy\}/);
});

test('every tests manager resets drafts and selectors when actor, school or role changes', () => {
  const source = readFileSync(new URL('./SupervisorTestsManager.tsx', import.meta.url), 'utf8');
  assert.match(source, /if \(!user\?\.id\) return null/);
  assert.match(source, /<ScopedSupervisorTestsManager key=\{JSON\.stringify\(\[user\.id, props\.schoolId \|\| '', props\.roleMode \|\| 'supervisor'\]\)\}/);
});
