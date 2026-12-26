import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyCore } from '../../content/api/content-types';
import { useAuth } from '../../auth/state/AuthProvider';

const AssessmentEditorPanel = lazy(() => import('../../assessment/components/AssessmentEditorPanel').then(module => ({ default: module.AssessmentEditorPanel })));

export function SchoolDraftEditDialog({ draft, schoolId, onClose, onSaved }: {
  draft: AssessmentSummary;
  schoolId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { getCsrfToken } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>();
  const [error, setError] = useState('');
  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => { if (current?.open) current.close(); };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    void contentClient.taxonomyCore(abort.signal).then(core => {
      if (abort.signal.aborted) return;
      const paths = core.paths.filter(path => path.id === draft.pathId);
      const subjects = core.subjects.filter(subject => subject.id === draft.subjectId && subject.pathId === draft.pathId);
      if (!paths.length || !subjects.length) { setError('لم تعد مادة المسودة متاحة.'); return; }
      setTaxonomy({ paths, subjects });
    }).catch(() => { if (!abort.signal.aborted) setError('تعذّر تحميل مادة المسودة.'); });
    return () => abort.abort();
  }, [draft.pathId, draft.subjectId]);
  return <dialog ref={dialog} aria-label="تعديل مسودة المدرسة" dir="rtl" onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto max-h-[95dvh] w-[min(96vw,1150px)] overflow-y-auto rounded-2xl bg-white p-3 shadow-xl backdrop:bg-slate-900/60">
    {error ? <div className="p-4"><p role="alert">{error}</p><button className="min-h-10 rounded-lg border px-3" onClick={onClose}>إغلاق</button></div>
    : !taxonomy ? <div className="flex items-center justify-between gap-2 p-3"><p role="status">جاري تحميل المسودة...</p><button type="button" className="min-h-10 rounded-lg border px-3" onClick={onClose}>إغلاق</button></div>
    : <Suspense fallback={<div className="flex items-center justify-between gap-2 p-3"><p role="status">جاري تحميل محرر الاختبار...</p><button type="button" className="min-h-10 rounded-lg border px-3" onClick={onClose}>إغلاق</button></div>}><AssessmentEditorPanel assessmentId={draft.id} schoolDraftSchoolId={schoolId} taxonomy={taxonomy}
        initialPathId={draft.pathId} initialSubjectId={draft.subjectId} initialAccessType="private"
        lockScope isAdmin={false} embedded getCsrfToken={getCsrfToken} onCancel={onClose} onSaved={onSaved} /></Suspense>}
  </dialog>;
}
