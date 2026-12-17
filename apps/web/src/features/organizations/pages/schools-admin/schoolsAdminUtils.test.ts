import test from 'node:test';
import assert from 'node:assert/strict';
import type { SchoolSummary } from '../../api/organizations-client.ts';
import { ALL_CONTRACT_PATHS, filterSchools, getSchoolStats, summarizePortfolio } from './schoolsAdminUtils.ts';

function school(id: string, code: string, name: string, stats: Partial<NonNullable<SchoolSummary['stats']>> = {}): SchoolSummary {
  return {
    id,
    code,
    name,
    status: 'active',
    stats: {
      classesCount: 0,
      studentsCount: 0,
      teachersCount: 0,
      supervisorsCount: 0,
      activePackagesCount: 0,
      activeAccessCodesCount: 0,
      contractStatus: 'inactive',
      ...stats,
    },
  };
}

test('getSchoolStats computes readiness score and status from backend stats only', () => {
  const ready = getSchoolStats(school('s1', 'S1', 'Ready', {
    classesCount: 2, studentsCount: 10, teachersCount: 1,
    activePackagesCount: 1, activeAccessCodesCount: 4, contractStatus: 'active',
  }));
  assert.equal(ready.readinessScore, 100);
  assert.equal(ready.readinessStatus, 'ready');
  const near = getSchoolStats(school('s2', 'S2', 'Near', { classesCount: 1, studentsCount: 2 }));
  assert.equal(near.readinessScore, 40);
  assert.equal(near.readinessStatus, 'near_ready');
  const empty = getSchoolStats(school('s3', 'S3', 'Empty'));
  assert.equal(empty.readinessScore, 0);
  assert.equal(empty.readinessStatus, 'needs_setup');
});

test('filterSchools searches name and code case-insensitively and filters by readiness', () => {
  const pool = [
    school('s1', 'QDR', 'مدارس القدرات', { classesCount: 1, studentsCount: 1 }),
    school('s2', 'TST', 'مدارس الاختبار', { classesCount: 1, studentsCount: 1, teachersCount: 1, activePackagesCount: 1, activeAccessCodesCount: 1, contractStatus: 'active' }),
  ];
  assert.deepEqual(filterSchools(pool, 'qdr', 'all').map((s) => s.id), ['s1']);
  assert.deepEqual(filterSchools(pool, 'مدارس', 'all').map((s) => s.id), ['s1', 's2']);
  assert.deepEqual(filterSchools(pool, '', 'ready').map((s) => s.id), ['s2']);
  assert.deepEqual(filterSchools(pool, '', 'near_ready').map((s) => s.id), ['s1']);
});

test('summarizePortfolio aggregates readiness buckets and student/class counts', () => {
  const pool = [
    school('s1', 'A', 'A', { classesCount: 1, studentsCount: 4, teachersCount: 1, activePackagesCount: 1, activeAccessCodesCount: 1, contractStatus: 'active' }),
    school('s2', 'B', 'B', { classesCount: 1, studentsCount: 2 }),
    school('s3', 'C', 'C'),
  ];
  assert.deepEqual(summarizePortfolio(pool), { total: 3, ready: 1, nearReady: 1, needsSetup: 1, totalStudents: 6, totalClasses: 2 });
});

test('contract path catalog remains the four approved paths', () => {
  assert.deepEqual(ALL_CONTRACT_PATHS.map((p) => p.id), ['qudurat_general', 'tahsili_science', 'tahsili_arts', 'nafis_national']);
});
