import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isCourseRow,
  isFoundationRow,
  isLessonRow,
  isLibraryRow,
  parseContentTab,
  tabLabel,
  workflow,
} from './contentAdminHelpers.ts';

test('parseContentTab accepts known tabs and falls back to courses', () => {
  assert.equal(parseContentTab('review'), 'review');
  assert.equal(parseContentTab('lessons'), 'lessons');
  assert.equal(parseContentTab('library'), 'library');
  assert.equal(parseContentTab('foundation'), 'foundation');
  assert.equal(parseContentTab('unknown'), 'courses');
  assert.equal(parseContentTab(null), 'courses');
  assert.equal(tabLabel('review'), 'اعتماد المحتوى');
});

test('row type guards distinguish course, lesson, library, and foundation rows cleanly', () => {
  const course = { id: 'c1', title: 'C', pathId: 'p', subjectId: 's', workflowStatus: 'draft', isVisible: false, isPublished: false, updatedAt: '' } as any;
  const lesson = { id: 'l1', title: 'L', pathId: 'p', subjectId: 's', type: 'video', durationSeconds: 60, workflowStatus: 'approved', isVisible: true, updatedAt: '' } as any;
  const lib = { id: 'b1', title: 'B', pathId: 'p', subjectId: 's', type: 'pdf', workflowStatus: 'pending_review', isVisible: true, updatedAt: '' } as any;
  const found = { id: 'f1', title: 'F', pathId: 'p', subjectId: 's', code: 'FND-1', status: 'active', isVisible: true, updatedAt: '' } as any;

  assert.equal(isCourseRow(course), true);
  assert.equal(isLessonRow(lesson), true);
  assert.equal(isLibraryRow(lib), true);
  assert.equal(isFoundationRow(found), true);

  assert.equal(workflow(course), 'draft');
  assert.equal(workflow(found), undefined);
});
