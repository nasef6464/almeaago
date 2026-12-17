import { Link } from 'react-router-dom';
import { Award, ExternalLink, Eye, Plus } from 'lucide-react';
import { type TaxonomyStatus } from '../../../api/taxonomy-admin-client';
import { assessmentClient } from '../../../../assessment/api/assessment-client';
import { statusLabels } from '../taxonomyAdminLabels';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function PathMockExamsTab() {
  const {
    setBusy,
    setError,
    setNotice,
    setReload,
    assessments,
    mockExamSearch,
    setMockExamSearch,
    setIsMockModalOpen,
    setMockForm,
    selectedPath,
    getCsrfToken,
  } = useTaxonomyAdmin();
  if (!selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="font-black text-slate-900 text-base">الاختبارات المحاكية لمسار {selectedPath.name}</h3>
          <p className="text-xs text-slate-400 font-bold mt-0.5">
            تحاكي بيئة الاختبار القياسي بأقسام زمنية ومؤقت دقيق ونموذج نتيجة فوري.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/category/${selectedPath.id}?tab=mock-exams`}
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
          >
            <ExternalLink size={14} />
            <span>معاينة صفحة الطالب</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setMockForm({
                title: `اختبار محاكي - ${selectedPath.name}`,
                code: `${selectedPath.code}-MOCK-${Date.now().toString().slice(-4)}`,
                durationMinutes: 120,
                passingScore: 60,
              });
              setIsMockModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-purple-800 transition"
          >
            <Plus size={15} />
            <span>إنشاء اختبار محاكي</span>
          </button>
        </div>
      </div>
  
      {/* Search bar */}
      <div className="flex items-center gap-3">
        <input
          type="text"
          placeholder="ابحث في الاختبارات المحاكية باسم الاختبار أو الكود..."
          value={mockExamSearch}
          onChange={(e) => setMockExamSearch(e.target.value)}
          className="w-full rounded-2xl border border-gray-200 bg-white px-4 py-2.5 text-xs font-bold shadow-xs focus:border-purple-500 focus:outline-hidden"
        />
      </div>
  
      {/* Mock Exams List */}
      {(() => {
        const filteredMocks = assessments.filter((a) => {
          const matchesPath = a.pathId === selectedPath.id;
          const isMock = a.kind === 'mock' || a.title.includes('محاك') || a.title.includes('تجريب') || a.code.includes('MOCK');
          const matchesSearch = !mockExamSearch.trim() ||
            a.title.toLowerCase().includes(mockExamSearch.toLowerCase()) ||
            a.code.toLowerCase().includes(mockExamSearch.toLowerCase());
          return matchesPath && isMock && matchesSearch;
        });
  
        if (filteredMocks.length === 0) {
          return (
            <div className="rounded-3xl border border-dashed bg-white p-12 text-center text-slate-400 font-bold space-y-2">
              <Award size={36} className="mx-auto text-purple-300" />
              <p className="text-sm">لا توجد اختبارات محاكية منشورة لهذا المسار بعد.</p>
              <p className="text-xs text-slate-400">اضغط «إنشاء اختبار محاكي» لإضافة نموذج اختبار جديد للطلاب.</p>
            </div>
          );
        }
  
        return (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {filteredMocks.map((mock) => (
              <div
                key={mock.id}
                className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-all"
                style={{ borderTop: '4px solid #7c3aed' }}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black ${
                      mock.isPublished ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {mock.isPublished ? 'منشور للطلاب' : 'مسودة مخفية'}
                    </span>
                    <span className="rounded-md bg-purple-50 px-2 py-0.5 text-[10px] font-mono font-bold text-purple-700">
                      {mock.code}
                    </span>
                  </div>
                  <h4 className="text-base font-black text-slate-900 leading-snug">{mock.title}</h4>
                  <p className="text-xs text-slate-400 font-bold mt-1">
                    الحالة: {statusLabels[mock.workflowStatus as TaxonomyStatus] || mock.workflowStatus}
                  </p>
                </div>
  
                <div className="mt-5 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/assessments/${mock.id}/start`}
                    target="_blank"
                    className="inline-flex items-center gap-1 rounded-xl bg-purple-50 px-3 py-1.5 text-xs font-black text-purple-700 hover:bg-purple-100 transition"
                  >
                    <Eye size={13} />
                    <span>معاينة</span>
                  </Link>
                  <button
                    type="button"
                    onClick={async () => {
                      if (mock.isPublished && !window.confirm('سيتم إلغاء نشر الاختبار المحاكي وإخفاؤه عن الطلاب. هل تريد المتابعة؟')) return;
                      try {
                        setBusy(true);
                        const csrf = await getCsrfToken();
                        await assessmentClient.publication(mock.id, mock.revision, !mock.isPublished, csrf);
                        setNotice(mock.isPublished ? 'تم إخفاء الاختبار المحاكي عن الطلاب' : 'تم نشر الاختبار المحاكي بنجاح');
                        setReload((r) => r + 1);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'تعذر تغيير حالة النشر');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-black transition cursor-pointer ${
                      mock.isPublished
                        ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {mock.isPublished ? 'إخفاء' : 'نشر للطلاب'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}
