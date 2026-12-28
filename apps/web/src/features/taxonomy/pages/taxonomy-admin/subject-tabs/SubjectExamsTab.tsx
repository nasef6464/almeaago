import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { SubjectAssessmentCards } from '../../../../assessment/components/SubjectAssessmentCards';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectExamsTab() {
  const {
    selectedPath,
    selectedSubject,
    getCsrfToken,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="text-lg font-black text-slate-900">الاختبارات والتقييمات في {selectedSubject.name}</h3>
          <p className="text-xs text-slate-500 font-bold mt-0.5">
            الاختبارات الدورية، الاختبارات البعدية، ونماذج التقييم المرحلية.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/admin-dashboard/assessments?pathId=${selectedPath.id}&subjectId=${selectedSubject.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-black text-white hover:bg-purple-800 transition"
          >
            <Plus size={15} />
            <span>مركز الاختبارات والتقييم</span>
          </Link>
        </div>
      </div>

      <SubjectAssessmentCards
        key={`${selectedPath.id}:${selectedSubject.id}:tests`}
        pathId={selectedPath.id}
        subjectId={selectedSubject.id}
        slot="tests"
        getCsrfToken={getCsrfToken}
      />
      <SubjectAssessmentCards
        key={selectedPath.id+':'+selectedSubject.id+':mocks'}
        pathId={selectedPath.id}
        subjectId={selectedSubject.id}
        slot="tests"
        kind="mock"
        getCsrfToken={getCsrfToken}
      />
    </div>
  );
}
