import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { SubjectAssessmentCards } from '../../../../assessment/components/SubjectAssessmentCards';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectQuestionsTab() {
  const {
    selectedPath,
    selectedSubject,
    subjectSkills,
    getCsrfToken,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="text-lg font-black text-slate-900">بنوك الأسئلة والتدريبات في {selectedSubject.name}</h3>
          <p className="text-xs text-slate-500 font-bold mt-0.5">
            الأسئلة والتمارين التدريبية المخصصة لتثبيت المفاهيم وتدريب الطالب.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/admin-dashboard/questions?pathId=${selectedPath.id}&subjectId=${selectedSubject.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 transition"
          >
            <Plus size={15} />
            <span>إدارة بنك الأسئلة للمادة</span>
          </Link>
        </div>
      </div>
  
      <SubjectAssessmentCards
        key={`${selectedPath.id}:${selectedSubject.id}:training`}
        pathId={selectedPath.id}
        subjectId={selectedSubject.id}
        slot="training"
        getCsrfToken={getCsrfToken}
      />
  
      {/* Skills & Topics Coverage */}
      <div className="rounded-3xl border bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h4 className="text-sm font-black text-slate-900">المهارات المشمولة في بنوك الأسئلة</h4>
          <span className="text-xs font-bold text-slate-400">{subjectSkills.length} مهارات مسجلة</span>
        </div>
        {subjectSkills.length === 0 ? (
          <div className="p-8 text-center text-slate-400 font-bold border border-dashed rounded-2xl">
            لا توجد مهارات مسجلة بعد لهذه المادة. انتقل لتبويب «التأسيس والمهارات» لإضافة المهارات.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {subjectSkills.map((sk) => (
              <div key={sk.id} className="rounded-2xl border border-gray-100 bg-slate-50/50 p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-black text-xs text-slate-900 block">{sk.name}</span>
                  <span className="text-[10px] text-slate-400 font-mono">{sk.code}</span>
                </div>
                <Link
                  to={`/admin-dashboard/questions?pathId=${selectedPath.id}&subjectId=${selectedSubject.id}&search=${encodeURIComponent(sk.name)}`}
                  className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  عرض الأسئلة
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
