import { Plus } from 'lucide-react';
import type { MutableRefObject } from 'react';
import type { TaxonomyPath, TaxonomySubject } from '../../content/api/content-types';
import type {
  DirectorAssessment,
  DirectorAssessmentWorkspace,
  DirectorStudent,
  SchoolClass,
  SchoolContext,
} from '../api/organizations-client';
import { DirectorAssessmentCreator } from './DirectorAssessmentCreator';
import { TruncationNotice } from '../../../shared/components/TruncationNotice';
import { SupervisorTestsManager } from './SupervisorTestsManager';

interface DirectorAssessmentsSectionProps {
  selectedSchool: SchoolContext;
  assessmentWorkspace: DirectorAssessmentWorkspace | null;
  assessmentLoading: boolean;
  assessmentError: string;
  showAssessmentCreator: boolean;
  schoolVisitEpochRef: MutableRefObject<number>;
  activeSchoolIdRef: MutableRefObject<string>;
  paths: TaxonomyPath[];
  subjects: TaxonomySubject[];
  classes: SchoolClass[];
  students: DirectorStudent[];
  has: (perm: string) => boolean;
  getCsrfToken: () => Promise<string>;
  onToggleCreator: () => void;
  onCloseCreator: () => void;
  onCreated: () => void;
  onSelectAssessment: (assessment: DirectorAssessment) => void;
}

export function DirectorAssessmentsSection({
  selectedSchool,
  assessmentWorkspace,
  assessmentLoading,
  assessmentError,
  showAssessmentCreator,
  schoolVisitEpochRef,
  activeSchoolIdRef,
  paths,
  subjects,
  classes,
  students,
  has,
  getCsrfToken,
  onToggleCreator,
  onCloseCreator,
  onCreated,
  onSelectAssessment,
}: DirectorAssessmentsSectionProps) {
  return (
    <section aria-label="اختبارات المدرسة" className="mt-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border shadow-2xs">
        <div>
          <h2 className="text-lg font-black text-slate-900">إدارة الاختبارات والتدريبات المركزية</h2>
          <p className="text-xs text-slate-500">إنشاء الاختبارات والتدريبات من مصدر واحد، ثم متابعة النتائج وإدارة التكليفات المدرسية.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-indigo-50 px-4 py-2 text-sm font-black text-indigo-800">
            {assessmentWorkspace?.assessments.length ?? '—'} اختبار
          </span>
          {has('SCHOOL_ASSESSMENTS_MANAGE') && selectedSchool.modules.includes('SCHOOL_ASSESSMENTS') ? (
            <button
              type="button"
              onClick={onToggleCreator}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 shadow-2xs transition-all"
            >
              <Plus size={15} />
              {showAssessmentCreator ? 'إغلاق النموذج' : 'إنشاء اختبار'}
            </button>
          ) : null}
        </div>
      </div>

      {showAssessmentCreator && assessmentWorkspace && has('SCHOOL_ASSESSMENTS_MANAGE') && selectedSchool.modules.includes('SCHOOL_ASSESSMENTS') ? (
        <DirectorAssessmentCreator
          key={`${selectedSchool.schoolId}-${schoolVisitEpochRef.current}`}
          schoolId={selectedSchool.schoolId}
          bankFiltersEnabled={selectedSchool.modules.includes('QUESTION_BANK') && selectedSchool.modules.includes('SCHOOL_ASSESSMENTS') && has('SCHOOL_ASSESSMENTS_MANAGE')}
          classes={assessmentWorkspace.classes}
          paths={paths}
          subjects={subjects}
          getCsrfToken={getCsrfToken}
          onCreated={() => {
            if (activeSchoolIdRef.current !== selectedSchool.schoolId) return;
            onCreated();
          }}
          onClose={onCloseCreator}
        />
      ) : null}

      {assessmentLoading ? <p role="status" className="mt-5 text-sm font-bold text-slate-500">جار تحميل اختبارات المدرسة…</p> : null}
      {assessmentError ? (
        <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700">
          {assessmentError}
        </p>
      ) : null}
      {assessmentWorkspace?.assessmentsTruncated ? (
        <div className="mt-5"><TruncationNotice shown={assessmentWorkspace.assessments.length} label="اختبارات المدرسة" /></div>
      ) : null}
      {assessmentWorkspace && !assessmentError && assessmentWorkspace.assessments.length > 0 ? (
        <div className="mt-5 grid min-w-0 gap-3 sm:grid-cols-2">
          {assessmentWorkspace.assessments.map((item) => {
            const audience = item.targetGroupIds.includes(selectedSchool.schoolId)
              ? 'المدرسة كاملة'
              : item.targetGroupIds
                  .map((id) => assessmentWorkspace.classes.find((c) => c.classId === id)?.className)
                  .filter(Boolean)
                  .join('، ') || (item.isPublished ? 'طلاب محددون' : 'مسودة مركزية');
            return (
              <article key={item.id} className="min-w-0 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="min-w-0 flex-1 break-words font-black text-slate-900">{item.title}</h3>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-black ${item.isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-emerald-800'}`}>
                    {item.isPublished ? 'منشور' : 'غير منشور'}
                  </span>
                </div>
                <p className="mt-3 break-words text-xs font-bold text-slate-600">الاستهداف: {audience}</p>
                <button
                  type="button"
                  onClick={() => onSelectAssessment(item)}
                  className="mt-3 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50 transition-colors"
                >
                  النتائج والإدارة
                </button>
              </article>
            );
          })}
        </div>
      ) : null}

      {!showAssessmentCreator && has('SCHOOL_ASSESSMENTS_MANAGE') && selectedSchool.modules.includes('SCHOOL_ASSESSMENTS')?<SupervisorTestsManager
        key={`${selectedSchool.schoolId}-${schoolVisitEpochRef.current}-${assessmentWorkspace?.assessments.map(item=>item.id).join(',')||''}`}
        schoolId={selectedSchool.schoolId}
        roleMode="director"
        classes={classes.map((c) => ({ id: c.id, name: c.name }))}
        students={students.map((s) => ({ id: s.studentId, name: s.name, className: s.className || '' }))}
      />:null}
    </section>
  );
}
