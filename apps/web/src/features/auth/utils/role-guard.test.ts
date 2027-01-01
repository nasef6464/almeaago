import assert from 'node:assert/strict';
import test from 'node:test';

import {
  evaluateRoleGuard,
  hasPersona,
  homePathForUser,
  isPurePlatformTrainer,
  teacherLandingPath,
} from './role-guard.ts';

const user = (role: string, roles: string[] = [role]) => ({ role, roles }) as never;

test('each persona lands on its own dashboard', () => {
  assert.equal(homePathForUser(user('student')), '/dashboard');
  assert.equal(homePathForUser(user('teacher')), '/school-teacher-dashboard');
  assert.equal(homePathForUser(user('supervisor')), '/supervisor-dashboard');
  assert.equal(homePathForUser(user('school_admin')), '/school-director-dashboard');
  assert.equal(homePathForUser(user('parent')), '/parent-dashboard');
  assert.equal(homePathForUser(user('admin')), '/admin-dashboard');
});

test('pure platform trainer lands on the trainer dashboard, not the school one', () => {
  const personas = { platformTrainer: true, schoolTeacher: false };
  assert.equal(isPurePlatformTrainer(personas), true);
  assert.equal(teacherLandingPath(personas), '/instructor-dashboard');
  assert.equal(homePathForUser(user('teacher'), personas), '/instructor-dashboard');
});

test('teacher with a school keeps the school dashboard even with trainer scope', () => {
  const personas = { platformTrainer: true, schoolTeacher: true };
  assert.equal(isPurePlatformTrainer(personas), false);
  assert.equal(teacherLandingPath(personas), '/school-teacher-dashboard');
});

test('unknown personas fall back to the school dashboard guard, never a silent trainer claim', () => {
  assert.equal(teacherLandingPath(undefined), '/school-teacher-dashboard');
  assert.equal(isPurePlatformTrainer(undefined), false);
  assert.equal(isPurePlatformTrainer({ platformTrainer: false, schoolTeacher: false }), false);
});

test('multi-role home follows staff priority over the primary role alone', () => {
  assert.equal(homePathForUser(user('student', ['student', 'parent'])), '/parent-dashboard');
  assert.equal(homePathForUser(user('teacher', ['teacher', 'admin'])), '/admin-dashboard');
});

test('trainer persona is a teacher (or platform admin) at route level; scope is checked in-page', () => {
  assert.equal(hasPersona(user('teacher'), 'trainer'), true);
  assert.equal(hasPersona(user('admin'), 'trainer'), true);
  assert.equal(hasPersona(user('student'), 'trainer'), false);
  assert.equal(hasPersona(user('parent'), 'trainer'), false);
  assert.equal(hasPersona(null, 'trainer'), false);
});

test('guard states are explicit: loading, unauthenticated, forbidden with own home, allowed', () => {
  assert.deepEqual(evaluateRoleGuard({ loading: true, user: null, allowed: ['parent'] }), {
    status: 'loading',
  });
  assert.deepEqual(evaluateRoleGuard({ loading: false, user: null, allowed: ['parent'] }), {
    status: 'unauthenticated',
  });
  assert.deepEqual(
    evaluateRoleGuard({ loading: false, user: user('student'), allowed: ['trainer'] }),
    { status: 'forbidden', homePath: '/dashboard' },
  );
  assert.deepEqual(
    evaluateRoleGuard({ loading: false, user: user('teacher'), allowed: ['trainer'] }),
    { status: 'allowed' },
  );
  assert.deepEqual(
    evaluateRoleGuard({
      loading: false,
      user: user('supervisor'),
      allowed: ['supervisor', 'school_admin', 'admin'],
    }),
    { status: 'allowed' },
  );
});
