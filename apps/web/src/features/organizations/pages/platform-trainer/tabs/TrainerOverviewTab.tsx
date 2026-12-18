import { BarChart3, BookOpen, RefreshCcw, Star, Target, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTrainerDashboard } from '../TrainerDashboardContext';

export function TrainerOverviewTab() {
  const { trainerScope, overview, overviewLoading, loadOverview } = useTrainerDashboard();

  return (
    <div className="mt-6 space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">إجمالي المتدربين</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Users size={16} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">
            {overviewLoading ? '...' : `${overview?.activeStudents ?? 0} طالب`}
          </div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">
            التسجيلات النشطة: {overview?.enrollments ?? 0}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">الدورات النشطة</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <BookOpen size={16} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">
            {overview?.courses?.total ?? 0} دورات
          </div>
          <div className="mt-1 text-[11px] font-bold text-indigo-600">
            {overview?.courses?.published ?? 0} معتمدة · {overview?.courses?.pendingReview ?? 0} بانتظار المراجعة
          </div>
        </div>

        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">متوسط نتائج الاختبارات</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Target size={16} />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">
            {overview && overview.attemptCount > 0 && overview.avgScore !== null ? `${overview.avgScore.toFixed(1)}%` : 'غير متاح'}
          </div>
          <div className="mt-1 text-[11px] font-bold text-emerald-600">
            {overview?.attemptCount ?? 0} محاولة مسجلة
          </div>
        </div>

        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">معدل إكمال الدروس</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Star size={16} className="fill-amber-500 text-amber-500" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">
            {overview?.completionRate != null ? `${Math.round(overview.completionRate)}%` : 'غير متاح'}
          </div>
          <div className="mt-1 text-[11px] font-bold text-slate-500">
            {overview?.completedLessons ?? 0} درس مكتمل
          </div>
        </div>
      </div>

      {trainerScope ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900">صلاحياتي ونطاق عملي المصرح به</h3>
              <p className="text-xs text-slate-500">
                المسارات المسندة: {trainerScope.pathIds.length} · المواد المسندة: {trainerScope.subjectIds.length}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-black">
              {(trainerScope.permissions.manageCourses ||
                trainerScope.permissions.manageLessons ||
                trainerScope.permissions.manageFoundation ||
                trainerScope.permissions.manageLibrary) ? (
                <Link to="/admin-dashboard/content" className="rounded-xl bg-indigo-50 px-3 py-2 text-indigo-700 hover:bg-indigo-100">
                  إدارة المحتوى والدورات
                </Link>
              ) : null}
              <Link to="/admin/quiz-gen" className="rounded-xl bg-violet-50 px-3 py-2 text-violet-700 hover:bg-violet-100">
                مولد الأسئلة الذكي (AI)
              </Link>
              {trainerScope.permissions.manageQuestions ? (
                <Link to="/admin-dashboard/questions" className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-700 hover:bg-emerald-100">
                  بنك الأسئلة
                </Link>
              ) : null}
              {trainerScope.permissions.manageAssessments ? (
                <Link to="/admin-dashboard/assessments" className="rounded-xl bg-amber-50 px-3 py-2 text-amber-800 hover:bg-amber-100">
                  الاختبارات
                </Link>
              ) : null}
              {trainerScope.permissions.manageSkills ? (
                <Link to="/admin-dashboard/skills" className="rounded-xl bg-sky-50 px-3 py-2 text-sky-700 hover:bg-sky-100">
                  المهارات
                </Link>
              ) : null}
              {trainerScope.permissions.manageTaxonomy ? (
                <Link to="/admin-dashboard/taxonomy" className="rounded-xl bg-purple-50 px-3 py-2 text-purple-700 hover:bg-purple-100">
                  المسارات والمواد
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-3xl border border-indigo-100 bg-gradient-to-l from-indigo-50/70 via-white to-white p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-indigo-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-600 text-white font-bold">
              <BarChart3 size={20} />
            </span>
            <div>
              <h2 className="text-base font-black text-slate-900">أداء موثّق من محرك التعلّم المركزي (Learning Insights)</h2>
              <p className="text-xs text-slate-500">إحصائيات الإكمال الفعلي ومحاولات الاختبارات ومستحقات التدريب.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-full bg-white border border-indigo-200 px-3 py-1 text-xs font-black text-indigo-800 hover:bg-indigo-50"
          >
            <RefreshCcw size={13} /> تحديث البيانات
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
          <div className="rounded-2xl bg-white p-4 border border-slate-100">
            <div className="text-xs font-bold text-slate-500">إكمال قابل للقياس</div>
            <div className="mt-1.5 text-xl font-black text-slate-900">
              {overview?.completionRate != null ? `${Math.round(overview.completionRate)}%` : 'غير متاح'}
            </div>
            <div className="mt-1 text-[11px] text-slate-400">بناءً على تقدم المتدربين في دوراتك</div>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-100">
            <div className="text-xs font-bold text-slate-500">محاولات الاختبارات</div>
            <div className="mt-1.5 text-xl font-black text-slate-900">{overview?.attemptCount ?? 0} محاولة</div>
            <div className="mt-1 text-[11px] text-emerald-600">
              {overview && overview.attemptCount > 0 && overview.avgScore !== null ? `المتوسط: ${overview.avgScore.toFixed(1)}%` : 'لا توجد محاولات مسجلة بعد'}
            </div>
          </div>
          <div className="rounded-2xl bg-white p-4 border border-slate-100">
            <div className="text-xs font-bold text-slate-500">مستحقات التدريب</div>
            <div className="mt-1.5 text-xl font-black text-slate-900">
              {overview?.revenue?.available && overview.revenue.amountMinor != null
                ? `${(overview.revenue.amountMinor / 100).toFixed(2)} ${overview.revenue.currency || 'SAR'}`
                : 'غير متاح'}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {overview?.revenue?.reason || 'بيانات مستحقات المدربين غير مفعلة في هذا الحساب.'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
