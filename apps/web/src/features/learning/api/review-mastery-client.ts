import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { request } from './learning-request';
import { parseMasteryReadiness } from './readiness-contract';

export type ReviewTab = 'saved' | 'mistakes' | 'all';
export type MasteryGoalHorizon = 'short' | 'long';
export type MasteryGoalStatus = 'active' | 'achieved' | 'archived';
export type MasteryGoalTargetType = 'topic' | 'section' | 'path';

export interface MasteryGoal {
  id: string;
  studentId: string;
  createdByUserId: string;
  createdByRole: string;
  pathId: string;
  subjectId: string;
  targetType: MasteryGoalTargetType;
  targetId: string;
  title: string;
  targetMastery: number;
  horizon: MasteryGoalHorizon;
  dueDate: string;
  status: MasteryGoalStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MasteryGoalPage {
  items: MasteryGoal[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface SkillProgress {
  pathId: string;
  subjectId: string;
  skillId: string;
  mastery: number;
  status: 'weak' | 'average' | 'good' | 'mastered';
  attempts: number;
  evidenceCount: number;
  lastEvidenceAt: string;
  recommendedAction: string;
  action?: 'measure' | 'mastery_review' | 'alternate_support_then_recheck' | 'remediation_then_recheck';
  trend?: 'improving' | 'stable' | 'declining';
  skillTitle?: string;
  topicId?: string;
  topicTitle?: string;
}

export interface MasteryReadiness{score:number;status:'needs_measurement'|'building'|'ready_for_recheck'|'ready_to_advance';mastery:number;coverage:number;evidenceConfidence:number;recency:number;totalSkills:number;reliableSkills:number;totalEvidence:number;explanation:string;policyVersion:string;evaluatedAt:string}

export type GoalCoverageGapReason = 'NOT_MEASURED' | 'INSUFFICIENT_EVIDENCE' | 'STALE_EVIDENCE';
export interface GoalCoverage {
  goalId: string;
  goalVersion: string;
  policyVersion: string;
  dataRevision: string;
  evaluatedAt: string;
  coverage: number;
  coveredSkills: number;
  totalSkills: number;
  missingSkills: Array<{ subjectId: string; skillId: string; reason: GoalCoverageGapReason }>;
}

export interface SkillProgressPage {
  items: SkillProgress[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ReviewCard {
  cardId: string;
  questionId: string;
  questionVersion: number;
  pathId: string;
  pathCode?: string;
  subjectId: string;
  reviewType: 'error_recovery' | 'mastery_review' | 'saved_review';
  savedForReview: boolean;
  savedAt: string | null;
  hasMistake: boolean;
  nextReviewAt: string;
  skillIds: string[];
  updatedAt: string;
}

export interface ReviewQuestion {
  id: string;
  version: number;
  type: string;
  text: string;
  passage?: string;
  imageAssetId: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  videoUrl: string;
  difficulty: string;
  options: Array<{ index: number; text: string; assetId: string }>;
  learnerPresentation?: LearnerQuestionPresentation;
  correctOptionIndex?: number;
  explanation: string;
  hint: string;
  solvingStrategy: string;
}

export interface ReviewItem {
  card: ReviewCard;
  question: ReviewQuestion;
}

export interface ReviewPage {
  items: ReviewItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ReviewPracticeQuestion {
  id: string;
  version: number;
  type: string;
  text: string;
  passage?: string;
  imageAssetId: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  // No solution video field: due practice is pre-attempt, and the video
  // is a secret until after the answer, like the key and explanation.
  difficulty: string;
  options: Array<{ index: number; text: string; assetId: string }>;
  learnerPresentation?: LearnerQuestionPresentation;
}

export interface ReviewPracticeItem {
  card: ReviewCard;
  question: ReviewPracticeQuestion;
}

export interface ReviewPracticePage {
  items: ReviewPracticeItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ReviewAnswerResult {
  submissionId: string;
  cardId: string;
  questionId: string;
  questionVersion: number;
  selectedOptionIndex: number;
  correct: boolean;
  evidenceType: 'remediation' | 'mastery_review';
  quality: number;
  correctOptionIndex: number;
  explanation: string;
  hint: string;
  solvingStrategy: string;
  reviewTypeAfter: 'error_recovery' | 'mastery_review' | 'saved_review';
  nextReviewAt: string;
}

export const learningClient = {
  async goalCoverage(pathId: string, signal?: AbortSignal): Promise<GoalCoverage | null> {
    const params = new URLSearchParams({ pathId });
    try {
      return await request<GoalCoverage>(`/api/v1/mastery/goal-coverage?${params.toString()}`, { signal });
    } catch (error) {
      if (error instanceof Error && 'status' in error && error.status === 404) return null;
      throw error;
    }
  },
  reviewLibrary(
    tab: ReviewTab,
    pathId: string,
    subjectId: string,
    page = 1,
    limit = 20,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      tab,
      pathId,
      page: String(page),
      limit: String(limit),
    });
    if (subjectId) params.set('subjectId', subjectId);
    return request<ReviewPage>(`/api/v1/review/library?${params.toString()}`, { signal });
  },

  reviewPractice(
    tab: ReviewTab,
    pathId: string,
    subjectId: string,
    page = 1,
    limit = 20,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      tab,
      pathId,
      page: String(page),
      limit: String(limit),
    });
    if (subjectId) params.set('subjectId', subjectId);
    return request<ReviewPracticePage>(`/api/v1/review/practice?${params.toString()}`, { signal });
  },

  answerReview(
    cardId: string,
    input: {
      submissionKey: string;
      expectedUpdatedAt: string;
      selectedOptionIndex: number;
    },
    csrfToken: string,
  ) {
    return request<{ result: ReviewAnswerResult }>(
      `/api/v1/review/cards/${encodeURIComponent(cardId)}/answer`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify(input),
      },
    );
  },

  saveReview(questionId: string, csrfToken: string) {
    return request<{ success: boolean }>(
      `/api/v1/review/questions/${encodeURIComponent(questionId)}/saved`,
      {
        method: 'PUT',
        headers: { 'X-CSRF-Token': csrfToken },
      },
    );
  },

  unsaveReview(questionId: string, csrfToken: string) {
    return request<{ success: boolean }>(
      `/api/v1/review/questions/${encodeURIComponent(questionId)}/saved`,
      {
        method: 'DELETE',
        headers: { 'X-CSRF-Token': csrfToken },
      },
    );
  },

  progress(pathId: string, subjectId: string, page = 1, limit = 20, signal?: AbortSignal) {
    const params = new URLSearchParams({
      pathId,
      page: String(page),
      limit: String(limit),
    });
    if (subjectId) params.set('subjectId', subjectId);
    return request<SkillProgressPage>(`/api/v1/mastery/progress?${params.toString()}`, { signal });
  },

  async readiness(pathId:string,subjectId:string,signal?:AbortSignal){const params=new URLSearchParams({pathId});if(subjectId)params.set('subjectId',subjectId);const result=await request<{readiness:unknown}>(`/api/v1/mastery/readiness?${params.toString()}`,{signal});return{readiness:parseMasteryReadiness(result?.readiness)};},

  nextAction(pathId: string, subjectId: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ pathId });
    if (subjectId) params.set('subjectId', subjectId);
    return request<{ item: SkillProgress | null }>(
      `/api/v1/mastery/next-action?${params.toString()}`,
      { signal },
    );
  },

  async goals(
    pathId: string,
    subjectId: string,
    status: MasteryGoalStatus = 'active',
    page = 1,
    limit = 20,
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams({
      pathId,
      status,
      page: String(page),
      limit: String(limit),
    });
    if (subjectId) params.set('subjectId', subjectId);
    const result = await request<Omit<MasteryGoalPage, 'items'> & { items: MasteryGoalPage['items'] | null }>(`/api/v1/mastery/goals?${params.toString()}`, { signal });
    return { ...result, items: result.items ?? [] };
  },

  createGoal(
    input: {
      pathId: string;
      subjectId: string;
      targetType: MasteryGoalTargetType;
      targetId: string;
      title: string;
      targetMastery: number;
      horizon: MasteryGoalHorizon;
      dueDate: string;
    },
    csrfToken: string,
  ) {
    return request<{ goal: MasteryGoal }>('/api/v1/mastery/goals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify(input),
    });
  },

  updateGoal(
    goal: MasteryGoal,
    patch: {
      title?: string;
      targetMastery?: number;
      dueDate?: string;
      status?: MasteryGoalStatus;
    },
    csrfToken: string,
  ) {
    return request<{ goal: MasteryGoal }>(
      `/api/v1/mastery/goals/${encodeURIComponent(goal.id)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedUpdatedAt: goal.updatedAt, ...patch }),
      },
    );
  },
};
