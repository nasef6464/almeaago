export type ReportingScopeKind='platform'|'school'|'teacher'|'supervisor'|'student';

export interface ReportingOverview{
  scope:{
    kind:ReportingScopeKind;
    schoolId?:string;
    classId?:string;
    studentCount:number;
    sampledStudentCount:number;
    isTruncated:boolean;
    limits:{students:number;results:number;attempts:number};
    canDetail:boolean;
    canExport:boolean;
  };
  assessment:{
    resultCount:number;
    sampledResultCount:number;
    resultsTruncated:boolean;
    attemptCount:number;
    sampledAttemptCount:number;
    attemptsTruncated:boolean;
    averageScore:number;
    passed:number;
    failed:number;
    passRate:number;
  };
  weakestSkills:Array<{
    skillId:string;
    skillName:string;
    evidenceCount:number;
    affectedStudents:number;
    mastery:number;
  }>;
}

export interface ReportingResult{
  attemptId:string;
  studentId:string;
  studentName:string;
  assessmentId:string;
  assessmentVersion:number;
  title:string;
  pathId:string;
  subjectId:string;
  score:number;
  passed:boolean;
  correctAnswers:number;
  wrongAnswers:number;
  unanswered:number;
  timeSpentSeconds:number;
  finalizedAt:string;
}

export interface ReportingResultPage{
  items:ReportingResult[];
  page:number;
  limit:number;
  total:number;
  hasMore:boolean;
}

export interface ReportingQuery{
  schoolId?:string;
  classId?:string;
  pathId?:string;
  subjectId?:string;
  skillId?:string;
  assessmentId?:string;
  studentId?:string;
  dateFrom?:string;
  dateTo?:string;
  studentLimit?:number;
  resultLimit?:number;
  attemptLimit?:number;
}

export interface TrainerCourseCounts{
  total:number;
  published:number;
  draft:number;
  pendingReview:number;
}

export interface TrainerSkillMastery{
  skillId:string;
  skillName:string;
  pathId?:string;
  subjectId?:string;
  mastery:number;
  evidenceCount:number;
  qualifiedStudents?:number;
  source?:string;
  status?:string;
}

export interface TrainerRevenueSummary{
  available:boolean;
  amountMinor?:number|null;
  currency?:string;
  reason:string;
}

export interface TrainerOverview{
 skillReleaseStatus?:"awaiting_privacy_policy"|"synthetic_preview";
  trainerId:string;
  courses:TrainerCourseCounts;
  enrollments:number;
  completionRate:number|null;
  completedLessons:number;
  activeStudents:number;
  avgScore:number|null;
  attemptCount:number;
  skills:TrainerSkillMastery[];
  revenue:TrainerRevenueSummary;
}

export interface ContentQualitySkill {
  skillId: string; name: string; kind: 'main' | 'sub'; hasActiveChildren: boolean; publishedQuestionCount: number;
}
export interface ContentQualityPage {
  pathId: string; subjectId: string; publishedQuestions: number; questionsWithoutDirectSkill: number;
  activeSkills: number; skillsWithoutQuestions: number; page: number; limit: number; hasMore: boolean;
  items: ContentQualitySkill[];
}

export interface IntelligenceSourceSummary { source:'platform_direct_exam'|'school_assigned_exam'; suppressed:boolean; measuredStudents:number|null; distinctResponses:number|null; correctResponses:number|null; rawAccuracy:number|null }
export interface IntelligenceOverview {releaseStatus?:"awaiting_privacy_policy"|"synthetic_preview";pathId:string;subjectId:string;fromAt:string;asOf:string;minimumCohort:number;targetPopulationKnown:boolean;sources:IntelligenceSourceSummary[]}
export interface IntelligenceSkillRow {skillId:string;name:string;kind:'main'|'sub';suppressed:boolean;qualifiedStudents:number|null;uniqueResponses:number|null;meanObservedAccuracy:number|null}
export interface IntelligenceSkillsPage {releaseStatus?:"awaiting_privacy_policy"|"synthetic_preview";pathId:string;subjectId:string;source:IntelligenceSourceSummary['source'];fromAt:string;asOf:string;minimumCohort:number;minimumAnswers:number;page:number;limit:number;hasMore:boolean;items:IntelligenceSkillRow[]}
export interface IntelligenceGoalRow {goalId:string;version:string;policyVersion:string;publishedAt:string|null;totalTargetSkills:number;subjectTargetSkills:number;minimumEvidence:number;maxEvidenceAgeDays:number;requiresReviewedFamilies:boolean}
export interface IntelligenceGoalsPage {releaseStatus?:"awaiting_privacy_policy"|"synthetic_preview";pathId:string;subjectId:string;asOf:string;page:number;limit:number;hasMore:boolean;items:IntelligenceGoalRow[];publishedVersions:number;draftVersions:number;plansSuppressed:boolean;minimumCohort:number;activePlanStudents:number|null;activePlans:number|null;upcomingMinutes:number|null;goalCoverageShadowEnabled:boolean}
export interface IntelligenceSchoolRow {schoolId:string;schoolName:string;suppressed:boolean;interventionStudents:number|null;interventions:number|null;studentsWithRecordedOutcome:number|null;studentsWithoutRecordedOutcome:number|null}
export interface IntelligenceSchoolsPage {releaseStatus?:"awaiting_privacy_policy"|"synthetic_preview";pathId:string;subjectId:string;fromAt:string;asOf:string;minimumCohort:number;page:number;limit:number;hasMore:boolean;items:IntelligenceSchoolRow[]}
