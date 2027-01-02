export type ContentWorkflowStatus =
  | 'draft'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'archived';

export interface ContentListFilters {
  page?: number;
  limit?: number;
  pathId?: string;
  subjectId?: string;
  skillId?: string;
  collectionId?: string;
  search?: string;
  workflowStatus?: ContentWorkflowStatus | '';
}

export interface PageResult<T> {
  items: T[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface CourseOffer {
  productId: string;
  code: string;
  status: string;
  accessMode: string;
  priceMinor: number;
  currency: string;
  isVisible: boolean;
  revision: number;
}

export interface CourseSummary {
  id: string;
  pathId: string;
  subjectId: string;
  title: string;
  instructorName: string;
  durationMinutes: number;
  level: string;
  ownerType: string;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  workflowStatus: ContentWorkflowStatus;
  isVisible: boolean;
  isPublished: boolean;
  commerceOffer?: CourseOffer;
  revision: number;
  updatedAt: string;
}

export interface LessonSummary {
  id: string;
  pathId: string;
  subjectId: string;
  title: string;
  type: string;
  durationSeconds: number;
  ownerType: string;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  workflowStatus: ContentWorkflowStatus;
  isVisible: boolean;
  isLocked: boolean;
  revision: number;
  updatedAt: string;
}

export interface LibrarySummary {
  id: string;
  pathId: string;
  subjectId: string;
  title: string;
  type: string;
  ownerType: string;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  workflowStatus: ContentWorkflowStatus;
  isVisible: boolean;
  isLocked: boolean;
  revision: number;
  updatedAt: string;
}

export interface FoundationTopicSummary {
  id: string;
  pathId: string;
  subjectId: string;
  parentTopicId: string;
  code: string;
  title: string;
  sortOrder: number;
  status: 'active' | 'inactive' | 'archived';
  isVisible: boolean;
  isLocked: boolean;
  revision: number;
  updatedAt: string;
}

export interface TaxonomyPath {
  showSubjectCards?: boolean;
  showMockExamCard?: boolean;
  showPackageCard?: boolean;
  settings?: {showSubjectCards?: boolean; showMockExamCard?: boolean; showPackageCard?: boolean; [key:string]:unknown};
  color?: string;
  showInHome?: boolean;
  id: string;
  code: string;
  name: string;
  parentPathId?: string;
  description: string;
  sortOrder: number;
}

export interface TaxonomySubject {
  color?: string;
  id: string;
  pathId: string;
  levelId?: string;
  code: string;
  name: string;
  sortOrder: number;
}

export interface TaxonomyLevel {
  id: string;
  pathId: string;
  code: string;
  name: string;
  sortOrder: number;
}

export interface TaxonomySkill {
  id: string;
  subjectId: string;
  sectionId?: string;
  parentSkillId?: string;
  code: string;
  name: string;
  description: string;
  kind: string;
  sortOrder: number;
}

export interface TaxonomyCore {
  paths: TaxonomyPath[];
  levels?: TaxonomyLevel[];
  subjects: TaxonomySubject[];
}

export interface TaxonomySkillSection {
  id: string;
  subjectId: string;
  name: string;
  sortOrder: number;
}

export interface TaxonomyFull extends TaxonomyCore {
  sections?: TaxonomySkillSection[];
  skills: TaxonomySkill[];
}

export interface CreateCourseInput {
  pathId: string;
  subjectId: string;
  title: string;
  description: string;
  instructorName: string;
  durationMinutes: number;
  level: 'beginner' | 'intermediate' | 'advanced';
  isVisible: boolean;
  dripContentEnabled: boolean;
  certificateEnabled: boolean;
  skillIds: string[];
}

export type CourseLevel = 'beginner' | 'intermediate' | 'advanced';
export type ContentOwnerType = 'platform' | 'teacher' | 'school';

export interface CourseDetail extends CourseSummary {
  description: string;
  createdBy: string;
  approvedBy: string;
  approvedAt: string | null;
  reviewerNotes: string;
  revenueSharePercentage: number | null;
  publishedBy: string;
  publishedAt: string | null;
  dripContentEnabled: boolean;
  certificateEnabled: boolean;
  thumbnailAssetId: string;
  presentation: unknown;
  skillIds: string[];
  createdAt: string;
}

export interface UpdateCourseInput {
  expectedRevision: number;
  pathId: string;
  subjectId: string;
  title: string;
  description: string;
  instructorName: string;
  durationMinutes: number;
  level: CourseLevel;
  ownerType: ContentOwnerType;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  revenueSharePercentage: number | null;
  isVisible: boolean;
  dripContentEnabled: boolean;
  certificateEnabled: boolean;
  thumbnailAssetId: string;
  presentation: unknown;
  skillIds: string[];
}

export interface CourseLessonPlacement {
  lessonId: string;
  lessonTitle?: string;
  sortOrder: number;
  isPreview: boolean;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  description: string;
  sortOrder: number;
  status: 'active' | 'archived';
  lessons: CourseLessonPlacement[];
  createdAt: string;
  updatedAt: string;
}

export type LessonType =
  | 'video'
  | 'quiz'
  | 'file'
  | 'text'
  | 'assignment'
  | 'live_youtube'
  | 'zoom'
  | 'google_meet'
  | 'teams';

export interface LessonDetail extends LessonSummary {
  description: string;
  contentText: string;
  videoUrl: string;
  videoSource: '' | 'upload' | 'youtube' | 'vimeo';
  // Staff-only short-lived signed URL for previewing an uploaded video whose
  // canonical videoUrl is empty. Never send it back on writes.
  previewVideoUrl?: string;
  meetingUrl: string;
  meetingAt: string | null;
  recordingUrl: string;
  joinInstructions: string;
  showRecording: boolean;
  createdBy: string;
  approvedBy: string;
  approvedAt: string | null;
  reviewerNotes: string;
  revenueSharePercentage: number | null;
  skillIds: string[];
  assetIds: string[];
  createdAt: string;
}

export interface CreateLessonInput {
  pathId: string;
  subjectId: string;
  title: string;
  description: string;
  type: LessonType;
  contentText: string;
  durationSeconds: number;
  videoUrl: string;
  videoSource: '' | 'upload' | 'youtube' | 'vimeo';
  meetingUrl: string;
  meetingAt: string | null;
  recordingUrl: string;
  joinInstructions: string;
  showRecording: boolean;
  isVisible: boolean;
  isLocked: boolean;
  skillIds: string[];
  assetIds: string[];
}

export interface UpdateLessonInput extends CreateLessonInput {
  expectedRevision: number;
  ownerType: ContentOwnerType;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  revenueSharePercentage: number | null;
}

export type LibraryItemType = 'pdf' | 'doc' | 'video' | 'link';

export interface LibraryDetail extends LibrarySummary {
  description: string;
  externalUrl: string;
  createdBy: string;
  approvedBy: string;
  approvedAt: string | null;
  reviewerNotes: string;
  revenueSharePercentage: number | null;
  skillIds: string[];
  collectionIds?: string[];
  primaryAssetId: string;
  createdAt: string;
}

export interface CreateLibraryInput {
  pathId: string;
  subjectId: string;
  title: string;
  description: string;
  type: LibraryItemType;
  externalUrl: string;
  isVisible: boolean;
  isLocked: boolean;
  skillIds: string[];
  collectionIds?: string[];
  primaryAssetId: string;
}

export interface UpdateLibraryInput extends CreateLibraryInput {
  expectedRevision: number;
  ownerType: ContentOwnerType;
  ownerUserId: string;
  ownerSchoolId: string;
  assignedTeacherId: string;
  revenueSharePercentage: number | null;
}

export type FoundationTopicStatus = 'active' | 'inactive' | 'archived';

export interface FoundationTopicDetail extends FoundationTopicSummary {
  description: string;
  createdBy: string;
  skillIds: string[];
  createdAt: string;
}

export interface CreateFoundationTopicInput {
  pathId: string;
  subjectId: string;
  parentTopicId: string;
  code: string;
  title: string;
  description: string;
  sortOrder: number;
  status: FoundationTopicStatus;
  isVisible: boolean;
  isLocked: boolean;
  skillIds: string[];
}

export interface UpdateFoundationTopicInput extends CreateFoundationTopicInput {
  expectedRevision: number;
}

export interface FoundationPlacements {
  lessons: Array<{ lessonId: string; sortOrder: number }>;
  libraryItems: Array<{ libraryItemId: string; sortOrder: number }>;
}

export interface LearnerCourseSummary{id:string;title:string;description:string;instructorName:string;durationMinutes:number;level:string;thumbnailAssetId:string;dripContentEnabled:boolean;certificateEnabled:boolean}
export interface LearnerTopicSummary{id:string;parentTopicId:string;title:string;description:string;sortOrder:number;isLocked:boolean;isFree?:boolean}
export interface LearnerLibrarySummary{id:string;title:string;description:string;type:string;isLocked:boolean;externalUrl?:string}
export interface LearnerLessonSummary{id:string;title:string;description:string;type:string;durationSeconds:number;isLocked:boolean;isPreview:boolean;commerceLocked:boolean;sortOrder:number}
export interface LearnerCourseModule{id:string;title:string;description:string;sortOrder:number;lessons:LearnerLessonSummary[]}
export interface LearnerCourse extends LearnerCourseSummary{pathId:string;subjectId:string;modules:LearnerCourseModule[];commerceOffer?:CourseOffer;access:{allowed:boolean;configured:boolean;reason:string;productId:string;entitlementId:string;entitlementSource:string}}
export interface LearnerTopic extends LearnerTopicSummary{pathId:string;subjectId:string;lessons:LearnerLessonSummary[];libraryItems:LearnerLibrarySummary[]}
export interface LearningSpace{pathId:string;subjectId:string;courses:{items:LearnerCourseSummary[];hasMore:boolean};foundation:{items:LearnerTopicSummary[];hasMore:boolean};library:{items:LearnerLibrarySummary[];hasMore:boolean}}

export interface LearnerLessonDetail extends LearnerLessonSummary {
  checkpointRevision?: number;
  contentText:string;
  videoUrl:string;
  videoSource:''|'upload'|'youtube'|'vimeo';
}

export interface TrainerPermissions {
  manageTaxonomy: boolean;
  manageSkills: boolean;
  manageFoundation: boolean;
  manageCourses: boolean;
  manageLessons: boolean;
  manageLibrary: boolean;
  manageQuestions: boolean;
  manageAssessments: boolean;
  canDelete: boolean;
  canPublish: boolean;
}

export interface TrainerScope {
  userId: string;
  pathIds: string[];
  subjectIds: string[];
  permissions: TrainerPermissions;
}
