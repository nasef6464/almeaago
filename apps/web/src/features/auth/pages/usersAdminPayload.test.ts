import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCreateUserPayload, buildUpdateUserPayload, schoolScopeSaveBlocker } from './usersAdminPayload.ts';

const baseCreate = {
  name: '  مستخدم تجريبي  ',
  email: ' user@example.test ',
  password: 'secret1',
  nationalId: '',
  phone: '',
  role: 'student',
  trainerType: 'platform_trainer',
  schoolId: 'school-1',
  groupIds: ['class-1', 'class-2'],
  linkedStudentIds: ['student-1'],
  managedPathIds: ['path-1'],
  managedSubjectIds: ['subject-1'],
};

test('create sends schoolId for supervisor, parent, student and school_admin', () => {
  for (const role of ['supervisor', 'parent', 'student', 'school_admin']) {
    const payload = buildCreateUserPayload({ ...baseCreate, role });
    assert.equal(payload.schoolId, 'school-1', role);
  }
});

test('create sends groupIds only for supervisor (empty array = whole school scope)', () => {
  assert.deepEqual(buildCreateUserPayload({ ...baseCreate, role: 'supervisor' }).groupIds, ['class-1', 'class-2']);
  assert.deepEqual(buildCreateUserPayload({ ...baseCreate, role: 'supervisor', groupIds: [] }).groupIds, []);
  assert.equal(Object.hasOwn(buildCreateUserPayload({ ...baseCreate, role: 'student' }), 'groupIds'), false);
});

test('create sends linkedStudentIds only for parent', () => {
  assert.deepEqual(buildCreateUserPayload({ ...baseCreate, role: 'parent' }).linkedStudentIds, ['student-1']);
  assert.equal(Object.hasOwn(buildCreateUserPayload({ ...baseCreate, role: 'supervisor' }), 'linkedStudentIds'), false);
});

test('create keeps teacher behavior: school teacher sends schoolId, platform trainer sends managed scope', () => {
  const schoolTeacher = buildCreateUserPayload({ ...baseCreate, role: 'teacher', trainerType: 'school_teacher' });
  assert.equal(schoolTeacher.schoolId, 'school-1');
  const trainer = buildCreateUserPayload({ ...baseCreate, role: 'teacher', trainerType: 'platform_trainer' });
  assert.equal(Object.hasOwn(trainer, 'schoolId'), false);
  assert.deepEqual(trainer.managedPathIds, ['path-1']);
});

test('create admin sends no school fields', () => {
  const payload = buildCreateUserPayload({ ...baseCreate, role: 'admin' });
  assert.equal(Object.hasOwn(payload, 'schoolId'), false);
  assert.equal(Object.hasOwn(payload, 'groupIds'), false);
  assert.equal(Object.hasOwn(payload, 'linkedStudentIds'), false);
});

const supervisor = { role: 'supervisor', schoolId: 'school-1', groupIds: ['class-1'], linkedStudentIds: [] as string[], managedPathIds: [] as string[], managedSubjectIds: [] as string[] };
const editBase = {
  name: 'اسم جديد',
  role: 'supervisor',
  isActive: true,
  schoolId: 'school-1',
  groupIds: ['class-1'],
  linkedStudentIds: [] as string[],
  managedPathIds: [] as string[],
  managedSubjectIds: [] as string[],
};

test('name-only edit does not send schoolId/groupIds, so links are never silently cleared', () => {
  const payload = buildUpdateUserPayload(supervisor, editBase);
  assert.equal(payload.name, 'اسم جديد');
  assert.equal(Object.hasOwn(payload, 'schoolId'), false);
  assert.equal(Object.hasOwn(payload, 'groupIds'), false);
  assert.equal(Object.hasOwn(payload, 'linkedStudentIds'), false);
});

test('name-only edit of a parent does not clear linked students', () => {
  const parent = { ...supervisor, role: 'parent', groupIds: [] as string[], linkedStudentIds: ['student-1'] };
  const payload = buildUpdateUserPayload(parent, { ...editBase, role: 'parent', groupIds: [], linkedStudentIds: ['student-1'] });
  assert.equal(Object.hasOwn(payload, 'schoolId'), false);
  assert.equal(Object.hasOwn(payload, 'linkedStudentIds'), false);
});

test('edit sends changed supervisor class scope, including empty = whole school', () => {
  assert.deepEqual(buildUpdateUserPayload(supervisor, { ...editBase, groupIds: ['class-1', 'class-2'] }).groupIds, ['class-1', 'class-2']);
  assert.deepEqual(buildUpdateUserPayload(supervisor, { ...editBase, groupIds: [] }).groupIds, []);
});

test('edit sends changed parent linked students', () => {
  const parent = { ...supervisor, role: 'parent', groupIds: [] as string[], linkedStudentIds: ['student-1'] };
  const payload = buildUpdateUserPayload(parent, { ...editBase, role: 'parent', groupIds: [], linkedStudentIds: ['student-1', 'student-2'] });
  assert.deepEqual(payload.linkedStudentIds, ['student-1', 'student-2']);
});

test('edit sends schoolId only when the school actually changes', () => {
  const moved = buildUpdateUserPayload(supervisor, { ...editBase, schoolId: 'school-2', groupIds: [] });
  assert.equal(moved.schoolId, 'school-2');
  assert.deepEqual(moved.groupIds, []);
  const unlinked = buildUpdateUserPayload(supervisor, { ...editBase, schoolId: '', groupIds: [] });
  assert.equal(unlinked.schoolId, null);
});

test('save is blocked while supervisor class list is loading or failed, never treated as whole school', () => {
  for (const classesStatus of ['idle', 'loading', 'error'] as const) {
    assert.match(
      schoolScopeSaveBlocker({ role: 'supervisor', schoolId: 'school-1', classesStatus, studentsStatus: 'ready' }) || '',
      /فصول الإشراف/,
      classesStatus,
    );
  }
  assert.equal(
    schoolScopeSaveBlocker({ role: 'supervisor', schoolId: 'school-1', classesStatus: 'ready', studentsStatus: 'error' }),
    null,
  );
});

test('save is blocked while parent student list is loading or failed, never treated as unlinking children', () => {
  for (const studentsStatus of ['idle', 'loading', 'error'] as const) {
    assert.match(
      schoolScopeSaveBlocker({ role: 'parent', schoolId: 'school-1', classesStatus: 'ready', studentsStatus }) || '',
      /الأبناء/,
      studentsStatus,
    );
  }
  assert.equal(
    schoolScopeSaveBlocker({ role: 'parent', schoolId: 'school-1', classesStatus: 'error', studentsStatus: 'ready' }),
    null,
  );
});

test('ready empty lists remain an intentional choice and unrelated roles are not blocked', () => {
  assert.equal(schoolScopeSaveBlocker({ role: 'supervisor', schoolId: 'school-1', classesStatus: 'ready', studentsStatus: 'ready' }), null);
  assert.equal(schoolScopeSaveBlocker({ role: 'parent', schoolId: 'school-1', classesStatus: 'ready', studentsStatus: 'ready' }), null);
  assert.equal(schoolScopeSaveBlocker({ role: 'student', schoolId: 'school-1', classesStatus: 'error', studentsStatus: 'error' }), null);
  assert.equal(schoolScopeSaveBlocker({ role: 'supervisor', schoolId: '', classesStatus: 'idle', studentsStatus: 'idle' }), null);
});
