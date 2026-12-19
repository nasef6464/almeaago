import { Search, X, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';
import { isSupervisorTestsScoreFilter, isSupervisorTestsStatusFilter } from './useSupervisorTestsDataState';

export function SupervisorTestsFilters() {
  const { taxonomyPaths, taxonomySubjects, pathOptions, subjectOptions, assessments, tabFilter, setTabFilter, pathFilter, setPathFilter, subjectFilter, setSubjectFilter, gradeFilter, setGradeFilter, classFilter, setClassFilter, scoreFilter, setScoreFilter, statusFilter, setStatusFilter, searchQuery, setSearchQuery, gradeOptions, filtered, resetFilters, hasActiveFilters, classes } = useSupervisorTestsModel();

  return (
    <>
      <div className="rounded-3xl border border-gray-200/80 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        {/* Row 1: Primary Kind Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {([
              { id: 'all', label: `الكل (${assessments.length})` },
              { id: 'test', label: 'اختبارات تخصصية' },
              { id: 'mock', label: 'محاكيات قياس ونافس' },
              { id: 'drill', label: 'تدريبات علاجية' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTabFilter(tab.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer ${
                  tabFilter === tab.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
            <SlidersHorizontal size={14} className="text-indigo-600" />
            <span>نظام الفلترة الشامل لمنع التكدس</span>
          </div>
        </div>

        {/* Row 2: Multi-Dimensional Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {/* 1. Track Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المسار التعليمي</label>
            <select
              value={pathFilter}
              onChange={(e) => {
                setPathFilter(e.target.value);
                setSubjectFilter('all');
              }}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المسارات</option>
              {pathOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* 2. Subject Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المادة الدراسية</label>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المواد</option>
              {subjectOptions
                .filter((s) => pathFilter === 'all' || s.pathId === pathFilter)
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
          </div>

          {/* 3. Grade / Stage Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المرحلة الدراسية</label>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المراحل</option>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          {/* 4. Class Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">الفصل الدراسي</label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل الفصول</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* 5. Performance Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">مستوى التحصيل</label>
            <select
              value={scoreFilter}
              onChange={(e) => {
                const value = e.target.value;
                if (isSupervisorTestsScoreFilter(value)) setScoreFilter(value);
              }}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المستويات</option>
              <option value="strong">متميز ومتقن (≥ 75%)</option>
              <option value="average">متوسط (60% - 74%)</option>
              <option value="weak">يحتاج تدخل علاجي (&lt; 60%)</option>
            </select>
          </div>

          {/* 6. Approval Status Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">حالة الاعتماد</label>
            <select
              value={statusFilter}
              onChange={(e) => {
                const value = e.target.value;
                if (isSupervisorTestsStatusFilter(value)) setStatusFilter(value);
              }}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل الحالات</option>
              <option value="approved">معتمد فقط</option>
              <option value="rejected">مرفوض / مراجعة</option>
            </select>
          </div>
        </div>

        {/* Row 3: Search Bar & Active Chips */}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع بالعنوان، الكود، المادة، أو اسم الفصل..."
              className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pr-10 pl-4 text-xs font-medium focus:border-indigo-500 focus:bg-white focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw size={13} />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>

        {/* Row 4: Active Filter Tags & Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-gray-500 ml-1">الفلاتر النشطة:</span>
            {tabFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                النوع: {tabFilter === 'test' ? 'اختبار تخصصي' : tabFilter === 'mock' ? 'محاكي قياس' : 'تدريب علاجي'}
                <button onClick={() => setTabFilter('all')} className="hover:text-indigo-900"><X size={11} /></button>
              </span>
            )}
            {pathFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                المسار: {taxonomyPaths.find((p) => p.id === pathFilter)?.name || pathFilter}
                <button onClick={() => setPathFilter('all')} className="hover:text-indigo-900"><X size={11} /></button>
              </span>
            )}
            {subjectFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                المادة: {taxonomySubjects.find((s) => s.id === subjectFilter)?.name || subjectFilter}
                <button onClick={() => setSubjectFilter('all')} className="hover:text-blue-900"><X size={11} /></button>
              </span>
            )}
            {gradeFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                المرحلة: {gradeFilter}
                <button onClick={() => setGradeFilter('all')} className="hover:text-purple-900"><X size={11} /></button>
              </span>
            )}
            {classFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                الفصل: {classes.find((c) => c.id === classFilter)?.name || classFilter}
                <button onClick={() => setClassFilter('all')} className="hover:text-emerald-900"><X size={11} /></button>
              </span>
            )}
            {scoreFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                التحصيل: {scoreFilter === 'strong' ? 'متقن (≥75%)' : scoreFilter === 'average' ? 'متوسط' : 'يحتاج دعم (<60%)'}
                <button onClick={() => setScoreFilter('all')} className="hover:text-amber-900"><X size={11} /></button>
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-gray-100 border border-gray-200 px-2 py-0.5 text-[11px] font-bold text-gray-700">
                الحالة: {statusFilter === 'approved' ? 'معتمد' : 'مرفوض'}
                <button onClick={() => setStatusFilter('all')} className="hover:text-gray-900"><X size={11} /></button>
              </span>
            )}
            {!hasActiveFilters && (
              <span className="text-[11px] text-gray-400">لا توجد فلاتر نشطة (عرض الكل)</span>
            )}
          </div>

          <div className="font-black text-gray-700 shrink-0">
            عرض <span className="text-indigo-600">{filtered.length}</span> من أصل <span className="text-gray-900">{assessments.length}</span> اختباراً
          </div>
        </div>
      </div>
    </>
  );
}
