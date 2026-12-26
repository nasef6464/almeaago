import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { contentClient } from '../../../../content/api/content-client';
import type { CourseSummary } from '../../../../content/api/content-types';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectCoursesTab() {
  const { selectedPath, selectedSubject } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath || selectedSubject.pathId !== selectedPath.id) return null;
  return <ScopedSubjectCourses key={`${selectedPath.id}:${selectedSubject.id}`} pathId={selectedPath.id} subjectId={selectedSubject.id} subjectName={selectedSubject.name} />;
}

function ScopedSubjectCourses({ pathId, subjectId, subjectName }: { pathId: string; subjectId: string; subjectName: string }) {
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ page: number; retry: number; items: CourseSummary[]; hasMore: boolean; error: string } | null>(null);
  const current = result?.page === page && result.retry === retry ? result : null;
  useEffect(() => {
    const abort = new AbortController();
    contentClient.courses({ pathId, subjectId, page, limit: 50 }, abort.signal)
      .then(response => {
        if (!abort.signal.aborted) setResult({ page, retry, items: response.items.filter(course => course.pathId === pathId && course.subjectId === subjectId), hasMore: response.hasMore, error: '' });
      })
      .catch(() => {
        if (!abort.signal.aborted) setResult({ page, retry, items: [], hasMore: false, error: 'تعذر تحميل دورات هذه المادة.' });
      });
    return () => abort.abort();
  }, [pathId, subjectId, page, retry]);

  const manageUrl = `/admin-dashboard/content?${new URLSearchParams({ tab: 'courses', pathId, subjectId })}`;
  return (
    <div className="rounded-3xl border bg-white p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-slate-900">الدورات التدريبية في {subjectName}</h3>
          <p className="text-xs text-slate-500 font-bold mt-1">الدورات المرتبطة بهذه المادة، بما فيها المسودات.</p>
        </div>
        <Link to={manageUrl} className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition">
          <span>إدارة المحتوى والدورات</span>
          <ChevronLeft size={14} />
        </Link>
      </div>
      {!current ? <p role="status">جاري تحميل دورات المادة...</p> : current.error ? (
        <div role="alert" className="space-y-2 text-sm font-bold text-rose-700">
          <p>{current.error}</p>
          <button type="button" className="rounded-lg border p-2" onClick={() => setRetry(value => value + 1)}>إعادة المحاولة</button>
        </div>
      ) : (
        <>
          {current.items.length === 0 && <p className="text-sm text-slate-500">لا توجد دورات في هذه الصفحة.</p>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 pt-2">
            {current.items.map(course => (
              <div key={course.id} className="rounded-2xl border border-gray-100 p-4 bg-slate-50/50">
                <h4 className="font-black text-sm text-slate-900">{course.title}</h4>
                <p className="text-xs text-slate-500 font-bold mt-1">{course.instructorName || 'مدرب معتمد'}</p>
                <Link to={`${manageUrl}&editCourse=${encodeURIComponent(course.id)}`} className="mt-3 block text-center rounded-xl bg-white border py-1.5 text-xs font-black text-indigo-700">إدارة الدورة</Link>
                {course.isPublished && course.isVisible && course.workflowStatus === 'approved' && <Link to={`/course/${encodeURIComponent(course.id)}`} target="_blank" rel="noopener noreferrer" className="mt-2 block text-center rounded-xl bg-white border py-1.5 text-xs font-black text-slate-700 hover:text-indigo-600">معاينة الدورة للطالب</Link>}
              </div>
            ))}
          </div>
        </>
      )}
      <div className="flex items-center justify-between gap-2 text-sm">
        <button type="button" disabled={page <= 1 || !current} onClick={() => setPage(value => value - 1)} className="rounded-lg border p-2 disabled:opacity-50">الصفحة السابقة</button>
        <span>صفحة {page}</span>
        <button type="button" disabled={!current?.hasMore || Boolean(current.error)} onClick={() => setPage(value => value + 1)} className="rounded-lg border p-2 disabled:opacity-50">الصفحة التالية</button>
      </div>
    </div>
  );
}
