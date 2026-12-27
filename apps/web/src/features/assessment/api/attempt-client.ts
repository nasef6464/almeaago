import { apiErrorCode, apiErrorText, apiFetch } from '../../../shared/api/http';
import type { PracticeFeedbackMode } from './assessment-types';
import type { CollectionLabel } from '../../questionbank/api/questionbank-client';

import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
export type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';

export interface AttemptQuestion {
  id: string;
  version: number;
  sectionId: string;
  sortOrder: number;
  points: number;
  type: string;
  text: string;
  imageAssetId: string;
  imageUrl?: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  pathCode?: string;
  learnerPresentation?: LearnerQuestionPresentation;
  videoUrl: string;
  passage?: string;
  difficulty: string;
  banks?: CollectionLabel[];
  options: Array<{ index: number; text: string; assetId: string; imageUrl?: string }>;
}

export interface SavedAnswer {
  questionId: string;
  answerLocked?: boolean;
  feedback?: { isCorrect?: boolean; correctOptionIndex?: number; explanation?: string; videoUrl?: string };
  selectedOptionIndex: number | null;
  textAnswer: string;
  timeSpentSeconds: number;
  markedForReview: boolean;
  lastSavedAt: string;
}

export interface Attempt {
  id: string;
  practiceFeedbackMode?: PracticeFeedbackMode;
  normalMode?: 'practice' | 'exam';
  assessmentId: string;
  assessmentVersion: number;
  attemptNumber: number;
  status: 'in_progress' | 'submitted' | 'expired' | 'abandoned';
  title: string;
  startedAt: string;
  expiresAt: string | null;
  serverTime?: string;
  submittedAt: string | null;
  showProgressBar: boolean;
  requireAnswerBeforeNext: boolean;
  allowQuestionReview: boolean;
  showResultsReport?: boolean;
  randomizeOptions: boolean;
  optionLayout?: string;
  totalQuestions?: number;
  kind?: 'normal' | 'mock';
  mockPresentationMode?: string;
  mockStrictSectionLock?: boolean | null;
  sections?: Array<{ id: string; title: string; subjectId: string; sortOrder: number; timeLimitSeconds: number | null; domain: string; strictLock: boolean }>;
  sectionProgress?: { currentSectionId: string; startedAt: string; deadline: string | null; finished: boolean; serverTime: string };
  questions: AttemptQuestion[];
  answers: SavedAnswer[];
}

export interface Result {
  attemptId: string;
  score: number;
  totalQuestions: number;
  correctAnswers: number;
  wrongAnswers: number;
  unanswered: number;
  passed: boolean;
  timeSpentSeconds: number;
  finalizedAt: string;
}

export interface ResultListItem extends Result {
  assessmentId: string;
  assessmentVersion: number;
  assessmentKind?: 'normal' | 'mock' | 'self';
  title: string;
  attemptNumber: number;
  showResultsReport: boolean;
  allowQuestionReview?: boolean;
}

export interface ResultPage {
  items: ResultListItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ReviewQuestion {
  questionId: string;
  questionVersion: number;
  sectionId: string;
  sortOrder: number;
  points: number;
  type: string;
  text: string;
  imageAssetId: string;
  imageUrl?: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  pathCode?: string;
  learnerPresentation?: LearnerQuestionPresentation;
  videoUrl: string;
  passage?: string;
  difficulty: string;
  options: Array<{ index: number; text: string; assetId: string; imageUrl?: string }>;
  selectedOptionIndex: number | null;
  correctOptionIndex?: number;
  answered: boolean;
  correct: boolean;
  markedForReview: boolean;
  savedForReview?: boolean;
  canSaveForReview?: boolean;
  timeSpentSeconds: number;
  explanation?: string;
  hint?: string;
  solvingStrategy?: string;
}

export interface ResultSubjectItem {
  subjectId: string;
  subjectName: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  score: number;
}

export interface ResultSectionItem {
  sectionId: string;
  sectionName: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  score: number;
}

export interface ResultDetail {
  result: Result;
  assessmentId: string;
  assessmentVersion: number;
  assessmentKind?: 'normal' | 'mock' | 'self';
  title: string;
  attemptNumber: number;
  allowQuestionReview: boolean;
  showAnswers: boolean;
  showExplanations: boolean;
  showResultsReport: boolean;
  canRetryDirect?: boolean;
  subjectResults?: ResultSubjectItem[];
  sectionResults?: ResultSectionItem[];
  analysisMode?: 'bank';
  skillAnalysis?: {
    complete: boolean;
    items: Array<{
      pathId: string;
      subjectId: string;
      subjectName: string;
      skillId: string;
      skillName: string;
      sectionName?: string;
      level?: 'main' | 'sub';
      parentSkillId?: string;
      questionCount: number;
      correctCount: number;
      answeredCount?: number;
      answeredAccuracy?: number;
      mastery: number;
      status: 'weak' | 'average' | 'strong' | 'insufficient';
      foundationTopics?: Array<{
        id: string;
        title: string;
        isLocked: boolean;
        hasLesson?: boolean;
        hasPractice?: boolean;
        hasSupport?: boolean;
        videoLessonId?: string;
      }>;
    }>;
  };
  questions?: ReviewQuestion[];
}

export class AttemptHttpError extends Error {
  readonly status: number;
  // Machine-readable server code when the route sends one, so callers can tell
  // apart failures that share a status (e.g. the attempt budget vs a stale key).
  readonly code: string;
  constructor(status: number, message: string, code = '') {
    super(message);
    this.name = 'AttemptHttpError';
    this.status = status;
    this.code = code;
  }
}

async function req<T>(path: string, init: RequestInit = {}) {
  const response = await apiFetch(path, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    // Keep the server message verbatim: attempt expiry/submission flows compare
    // it before displayAttemptError translates it for the learner.
    throw new AttemptHttpError(response.status, apiErrorText(body) || 'تعذر تنفيذ الطلب', apiErrorCode(body));
  }
  return response.json() as Promise<T>;
}

export const attemptClient = {
  availablePrepared: (signal?: AbortSignal) => req<{ quizzes: Array<{ id: string; title: string; mode: 'saher' | 'central'; subjectName: string; questionCount: number; dueExclusive?: string; attemptCount: number; maxAttempts: number; canStart: boolean; inProgressAttemptId?: string }> }>('/api/v1/assessments/prepared-available', { signal }),
  currentSelf: () => req<{ attempt: Attempt }>('/api/v1/assessment-attempts/self/current'),
  startSelf: (input: { collectionId?:string;collectionSurface?:string;pathId: string; subjectId: string; sectionId: string; skillIds: string[]; difficulty: string; questionType: string; evidenceType: string; requireExactCount?: boolean; questionCount: number; timeLimitMinutes: number; startKey: string }, csrf: string) =>
    req<{ attempt: Attempt }>('/api/v1/assessment-attempts/self', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(input),
    }),
  previewAccess: (assessmentId: string, signal?: AbortSignal) =>
    req<{ allowed: boolean; reason: string }>(`/api/v1/assessments/${encodeURIComponent(assessmentId)}/access`, { signal }),
  start: (assessmentId: string, startKey: string, csrf: string, expectedAssessmentVersion?: number) =>
    req<{ attempt: Attempt }>(`/api/v1/assessments/${assessmentId}/attempts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ startKey, ...(expectedAssessmentVersion === undefined ? {} : { expectedAssessmentVersion }) }),
    }),

  get: (id: string, signal?: AbortSignal) =>
    req<{ attempt: Attempt }>(`/api/v1/assessment-attempts/${id}`, { signal }),

  advanceSection: (id: string, expectedSectionId: string, csrf: string) =>
    req<{ attempt: Attempt }>(`/api/v1/assessment-attempts/${id}/sections/advance`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ expectedSectionId }),
    }),

  recordTime: (id: string, questionId: string, timeSpentSeconds: number, csrf: string) =>
    req<{ timeSpentSeconds: number }>(`/api/v1/assessment-attempts/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}/time`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ timeSpentSeconds }),
    }),

  save: (
    id: string,
    questionId: string,
    selectedOptionIndex: number | null,
    markedForReview: boolean,
    csrf: string,
    timeSpentSeconds = 0,
  ) =>
    req<{ attempt: Attempt }>(
      `/api/v1/assessment-attempts/${id}/answers/${questionId}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({
          selectedOptionIndex,
          textAnswer: '',
          timeSpentSeconds,
          markedForReview,
        }),
      },
    ),

  submit: (id: string, submissionKey: string, csrf: string) =>
    req<{ result: Result }>(`/api/v1/assessment-attempts/${id}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ submissionKey }),
    }),

  result: (id: string) =>
    req<{ result: Result }>(`/api/v1/assessment-attempts/${id}/result`),

  results: (page = 1, limit = 20, signal?: AbortSignal) =>
    req<ResultPage>(
      `/api/v1/assessment-attempts/results?page=${page}&limit=${limit}`,
      { signal },
    ),

  review: (id: string, signal?: AbortSignal) =>
    req<{ detail: ResultDetail }>(
      `/api/v1/assessment-attempts/${encodeURIComponent(id)}/review`,
      { signal },
    ),
};
