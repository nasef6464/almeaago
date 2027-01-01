import { ParentPager } from '../components/dashboard/ParentPager';
import React from 'react';
import {
  AlertTriangle,
  CalendarDays,
  FileText,
  Loader2,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { RecentlyUnlinkedChildren } from '../components/RecentlyUnlinkedChildren';
import { ParentApprovalsTab } from '../components/dashboard/ParentApprovalsTab';
import { ParentLinkChildTab } from '../components/dashboard/ParentLinkChildTab';
import { ParentOverviewTab } from '../components/dashboard/ParentOverviewTab';
import { ParentClassroomTab } from '../components/dashboard/ParentClassroomTab';
import { ParentResultsTab } from '../components/dashboard/ParentResultsTab';
import { ParentSkillsTab } from '../components/dashboard/ParentSkillsTab';
import { ParentWeeklyReportTab } from '../components/dashboard/ParentWeeklyReportTab';
import { useParentDashboard } from '../hooks/useParentDashboard';
import { hasPersona } from '../../auth/utils/role-guard';
import {
  describeParentWeeklyAverage,
  type ParentTab,
} from './parent-dashboard/parentDashboardHelpers';

export function ParentDashboardPage() {
  const vm = useParentDashboard();

  if (vm.authLoading) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin" />
        جاري تحميل لوحة ولي الأمر...
      </main>
    );
  }
  if (!vm.user || !hasPersona(vm.user, 'parent')) {
    return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه الصفحة مخصصة لولي الأمر.</main>;
  }
  if (vm.busy) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin" />
        جاري تحميل لوحة ولي الأمر...
      </main>
    );
  }

  // The pending count is only known after the approvals fetch succeeds.
  // While it is loading or after it fails, show that state in the tab title
  // instead of a misleading (0); a genuine zero still shows once loaded.
  const approvalsTab = vm.approvalsStatus === 'loading'
    ? { label: 'الموافقات (جاري التحميل)', Icon: Loader2, iconClassName: 'animate-spin' }
    : vm.approvalsStatus === 'error'
      ? { label: 'الموافقات (تعذر التحميل)', Icon: AlertTriangle, iconClassName: 'text-rose-600' }
      : {
          label: `الموافقات (${vm.approvals.filter((a) => a.status === 'pending').length})`,
          Icon: ShieldCheck,
          iconClassName: '',
        };

  const tabs: Array<{ id: ParentTab; label: string; Icon: typeof Users; iconClassName?: string }> = [
    { id: 'overview', label: 'متابعة الأبناء', Icon: Users },
    { id: 'results', label: 'نتائج الأبناء', Icon: FileText },
    { id: 'classroom', label: 'حصص الفصل الذكي', Icon: Sparkles },
    { id: 'skills', label: 'المهارات الضعيفة', Icon: Target },
    { id: 'report', label: 'تقرير الأسبوع', Icon: CalendarDays },
    { id: 'link', label: 'ربط ابن جديد', Icon: UserPlus },
    { id: 'approvals', ...approvalsTab },
  ];

  return (
    <main dir="rtl" data-testid="parent-workspace" className="min-h-[calc(100vh-5rem)] bg-slate-50/60 px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header Hero Banner */}
        <header className="rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-slate-900 p-6 text-white shadow-xl">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-0.5 text-xs font-black text-emerald-100">
                <Sparkles size={12} className="text-amber-300" />
                <span>لوحة ولي الأمر المعتمدة</span>
              </div>
              <h1 className="text-2xl font-black md:text-3xl">متابعة الأبناء ببساطة</h1>
              <p className="mt-2 max-w-2xl text-xs sm:text-sm leading-6 text-emerald-50 font-medium">
                درجة، مهارة تحتاج متابعة، وخطوة واحدة واضحة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-label="التقرير"
                onClick={() => vm.setTab('report')}
                className="rounded-2xl bg-white px-4 py-2.5 text-xs font-black text-emerald-800 hover:bg-emerald-50 shadow-sm transition-all"
              >
                التقرير
              </button>
              <button
                type="button"
                aria-label="تحديث لوحة ولي الأمر"
                onClick={vm.reloadDashboard}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-white/10 border border-white/20 px-4 py-2.5 text-xs font-black hover:bg-white/20 transition-all"
              >
                <RefreshCcw size={14} /> تحديث
              </button>
            </div>
          </div>
        </header>

        <div className={vm.feedback ? 'rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-black text-emerald-800 animate-fade-in flex items-center justify-between' : 'sr-only'}>
          <span role="status" aria-label="حالة الطلب">{vm.feedback}</span>
          {vm.feedback && (
            <button type="button" aria-label="إغلاق الرسالة" onClick={() => vm.setFeedback('')} className="text-emerald-600 hover:text-emerald-800">
              <X size={16} />
            </button>
          )}
        </div>

        {vm.error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 p-4 font-bold text-rose-700">
            <span>{vm.error}</span>
            <button type="button" onClick={vm.reloadDashboard} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs hover:bg-rose-100">
              إعادة المحاولة
            </button>
          </div>
        )}

        <nav aria-label="أقسام لوحة ولي الأمر" className="grid grid-cols-2 gap-2 rounded-3xl border border-slate-100 bg-white p-2 shadow-xs sm:grid-cols-6">
          {tabs.map(({ id, label, Icon, iconClassName }) => (
            <button
              key={id}
              type="button"
              aria-pressed={vm.tab === id}
              onClick={() => vm.setTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2.5 text-xs font-black transition-all ${
                vm.tab === id ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20' : 'text-slate-600 hover:bg-slate-50 hover:text-emerald-700'
              }`}
            >
              <Icon size={15} className={iconClassName} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {vm.tab !== 'approvals' && (vm.childPage > 1 || vm.data?.hasMore) && (
          <div className="rounded-2xl bg-white">
            <ParentPager label="صفحات الأبناء" page={vm.childPage} hasMore={!!vm.data?.hasMore}
              busy={!!vm.unlinkBusyId || vm.requestReportLoading} onChange={vm.changeChildPage} />
            <p className="pb-3 text-center text-sm">مؤشرات الأداء تخص أبناء الصفحة الحالية فقط.</p>
          </div>
        )}

        {!vm.data ? (
          <section className="rounded-3xl border bg-white p-10 text-center shadow-sm">
            <h2 className="text-xl font-black text-rose-700">تعذر تحميل بيانات الأبناء</h2>
            <p className="mt-2 text-sm text-gray-500">يمكن إعادة المحاولة دون عرض بيانات قديمة.</p>
          </section>
        ) : vm.data.children.length === 0 && vm.tab !== 'link' && vm.tab !== 'approvals' ? (
          vm.data.summary.totalChildren > 0 ? (
            <p role="status" className="rounded-3xl border bg-white p-10 text-center font-bold shadow-sm">
              لا يوجد أبناء في هذه الصفحة. {vm.childPage > 1 ? 'ارجع للصفحة السابقة.' : 'حدّث اللوحة أو ارجع لاحقًا.'}
            </p>
          ) : (
            <section className="rounded-3xl border bg-white p-10 text-center shadow-sm">
              <Users className="mx-auto text-gray-300" size={44} />
              <h2 className="mt-3 text-xl font-black text-gray-900">لا يوجد أبناء مرتبطون بالحساب</h2>
              <p className="mt-2 text-sm leading-7 text-gray-500">
                لا تعرض هذه الصفحة أي طالب خارج العلاقات المعتمدة. يتم توثيق وربط الأبناء مركزياً عبر إدارة المدرسة ونظام نور لضمان سرية وحماية السجلات الأكاديمية.
              </p>
              <button
                type="button"
                onClick={() => vm.setTab('link')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white hover:bg-emerald-700"
              >
                <UserPlus size={15} />
                عرض خطوات ربط ابن جديد
              </button>
              <RecentlyUnlinkedChildren items={vm.recentlyUnlinked} busyId={vm.unlinkBusyId} onUndo={vm.handleUndoUnlink} variant="empty" />
            </section>
          )
        ) : (
          <>
            {/* KPI Stat Cards */}
            {vm.data.children.length > 0 && (() => {
              const weekly = describeParentWeeklyAverage(
                vm.data.summary.weeklyAssessmentCount,
                vm.data.summary.weeklyAverageScore,
              );
              return (
                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                    <div className="text-xs font-bold text-slate-500">الأبناء المرتبطون</div>
                    <div className="mt-2 text-2xl font-black text-slate-900">{vm.data.summary.totalChildren} طالب</div>
                    <div className="mt-1 text-[11px] font-bold text-emerald-700">علاقة نشطة وموثقة ✓</div>
                  </div>
                  <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                    <div className="text-xs font-bold text-slate-500">اختبارات 7 أيام</div>
                    <div className="mt-2 text-2xl font-black text-indigo-700">{vm.data.summary.weeklyAssessmentCount} اختبار</div>
                    <div className="mt-1 text-[11px] font-bold text-slate-600">محاولات مكتملة</div>
                  </div>
                  <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                    <div className="text-xs font-bold text-slate-500">{vm.childPage > 1 || vm.data.hasMore ? 'متوسط الأسبوع لهذه الصفحة' : 'متوسط الأسبوع العام'}</div>
                    <div className={`mt-2 text-2xl font-black ${weekly.valueClass}`}>{weekly.display}</div>
                    <div className={`mt-1 text-[11px] font-bold ${weekly.labelClass}`}>{weekly.label}</div>
                  </div>
                  <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                    <div className="text-xs font-bold text-slate-500">مهارات تحتاج متابعة</div>
                    <div className="mt-2 text-2xl font-black text-amber-700">{vm.data.summary.weakSkills} مهارة</div>
                    <div className="mt-1 text-[11px] font-bold text-amber-600">تحت الملاحظة</div>
                  </div>
                </section>
              );
            })()}

            {vm.tab === 'overview' && (
              <ParentOverviewTab
                data={vm.data}
                preferences={vm.preferences}
                prefLoading={vm.prefLoading}
                prefSaving={vm.prefSaving}
                prefError={vm.prefError}
                requestReportLoading={vm.requestReportLoading}
                coachRecommendation={vm.coachRecommendation}
                copiedCoach={vm.copiedCoach}
                priority={vm.priority}
                onToggleWhatsappDigest={() => void vm.handleToggleWhatsappDigest()}
                onRequestWeeklyReport={vm.handleRequestWeeklyReport}
                onCopyCoachRecommendation={vm.copyCoachRecommendation}
                onSelectChildForResults={(studentId) => {
                  vm.setSelectedId(studentId);
                  vm.setTab('results');
                }}
                onSelectChildForSkills={(studentId) => {
                  vm.setSelectedId(studentId);
                  vm.setTab('skills');
                }}
              />
            )}

            {vm.tab === 'results' && (
              <ParentResultsTab
                parentId={vm.user.id}
                children={vm.data.children}
                selectedId={vm.selectedId}
                onSelect={vm.setSelectedId}
              />
            )}

            {vm.tab === 'classroom' && (
              <ParentClassroomTab
                children={vm.data.children}
                selectedId={vm.selectedId}
                onSelect={vm.setSelectedId}
              />
            )}

            {vm.tab === 'skills' && (
              <ParentSkillsTab
                children={vm.data.children}
                selectedId={vm.selectedId}
                selected={vm.selected}
                onSelect={vm.setSelectedId}
              />
            )}

            {vm.tab === 'report' && (
              <ParentWeeklyReportTab
                weekly={vm.weekly}
                detailBusy={vm.detailBusy}
                copied={vm.copied}
                onCopySummary={() => void vm.copyWeeklySummary()}
              />
            )}

            {vm.tab === 'link' && (
              <ParentLinkChildTab
                children={vm.data.children}
                totalChildren={vm.data.summary.totalChildren}
                linkError={vm.linkError}
                unlinkBusyId={vm.unlinkBusyId}
                unlinkTarget={vm.unlinkTarget}
                unlinkConfirmName={vm.unlinkConfirmName}
                recentlyUnlinked={vm.recentlyUnlinked}
                onStartUnlink={(target) => {
                  vm.setUnlinkTarget(target);
                  vm.setUnlinkConfirmName('');
                  vm.setLinkError('');
                }}
                onConfirmNameChange={vm.setUnlinkConfirmName}
                onConfirmUnlink={() => void vm.handleUnlinkStudent()}
                onCancelUnlink={() => {
                  vm.setUnlinkTarget(null);
                  vm.setUnlinkConfirmName('');
                }}
                onUndoUnlink={vm.handleUndoUnlink}
              />
            )}

            {vm.tab === 'approvals' && (
              <ParentApprovalsTab
                approvals={vm.approvals}
                approvalsLoading={vm.approvalsLoading}
                approvalsError={vm.approvalsError}
                approvalBusyId={vm.approvalBusyId}
                onDecision={(item, decision) => void vm.handleApprovalDecision(item, decision)}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
