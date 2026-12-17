import type { CourseOffer } from './api/content-types';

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
