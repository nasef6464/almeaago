import { Activity, BarChart3, ClipboardList, Target, Users, Video } from 'lucide-react';
import type { ReportingOverview } from '../../../reporting/api/reporting-types';
import type { SupervisorTab } from '../../hooks/useSupervisorDashboard';

interface SupervisorOverviewTabProps {
  overviewReport: ReportingOverview | null;
  overviewBusy?: boolean;
  overviewError?: string;
  onRetryOverview?: () => void;
  visibleRosterCount: number;
  classesCount: number;
  contextsCount: number;
  onSelectTab: (tab: SupervisorTab) => void;
}

const quickSections: Array<{
  id: SupervisorTab;
  title: string;
  desc: string;
  icon: typeof Users;
  color: string;
}> = [
  { id: 'students', title: 'تعلم الطلاب وجاهزيتهم', desc: 'متابعة سجل الطلاب والمهارات والتحصيل', icon: Users, color: 'text-indigo-600 bg-indigo-50 border-indigo-100' },
  { id: 'tests', title: 'الاختبارات والتحليل', desc: 'إدارة وتوجيه الاختبارات المدرسية والتشخيصية', icon: ClipboardList, color: 'text-blue-600 bg-blue-50 border-blue-100' },
  { id: 'skills', title: 'خريطة المهارات', desc: 'تحليل الفجوات ونسب التمكن ونقاط الدعم', icon: Target, color: 'text-amber-600 bg-amber-50 border-amber-100' },
  { id: 'reports', title: 'تقارير الأداء', desc: 'تقارير معتمدة ومقارنة الفصول وتصدير CSV', icon: BarChart3, color: 'text-emerald-600 bg-emerald-50 border-emerald-100' },
  { id: 'live-sessions', title: 'الحصص المباشرة', desc: 'جدول الحصص التفاعلية ومشاركات الطلاب', icon: Video, color: 'text-purple-600 bg-purple-50 border-purple-100' },
  { id: 'live-monitoring', title: 'المراقبة الحية', desc: 'متابعة حية للاختبارات النشطة اللحظية', icon: Activity, color: 'text-rose-600 bg-rose-50 border-rose-100' },
];

export function SupervisorOverviewTab({
  overviewReport,
  overviewBusy,
  overviewError,
  onRetryOverview,
  visibleRosterCount,
  classesCount,
  contextsCount,
  onSelectTab,
}: SupervisorOverviewTabProps) {
  return (
    <div className="space-y-6">
      {overviewError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700"
        >
          <span>{overviewError}</span>
          {onRetryOverview ? (
            <button
              type="button"
              onClick={onRetryOverview}
              className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
            >
              إعادة المحاولة
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
          <div className="flex items-center justify-between text-indigo-600">
            <Users size={20} />
            <span className="text-[11px] font-bold">الطلاب</span>
          </div>
          <div className="mt-2 text-2xl font-black text-indigo-950">
            {overviewError ? '—' : overviewBusy && !overviewReport ? '...' : (overviewReport?.scope.studentCount ?? visibleRosterCount)}
          </div>
          <div className="mt-0.5 text-xs text-indigo-700">إجمالي طلاب المدرسة</div>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
          <div className="flex items-center justify-between text-emerald-600">
            <BarChart3 size={20} />
            <span className="text-[11px] font-bold">المتوسط</span>
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-950">
            {overviewReport?.assessment.averageScore ? `${Math.round(overviewReport.assessment.averageScore)}%` : '—'}
          </div>
          <div className="mt-0.5 text-xs text-emerald-700">متوسط درجات الطلاب</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
          <div className="flex items-center justify-between text-blue-600">
            <ClipboardList size={20} />
            <span className="text-[11px] font-bold">الاختبارات</span>
          </div>
          <div className="mt-2 text-2xl font-black text-blue-950">
            {overviewError ? '—' : (overviewReport?.assessment.attemptCount ?? 0)}
          </div>
          <div className="mt-0.5 text-xs text-blue-700">محاولات الاختبارات</div>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between text-amber-600">
            <Target size={20} />
            <span className="text-[11px] font-bold">الفصول</span>
          </div>
          <div className="mt-2 text-2xl font-black text-amber-950">
            {classesCount || contextsCount}
          </div>
          <div className="mt-0.5 text-xs text-amber-700">فصول تحت الإشراف</div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-bold text-gray-900">الوصول السريع للأقسام</h3>
        <p className="mt-1 text-xs text-gray-500">انتقل مباشرة إلى مهام الإشراف والمتابعة الميدانية</p>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickSections.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-right transition-all hover:border-indigo-300 hover:bg-slate-50"
              >
                <div className={`rounded-xl border p-2.5 ${item.color}`}>
                  <Icon size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-gray-900">{item.title}</div>
                  <div className="mt-0.5 text-xs text-gray-500">{item.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
