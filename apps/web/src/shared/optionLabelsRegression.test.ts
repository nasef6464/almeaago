import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { optionLabel } from './questionPresentation.ts';
import { speedDrillPresentation } from '../features/learning/components/dailySpeedDrillData.ts';

// Screens that must render option letters through the shared optionLabel()
// with the question's learnerPresentation, never a hardcoded Arabic array.
// Tahsili math data carries optionLabelStyle 'latin' (A B C D); Qudurat
// stays Arabic RTL. A hardcoded array silently overrides the data.
const screensWithPresentation = [
  './components/QuestionDisplayContent.tsx',
  '../features/learning/components/DailySpeedDrillModal.tsx',

  '../features/organizations/components/TeacherPreparedQuestionsManager.tsx',
  '../features/organizations/components/supervisor-tests/SupervisorTestsModals.tsx',
  '../features/questionbank/components/QuestionContentEditor.tsx',
  '../features/questionbank/components/QuestionImportItemReview.tsx',
  '../features/assessment/pages/AssessmentResultsPage.tsx',
];

// Documented exception: the post-session report payload carries only
// per-option distribution counts (no question text, no learnerPresentation),
// so there is no presentation to pass and the subject must not be guessed.
// It still goes through optionLabel() so adding presentation to the report
// payload later is a one-line change.
const checkpointConsumers = [
  '../features/content/components/LessonInteractiveQuestionsSection.tsx',
  '../features/content/components/VideoQuestionPicker.tsx',
  '../features/learning/pages/CourseOwnerPreviewPage.tsx',
  '../features/learning/components/VideoQuestionOverlay.tsx',
];

const sharedQuestionAdapters = [
  '../features/learning/components/CheckpointQuestionContent.tsx',
  '../features/classroom/components/ClassroomQuestionDisplay.tsx',
  '../features/questionbank/pages/QuizGeneratorPage.tsx',
];
const classroomConsumers = [
  '../features/classroom/components/ClassroomQuestionContent.tsx',
  '../features/classroom/components/session/ClassroomLiveQuestionSection.tsx',
  '../features/classroom/pages/ClassroomProjectorPage.tsx',
];

const screensWithoutPresentationData = [
  '../features/classroom/components/analytics/ClassroomPostSessionReport.tsx',
];

const hardcodedArabicLabels = /\[\s*'أ'\s*,\s*'ب'/;
const labelWithoutPresentation = /optionLabel\(\s*[A-Za-z_$][\w$]*\s*\)/;

function readScreen(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

test('option screens never hardcode Arabic option letters', () => {
  for (const screen of [...screensWithPresentation, ...screensWithoutPresentationData, ...checkpointConsumers,...sharedQuestionAdapters,...classroomConsumers]) {
    assert.doesNotMatch(readScreen(screen), hardcodedArabicLabels, screen);
  }
});

test('option screens pass the question presentation to optionLabel', () => {
  for (const screen of screensWithPresentation) {
    const source = readScreen(screen);
    assert.match(source, /(?:optionLabel|assessmentOptionLabel)\(/, screen);
    assert.doesNotMatch(source, labelWithoutPresentation, screen);
  }
});

test('all checkpoint surfaces delegate choice rendering to one shared presentation',()=>{
  for(const screen of checkpointConsumers){
    const source=readScreen(screen);
    assert.match(source,/<CheckpointQuestionContent\b/,screen);
    assert.doesNotMatch(source,/(?:optionLabel|assessmentOptionLabel)\(/,screen);
  }
});

test('classroom and generation consumers use the single content renderer rather than independent labels',()=>{
  for(const screen of sharedQuestionAdapters){
    const source=readScreen(screen);
    assert.match(source,/<QuestionDisplayContent\b/,screen);
    assert.doesNotMatch(source,/(?:optionLabel|assessmentOptionLabel)\(/,screen);
  }
  for(const screen of classroomConsumers){
    const source=readScreen(screen);
    assert.match(source,/<ClassroomQuestionDisplay\b/,screen);
    assert.doesNotMatch(source,/(?:optionLabel|assessmentOptionLabel)\(/,screen);
  }
});

test('latin presentation renders A B C D and arabic presentation renders أ ب ج د', () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => optionLabel(index, { optionLabelStyle: 'latin' })),
    ['A', 'B', 'C', 'D'],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => optionLabel(index, { optionLabelStyle: 'arabic' })),
    ['أ', 'ب', 'ج', 'د'],
  );
});

test('daily speed drill labels follow the question category', () => {
  const tahsili = { category: 'تحصيلي' } as const;
  const quduratQuantitative = { category: 'كمي' } as const;
  const quduratVerbal = { category: 'لفظي' } as const;
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => optionLabel(index, speedDrillPresentation(tahsili))),
    ['A', 'B', 'C', 'D'],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => optionLabel(index, speedDrillPresentation(quduratQuantitative))),
    ['أ', 'ب', 'ج', 'د'],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((index) => optionLabel(index, speedDrillPresentation(quduratVerbal))),
    ['أ', 'ب', 'ج', 'د'],
  );
});
