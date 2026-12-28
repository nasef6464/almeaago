import type { ReactNode } from 'react';
import { Award, ChevronRight, FileCheck, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { LearnerAssessmentPlacement } from '../../assessment/api/assessment-types';
import { LearningPlacementCard } from './LearningPlacementCard';

interface LearningSpaceExamsTabProps {
  effectivePathId: string;
  mockOnly?: boolean;
  showPathMockLink?: boolean;
  subjectName?: string;
  placementScope: string;
  loadedPlacementScope: string;
  bankBar: ReactNode;
  startError: string;
  placementsError: string;
  placementsLoading: boolean;
  placementsHasMore: boolean;
  onRetryPlacements: () => void;
  testPlacements: LearnerAssessmentPlacement[];
  startingPlacementId: string;
  onStartPlacement: (row: LearnerAssessmentPlacement) => void;
  assessmentHref: string;
}

export function LearningSpaceExamsTab({
  effectivePathId,
  mockOnly = false,
  showPathMockLink = true,
  subjectName,
  placementScope,
  loadedPlacementScope,
  bankBar,
  startError,
  placementsError,
  placementsLoading,
  placementsHasMore,
  onRetryPlacements,
  testPlacements,
  startingPlacementId,
  onStartPlacement,
  assessmentHref,
}: LearningSpaceExamsTabProps) {
  return (
    <div className="col-span-full space-y-6">
      <article className="flex flex-col gap-4 rounded-3xl border border-indigo-100 bg-gradient-to-r from-[#2e2b70] via-indigo-900 to-indigo-800 p-6 text-white shadow-md sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/30 px-3 py-1 text-xs font-black text-indigo-100">
            <FileCheck size={14} className="text-emerald-300" />
            {mockOnly ? 'الاختبارات المحاكية للمادة' : 'اختبارات المادة الدورية'}
          </div>
          <h2 className="text-2xl font-black">
            {mockOnly ? 'محاكيات ' + (subjectName || 'المادة') : subjectName ? `اختبارات تقييم ${subjectName}` : 'اختبارات المادة'}
          </h2>
          <p className="max-w-xl text-sm font-medium text-indigo-200 leading-6">
            {mockOnly ? 'نماذج محاكاة مخصصة لمحتوى المادة والصف الدراسي.' : 'اختبارات دورية وقصيرة لتقييم مدى استيعابك للمفاهيم والموضوعات الخاصة بهذه المادة أولاً بأول.'}
          </p>
        </div>
      </article>

      {effectivePathId && showPathMockLink && !mockOnly ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-amber-900">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Award size={20} />
            </div>
            <p className="text-xs font-bold leading-6">
              <span className="font-black text-amber-950">هل تبحث عن الاختبارات المحاكية الشاملة؟</span>{' '}
              الاختبارات المحاكية الكاملة (التي تشمل جميع أقسام المسار بالوقت الفعلي) متوفرة على مستوى المسار بالكامل.
            </p>
          </div>
          <Link
            to={`/category/${encodeURIComponent(effectivePathId)}?tab=mock-exams`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-white hover:bg-amber-600 transition shadow-xs"
          >
            <span>فتح محاكيات المسار</span>
            <ChevronRight size={14} className="rotate-180" />
          </Link>
        </div>
      ) : null}

      {bankBar}
      {startError && loadedPlacementScope === placementScope ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700">
          {startError}
        </div>
      ) : null}

      {placementsError && loadedPlacementScope === placementScope ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <p>{placementsError}</p>
          <button type="button" onClick={onRetryPlacements} className="mt-3 rounded-xl bg-rose-700 px-4 py-2 text-white">
            إعادة المحاولة
          </button>
        </div>
      ) : placementsLoading || loadedPlacementScope !== placementScope ? (
        <div className="rounded-3xl border border-gray-100 bg-white p-12 text-center shadow-xs">
          <Loader2 size={30} className="mx-auto animate-spin text-indigo-600 mb-3" />
          <p className="text-xs font-bold text-gray-500">جاري تحميل اختبارات المادة...</p>
        </div>
      ) : testPlacements.length > 0 ? (
        <div className="grid gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {testPlacements.map((row) => (
            <LearningPlacementCard
              key={row.placementId}
              row={row}
              mode="exam"
              startingPlacementId={startingPlacementId}
              onStart={onStartPlacement}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-gray-200 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <FileCheck size={28} />
          </div>
          <h3 className="text-lg font-black text-gray-900">{mockOnly ? 'لا توجد محاكيات منشورة لهذه المادة حاليًا' : 'لا توجد اختبارات منشورة لهذه المادة حالياً'}</h3>
          <p className="mx-auto mt-2 max-w-md text-xs font-bold leading-6 text-gray-500">
            {mockOnly ? 'ستظهر المحاكيات المنشورة الخاصة بمادة ' + (subjectName || 'هذه المادة') + ' هنا.' : 'سيتم نشر اختبارات التقييم الدوري الخاصة بمادة ' + (subjectName || 'هذه المادة') + ' قريباً.'}
          </p>
        </div>
      )}
      {placementsHasMore && !placementsLoading && !placementsError && loadedPlacementScope === placementScope ? (
        <Link to={assessmentHref} className="inline-flex rounded-xl border border-indigo-200 bg-white px-4 py-2 font-bold text-indigo-700">
          عرض المزيد
        </Link>
      ) : null}
    </div>
  );
}
