// Public entry point for the learning API clients. Domain modules own their
// request types and transport behavior; this facade preserves the historical
// import surface so existing callers compile unchanged.

export { learningClient } from './review-mastery-client';
export type {
  ReviewTab,
  MasteryGoalHorizon,
  MasteryGoalStatus,
  MasteryGoalTargetType,
  MasteryGoal,
  MasteryGoalPage,
  SkillProgress,
  MasteryReadiness,
  GoalCoverage,
  GoalCoverageGapReason,
  SkillProgressPage,
  ReviewCard,
  ReviewQuestion,
  ReviewItem,
  ReviewPage,
  ReviewPracticeQuestion,
  ReviewPracticeItem,
  ReviewPracticePage,
  ReviewAnswerResult,
} from './review-mastery-client';

export { lessonProgressClient } from './lesson-progress-client';
export type {
  LessonProgressContextType,
  LessonProgressStatus,
  LessonProgress,
  LessonProgressContextInput,
} from './lesson-progress-client';

export { studyPlanClient } from './study-plan-client';
export type {
  StudyPlanStatus,
  StudyPlanWeekday,
  StudyPlanItemType,
  StudyPlanPhase,
  StudyPlanSummary,
  StudyPlanItem,
  StudyPlan,
  StudyPlanPage,
  StudyPlanWrite,
} from './study-plan-client';

export { interventionClient } from './intervention-client';
export type {
  InterventionStatus,
  InterventionEvidence,
  SchoolIntervention,
  InterventionPage,
  InterventionOutcome,
  InterventionCreateInput,
} from './intervention-client';

export { sessionBookingsClient } from './session-bookings-client';
export type {
  SessionBookingStatus,
  SessionBooking,
  SessionBookingCreateInput,
} from './session-bookings-client';

export { learningEvidenceClient, lessonProgressSummaryClient } from './evidence-summary-client';
export type {
  LearnerTimelineItem,
  LearnerAchievementsSummary,
  LearnerCourseLessonPreview,
  LearnerCourseModulePreview,
  LearnerCourseProgressSummary,
  CourseCertificate,
  CertificateVerification,
  LearningEvidenceStatus,
  LearningEvidenceSkill,
  LearningEvidenceStudent,
  LearningEvidenceReport,
  LearningEvidenceQuery,
} from './evidence-summary-client';
