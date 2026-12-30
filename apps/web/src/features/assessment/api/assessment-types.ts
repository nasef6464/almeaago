import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
export type AssessmentWorkflowStatus='draft'|'pending_review'|'approved'|'rejected'|'archived';
export type AssessmentAccessType='free'|'paid'|'private'|'course_only';
export type AssessmentPlacementAccessType='inherit'|'free'|'paid'|'package';
export interface AssessmentSummary{ id:string;schoolDraftSchoolId?:string;code:string;title:string;pathId:string;subjectId:string;kind:'normal'|'mock';mockCategory?:string;normalMode?:AssessmentVersion['normalMode'];subjectPlacement?:SubjectPlacementAccess;workflowStatus:AssessmentWorkflowStatus;ownerType:'platform'|'teacher'|'school';revision:number;currentVersion:number;isPublished:boolean;isVisible?:boolean;placementCount?:number;updatedAt:string}
export interface AssessmentSection{id:string;title:string;subjectId:string;sortOrder:number;timeLimitSeconds:number|null;domain:string;strictLock:boolean}
export interface AssessmentQuestionPlacement{questionId:string;questionVersion:number;sectionId:string;sortOrder:number;points:number}
export type PracticeFeedbackMode='after_submission'|'after_answer';
export interface AssessmentVersion{practiceFeedbackMode?:PracticeFeedbackMode;version:number;accessType:AssessmentAccessType;title:string;description:string;pathId:string;subjectId:string;kind:'normal'|'mock';normalMode:''|'practice'|'exam';showExplanations:boolean;showAnswers:boolean;showResultsReport:boolean;returnToSourceOnFinish:boolean;maxAttempts:number;passingScore:number;timeLimitSeconds:number|null;randomizeQuestions:boolean;randomizeOptions:boolean;showProgressBar:boolean;requireAnswerBeforeNext:boolean;allowQuestionReview:boolean;optionLayout:string;mockCategory:string;mockTargetScore:number|null;mockStrictSectionLock:boolean|null;mockPresentationMode:string;presentation:unknown;revisionNote:string}
export interface AssessmentDetail extends AssessmentSummary{ownerUserId:string;ownerSchoolId:string;assignedTeacherId:string;reviewerNotes:string;isVisible:boolean;version:AssessmentVersion;sections:AssessmentSection[];questions:AssessmentQuestionPlacement[]}
export interface AssessmentFilters{classId?:string;page?:number;limit?:number;pathId?:string;subjectId?:string;schoolId?:string;ownedByMe?:boolean;workflowStatus?:AssessmentWorkflowStatus|'';kind?:'normal'|'mock'|'';mockCategory?:'qudrat'|'tahsili'|'specialized';normalMode?:AssessmentVersion['normalMode'];search?:string}
export interface AssessmentPage{items:AssessmentSummary[];page:number;limit:number;hasMore:boolean}
export interface QuestionSummary{id:string;questionCode:string;currentVersion:number;pathId:string;pathCode?:string;subjectId:string;workflowStatus:string;ownerType?:string;ownerId?:string;type:string;text:string;imageAssetId:string;imageUrl?:string;hasImage?:boolean;optionsEmbeddedInImage?:boolean;learnerPresentation?:LearnerQuestionPresentation|null;difficulty:string}
export interface QuestionPage{items:QuestionSummary[];page:number;limit:number;hasMore:boolean}
export interface AssessmentWriteInput{schoolDraftSchoolId?:string;expectedRevision?:number;code:string;ownerType:'platform'|'teacher'|'school';ownerUserId:string;ownerSchoolId:string;assignedTeacherId:string;isVisible:boolean;version:AssessmentVersion;sections:AssessmentSection[];questions:AssessmentQuestionPlacement[]}

export type AssessmentPlacementSlot='training'|'tests'|'foundation'|'course';
export interface AssessmentPlacement{id:string;assessmentId:string;assessmentVersion:number;slot:AssessmentPlacementSlot;accessType:AssessmentPlacementAccessType;pathId:string;subjectId:string;courseId:string;lessonId:string;topicId:string;isVisible:boolean;sortOrder:number;createdAt:string;updatedAt:string}
export type SubjectPlacementAccess = Pick<AssessmentPlacement, 'id' | 'accessType' | 'isVisible' | 'sortOrder' | 'updatedAt'> & {
  baseAccessType: 'free' | 'paid';
  effectiveAccessType?: Exclude<AssessmentPlacementAccessType, 'inherit'>;
};
export interface AssessmentPlacementWrite{expectedPublishedVersion?:number;slot:AssessmentPlacementSlot;accessType:AssessmentPlacementAccessType;pathId:string;subjectId:string;courseId:string;lessonId:string;topicId:string;isVisible:boolean;sortOrder:number}
export interface AssessmentPlacementPage{publishedVersion?:number|null;items:AssessmentPlacement[];page:number;limit:number;hasMore:boolean}
export interface LearnerAssessmentPlacement{banks?:import("../../questionbank/api/questionbank-client").CollectionLabel[];placementId:string;assessmentId:string;assessmentVersion:number;assessmentKind:'normal'|'mock';normalMode?:AssessmentVersion['normalMode'];title:string;slot:AssessmentPlacementSlot;pathId:string;subjectId:string;courseId:string;lessonId:string;topicId:string;sortOrder:number;attemptCount:number;maxAttempts:number;accessType:AssessmentPlacementAccessType;baseAccessType:AssessmentAccessType;accessAllowed:boolean;accessReason:string;canStart:boolean}
export interface LearnerAssessmentPlacementPage{items:LearnerAssessmentPlacement[];page:number;limit:number;hasMore:boolean}
export interface StaffAssessmentPlacement{placementId:string;assessmentId:string;assessmentVersion:number;title:string;workflowStatus:AssessmentWorkflowStatus;isPublished:boolean;assessmentVisible:boolean;isVisible:boolean;accessType:AssessmentPlacementAccessType;slot:AssessmentPlacementSlot;pathId:string;subjectId:string;topicId:string;sortOrder:number;updatedAt:string}
export interface StaffAssessmentPlacementPage{items:StaffAssessmentPlacement[];page:number;limit:number;hasMore:boolean}
export interface ATAPreviewInput {pathId:string;subjectId:string;collectionId?:string;count:number;skillQuotas:Array<{skillId:string;count:number}>}
export interface ATAPreview {previewOnly:true;policy:'standalone_exact_skill_counts_v1';status:'FEASIBLE'|'INFEASIBLE'|'UNKNOWN';reason:string;candidateLimit:number;candidateCount:number;truncated:boolean;questions:Array<{questionId:string;questionVersion:number;skillIds:string[]}>;skillCounts:Array<{skillId:string;count:number}>}

export interface TeacherWorksheet { assessmentId:string;revision:number;assessmentVersion:number;schoolId:string;schoolName:string;title:string;description?:string;pathCode:string;subjectName:string;questions:import("./attempt-client").AttemptQuestion[];answerKey?:Array<{questionId:string;questionVersion:number;correctOptionIndex:number}> }
