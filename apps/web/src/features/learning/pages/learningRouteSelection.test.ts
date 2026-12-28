import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLearningRoute } from './learningRouteSelection.ts';

test('subject mock route is independent from legacy exams routes', () => {
  assert.equal(parseLearningRoute('', new URLSearchParams('pathId=p&subjectId=s&tab=mocks')).tab,'mocks');
  assert.equal(parseLearningRoute('', new URLSearchParams('tab=exams')).tab,'exams');
  assert.equal(parseLearningRoute('', new URLSearchParams('tab=mock-exams')).tab,'exams');
});

test('each subject tab independently respects its display flag; mocks are opt-in', async () => {
  const { isLearningTabVisible } = await import('./learningRouteSelection.ts');
  assert.equal(isLearningTabVisible('mocks', {}),false);
  assert.equal(isLearningTabVisible('mocks',{showSubjectMocks:true,showTests:false}),true);
  assert.equal(isLearningTabVisible('exams',{showSubjectMocks:true,showTests:false}),false);
  for (const tab of ['courses','foundation','questions','library'] as const) assert.equal(isLearningTabVisible(tab,{}),true);
  assert.equal(isLearningTabVisible('questions',{showBanks:false}),false);
  assert.equal(isLearningTabVisible('library',{showLibrary:false}),false);
});
