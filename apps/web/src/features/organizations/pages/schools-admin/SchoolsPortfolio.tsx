import { ArchivedSchools } from './ArchivedSchools';
import { ArrowRight, Building2, Plus, RefreshCw, Search } from 'lucide-react';
import { Skeleton } from '../../../../components/ui/Skeleton';
import { useSchoolsAdmin } from './SchoolsAdminContext';
import { portfolioStatus } from './schoolPortfolioValidation';

export function SchoolsPortfolio() {
  const { loading, search, setSearch, statusFilter, setStatusFilter, loadSchools, filteredSchools, portfolioSummary,summaryLoading,summaryError,retrySummary,pageError,searchTooLong,retryPage,page,hasMore,nextPage,previousPage,showArchived,setShowArchived, setActiveTab, setIsWizardOpen, loadSchoolWorkspace } = useSchoolsAdmin();


  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-3xl border border-indigo-100 bg-white p-6 shadow-sm">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
            <Building2 size={14} />
            تشغيل وإدارة المدارس (Schools Management)
          </div>
          <h1 className="text-2xl font-black text-gray-900">إدارة المدارس والشركاء (محفظة المدارس والشراكات التعليمية)</h1>
          <p className="text-sm font-bold text-gray-500">
            إدارة شاملة لتعاقدات المدارس، الفصول، توزيع الطلاب، باقات B2B، وتقارير الجاهزية التشغيلية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSchools()}
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-bold text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setIsWizardOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus size={16} />
            إضافة مدرسة جديدة
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <section aria-label="ملخص محفظة المدارس النشطة" className="space-y-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm text-center">
          <div className="text-xs font-black text-gray-400">إجمالي المدارس</div>
          <div className="mt-1 text-2xl font-black text-gray-900">{portfolioSummary?.totalSchools??'—'}</div>
          <div className="text-[10px] text-gray-400 font-bold">المدارس النشطة</div>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 shadow-sm text-center">
          <div className="text-xs font-black text-emerald-700">جاهزة تشغيلياً</div>
          <div className="mt-1 text-2xl font-black text-emerald-800">{portfolioSummary?.ready??'—'}</div>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 shadow-sm text-center">
          <div className="text-xs font-black text-amber-700">قريبة من الجاهزية</div>
          <div className="mt-1 text-2xl font-black text-amber-800">{portfolioSummary?.nearReady??'—'}</div>
        </div>
        <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 shadow-sm text-center">
          <div className="text-xs font-black text-rose-700">تحتاج تجهيز</div>
          <div className="mt-1 text-2xl font-black text-rose-800">{portfolioSummary?.needsSetup??'—'}</div>
        </div>
        <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 shadow-sm text-center">
          <div className="text-xs font-black text-blue-700">عضويات الطلاب النشطة</div>
          <div className="mt-1 text-2xl font-black text-blue-800">{portfolioSummary?.totalStudents??'—'}</div>
        </div>
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 shadow-sm text-center">
          <div className="text-xs font-black text-indigo-700">الفصول النشطة</div>
          <div className="mt-1 text-2xl font-black text-indigo-800">{portfolioSummary?.totalClasses??'—'}</div>
        </div>
      </div>

      {summaryLoading&&<p role="status" className="text-xs text-gray-500">جارٍ تحميل ملخص المحفظة…</p>}
      {summaryError&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">تعذر تحميل ملخص المحفظة <button type="button" className="font-bold underline" onClick={retrySummary}>إعادة تحميل الملخص</button></p>}
      {portfolioSummary&&<p className="text-xs text-gray-600">ملخص كل المدارس النشطة مستقل عن نتائج البحث والتصفية؛ عدد الطلاب يمثل العضويات النشطة، لا الأفراد الفريدين عبر المدارس. الجاهزية مؤشر تجهيز تشغيلي لا حكم على جودة التعليم أو إتاحة خدمات العقد. آخر قراءة: {new Intl.DateTimeFormat("ar-SA",{calendar:"gregory",timeZone:"Asia/Riyadh",dateStyle:"short",timeStyle:"short"}).format(new Date(portfolioSummary.asOf))}.</p>}
      </section>

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <div className="relative flex-1">
          <Search size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو الرمز التعريفي للمدرسة..."
            className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pr-10 pl-4 text-xs font-bold text-gray-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
        <button type="button" aria-pressed={showArchived} onClick={()=>setShowArchived(!showArchived)} className="min-h-10 rounded-xl border px-3 text-xs font-bold">{showArchived?'المدارس النشطة':'المدارس المؤرشفة'}</button>
        {!showArchived&&<div className="flex items-center gap-1.5 overflow-x-auto">
          <span className="text-xs font-black text-gray-400 whitespace-nowrap">التصفية:</span>
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'ready', label: 'جاهز' },
              { id: 'near_ready', label: 'قريب' },
              { id: 'needs_setup', label: 'بحاجة تجهيز' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${statusFilter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
            >
              {f.label}
            </button>
          ))}
        </div>}
      </div>

      {/* Schools Cards Grid */}
      {searchTooLong ? (
        <div role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">عبارة البحث طويلة؛ اختصرها.</div>
      ) : showArchived ? <ArchivedSchools key={search.trim()} search={search.trim()} onReopened={()=>{setShowArchived(false);void loadSchools();}}/> : loading ? (
        <div
          className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"
          role="status"
          aria-busy="true"
          aria-label="جاري تحميل محفظة المدارس..."
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex flex-col justify-between rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 animate-pulse"
            >
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-20 rounded-md" />
                <Skeleton className="h-5 w-24 rounded-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-6 w-48 rounded-lg" />
                <Skeleton className="h-3 w-32 rounded-md" />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <Skeleton className="h-3 w-28 rounded-md" />
                  <Skeleton className="h-3 w-10 rounded-md" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-gray-50 dark:border-slate-800">
                <Skeleton className="h-8 rounded-xl" />
                <Skeleton className="h-8 rounded-xl" />
              </div>
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : pageError ? (
        <div role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">تعذر تحميل صفحة المدارس <button type="button" onClick={retryPage} className="font-bold underline">إعادة تحميل الصفحة</button></div>
      ) : filteredSchools.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-12 text-center">
          <Building2 size={40} className="mx-auto text-gray-300 mb-3" />
          <h3 className="text-base font-black text-gray-700">لا توجد مدارس مطابقة للبحث</h3>
          <p className="mt-1 text-xs font-bold text-gray-400">
            يمكنك إضافة مدرسة جديدة أو تغيير كلمات البحث أو التصفية الحالية.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredSchools.map((s) => {
            const stats = {...s.stats,readinessScore:s.readinessScore,readinessStatus:portfolioStatus(s.readinessScore)};
            return (
              <div
                key={s.id}
                className="flex flex-col justify-between rounded-3xl border border-gray-100 bg-white p-5 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <div>
                  {/* Top Tag & Code */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-black tracking-wider text-gray-400">
                      {s.code}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${stats.readinessStatus === 'ready'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                          : stats.readinessStatus === 'near_ready'
                            ? 'bg-amber-50 text-amber-700 border border-amber-100'
                            : 'bg-rose-50 text-rose-700 border border-rose-100'
                        }`}
                    >
                      {stats.readinessStatus === 'ready'
                        ? 'جاهز تشغيلياً'
                        : stats.readinessStatus === 'near_ready'
                          ? 'قريب من الجاهزية'
                          : 'يحتاج تدخل'}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="mt-2 text-lg font-black text-gray-900">{s.name}</h3>

                  {/* Readiness Progress Bar */}
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11px] font-black text-gray-500">
                      <span>نسبة الجاهزية التشغيلية</span>
                      <span>{stats.readinessScore}%</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-100">
                      <div
                        className={`h-full transition-all duration-500 ${stats.readinessScore >= 80
                            ? 'bg-emerald-500'
                            : stats.readinessScore >= 40
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                          }`}
                        style={{ width: `${stats.readinessScore}%` }}
                      />
                    </div>
                  </div>

                  {/* Stats Grid */}
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-gray-100 pt-3 text-center">
                    <div className="rounded-xl bg-gray-50 p-2">
                      <div className="text-[10px] font-black text-gray-400">الفصول</div>
                      <div className="text-sm font-black text-gray-800">{stats.classesCount}</div>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-2">
                      <div className="text-[10px] font-black text-gray-400">الطلاب</div>
                      <div className="text-sm font-black text-gray-800">{stats.studentsCount}</div>
                    </div>
                    <div className="rounded-xl bg-gray-50 p-2">
                      <div className="text-[10px] font-black text-gray-400">المعلمون</div>
                      <div className="text-sm font-black text-gray-800">{stats.teachersCount}</div>
                    </div>
                  </div>
                </div>

                {/* Quick Launch Buttons */}
                <div className="mt-5 space-y-2 border-t border-gray-100 pt-4">
                  <button
                    type="button"
                    onClick={() => void loadSchoolWorkspace(s)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-black text-white transition hover:bg-indigo-700"
                  >
                    <Building2 size={15} />
                    <span>فتح مساحة العمل التشغيلية</span>
                    <ArrowRight size={14} className="rotate-180" />
                  </button>

                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void loadSchoolWorkspace(s);
                        setActiveTab('contract');
                      }}
                      className="rounded-lg border border-indigo-100 bg-indigo-50/50 py-1.5 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      العقد والباقة
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void loadSchoolWorkspace(s);
                        setActiveTab('classes');
                      }}
                      className="rounded-lg border border-gray-200 py-1.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-50"
                    >
                      الفصول
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void loadSchoolWorkspace(s);
                        setActiveTab('packages');
                      }}
                      className="rounded-lg border border-gray-200 py-1.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-50"
                    >
                      الأكواد
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void loadSchoolWorkspace(s);
                        setActiveTab('reports');
                      }}
                      className="rounded-lg border border-gray-200 py-1.5 text-[11px] font-bold text-gray-600 transition hover:bg-gray-50"
                    >
                      التقارير
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!showArchived&&!loading&&(filteredSchools.length>0||page>1)&&<nav aria-label="صفحات محفظة المدارس" className="flex flex-wrap items-center justify-center gap-3 text-sm">
        <button type="button" disabled={page<=1} onClick={previousPage} className="rounded-xl border px-4 py-2 font-bold disabled:opacity-50">الصفحة السابقة</button>
        <span>الصفحة {page}</span>
        <button type="button" disabled={!hasMore} onClick={nextPage} className="rounded-xl border px-4 py-2 font-bold disabled:opacity-50">الصفحة التالية</button>
      </nav>}

    </div>
  );
}
