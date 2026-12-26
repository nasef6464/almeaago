import { useEffect, useState } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentDetail } from '../../assessment/api/assessment-types';

export type CourseAssessmentMode = 'practice' | 'exam';
type Receipt = { lessonId: string; id: string; code: string; mode: CourseAssessmentMode };
type Editing = { lessonId: string; mode: CourseAssessmentMode; id?: string; retryCode?: string };
const keyFor = (actorId: string, courseId: string) => `course-assessment-authoring:${actorId}:${courseId}`;
function read(key: string): Receipt | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(key) || 'null') as Receipt | null;
    return r && typeof r.lessonId === 'string' && typeof r.id === 'string' && typeof r.code === 'string' &&
      (r.id || r.code) && ['practice', 'exam'].includes(r.mode) ? r : null;
  } catch { return null; }
}
export function useCourseAssessmentAuthoring(actorId: string, courseId: string, pathId: string, subjectId: string) {
  const key = keyFor(actorId, courseId);
  const [receipt, setReceipt] = useState<Receipt | null>(() => actorId ? read(key) : null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [detail, setDetail] = useState<AssessmentDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [absent, setAbsent] = useState(false);
  const [revision, setRevision] = useState(0);
  const scoped = (item: AssessmentDetail) => item.version?.pathId === pathId && item.version?.subjectId === subjectId;
  function store(next: Receipt | null) {
    setReceipt(next);
    try { if (next) sessionStorage.setItem(key, JSON.stringify(next)); else sessionStorage.removeItem(key); } catch { /* Receipt also remains in this component. */ }
  }
  useEffect(() => {
    if (!actorId || !receipt || editing) return;
    const controller = new AbortController();
    setBusy(true); setError(''); setDetail(null); setAbsent(false);
    (async () => {
      let id = receipt.id;
      if (!id) {
        // POST may have committed before transport failed. Never POST another
        // definition from this course until the original code is reconciled.
        let complete = false;
        for (let page = 1; page <= 100; page++) {
          const result = await assessmentClient.list({ pathId, subjectId, search: receipt.code, page, limit: 50 }, controller.signal);
          const matches = result.items.filter(item => item.code === receipt.code && item.pathId === pathId && item.subjectId === subjectId);
          if (matches.length > 1) throw new Error('تعذر تحديد الاختبار المحفوظ بالكود.');
          if (matches.length === 1) { id = matches[0].id; break; }
          if (!result.hasMore) { complete = true; break; }
        }
        if (!id && complete) return null;
        if (!id) throw new Error('لم يكتمل التحقق من الكود. حاول تحديث الحالة قبل إعادة الإنشاء.');
      }
      const { assessment } = await assessmentClient.get(id, controller.signal);
      if (assessment.id !== id || assessment.version?.pathId !== pathId || assessment.version?.subjectId !== subjectId) throw new Error('نطاق الاختبار المحفوظ لا يطابق الدورة.');
      return assessment;
    })().then(item => {
      if (controller.signal.aborted) return;
      if (!item) { setAbsent(true); return; }
      setDetail(item);
      if (!receipt.id) {
        const next = { ...receipt, id: item.id };
        setReceipt(next);
        try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* in-memory fallback */ }
      }
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل الاختبار المحفوظ.'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [actorId, receipt, editing, key, pathId, subjectId, revision]);
  function begin(mode: CourseAssessmentMode, lessonId: string) {
    if (receipt || editing || !actorId) return;
    setEditing({ mode, lessonId });
  }
  function remember(item: AssessmentDetail) {
    if (!editing || !scoped(item) || !item.id) return;
    store({ id: item.id, code: item.code, lessonId: editing.lessonId, mode: editing.mode });
  }
  function uncertain(code: string) {
    if (editing && code) store({ id: '', code, lessonId: editing.lessonId, mode: editing.mode });
  }
  function finish(item: AssessmentDetail) { remember(item); setEditing(null); }
  const published = detail?.workflowStatus === 'approved' && detail.isPublished && detail.isVisible && scoped(detail) ? { ...detail, normalMode: detail.version.normalMode } : null;
  function resume() {
    if (!receipt?.id || !detail || busy || error) return;
    setEditing({ id: receipt.id, mode: receipt.mode, lessonId: receipt.lessonId });
  }
  function retrySameCode() {
    if (!receipt || receipt.id || !receipt.code || !absent || busy || error || editing) return;
    setEditing({ lessonId: receipt.lessonId, mode: receipt.mode, retryCode: receipt.code });
  }
  return { receipt, editing, detail, error, busy, absent, published, begin, remember, uncertain, finish, resume, retrySameCode, cancel: () => setEditing(null), reload: () => setRevision(v => v + 1), clear: () => { setDetail(null); store(null); } };
}
export type CourseAssessmentAuthoring = ReturnType<typeof useCourseAssessmentAuthoring>;
