import { useState } from 'react';
import { ChevronDown, ChevronLeft, ClipboardList, Loader2, LogOut, Target, Video } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { SupervisorClassroomSection } from '../components/SupervisorClassroomSection';
import { StudentIntelligenceProfile } from '../components/StudentIntelligenceProfile';
import { SupervisorTestsManager } from '../components/SupervisorTestsManager';
import { SupervisorLiveMonitoringTab } from '../components/supervisor/SupervisorLiveMonitoringTab';
import { SchoolNominationPanel } from '../components/SchoolNominationPanel';
import { SupervisorOverviewTab } from '../components/supervisor/SupervisorOverviewTab';
import { SupervisorStudentsTab } from '../components/supervisor/SupervisorStudentsTab';
import {
  SUPERVISOR_ENABLED_TABS,
  SUPERVISOR_GROUPS,
  SUPERVISOR_TABS,
  useSupervisorDashboard,
} from '../hooks/useSupervisorDashboard';

export function SupervisorDashboardPage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const vm = useSupervisorDashboard();

  async function handleLogout() {
    if (logoutBusy) return;
    setLogoutBusy(true);
    setLogoutError('');
    try {
      await signOut();
      navigate('/?auth=login', { replace: true });
    } catch {
      setLogoutError('تعذر تسجيل الخروج؛ لم يتم إنهاء جلستك. حاول مرة أخرى.');
    } finally {
      setLogoutBusy(false);
    }
  }

  if (vm.authLoading) {
    return <main dir="rtl" className="p-10 text-center font-black">جاري التحقق من الحساب...</main>;
  }
  if (!vm.authorized) {
    return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه الصفحة مخصصة للمشرف.</main>;
  }

  return (
    <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-5 sm:px-6 sm:py-7">
      {vm.confirmDialog}
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-2xl border bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-gray-900">لوحة الإشراف</h1>
              <p className="mt-1 text-xs text-gray-500">متابعة الفصول والمهارات والتقارير</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={logoutBusy}
              className="flex min-h-11 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-black text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {logoutBusy ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />}
              {logoutBusy ? 'جارٍ تسجيل الخروج…' : 'تسجيل الخروج'}
            </button>
          </div>
          {logoutError ? (
            <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">
              {logoutError}
            </p>
          ) : null}
        </header>

        <nav aria-label="أقسام لوحة المشرف" dir="rtl" className="space-y-3 rounded-2xl border bg-white p-3">
          {SUPERVISOR_GROUPS.map((group) => (
            <details
              key={group.label}
              open={vm.expandedGroup === group.label}
              className="rounded-2xl border border-slate-100 bg-slate-50/70 p-2"
            >
              <summary
                onClick={(event) => {
                  event.preventDefault();
                  vm.setUserExpandedGroup(vm.expandedGroup === group.label ? '' : group.label);
                }}
                className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm font-black text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 [&::-webkit-details-marker]:hidden"
              >
                {group.label}
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className={`shrink-0 transition-transform ${vm.expandedGroup === group.label ? 'rotate-180' : ''}`}
                />
              </summary>
              <div className="space-y-2 pt-2">
                {SUPERVISOR_TABS.filter((item) => group.ids.includes(item.id)).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => vm.selectTab(item.id)}
                      disabled={!SUPERVISOR_ENABLED_TABS.has(item.id)||!vm.tabAllowed(item.id)}
                      aria-current={vm.tab === item.id ? 'page' : undefined}
                      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-right transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        vm.tab === item.id
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-200'
                      }`}
                    >
                      <span className="shrink-0 text-indigo-600">
                        <Icon size={20} />
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-bold">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </details>
          ))}
        </nav>

        <nav aria-label="مسار الصفحة" dir="rtl" className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-500 print:hidden">
          <button type="button" onClick={() => vm.selectTab('overview')} className="min-h-11 rounded-lg px-1 font-bold text-indigo-700 hover:underline">
            لوحة الإشراف
          </button>
          {SUPERVISOR_GROUPS.find((group) => group.ids.includes(vm.tab) && group.ids.length > 1) ? (
            <>
              <ChevronLeft aria-hidden="true" size={12} />
              <span>{SUPERVISOR_GROUPS.find((group) => group.ids.includes(vm.tab))?.label}</span>
            </>
          ) : null}
          <ChevronLeft aria-hidden="true" size={12} />
          <span aria-current="page" className="font-bold text-slate-800">
            {SUPERVISOR_TABS.find((item) => item.id === vm.tab)?.label}
          </span>
        </nav>

        {vm.scopeError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
            {vm.scopeError}
            <button type="button" onClick={vm.retryScope} className="ms-3 rounded-lg border px-3 py-1">
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        {vm.scopeBusy ? (
          <div className="flex items-center gap-2 p-5 text-sm">
            <Loader2 size={16} className="animate-spin" />
            جاري تحميل النطاقات...
          </div>
        ) : null}

        {!vm.scopeBusy && !vm.scopeError && !vm.visibleContexts.length ? (
          <div className="rounded-xl border bg-white p-5 text-sm">لا توجد مدرسة أو فصول مسندة لهذا الحساب حاليًا.</div>
        ) : null}

        {!vm.scopeBusy && !vm.scopeError && vm.visibleContexts.length > 0 ? (
          <section className="space-y-4 rounded-2xl border bg-white p-4 sm:p-6">
            <label className="block text-sm font-bold text-gray-800">
              المدرسة
              <select
                aria-label="المدرسة"
                value={vm.schoolId}
                disabled={Boolean(vm.transferPending)}
                onChange={(event) => vm.handleSelectSchool(event.target.value)}
                className="mt-2 block w-full rounded-xl border border-gray-300 bg-white p-2 sm:max-w-sm"
              >
                {vm.visibleContexts.map((context) => (
                  <option key={context.schoolId} value={context.schoolId}>
                    {context.schoolName}
                  </option>
                ))}
              </select>
            </label>

            {vm.currentSchool?.modules.includes('INTERVENTION_CENTER') ? (
              <Link
                to={`/supervisor-dashboard/interventions?schoolId=${encodeURIComponent(vm.schoolId)}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-black text-indigo-800 hover:bg-indigo-100"
              >
                التدخلات والخطط العلاجية
              </Link>
            ) : null}

            {vm.tab === 'overview' ? (
              <SupervisorOverviewTab
                overviewReport={vm.overviewReport}
                overviewBusy={vm.overviewBusy}
                overviewError={vm.overviewError}
                onRetryOverview={vm.retryOverview}
                visibleRosterCount={vm.visibleRoster.length}
                classesCount={vm.classes.length}
                contextsCount={vm.visibleContexts.length}
                onSelectTab={vm.selectTab}
              />
            ) : null}

            {vm.tab === 'overview' && vm.currentSchool && <SchoolNominationPanel key={vm.currentSchool.schoolId} schoolId={vm.currentSchool.schoolId} review/>}

            {vm.tab === 'students' ? (
              <SupervisorStudentsTab
                schoolId={vm.schoolId}
                userId={vm.user?.id}
                transferNotice={vm.transferNotice}
                classLoadFailed={vm.classLoadFailed}
                onRetryClasses={vm.retryClasses}
                search={vm.search}
                onSearchChange={vm.setSearch}
                rosterBusy={vm.rosterBusy}
                rosterError={vm.rosterError}
                onRetryRoster={vm.retryRoster}
                visibleRoster={vm.visibleRoster}
                classes={vm.classes}
                transferPending={vm.transferPending}
                onMoveStudent={(member, fromId, dest) => void vm.moveStudent(member, fromId, dest)}
                onSelectStudent={vm.setSelectedStudentId}
                total={vm.total}
                page={vm.page}
                onLoadMore={() => vm.setPage((n) => n + 1)}
                onResetPage={vm.resetRosterPage}
              />
            ) : null}

            {!vm.tabAllowed(vm.tab)&&<p role="status" className="rounded-xl border bg-amber-50 p-3 text-amber-900 font-bold">هذه الميزة غير مشمولة في عقد المدرسة الحالي.</p>}
            {vm.tab === 'live-sessions' && vm.tabAllowed(vm.tab) ? <SupervisorClassroomSection key={vm.schoolId} schoolId={vm.schoolId} classes={vm.classes}/> : null}

            {vm.tab === 'tests' && vm.tabAllowed(vm.tab) ? (
              <div className="space-y-4">
                <SupervisorTestsManager
                  key={vm.schoolId}
                  schoolId={vm.schoolId}
                  classes={vm.classes}
                  students={vm.visibleRoster.map((m) => ({
                    id: m.userId,
                    name: m.name,
                    className: vm.classes.find((c) => m.classIds?.includes(c.id))?.name || 'الفصل العام',
                  }))}
                  roleMode="supervisor"
                  onAssignToStudent={(studentId) => vm.setSelectedStudentId(studentId)}
                />
              </div>
            ) : null}

            {vm.tab === 'live-monitoring' && vm.tabAllowed(vm.tab) ? (
              <SupervisorLiveMonitoringTab
                sessions={vm.liveMonitoringSessions}
                loaded={vm.liveMonitoringLoaded}
                busy={vm.liveMonitoringBusy}
                error={vm.liveMonitoringError}
                classes={vm.classes}
                onRetry={vm.retryLiveMonitoring}
              />
            ) : null}

            {(vm.tab === 'skills' || vm.tab === 'reports') && vm.currentSchool && vm.scopedReportsHref ? (
              <div className="space-y-3 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                  {vm.tab === 'skills' ? <Target className="text-indigo-600" size={22} /> : <ClipboardList className="text-indigo-600" size={22} />}
                  {vm.tab === 'skills' ? 'المهارات في نطاق الإشراف' : 'تقارير الأداء في نطاق الإشراف'}
                </h2>
                <p className="text-sm leading-6 text-gray-600">
                  {vm.tab === 'skills'
                    ? 'يعرض التقرير المهارات التي تدعمها أدلة ضمن نطاق التقرير، ولا ينسب مؤشرات المجموعة إلى طالب بعينه.'
                    : 'يعرض التقرير نتائج الاختبارات المسجلة وملخص النطاق، دون إسناد متوسط المدرسة إلى الطلاب أو الفصول.'}
                </p>
                <p className="text-xs text-gray-500">المدرسة: {vm.currentSchool.schoolName}. إذا كان إشرافك على فصول محددة، اختر فصلًا من القائمة داخل التقرير.</p>
                <Link className="inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700" to={vm.scopedReportsHref}>
                  فتح التقارير والتحليلات
                </Link>
              </div>
            ) : null}
          </section>
        ) : null}

        {vm.selectedStudent && vm.currentSchool ? (
          <StudentIntelligenceProfile
            key={`${vm.currentSchool.schoolId}:${vm.selectedStudent.userId}`}
            schoolId={vm.currentSchool.schoolId}
            studentId={vm.selectedStudent.userId}
            modules={vm.currentSchool.modules || []}
            name={vm.selectedStudent.name}
            email={vm.selectedStudent.email}
            schoolName={vm.currentSchool.schoolName}
            classNames={vm.selectedStudentClassNames}
            onClose={() => vm.setSelectedStudentId(null)}
            onOpenTests={() => {
              vm.setSelectedStudentId(null);
              vm.selectTab('tests');
            }}
          />
        ) : null}
      </div>
    </main>
  );
}
