import { Award, BarChart3, Bell, ClipboardList, Clock, Download, Dumbbell, Eye, FileText, Layers, Loader2, RefreshCw, Users, GraduationCap } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';

export function SupervisorTestsResults() {
  const { setFeedback, taxonomyPaths, taxonomySubjects, loading, error, viewMode, filtered, resetFilters, previewLoading, handleOpenPreview, handleOpenAssign, workflowStatusBadge, workflowActionButton, handleRemindAbsent, exportQuizResultsCSV, schoolListReadOnly } = useSupervisorTestsModel();

  return (
    <>
      {loading ? (
        <div className="py-20 text-center text-gray-400">
          <Loader2 size={28} className="animate-spin text-indigo-600 mx-auto mb-3" />
          <p className="text-sm font-bold text-gray-600">جاري تحميل بطاقات الاختبارات المعتمدة...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-xs font-bold text-rose-700">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-200 bg-white py-16 text-center shadow-xs">
          <ClipboardList size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-sm font-black text-gray-700">لا توجد اختبارات تطابق هذه التصفية</p>
          <p className="text-xs text-gray-400 mt-1">جرّب إلغاء بعض الفلاتر أو استخدام زر "إعادة ضبط الفلاتر".</p>
          <button
            onClick={resetFilters}
            className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
          >
            عرض جميع الاختبارات
          </button>
        </div>
      ) : viewMode === 'table' ? (
        /* COMPACT TABLE VIEW (عرض الجدول غير المكدس) */
        <div className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/80 font-black text-gray-700">
                  <th className="p-4">كود ونوع الاختبار</th>
                  <th className="p-4">عنوان الاختبار</th>
                  <th className="p-4">المسار والمادة</th>
                  <th className="p-4">المرحلة والفصل</th>
                  <th className="p-4">المدة والأسئلة</th>
                  <th className="p-4 text-center">المشاركة</th>
                  <th className="p-4 text-center">المتوسط</th>
                  <th className="p-4 text-center">الحالة</th>
                  <th className="p-4 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {filtered.map((quiz) => {
                  const isMock = quiz.kind === 'mock' || quiz.title.includes('محاكي');
                  const isDrill = quiz.kind === 'drill' || quiz.title.includes('تدريب');
                  const partRate = quiz.stats?.participationRate || 0;
                  const avgScore = quiz.stats?.avgScore || 0;
                  const scoreColor = !quiz.stats ? 'text-gray-600 bg-gray-50 border-gray-200' : avgScore >= 75 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : avgScore >= 60 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-rose-700 bg-rose-50 border-rose-200';

                  return (
                    <tr key={quiz.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-mono text-[11px] font-bold text-gray-600 block">{quiz.code}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black mt-1 ${
                          isMock ? 'bg-violet-100 text-violet-800' : isDrill ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                        }`}>
                          {isMock ? 'محاكي' : isDrill ? 'علاجي' : 'تخصصي'}
                        </span>
                      </td>
                      <td className="p-4 max-w-xs">
                        <span className="font-black text-gray-900 line-clamp-1 block" title={quiz.title}>{quiz.title}</span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-bold text-gray-800 block">
                          {quiz.subjectName || taxonomySubjects.find((s) => s.id === quiz.subjectId)?.name || 'عام'}
                        </span>
                        <span className="text-[10px] text-gray-400 block">
                          {quiz.pathName || taxonomyPaths.find((p) => p.id === quiz.pathId)?.name || 'عام'}
                        </span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-bold text-gray-700 block">{quiz.className || 'غير مستهدف لفصل'}</span>
                        <span className="text-[10px] text-gray-400 block">{quiz.gradeName || '—'}</span>
                      </td>
                      <td className="p-4 whitespace-nowrap text-gray-600">
                        <span>{quiz.durationMinutes ?? 'غير محددة'} دقيقة</span> • <span>{quiz.totalQuestions ?? 'غير متاح'} سؤالاً</span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap font-bold">
                        <span className="text-gray-900">{quiz.stats ? `${partRate}%` : 'غير متاح'}</span>
                        <span className="text-[10px] text-gray-400 block">{quiz.stats ? `(${quiz.stats.participantsCount}/${quiz.stats.totalTargetStudents})` : ''}</span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={`rounded-lg px-2 py-0.5 text-xs font-black border ${scoreColor}`}>
                          {quiz.stats ? `${avgScore}%` : 'غير متاح'}
                        </span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1.5">
                          {workflowStatusBadge(quiz)}
                          {workflowActionButton(quiz)}
                        </div>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => void handleOpenPreview(quiz)}
                            disabled={previewLoading || schoolListReadOnly}
                            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-600 cursor-pointer disabled:opacity-50"
                            title="معاينة"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            onClick={() => setFeedback('تحليل النتائج غير متاح حتى يُربط بالبيانات الحقيقية.')}
                            className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                            title="تحليل النتائج"
                          >
                            <BarChart3 size={13} />
                          </button>
                          <button
                            onClick={() => handleOpenAssign(quiz)}
                            className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                            title="توجيه / إعدادات"
                          >
                            <RefreshCw size={13} />
                          </button>
                          <button
                            onClick={() => exportQuizResultsCSV(quiz)}
                            className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            title="تصدير Excel"
                          >
                            <Download size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* CARDS VIEW (عرض البطاقات الذكية غير المكدسة) */
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((quiz) => {
            const isMock = quiz.kind === 'mock' || quiz.title.includes('محاكي');
            const isDrill = quiz.kind === 'drill' || quiz.title.includes('تدريب');
            const partRate = quiz.stats?.participationRate || 0;
            const avgScore = quiz.stats?.avgScore || 0;
            const resolvedPathName = quiz.pathName || taxonomyPaths.find((p) => p.id === quiz.pathId)?.name || '';
            const resolvedSubjectName = quiz.subjectName || taxonomySubjects.find((s) => s.id === quiz.subjectId)?.name || '';
            const scoreColor = !quiz.stats ? 'text-gray-600 bg-gray-50 border-gray-200' : avgScore >= 75 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : avgScore >= 60 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-rose-700 bg-rose-50 border-rose-200';

            return (
              <div
                key={quiz.id}
                className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-gray-200/80 bg-white p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all duration-200"
              >
                <div>
                  {/* Top Bar: Badges & Controls */}
                  <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                        isMock ? 'bg-violet-100 text-violet-800' : isDrill ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {isMock ? <Award size={12} /> : isDrill ? <Dumbbell size={12} /> : <FileText size={12} />}
                        {isMock ? 'محاكي قياس' : isDrill ? 'تدريب علاجي' : 'اختبار تخصصي'}
                      </span>
                      {resolvedPathName && (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                          {resolvedPathName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {workflowStatusBadge(quiz)}
                      {workflowActionButton(quiz)}
                    </div>
                  </div>

                  {/* Title & Code */}
                  <div className="mt-3">
                    <h3 className="font-black text-gray-900 text-sm leading-snug line-clamp-2" title={quiz.title}>
                      {quiz.title}
                    </h3>
                    <p className="mt-1 text-[11px] font-bold text-gray-400">
                      كود الاختبار: <span className="font-mono text-gray-600">{quiz.code}</span>
                      {resolvedSubjectName ? ` · ${resolvedSubjectName}` : ''}
                    </p>
                  </div>

                  {/* Meta Badges: Grade & Class */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-500">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-gray-50 border border-gray-100 px-2 py-1">
                      <Clock size={12} className="text-gray-400" />
                      {quiz.durationMinutes ?? 'غير محددة'} دقيقة
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-gray-50 border border-gray-100 px-2 py-1">
                      <Layers size={12} className="text-gray-400" />
                      {quiz.totalQuestions ?? 'غير متاح'} سؤالاً
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50/80 border border-indigo-100 px-2 py-1 text-indigo-700">
                      <Users size={12} />
                      {quiz.className || 'غير مستهدف لفصل'}
                    </span>
                    {quiz.gradeName && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50/80 border border-purple-100 px-2 py-1 text-purple-700">
                        <GraduationCap size={12} />
                        {quiz.gradeName}
                      </span>
                    )}
                  </div>

                  {/* Metrics Bar */}
                  <div className="mt-4 rounded-2xl bg-gray-50/80 border border-gray-100 p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-gray-500">نسبة الإنجاز والمشاركة</span>
                      <span className="font-black text-gray-900">{quiz.stats ? `${partRate}% (${quiz.stats.participantsCount}/${quiz.stats.totalTargetStudents} طالب)` : 'غير متاح'}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          partRate >= 75 ? 'bg-emerald-500' : partRate >= 50 ? 'bg-indigo-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${partRate}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-gray-200/60 text-xs">
                      <span className="font-bold text-gray-500">المتوسط العام للدرجات:</span>
                      <span className={`rounded-lg px-2.5 py-0.5 text-xs font-black border ${scoreColor}`}>
                        {quiz.stats ? `${avgScore}%` : 'غير متاح'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons (Clasera-style Quick Actions) */}
                <div className="mt-4 pt-3 border-t border-gray-100 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => void handleOpenPreview(quiz)}
                      disabled={previewLoading || schoolListReadOnly}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
                    >
                      <Eye size={14} className="text-slate-500" /> معاينة
                    </button>
                    <button
                      onClick={() => setFeedback('تحليل النتائج غير متاح حتى يُربط بالبيانات الحقيقية.')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <BarChart3 size={14} className="text-indigo-600" /> تحليل النتائج
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleOpenAssign(quiz)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-black text-blue-700 hover:bg-blue-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <RefreshCw size={13} className="text-blue-600" /> توجيه / إعدادات
                    </button>
                    <button
                      onClick={() => exportQuizResultsCSV(quiz)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <Download size={13} className="text-emerald-600" /> تصدير Excel
                    </button>
                  </div>

                  {quiz.stats && partRate < 100 && (
                    <button onClick={() => handleRemindAbsent(quiz)} className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-800 hover:bg-amber-100">
                      <Bell size={14} /> تذكير المتأخرين
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
