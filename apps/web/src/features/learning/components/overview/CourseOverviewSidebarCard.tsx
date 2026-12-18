import React from 'react';
import { Award, BarChart, BookOpen, Clock, Heart, PlayCircle, Share2 } from 'lucide-react';
import type { CourseCertificate } from '../../api/learning-client';
import type { CourseOverviewData } from './courseOverviewTypes';

interface CourseOverviewSidebarCardProps {
  course: CourseOverviewData;
  isFree: boolean;
  isPaid: boolean;
  hasAccess: boolean;
  hasDiscount: boolean;
  coursePrice: number;
  courseOriginalPrice: number;
  displayCurrency: string;
  accessLabel: string;
  priceLabel: string;
  progressPercent: number | null;
  firstPreviewId?: string;
  isFavorite: boolean;
  durationLabel: string;
  videoLessonsCount: number;
  totalLessonsCount: number;
  hasUser: boolean;
  certificate: CourseCertificate | null;
  certBusy: boolean;
  certError: string;
  onOpenTrailer: () => void;
  onContinue: (lessonId?: string) => void;
  onNavigateCheckout: () => void;
  onToggleFavorite: () => void;
  onShareCourse: () => void;
  onIssueCertificate: () => void;
}

export function CourseOverviewSidebarCard({
  course,
  isFree,
  isPaid,
  hasAccess,
  hasDiscount,
  coursePrice,
  courseOriginalPrice,
  displayCurrency,
  accessLabel,
  priceLabel,
  progressPercent,
  firstPreviewId,
  isFavorite,
  durationLabel,
  videoLessonsCount,
  totalLessonsCount,
  hasUser,
  certificate,
  certBusy,
  certError,
  onOpenTrailer,
  onContinue,
  onNavigateCheckout,
  onToggleFavorite,
  onShareCourse,
  onIssueCertificate,
}: CourseOverviewSidebarCardProps) {
  return (
    <div className="min-w-0 lg:sticky lg:top-24 z-30">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm overflow-hidden text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
        {/* Thumbnail / Video Preview */}
        <div className="relative aspect-video bg-slate-900">
          <img
            src={course.thumbnailUrl || 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=800&auto=format&fit=crop&q=60'}
            alt={course.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                if (course.trailerVideoUrl) {
                  onOpenTrailer();
                } else {
                  onContinue();
                }
              }}
              className="w-14 h-14 rounded-full bg-white/90 text-indigo-600 hover:bg-white hover:scale-105 transition-all shadow-xl flex items-center justify-center cursor-pointer"
              aria-label="بدء المعاينة أو مشاهدة البرومو"
            >
              <PlayCircle size={32} />
            </button>
          </div>
        </div>

        {/* Price & Actions */}
        <div className="p-5 sm:p-6">
          <div className={`mb-5 rounded-xl border px-4 py-3 text-right ${isFree ? 'border-emerald-100 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900' : isPaid ? 'border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900' : 'border-slate-200 bg-slate-50 dark:bg-slate-800 dark:border-slate-700'}`}>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300">{accessLabel}</div>
            <div className="mt-1 flex flex-wrap items-baseline justify-end gap-2">
              {isPaid && hasDiscount ? (
                <span className="text-sm font-bold text-gray-400 line-through">
                  {courseOriginalPrice} {displayCurrency}
                </span>
              ) : null}
              <span data-testid="course-price-label" className={`text-xl font-bold ${isFree ? 'text-emerald-700 dark:text-emerald-300' : isPaid ? 'text-amber-800 dark:text-amber-200' : 'text-slate-700 dark:text-slate-200'}`}>
                {priceLabel}
              </span>
            </div>
            {isPaid && hasAccess && <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">لديك صلاحية مشاهدة هذه الدورة</p>}
            {isPaid && !hasAccess && coursePrice > 0 && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">يُؤكّد السعر النهائي عند الشراء.</p>}
          </div>

          {/* Progress bar if accessed */}
          <div className="mb-6">
            <div className="flex justify-between text-xs font-bold text-gray-500 mb-2">
              <span>نسبة الإنجاز</span>
              <span data-testid="course-overview-progress" className="font-black text-indigo-600">{progressPercent === null ? 'غير متاح' : `${progressPercent}%`}</span>
            </div>
            <div className="h-2.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-700"
                style={{ width: `${progressPercent ?? 0}%` }}
              />
            </div>
          </div>

          {/* Main Action Button */}
          {hasAccess ? (
            <button
              type="button"
              onClick={() => onContinue()}
              className="w-full bg-indigo-700 text-white py-3.5 rounded-xl font-bold text-base hover:bg-indigo-800 transition-colors shadow-sm mb-4 flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlayCircle size={22} />
              {progressPercent === null || progressPercent > 0 ? 'متابعة التعلم' : 'ابدأ التعلم الآن'}
            </button>
          ) : isFree ? (
            <button
              type="button"
              onClick={() => onContinue()}
              className="w-full bg-emerald-700 text-white py-3.5 rounded-xl font-bold text-base hover:bg-emerald-800 transition-colors shadow-sm mb-4 flex items-center justify-center gap-2 cursor-pointer"
            >
              ابدأ مجاناً الآن
            </button>
          ) : isPaid ? (
            <button
              type="button"
              onClick={onNavigateCheckout}
              className="w-full bg-indigo-700 text-white py-3.5 rounded-xl font-bold text-base hover:bg-indigo-800 transition-colors shadow-sm mb-4 flex items-center justify-center gap-2 cursor-pointer"
            >
              شراء الدورة الآن
            </button>
          ) : <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">لم تُحدد صلاحية الاشتراك بعد.</p>}
          {!hasAccess && firstPreviewId && (
            <button type="button" onClick={() => onContinue(firstPreviewId)} className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 px-4 py-3 font-bold text-indigo-700 dark:text-indigo-300">
              <PlayCircle size={20} /> مشاهدة المعاينة المجانية
            </button>
          )}

          {/* Secondary Favorite & Share Buttons */}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 border rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                isFavorite
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Heart size={16} fill={isFavorite ? 'currentColor' : 'none'} />
              {isFavorite ? 'في المفضلة' : 'المفضلة'}
            </button>
            <button
              type="button"
              onClick={onShareCourse}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 border border-gray-200 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <Share2 size={16} />
              مشاركة
            </button>
          </div>
        </div>

        {/* Course Details List */}
        <div className="p-5 sm:p-6 border-t border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
          <h4 className="font-bold text-slate-800 dark:text-slate-100 mb-4 text-base">تفاصيل الدورة</h4>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-gray-500">
                <Clock size={15} />
                <span>المدة الإجمالية</span>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-200">{durationLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-gray-500">
                <PlayCircle size={15} />
                <span>دروس الفيديو</span>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-200">{videoLessonsCount} درس</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-gray-500">
                <BarChart size={15} />
                <span>الاختبارات المحاكية</span>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-200">اختبارات الدورة</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 text-gray-500">
                <BookOpen size={15} />
                <span>عدد الوحدات</span>
              </div>
              <span className="font-bold text-slate-700 dark:text-slate-200">{course.modules.length} وحدة</span>
            </div>
            {course.certificateEnabled ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <div className="flex items-center gap-2 text-gray-500">
                    <Award size={15} />
                    <span>شهادة الإتمام</span>
                  </div>
                  <span className="font-bold text-emerald-600">معتمدة وموثقة</span>
                </div>
                {hasUser && progressPercent === 100 && totalLessonsCount > 0 && (
                  certificate ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                      <div className="font-black">تم إصدار شهادتك بنجاح</div>
                      <div className="mt-1 font-mono text-[11px] font-bold">رمز التحقق: {certificate.verificationCode}</div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={certBusy}
                      onClick={onIssueCertificate}
                      className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {certBusy ? 'جاري الإصدار...' : 'إصدار شهادة إتمام الدورة'}
                    </button>
                  )
                )}
                {certError && <p className="text-[11px] font-bold text-rose-600">{certError}</p>}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
