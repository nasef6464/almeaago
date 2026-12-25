export type TabType = 'syllabus' | 'description' | 'tests' | 'qa' | 'files';

export interface CourseOverviewFile {
  id: string;
  title: string;
  size?: string;
  url?: string;
  assetId?: string;
  access?: 'free_preview' | 'enrolled_paid';
}

export interface CourseOverviewAssessment {
  id: string;
  title: string;
  phase?: 'pre_course' | 'during_course' | 'final_course';
  durationMinutes?: number;
  questionsCount?: number;
  access?: 'free_preview' | 'enrolled_paid';
  quizId?: string;
}

export interface CourseOverviewData {
  id: string;
  title: string;
  description?: string;
  instructorName?: string;
  durationMinutes?: number;
  level?: string;
  thumbnailAssetId?: string;
  thumbnailUrl?: string;
  category?: string;
  pathId?: string;
  subjectId?: string;
  certificateEnabled?: boolean;
  dripContentEnabled?: boolean;
  price?: number;
  originalPrice?: number;
  currency?: string;
  commerceOffer?: {
    productId: string;
    code: string;
    status: string;
    accessMode: string;
    priceMinor: number;
    currency: string;
    isVisible: boolean;
    revision: number;
  };
  rating?: number;
  studentsCount?: number;
  fakeStudentsCount?: number;
  fakeRating?: number;
  trailerVideoUrl?: string;
  reviews?: Array<{
    id: string;
    authorName: string;
    rating: number;
    createdAt: string;
    comment: string;
    verified?: boolean;
    reply?: string;
  }>;
  modules: Array<{
    id: string;
    title: string;
    description?: string;
    sortOrder: number;
    lessons: Array<{
      id: string;
      title: string;
      description?: string;
      type: string;
      durationSeconds?: number;
      durationLabel?: string;
      isLocked?: boolean;
      isPreview?: boolean;
      commerceLocked?: boolean;
      sortOrder: number;
    }>;
  }>;
  files?: CourseOverviewFile[];
  assessments?: CourseOverviewAssessment[];
  tests?: CourseOverviewAssessment[];
  presentation?: {
    files?: CourseOverviewFile[];
    assessments?: CourseOverviewAssessment[];
    [key: string]: unknown;
  };
  features?: string[];
  objectives?: string[];
  access?: {
    allowed: boolean;
    configured: boolean;
    reason: string;
  };
}

export interface CourseOverviewProps {
  course: CourseOverviewData;
  initialTab?: TabType;
  onTabChange?: (tab: TabType) => void;
  onContinue: (lessonId?: string) => void;
  isStaffViewer?: boolean;
  completedLessonIds?: string[] | null;
}

export const DEFAULT_OBJECTIVES = [
  'فهم الأسس والمفاهيم الجوهرية بطريقة مبسطة وعملية.',
  'التدرب على نماذج أسئلة وتطبيقات واقعية تشبه الاختبار الفعلي.',
  'اكتساب مهارات إدارة الوقت والحل السريع بدقة عالية.',
  'التحضير الشامل لرفع الدرجة وتحقيق التفوق بإذن الله.',
];

export const DEFAULT_FEATURES = [
  'شروحات فيديو تفاعلية بجودة عالية وتدريج منطقي.',
  'ملخصات ومذكرات قابلة للتحميل والمراجعة السريعة.',
  'اختبارات محاكية تقيس مستواك وتحدد نقاط القوة والضعف.',
];
