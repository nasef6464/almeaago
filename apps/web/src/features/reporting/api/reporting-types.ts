export type ReportingScopeKind='platform'|'school'|'teacher'|'supervisor'|'student';

export type SchoolMeasurementOverview =
  | {status: 'disabled' | 'withheld'}
  | {status: 'available'; asOf: string; counts: {targeted: number; measured: number; notMeasured: number}};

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
  status?:string;
}

export interface TrainerRevenueSummary{
  available:boolean;
  amountMinor?:number|null;
  currency?:string;
  reason:string;
}

export interface TrainerOverview{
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

export interface PublishedGoalSupplyItem {
  goalId: string;
  version: string;
  pathName: string;
  subjectName: string;
  skillId: string;
  skillName: string;
  reviewedFamilies: number;
  minimumReviewedFamilies: number | null;
  content?: {status: 'hidden'} | {status: 'visible'; hasFoundation: boolean; hasTraining: boolean};
}

export interface PublishedGoalSupplyPage {
  items: PublishedGoalSupplyItem[];
  hasMore: boolean;
}

export type IndependentGoalMeasurement =
  | {status: 'disabled' | 'withheld'}
  | {status: 'available'; window: {goalId:string; version:string; pathName:string; from:string; until:string};
     counts: {participants:number; measured:number; notMeasured:number}};
