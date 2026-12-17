import type { CourseModule } from '../api/content-types.ts';
import type { CourseFileEntry } from '../components/CourseFilesTab.tsx';

export type CourseEditorTabId = 'curriculum' | 'settings' | 'pricing' | 'files' | 'assessments' | 'discussions';

export interface CourseLegacyAssessmentCard {
  id: string;
  title: string;
  phase: 'pre_course' | 'during_course' | 'final_course';
  durationMinutes: number;
  questionsCount: number;
  access: 'free_preview' | 'enrolled_paid';
  quizId?: string;
}

export interface ParsedCoursePresentation {
  originalPrice: number;
  fakeStudentsCount: number;
  fakeRating: number;
  trailerVideoUrl: string;
  category: string;
  files: CourseFileEntry[];
  assessments: CourseLegacyAssessmentCard[];
  raw: Record<string, unknown>;
}

export interface CourseEditorTabDef {
  id: CourseEditorTabId;
  label: string;
}

export const COURSE_EDITOR_TAB_DEFS: CourseEditorTabDef[] = [
  { id: 'curriculum', label: 'المنهج' },
  { id: 'settings', label: 'إعدادات الدورة' },
  { id: 'pricing', label: 'الأسعار والتجارة' },
  { id: 'files', label: 'ملفات الدورة' },
  { id: 'assessments', label: 'الاختبارات المرتبطة' },
  { id: 'discussions', label: 'مناقشات الدروس' },
];

export function sortModules(modules: CourseModule[]): CourseModule[] {
  return [...modules].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export function parseCoursePresentation(presentation: unknown): ParsedCoursePresentation {
  let pres: Record<string, unknown> = {};
  try {
    if (presentation) {
      pres =
        typeof presentation === 'string'
          ? (JSON.parse(presentation) as Record<string, unknown>)
          : (presentation as Record<string, unknown>);
    }
  } catch {
    pres = {};
  }

  return {
    originalPrice: Number(pres.originalPrice ?? 0),
    fakeStudentsCount: Number(pres.fakeStudentsCount ?? 0),
    fakeRating: Number(pres.fakeRating ?? 5.0),
    trailerVideoUrl: typeof pres.trailerVideoUrl === 'string' ? pres.trailerVideoUrl : '',
    category: typeof pres.category === 'string' && pres.category ? pres.category : 'القدرات العامة',
    files: Array.isArray(pres.files) ? (pres.files as CourseFileEntry[]) : [],
    assessments: Array.isArray(pres.assessments) ? (pres.assessments as CourseLegacyAssessmentCard[]) : [],
    raw: pres,
  };
}

export function validateCourseOfferInput(
  offerMode: '' | 'free' | 'paid',
  rawPrice: string,
  currency: string,
): { ok: true; accessMode: 'free' | 'paid'; priceMinor: number; currencyCode: string } | { ok: false; error: string } {
  const trimmedPrice = rawPrice.trim();
  const minor = offerMode === 'free' ? 0 : Math.round(Number(trimmedPrice) * 100);
  const currencyCode = currency === 'ر.س' ? 'SAR' : currency.trim().toUpperCase();

  if (
    !offerMode ||
    (offerMode === 'paid' && (!/^\d+(?:\.\d{1,2})?$/.test(trimmedPrice) || !Number.isSafeInteger(minor) || minor <= 0)) ||
    !/^[A-Z]{3}$/.test(currencyCode)
  ) {
    return { ok: false, error: 'حدد نوع العرض صراحة، وأدخل سعرًا صالحًا للدورة المدفوعة.' };
  }

  return { ok: true, accessMode: offerMode, priceMinor: minor, currencyCode };
}
