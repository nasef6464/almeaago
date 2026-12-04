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

export interface MasteryReadiness{score:number;status:'needs_measurement'|'building'|'ready_for_recheck'|'ready_to_advance';mastery:number;coverage:number;evidenceConfidence:number;recency:number;totalSkills:number;reliableSkills:number;totalEvidence:number;explanation:string}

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

export interface GoalParticipation {
  goalId: string;
  goalVersion: string;
  pathId: string;
  pathName: string;
  noticeVersion: string;
  enrolledAt: string;
}

export interface GoalParticipationPage {
  revision: string;
  accepting: boolean;
  noticeVersion?: string;
  items: GoalParticipation[];
  hasMore: boolean;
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
  imageAssetId: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  videoUrl: string;
  difficulty: string;
  options: Array<{ index: number; text: string; assetId: string }>;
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
  imageAssetId: string;
  imageAlt: string;
  optionsEmbeddedInImage: boolean;
  videoUrl: string;
  difficulty: string;
  options: Array<{ index: number; text: string; assetId: string }>;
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

const BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

async function request<T>(path: string, init: RequestInit = {}) {
  const response = await fetch(BASE + path, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init.headers },
  });
  if (!response.ok) {
    // HTTP gateways can return JSON null or a nested error envelope.
    // Never turn a failed save into a JavaScript TypeError or a success.
    let message = 'تعذر تنفيذ الطلب';
    try {
      const body: unknown = await response.json();
      if (body !== null && typeof body === 'object') {
        const errorBody = body as {
          message?: unknown;
          error?: { message?: unknown } | null;
        };
        const nested = errorBody.error?.message;
        const candidate = typeof nested === 'string' && nested.trim()
          ? nested
          : errorBody.message;
        if (typeof candidate === 'string' && candidate.trim()) {
          message = candidate;
        }
      }
    } catch {
      // Preserve the localized fallback when a proxy sends non-JSON content.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const learningClient = {
  async goalParticipations(page: number, signal?: AbortSignal, exact?: {goalId: string; version: string}): Promise<GoalParticipationPage | null> {
    try {
      const query = new URLSearchParams(exact ?? {page: String(page)});
      return await request<GoalParticipationPage>('/api/v1/mastery/goal-participation?'+query, {signal});
    } catch (error) {
      if (error instanceof Error && 'status' in error && error.status === 404) return null;
      throw error;
    }
  },

  joinGoalParticipation(input: {pathId: string; goalId: string; goalVersion: string; noticeVersion: string}, revision: string, csrfToken: string, signal: AbortSignal) {
    return request<void>('/api/v1/mastery/goal-participation', {
      method: 'PUT',
      signal,
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken, 'If-Match': '"'+revision+'"'},
      body: JSON.stringify(input),
    });
  },

  withdrawGoalParticipation(goalId: string, version: string, revision: string, csrfToken: string, signal: AbortSignal) {
    const params = new URLSearchParams({goalId, version});
    return request<void>('/api/v1/mastery/goal-participation?'+params, {
      method: 'DELETE',
      signal,
      headers: {'X-CSRF-Token': csrfToken, 'If-Match': '"'+revision+'"'},
    });
  },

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

  readiness(pathId:string,subjectId:string,signal?:AbortSignal){const params=new URLSearchParams({pathId});if(subjectId)params.set('subjectId',subjectId);return request<{readiness:MasteryReadiness}>(`/api/v1/mastery/readiness?${params.toString()}`,{signal});},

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


export type LessonProgressContextType='course'|'foundation';
export type LessonProgressStatus='not_started'|'in_progress'|'completed';
export interface LessonProgress {
  lessonId:string;
  contextType:LessonProgressContextType;
  courseId:string;
  topicId:string;
  status:LessonProgressStatus;
  positionSeconds:number;
  completedAt:string|null;
  updatedAt:string|null;
}
export interface LessonProgressContextInput {
  contextType:LessonProgressContextType;
  courseId:string;
  topicId:string;
}
function lessonProgressQuery(input:LessonProgressContextInput){
  const p=new URLSearchParams({contextType:input.contextType});
  if(input.courseId)p.set('courseId',input.courseId);
  if(input.topicId)p.set('topicId',input.topicId);
  return p.toString();
}

export const lessonProgressClient={
  completedCourse(courseId:string,signal?:AbortSignal){
    return request<{courseId:string;completedLessonIds:string[]}>(`/api/v1/learning-progress/courses/${encodeURIComponent(courseId)}/completed`,{signal});
  },
  get(lessonId:string,input:LessonProgressContextInput,signal?:AbortSignal){
    return request<{progress:LessonProgress}>(
      `/api/v1/learning-progress/lessons/${encodeURIComponent(lessonId)}?${lessonProgressQuery(input)}`,
      {signal},
    );
  },
  saveVideo(lessonId:string,input:LessonProgressContextInput,positionSeconds:number,csrfToken:string){
    return request<{progress:LessonProgress}>(
      `/api/v1/learning-progress/lessons/${encodeURIComponent(lessonId)}/video`,
      {
        method:'PUT',
        headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
        body:JSON.stringify({...input,positionSeconds}),
      },
    );
  },
  complete(lessonId:string,input:LessonProgressContextInput,csrfToken:string){
    return request<{progress:LessonProgress}>(
      `/api/v1/learning-progress/lessons/${encodeURIComponent(lessonId)}/complete`,
      {
        method:'POST',
        headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
        body:JSON.stringify(input),
      },
    );
  },
};


export type StudyPlanStatus='active'|'archived';
export type StudyPlanWeekday='saturday'|'sunday'|'monday'|'tuesday'|'wednesday'|'thursday'|'friday';
export type StudyPlanItemType='lesson'|'assessment'|'resource';
export type StudyPlanPhase='foundation'|'practice'|'review';

export interface StudyPlanSummary{
  id:string;
  studentId:string;
  name:string;
  pathId:string;
  startDate:string;
  endDate:string;
  skipCompletedQuizzes:boolean;
  dailyMinutes:number;
  preferredStartTime:string;
  status:StudyPlanStatus;
  itemCount:number;
  createdAt:string;
  updatedAt:string;
}
export interface StudyPlanItem{
  id:string;
  subjectId:string;
  itemType:StudyPlanItemType;
  lessonId:string;
  courseId:string;
  libraryItemId:string;
  assessmentPlacementId:string;
  scheduledDate:string;
  scheduledTime:string;
  durationMinutes:number;
  phase:StudyPlanPhase;
  sortOrder:number;
  title:string;
  externalUrl:string;
  completed:boolean;
  available:boolean;
  assessmentSlot:string;
}
export interface StudyPlan extends StudyPlanSummary{
  subjectIds:string[];
  courseIds:string[];
  offDays:StudyPlanWeekday[];
  items:StudyPlanItem[];
}
export interface StudyPlanPage{items:StudyPlanSummary[];page:number;limit:number;hasMore:boolean}
export interface StudyPlanWrite{
  name:string;
  pathId:string;
  subjectIds:string[];
  courseIds:string[];
  startDate:string;
  endDate:string;
  skipCompletedQuizzes:boolean;
  offDays:StudyPlanWeekday[];
  dailyMinutes:number;
  preferredStartTime:string;
  status:StudyPlanStatus;
}

function normalizeStudyPlanResponse({plan}: {plan: StudyPlan}) {
  return {plan: {
    ...plan,
    subjectIds: plan.subjectIds ?? [],
    courseIds: plan.courseIds ?? [],
    offDays: plan.offDays ?? [],
    items: plan.items ?? [],
  }};
}

export const studyPlanClient={
  list(pathId:string,status:StudyPlanStatus='active',page=1,limit=20,signal?:AbortSignal){
    const p=new URLSearchParams({pathId,status,page:String(page),limit:String(limit)});
    return request<StudyPlanPage>(`/api/v1/study-plans/?${p.toString()}`,{signal});
  },
  get(id:string,signal?:AbortSignal){
    return request<{plan:StudyPlan}>(`/api/v1/study-plans/${encodeURIComponent(id)}`,{signal}).then(normalizeStudyPlanResponse);
  },
  create(input:StudyPlanWrite,csrfToken:string){
    return request<{plan:StudyPlan}>('/api/v1/study-plans/',{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify(input),
    }).then(normalizeStudyPlanResponse);
  },
  update(plan:StudyPlan,input:StudyPlanWrite,csrfToken:string){
    return request<{plan:StudyPlan}>(`/api/v1/study-plans/${encodeURIComponent(plan.id)}`,{
      method:'PATCH',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:plan.updatedAt,...input}),
    }).then(normalizeStudyPlanResponse);
  },
  delete(id:string,csrfToken:string){
    return request<{success:boolean}>(`/api/v1/study-plans/${encodeURIComponent(id)}`,{
      method:'DELETE',
      headers:{'X-CSRF-Token':csrfToken},
    });
  },
};

export type InterventionStatus='active'|'completed'|'cancelled';
export type StaffInterventionStatus=InterventionStatus|'draft';
export interface InterventionEvidence{
  evidenceCount:number;
  correct:number;
  accuracy:number|null;
  measuredAt?:string|null;
}
export interface SchoolIntervention{
  id:string;
  schoolId:string;
  classId:string;
  studentId:string;
  studentName?:string;
  pathId:string;
  subjectId:string;
  skillId:string;
  skillName?:string;
  actionType:'study_plan';
  studyPlanId:string;
  status:StaffInterventionStatus;
  assignedBy:string;
  followUpAt:string|null;
  remediationThreshold:number|null;
  minimumEvidence:number;
  baseline:InterventionEvidence;
  outcome?:InterventionEvidence|null;
  schoolComparison?:InterventionComparison;
  createdAt:string;
  updatedAt:string;
  activatedAt?:string;
}
export interface InterventionPage{items:SchoolIntervention[];page:number;limit:number;hasMore:boolean}
export interface InterventionComparison{
  confidence:'insufficient'|'measured';
  delta?:number;
  thresholdMet?:boolean;
}
export interface InterventionOutcome extends InterventionComparison {
  intervention:SchoolIntervention;
}
export interface InterventionCreateInput{
  schoolId:string;
  classId:string;
  studentId:string;
  pathId:string;
  subjectId:string;
  skillId:string;
  followUpAt:string|null;
  remediationThreshold:number|null;
  minimumEvidence:number;
}
export interface InterventionPreview {
  startDate: string;
  endDate: string;
  dailyMinutes: number;
  preferredStartTime: string;
  minimumEvidence: number;
}
export const interventionClient={
  staff(schoolId:string,classId:string,status:StaffInterventionStatus='active',page=1,limit=50,signal?:AbortSignal){
    const p=new URLSearchParams({schoolId,status,page:String(page),limit:String(limit)});
    if(classId)p.set('classId',classId);
    return request<InterventionPage>(`/api/v1/interventions/staff?${p.toString()}`,{signal});
  },
  preview(input: InterventionCreateInput, csrfToken: string) {
    return request<{preview: InterventionPreview}>('/api/v1/interventions/staff/preview', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify(input),
    });
  },
  saveDraft(input: InterventionCreateInput, csrfToken: string) {
    return request<{intervention: SchoolIntervention}>('/api/v1/interventions/staff/drafts', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify(input),
    });
  },
  updateDraft(row: SchoolIntervention, settings: Pick<InterventionCreateInput, 'followUpAt' | 'minimumEvidence' | 'remediationThreshold'>, csrfToken: string) {
    return request<{intervention: SchoolIntervention}>(`/api/v1/interventions/staff/drafts/${encodeURIComponent(row.id)}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify({...settings, expectedUpdatedAt: row.updatedAt}),
    });
  },
  discardDraft(row: SchoolIntervention, csrfToken: string) {
    return request<{discarded: boolean}>(`/api/v1/interventions/staff/drafts/${encodeURIComponent(row.id)}/discard`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify({expectedUpdatedAt: row.updatedAt}),
    });
  },
  activateDraft(row: SchoolIntervention, csrfToken: string) {
    return request<{intervention: SchoolIntervention}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}/activate`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify({expectedUpdatedAt: row.updatedAt}),
    });
  },
  create(input:InterventionCreateInput,csrfToken:string){
    return request<{intervention:SchoolIntervention}>('/api/v1/interventions/staff',{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify(input),
    });
  },
  patch(row:SchoolIntervention,patch:{status:InterventionStatus;followUpAt:string|null;remediationThreshold:number|null;minimumEvidence:number},csrfToken:string){
    return request<{intervention:SchoolIntervention}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}`,{
      method:'PATCH',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:row.updatedAt,...patch}),
    });
  },
  measure(row:SchoolIntervention,csrfToken:string){
    return request<{outcome:InterventionOutcome}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}/measure`,{
      method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},
      body:JSON.stringify({expectedUpdatedAt:row.updatedAt}),
    });
  },
  closeApproved(row: SchoolIntervention, csrfToken: string) {
    return request<{intervention: SchoolIntervention}>(`/api/v1/interventions/staff/${encodeURIComponent(row.id)}/close`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken},
      body: JSON.stringify({expectedUpdatedAt: row.updatedAt}),
    });
  },
  mine(status:InterventionStatus='active',page=1,limit=20,signal?:AbortSignal){
    const p=new URLSearchParams({status,page:String(page),limit:String(limit)});
    return request<InterventionPage>(`/api/v1/interventions/mine?${p.toString()}`,{signal});
  },
};

export type SessionBookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export interface SessionBooking {
  id: string;
  userId: string;
  requestKey: string;
  title: string;
  targetLabel: string;
  scheduledDate: string;
  scheduledTime: string;
  notes: string;
  pathId?: string;
  stageId?: string;
  subjectId?: string;
  sectionId?: string;
  skillIds: string[];
  bookingStatus: SessionBookingStatus;
  teacherId?: string;
  assignedTeacherName?: string;
  sessionId?: string;
  adminNotes?: string;
  studentName?: string;
  studentEmail?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionBookingCreateInput {
  title: string;
  targetLabel: string;
  scheduledDate: string;
  scheduledTime: string;
  notes?: string;
  requestKey: string;
  pathId?: string;
  stageId?: string;
  subjectId?: string;
  sectionId?: string;
  skillIds?: string[];
}

export const sessionBookingsClient = {
  create(input: SessionBookingCreateInput, csrfToken: string) {
    return request<{ booking: SessionBooking }>('/api/v1/session-bookings/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify(input),
    });
  },
  mine(limit = 50, signal?: AbortSignal) {
    return request<{ bookings: SessionBooking[] }>(`/api/v1/session-bookings/mine?limit=${limit}`, { signal });
  },
  cancel(bookingId: string, csrfToken: string) {
    return request<{ booking: SessionBooking }>(`/api/v1/session-bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'PATCH',
      headers: { 'X-CSRF-Token': csrfToken },
    });
  },
};

export interface LearnerTimelineItem {
  id: string;
  type: string;
  title: string;
  subtitle: string;
  date: string;
}

export interface LearnerAchievementsSummary {
  completedLessons: number;
  completedQuizzes: number;
  perfectQuizzes: number;
  masteredSkills: number;
  enrolledCourses: number;
  activityCount: number;
  streakDays: number;
  certificatesCount: number;
  points: number;
  level: number;
  timeline: LearnerTimelineItem[];
}

export interface LearnerCourseLessonPreview {
  id: string;
  title: string;
  durationSeconds: number;
  completed: boolean;
}

export interface LearnerCourseModulePreview {
  id: string;
  title: string;
  lessons: LearnerCourseLessonPreview[];
}

export interface LearnerCourseProgressSummary {
  id: string;
  pathId: string;
  pathName: string;
  subjectId: string;
  subjectName: string;
  category: string;
  title: string;
  description: string;
  instructorName: string;
  thumbnailAssetId: string;
  thumbnailUrl: string;
  certificateEnabled: boolean;
  isEnrolled: boolean;
  lessonsCount: number;
  completedLessonsCount: number;
  progress: number;
  modules: LearnerCourseModulePreview[];
}

export interface CourseCertificate {
  id: string;
  userId: string;
  courseId: string;
  verificationCode: string;
  courseName?: string;
  studentName?: string;
  completionPercentage?: number;
  issuedAt: string;
}

export type CertificateVerification = Pick<CourseCertificate,
  'verificationCode' | 'courseName' | 'studentName' | 'completionPercentage' | 'issuedAt'>;

export type LearningEvidenceStatus =
  | 'unmeasured'
  | 'insufficient'
  | 'support'
  | 'developing'
  | 'ready';

export interface LearningEvidenceSkill {
  id: string;
  name: string;
  accuracy: number | null;
  questions: number;
  correct: number;
  tests: number;
  latestAt?: string;
  status: LearningEvidenceStatus;
}

export interface LearningEvidenceStudent {
  id: string;
  name: string;
  status: LearningEvidenceStatus;
  skillCount: number;
  skills: LearningEvidenceSkill[];
}

export interface LearningEvidenceReport {
  source: 'school_assessment' | 'platform_self_study';
  subjectId: string;
  days: number;
  policy: {
    minimumAnswers: number;
    supportBelow: number;
    readyFrom: number;
  };
  coverage: string;
  total: number;
  filteredTotal: number;
  page: number;
  limit: number;
  summary: Record<LearningEvidenceStatus, number>;
  students: LearningEvidenceStudent[];
}

export interface LearningEvidenceQuery {
  source?: 'school_assessment' | 'platform_self_study';
  schoolId?: string;
  classId?: string;
  subjectId?: string;
  pathId?: string;
  status?: LearningEvidenceStatus | '';
  search?: string;
  days?: number;
  page?: number;
  limit?: number;
}

export const learningEvidenceClient = {
  get(query: LearningEvidenceQuery, signal?: AbortSignal) {
    const params = new URLSearchParams();
    if (query.source) params.set('source', query.source);
    if (query.schoolId) params.set('schoolId', query.schoolId);
    if (query.classId) params.set('classId', query.classId);
    if (query.subjectId) params.set('subjectId', query.subjectId);
    if (query.pathId) params.set('pathId', query.pathId);
    if (query.status) params.set('status', query.status);
    if (query.search?.trim()) params.set('search', query.search.trim());
    if (query.days) params.set('days', String(query.days));
    if (query.page) params.set('page', String(query.page));
    if (query.limit) params.set('limit', String(query.limit));
    const qs = params.toString();
    return request<LearningEvidenceReport>(
      `/api/v1/learning/evidence${qs ? `?${qs}` : ''}`,
      { signal },
    );
  },
};

export const lessonProgressSummaryClient = {
  achievements(signal?: AbortSignal) {
    return request<{ summary: LearnerAchievementsSummary }>('/api/v1/learning-progress/achievements', { signal });
  },
  coursesSummary(signal?: AbortSignal) {
    return request<{ courses: LearnerCourseProgressSummary[] }>('/api/v1/learning-progress/courses/summary', { signal });
  },
  issueCertificate(courseId: string, csrfToken: string) {
    return request<{ certificate: CourseCertificate }>(
      `/api/v1/learning-progress/courses/${encodeURIComponent(courseId)}/certificate`,
      {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrfToken },
      },
    );
  },
  myCertificates(signal?: AbortSignal) {
    return request<{ certificates: CourseCertificate[] }>('/api/v1/learning-progress/certificates/mine', { signal });
  },
  certificateByCode(verificationCode: string, signal?: AbortSignal) {
    return request<{ certificate: CertificateVerification }>(
      `/api/v1/learning-progress/certificates/${encodeURIComponent(verificationCode)}`,
      { signal },
    );
  },
};
