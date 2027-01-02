import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
export interface SchoolContext {
  schoolId: string;
  schoolName: string;
  role: 'student' | 'teacher' | 'supervisor' | 'school_admin' | 'parent';
  permissions: string[];
  modules: string[];
  allowedPaths?: string[];
  logoUrl?: string;
  source: string;
}
export interface SchoolContractMetadata {
  logoUrl?: string;
  allowedPaths?: string[];
  maxSeats?: number;
  maxClasses?: number;
  packageTier?: string;
  branding?: {
    subtitle?: string;
    reportHeader?: string;
  };
  [key: string]: unknown;
}
export interface SchoolContractData {
  id: string;
  schoolId: string;
  status: 'active' | 'inactive' | 'expired';
  modules: string[];
  validFrom: string | null;
  validUntil: string | null;
  revision: number;
  metadata?: SchoolContractMetadata;
  createdAt: string;
  updatedAt: string;
}
export interface SchoolClass { id: string; schoolId: string; code: string; name: string; status: string }
export interface RosterMember { userId: string; name: string; email: string; status: string; roles: string[]; classIds: string[] }
export interface TeacherWorkspaceAssignment { assignmentId: string; classId: string; className: string; subjectId: string; subjectName?: string; studentCount: number }
export interface TeacherWorkspaceSchool { schoolId: string; schoolName: string; source: string; modules?:string[]; assignments: TeacherWorkspaceAssignment[] }
export interface TeacherWorkspace { personas: { platformTrainer: boolean; schoolTeacher: boolean }; schools: TeacherWorkspaceSchool[] }
export interface SchoolPortfolioStats {
  classesCount: number;
  studentsCount: number;
  teachersCount: number;
  supervisorsCount: number;
  activePackagesCount: number;
  activeAccessCodesCount: number;
  contractStatus: string;
  contractEffective?:boolean;
  factsKnown?:boolean;
}
export interface SchoolSummary { id: string; code: string; name: string; status: string; stats?: SchoolPortfolioStats; metadata?: Record<string, unknown> }
export interface DirectorStudent { studentId: string; name: string; email: string; phone: string; isActive: boolean; classId: string | null; className: string | null }
export type StudentPasswordMode = 'provided' | 'generated';
export type StudentCredentialState =
  | 'provided'
  | 'existing_account'
  | 'generated_issued'
  | 'generated_undelivered'
  | 'generated_delivered';
export interface AddStudentPayload {
  name: string;
  email: string;
  classId: string;
  operationId: string;
  passwordMode: StudentPasswordMode;
  password?: string;
}
export interface AddStudentResult {
  student: DirectorStudent;
  created: boolean;
  replayed: boolean;
  credentialState: StudentCredentialState;
  generatedPassword?: string;
}
export interface ReissueGeneratedPasswordResult {
  student: DirectorStudent;
  replayed: boolean;
  credentialState: StudentCredentialState;
  generatedPassword?: string;
}
export interface SupervisorPlacement { userId:string;name:string;email:string;scope:"school"|"classes"|"none";classIds:string[];enrollmentLimit?:number;enrollmentUsed?:number }
export interface DirectorTeacher { teacherId: string; name: string; email: string; isActive: boolean }
export interface DirectorAssignment { assignmentId: string; teacherId: string; classId: string; subjectId: string; status: string }
export interface SchoolDirectorRecord {
  membership: {
    id: string;
    schoolId: string;
    userId: string;
    role: string;
    status: string;
    permissions: string[];
  };
  user: {
    name: string;
    email: string;
    status: string;
  };
}
export interface DirectorOverview {
  school: { schoolId: string; schoolName: string };
  metrics: { students: number; classes: number; teachers: number; supervisors: number; schoolAssessments: number; completedSmartClasses: number };
  classes: { classId: string; className: string }[];
}
export interface DirectorAssessment {
  id: string;
  title: string;
  subjectId?: string;
  targetGroupIds: string[];
  isPublished: boolean;
}
export interface DirectorAssessmentWorkspace {
  assessments: DirectorAssessment[];
  classes: { classId: string; className: string }[];
  assessmentsTruncated?: boolean;
}
export interface DirectorAssessmentMeasuredDimension {
  id:string;name:string;subjectId:string;evidenceAttempts:number;totalQuestions:number;
  answered:number;correctAnswers:number;wrongAnswers:number;unanswered:number;accuracy:number|null;
}
export interface DirectorAssessmentEvidenceCoverage {completed:number;withEvidence:number;complete:boolean;questionsExpected?:number;questionsWithEvidence?:number}
export interface DirectorAssessmentSubjectBreakdown {subject:DirectorAssessmentMeasuredDimension;sections:DirectorAssessmentMeasuredDimension[];skills:DirectorAssessmentMeasuredDimension[]}
export interface DirectorAssessmentReport {
  coverage: { complete: boolean; missingEvidence: string[]; subjects: DirectorAssessmentEvidenceCoverage;sections?:DirectorAssessmentEvidenceCoverage;skills?:DirectorAssessmentEvidenceCoverage };
  audience: { targeted: number };
  participation: { completed: number; notCompleted: number; started: number | null };
  scores: { average: number | null; passRate: number | null; highest: number | null; lowest: number | null };
  subjects: DirectorAssessmentMeasuredDimension[]; sections: DirectorAssessmentMeasuredDimension[]; skills: DirectorAssessmentMeasuredDimension[]; subjectBreakdowns: DirectorAssessmentSubjectBreakdown[];
}
export type DirectorAssessmentLearnerStatus = 'all' | 'completed' | 'not_completed' | 'needs_support';
export interface DirectorAssessmentLearnerEvidence { id: string; score: number; passed: boolean; date: string; attemptNumber: number }
export interface DirectorAssessmentLearner { studentId: string; name: string; result: DirectorAssessmentLearnerEvidence | null }
export interface DirectorAssessmentLearnerPage {
  learners: DirectorAssessmentLearner[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}
export interface DirectorAssessmentResultDimension {
  id: string; name: string; score: number; totalQuestions: number; correctAnswers: number; wrongAnswers: number; unanswered: number;
}
export interface DirectorAssessmentLearnerResult {
  result: {
    id: string; studentId: string; score: number; passed: boolean; attemptNumber: number; date: string;
    totalQuestions: number; correctAnswers: number; wrongAnswers: number; unanswered: number; timeSpentSeconds: number;
    sectionResults: DirectorAssessmentResultDimension[]; skillsAnalysis: DirectorAssessmentResultDimension[]
  };
}
export interface DirectorAssessmentQuestion {
  id: string; questionCode: string; text: string; type: string; imageUrl: string; imageAlt: string; currentVersion: number;
  pathCode?: string; imageAssetId?: string; optionsEmbeddedInImage?: boolean; learnerPresentation?: LearnerQuestionPresentation | null;
}
export interface DirectorAssessmentQuestionPage { items: DirectorAssessmentQuestion[]; hasMore: boolean }
export interface DirectorAssessmentCandidate { studentId: string; name: string; className: string }
export interface DirectorAssessmentStudentPage { items: DirectorAssessmentCandidate[]; total: number; page: number; limit: number; hasMore: boolean }
export interface DirectorAssessmentSettings {
  maxAttempts: number; passingScore: number; timeLimitMinutes: number; optionLayout: 'auto' | 'horizontal' | 'two_columns';
  randomizeQuestions: boolean; randomizeOptions: boolean; showProgressBar: boolean; requireAnswerBeforeNext: boolean;
  allowQuestionReview: boolean; showAnswers: boolean; showResultsReport: boolean; showExplanations: boolean;
}
export interface DirectorAssessmentCreateInput {
  title: string; targetScope: 'school' | 'class' | 'classes' | 'selected'; classId: string; classIds?: string[]; studentIds?: string[]; pathId: string; subjectId: string; questionIds: string[]; normalMode?: 'exam' | 'practice'; practiceFeedbackMode?: 'after_submission' | 'after_answer'; settings?: DirectorAssessmentSettings;
}
export interface DirectorAssessmentSectionInput {
  title: string;
  subjectId: string;
  timeLimitMinutes?: number;
  domain?: string;
  strictLock?: boolean;
  questionIds: string[];
}
export interface DirectorMockAssessmentCreateInput {
  title: string;
  classId?: string;
  classIds?: string[];
  studentIds?: string[];
  targetScope: 'school' | 'class' | 'classes' | 'selected';
  pathId: string;
  subjectId?: string;
  questionIds?: string[];
  assessmentKind: 'mock';
  mockCategory: 'qudrat' | 'tahsili' | 'specialized';
  mockTargetScore: number;
  mockStrictSectionLock: boolean;
  mockPresentationMode: 'qiyas_strict' | 'flexible';
  sections: DirectorAssessmentSectionInput[];
  settings?: Partial<DirectorAssessmentSettings>;
}
export interface DirectorMockAssessmentCreated {
  assessmentId: string;
  title: string;
  classId: string;
  classIds?: string[];
  studentIds?: string[];
  targetScope: string;
  assessmentKind?: string;
}
export interface SchoolInquiryPayload {
  refNumber: string;
  schoolName: string;
  city: string;
  directorName: string;
  phone: string;
  email?: string;
  studentCount: number;
  tierId: string;
  tierName: string;
  paths: string[];
  notes?: string;
  totalAnnualEstimate: number;
}
export interface SchoolInquiryResponse {
  success: boolean;
  refNumber: string;
  id?: string;
  message?: string;
}
