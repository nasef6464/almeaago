import type { CourseOffer, CourseModule, CourseLessonPlacement } from './api/content-types';

/** Readiness text shared by the course builder and the admin list. */
export function courseOfferReadinessIssue(
  offer: Pick<CourseOffer, 'status' | 'isVisible' | 'accessMode' | 'priceMinor'> | null | undefined,
): string | null {
  if (!offer) return 'لا يوجد منتج تجاري مرتبط';
  if (offer.status !== 'active' || !offer.isVisible) return 'عرض التجارة غير نشط أو غير ظاهر';
  if (offer.accessMode === 'paid' && offer.priceMinor > 0) return null;
  if (offer.accessMode === 'free' && offer.priceMinor === 0) return null;
  return 'عرض التجارة غير مكتمل';
}


/** Count only active module placements; a preview remains public independently
 * of the course offer. The warning is advisory, never an automatic data edit. */
export function summarizeCourseAccess(
  modules: ReadonlyArray<Pick<CourseModule, 'status'> & { lessons?: ReadonlyArray<Pick<CourseLessonPlacement, 'isPreview'>> }>,
  offer: Pick<CourseOffer, 'status' | 'isVisible' | 'accessMode' | 'priceMinor'> | null | undefined,
) {
  const active = modules.filter((module) => module.status === 'active');
  const lessons = active.flatMap((module) => module.lessons || []);
  const previews = lessons.filter((lesson) => lesson.isPreview === true).length;
  const configuredFree = offer?.accessMode === 'free' && courseOfferReadinessIssue(offer) === null;
  return {
    activeModules: active.length,
    total: lessons.length,
    previews,
    nonPreviews: lessons.length - previews,
    allPreviewWarning: lessons.length > 0 && previews === lessons.length && !configuredFree,
  };
}
