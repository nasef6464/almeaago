import type { AssessmentQuestionPlacement, AssessmentSection, AssessmentVersion } from '../../api/assessment-types';
export const baseVersion = (pathId: string, subjectId: string): AssessmentVersion => ({
  version: 1,
  accessType: 'free',
  title: '',
  description: '',
  pathId,
  subjectId,
  kind: 'normal',
  normalMode: 'exam',
  practiceFeedbackMode: 'after_submission',
  showExplanations: true,
  showAnswers: true,
  showResultsReport: true,
  returnToSourceOnFinish: false,
  maxAttempts: 1,
  passingScore: 60,
  timeLimitSeconds: 3600, // 60 minutes default
  randomizeQuestions: false,
  randomizeOptions: false,
  showProgressBar: true,
  requireAnswerBeforeNext: false,
  allowQuestionReview: true,
  optionLayout: 'auto',
  mockCategory: '',
  mockTargetScore: null,
  mockStrictSectionLock: null,
  mockPresentationMode: '',
  presentation: {},
  revisionNote: '',
});

export function editableFingerprint(code: string, isVisible: boolean, version: AssessmentVersion, sections: AssessmentSection[], questions: AssessmentQuestionPlacement[]) {
  return JSON.stringify({ code: code.trim(), isVisible, version: { ...version, timeLimitSeconds: version.timeLimitSeconds ? Number(version.timeLimitSeconds) : null }, sections, questions });
}

export function presentationObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function sourceIDs(value: unknown): string[] {
  const ids=presentationObject(value).questionBankCollectionIds;
  return Array.isArray(ids)?ids.filter((id):id is string=>typeof id==='string'):[];
}


export const FULL_QUDRAT_STRUCTURE_PROFILE = 'qudrat_full_120';
export function withoutMockStructureProfile(presentation: unknown) {
  const next = { ...presentationObject(presentation) };
  delete next.mockStructureProfile;
  return next;
}
