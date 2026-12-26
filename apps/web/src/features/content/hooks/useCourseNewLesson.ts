import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { contentClient } from '../api/content-client';
import type { CourseDetail, CourseModule, CreateLessonInput, LessonDetail, LessonSummary } from '../api/content-types';
import { matchesUncertainCreation, readUncertainCreation, type UncertainCreation } from './lessonCreationRecovery';
import { sortModules } from '../utils/courseEditorHelpers';

type PendingLesson = { moduleId: string; lessonId: string; title: string };
type Args = {
  actorId: string;
  courseId: string;
  course: CourseDetail | null;
  applyCourse: (course: CourseDetail) => void;
  setModules: Dispatch<SetStateAction<CourseModule[]>>;
  getCsrfToken(): Promise<string>;
  setMutating(value: boolean): void;
  setError(value: string): void;
  setNotice(value: string): void;
  onChanged(): void;
};

function readPending(key: string): PendingLesson | null {
  try {
    const row: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!row || typeof row !== 'object') return null;
    const record = row as Record<string, unknown>;
    if (typeof record.moduleId !== 'string' || typeof record.lessonId !== 'string' || typeof record.title !== 'string') return null;
    return { moduleId: record.moduleId, lessonId: record.lessonId, title: record.title };
  } catch { return null; }
}

// Creating a lesson and composing a course are different existing API writes.
// Preserve the acknowledged lesson ID across linking failures/reloads, and
// retry only the placement after re-reading current course scope and revision.
export function useCourseNewLesson({ actorId, courseId, course, applyCourse, setModules, getCsrfToken, setMutating, setError, setNotice, onChanged }: Args) {
  const storageKey = `course-pending-lesson:${actorId}:${courseId}`;
  const uncertainKey = `course-uncertain-create:${actorId}:${courseId}`;
  const [creationState, setCreationState] = useState({ key: storageKey, moduleId: '' });
  const creatingModuleId = creationState.key === storageKey ? creationState.moduleId : '';
  const setCreatingModuleId = (moduleId: string) => setCreationState({ key: storageKey, moduleId });
  const [pendingState, setPendingState] = useState(() => ({ key: storageKey, row: readPending(storageKey) }));
  const pending = pendingState.key === storageKey ? pendingState.row : null;
  const setPending = (row: PendingLesson | null) => setPendingState({ key: storageKey, row });
  const [uncertainState, setUncertainState] = useState(() => ({ key: uncertainKey, row: readUncertainCreation(uncertainKey) }));
  const uncertain = uncertainState.key === uncertainKey ? uncertainState.row : null;
  const setUncertain = (row: UncertainCreation | null) => setUncertainState({ key: uncertainKey, row });
  const [candidates, setCandidates] = useState<LessonSummary[]>([]);
  const [candidate, setCandidate] = useState<LessonDetail | null>(null);
  const [inspection, setInspection] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [inspectionError, setInspectionError] = useState('');
  const [more, setMore] = useState(false);
  const canAbandon = Boolean(uncertain && !pending && !creatingModuleId && course?.pathId === uncertain.pathId &&
    course.subjectId === uncertain.subjectId && inspection === 'done' && !inspectionError && !more && !candidates.length);
  const inspectionRequest = useRef<AbortController | null>(null);
  const linking = useRef(false);
  useEffect(() => {
    setCreationState({ key: storageKey, moduleId: '' });
    setPendingState({ key: storageKey, row: readPending(storageKey) });
    setUncertainState({ key: uncertainKey, row: readUncertainCreation(uncertainKey) });
    setCandidates([]); setCandidate(null); setInspection('idle'); setInspectionError(''); setMore(false);
    return () => inspectionRequest.current?.abort();
  }, [storageKey, uncertainKey]);

  function onCreateDispatched(input: CreateLessonInput) {
    if (uncertain || !creatingModuleId) throw new Error('يجب التحقق من محاولة الإنشاء السابقة أولًا.');
    const row: UncertainCreation = { moduleId: creatingModuleId, title: input.title, pathId: input.pathId, subjectId: input.subjectId, type: input.type, startedAt: new Date().toISOString() };
    try {
      if (sessionStorage.getItem(uncertainKey)) throw new Error('previous creation journal exists');
      sessionStorage.setItem(uncertainKey, JSON.stringify(row));
    }
    catch { throw new Error('تعذر حفظ نقطة الاسترداد؛ لم يُرسل طلب إنشاء الدرس.'); }
    setCandidates([]); setCandidate(null); setInspection('idle'); setInspectionError(''); setMore(false);
    setUncertain(row);
  }
  function onCreateRejected() {
    setUncertain(null);
    try { sessionStorage.removeItem(uncertainKey); } catch { /* fail closed on a later reload */ }
  }
  async function inspect() {
    if (!uncertain || !course || inspection === 'loading') return;
    setCreatingModuleId('');
    setCandidates([]); setCandidate(null); setInspectionError(''); setMore(false); setInspection('loading');
    inspectionRequest.current?.abort();
    const controller = new AbortController();
    inspectionRequest.current = controller;
    try {
      if (course.pathId !== uncertain.pathId || course.subjectId !== uncertain.subjectId) throw new Error('تغير نطاق الدورة؛ راجع مركز الدروس في النطاق السابق.');
      const items: LessonSummary[] = [];
      let hasMore = false;
      // Search API limits UTF-8 bytes; 40 Unicode code points fit its bound.
      const search = Array.from(uncertain.title).slice(0, 40).join('');
      for (let page = 1; page <= 3; page += 1) {
        const result = await contentClient.lessons({ pathId: uncertain.pathId, subjectId: uncertain.subjectId, search, page, limit: 50 }, controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(result.items) || typeof result.hasMore !== 'boolean') throw new Error('تعذر التأكد من اكتمال نتائج البحث.');
        for (const row of result.items) if (matchesUncertainCreation(row, uncertain) && !items.some(item => item.id === row.id)) items.push(row);
        hasMore = result.hasMore;
        if (!hasMore) break;
      }
      setMore(hasMore); setCandidates(items); setInspection('done');
    } catch (cause) {
      if (!controller.signal.aborted) { setInspectionError(cause instanceof Error ? cause.message : 'تعذر فحص الدروس'); setInspection('error'); }
    }
  }
  function abandonUncertain() {
    if (!canAbandon || !uncertain) return;
    try {
      const current = readUncertainCreation(uncertainKey);
      if (!current || JSON.stringify(current) !== JSON.stringify(uncertain)) throw new Error('creation receipt changed');
      sessionStorage.removeItem(uncertainKey);
    } catch {
      setInspectionError('تعذر إزالة نقطة الاسترداد بأمان؛ أعد الفحص.');
      setInspection('error');
      return;
    }
    setUncertain(null); setCandidates([]); setCandidate(null); setInspection('idle'); setMore(false);
    setError('');
    setNotice('لم يُؤكد حفظ المحاولة السابقة. راجع مركز الدروس مرة أخرى قبل إنشاء درس جديد؛ قد يكتمل الطلب السابق لاحقًا.');
  }
  async function previewCandidate(id: string) {
    if (!uncertain || !candidates.some(item => item.id === id)) return;
    inspectionRequest.current?.abort();
    const controller = new AbortController();
    inspectionRequest.current = controller;
    setCandidate(null); setInspectionError('');
    try {
      const { lesson } = await contentClient.lesson(id, controller.signal);
      if (controller.signal.aborted) return;
      if (lesson.id !== id || !matchesUncertainCreation(lesson, uncertain) || lesson.createdBy !== actorId) {
        throw new Error('لم يتم التحقق من أن هذا الدرس يطابق محاولتك؛ لن يتم ربطه.');
      }
      setCandidate(lesson);
    } catch (cause) { if (!controller.signal.aborted) setInspectionError(cause instanceof Error ? cause.message : 'تعذر معاينة الدرس'); }
  }
  function confirmCandidate() {
    if (!uncertain || !candidate || !course || course.pathId !== uncertain.pathId || course.subjectId !== uncertain.subjectId || !matchesUncertainCreation(candidate, uncertain) || candidate.createdBy !== actorId) return;
    if (savePending({ moduleId: uncertain.moduleId, lessonId: candidate.id, title: candidate.title })) onCreateRejected();
    setCandidates([]);setCandidate(null);setInspection('idle');
    setNotice('تم اختيار درس موجود بعد التحقق منه؛ يمكنك ربطه بالقسم دون إنشاء نسخة جديدة.');
  }
  function savePending(row: PendingLesson | null) {
    setPending(row);
    try {
      if (row) sessionStorage.setItem(storageKey, JSON.stringify(row));
      else sessionStorage.removeItem(storageKey);
      return true;
    } catch { return false; /* In-memory recovery remains available in this editor. */ }
  }
  function begin(moduleId: string) {
    if (pending || uncertain) return;
    setCreatingModuleId(moduleId);
    setError('');
    setNotice('');
  }
  function onPersisted(lesson: LessonDetail) {
    if (creatingModuleId && savePending({ moduleId: creatingModuleId, lessonId: lesson.id, title: lesson.title })) onCreateRejected();
  }
  function onSaved(lesson: LessonDetail) {
    if (!creatingModuleId) return;
    onPersisted(lesson);
    setCreatingModuleId('');
    setNotice('تم حفظ الدرس في مركز الدروس. اربطه بالقسم عندما تكون جاهزًا.');
  }
  function dismiss() {
    if (linking.current) return;
    savePending(null);
    onCreateRejected();
    setError('');
    setNotice('الدرس المحفوظ باقٍ في مركز الدروس؛ يمكنك ربطه لاحقًا.');
  }
  async function attach() {
    if (!pending || !course || linking.current) return;
    linking.current = true;
    setMutating(true);
    setError('');
    setNotice('');
    try {
      const [{ course: latest }, { modules }, { lesson }] = await Promise.all([
        contentClient.course(courseId), contentClient.courseModules(courseId), contentClient.lesson(pending.lessonId),
      ]);
      if (latest.id !== courseId || lesson.id !== pending.lessonId) throw new Error('تعذر التحقق من الدورة والدرس المحفوظ.');
      applyCourse(latest);
      setModules(sortModules(modules));
      const module = modules.find(item => item.id === pending.moduleId && item.status === 'active');
      if (!module || latest.pathId !== lesson.pathId || latest.subjectId !== lesson.subjectId) {
        throw new Error('لم يعد القسم أو نطاق الدرس مطابقًا للدورة. الدرس باقٍ في مركز الدروس.');
      }
      if (!module.lessons.some(placement => placement.lessonId === lesson.id)) {
        if (latest.workflowStatus === 'approved' || latest.workflowStatus === 'archived' || lesson.workflowStatus === 'archived') {
          throw new Error('حالة الدورة أو الدرس لا تسمح بالربط حاليًا.');
        }
        const sortOrder = Math.max(0, ...module.lessons.map(item => item.sortOrder)) + 1;
        const { courseRevision } = await contentClient.placeCourseLesson(courseId, module.id, lesson.id, { expectedRevision: latest.revision, sortOrder, isPreview: false }, await getCsrfToken());
        applyCourse({ ...latest, revision: courseRevision });
        const result = await contentClient.courseModules(courseId);
        if (!result.modules.some(item => item.id === module.id && item.lessons.some(placement => placement.lessonId === lesson.id))) {
          throw new Error('تعذر تأكيد ربط الدرس.');
        }
        setModules(sortModules(result.modules));
      }
      savePending(null);
      onCreateRejected();
      setNotice('تم ربط الدرس المحفوظ بالقسم بنجاح.');
      onChanged();
    } catch (cause) {
      setError(`الدرس محفوظ بالفعل، وتعذر تأكيد ربطه بالقسم. ${cause instanceof Error ? cause.message : ''} أعد محاولة الربط فقط دون إنشاء درس آخر.`);
    } finally {
      linking.current = false;
      setMutating(false);
    }
  }
  return { creatingModuleId, pending, uncertain, candidates, candidate, inspection, inspectionError, more, canAbandon, abandonUncertain, inspect, previewCandidate, confirmCandidate, onCreateDispatched, onCreateRejected, begin, cancel: () => setCreatingModuleId(''), onSaved, onPersisted, attach, dismiss };
}
