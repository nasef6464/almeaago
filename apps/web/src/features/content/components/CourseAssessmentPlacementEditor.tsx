import { useEffect, useState } from 'react';
import type { CourseAssessmentOptions } from '../hooks/useCourseAssessmentOptions';
import { useCourseAssessmentAuthoring } from '../hooks/useCourseAssessmentAuthoring';
import { CourseAssessmentAuthoringActions, CourseAssessmentAuthoringEditor, type CourseAssessmentAuthoringContext } from './CourseAssessmentAuthoringPanel';
import { CourseAssessmentSearch } from './CourseAssessmentSearch';
import { assessmentPlacementClient } from '../../assessment/api/assessment-placement-client';
import type { AssessmentPlacement, AssessmentPlacementAccessType, AssessmentSummary } from '../../assessment/api/assessment-types';

type Props = { authoring?: CourseAssessmentAuthoringContext; initialLessonId?: string; picker?: CourseAssessmentOptions; courseId: string; pathId: string; subjectId: string; courseReady: boolean; assessments: AssessmentSummary[]; lessons: { id:string; title:string }[]; getCsrfToken(): Promise<string> };
const equalId = (a: string, b: string) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

async function loadCoursePlacements(assessmentId: string, courseId: string, pathId: string, subjectId: string, lessonId: string, signal?: AbortSignal) {
  const all: AssessmentPlacement[] = [];
  let version: number | null = null;
  for (let page = 1; page <= 100; page++) {
    const result = await assessmentPlacementClient.staffList(assessmentId, page, 100, signal);
    if (!Array.isArray(result.items)) throw new Error('تعذر قراءة مواضع الاختبار.');
    if (typeof result.publishedVersion !== 'number' || !Number.isInteger(result.publishedVersion) || result.publishedVersion < 1) throw new Error('تعذر تأكيد الإصدار المنشور للاختبار.');
    if (page === 1) version = result.publishedVersion;
    else if (version !== result.publishedVersion) throw new Error('تغير الإصدار المنشور أثناء التحميل. أعد المحاولة.');
    all.push(...result.items);
    if (!result.hasMore) return { version, items: all.filter(row => row.slot === 'course' && equalId(row.assessmentId, assessmentId) && equalId(row.courseId, courseId) && equalId(row.pathId, pathId) && equalId(row.subjectId, subjectId) && !row.topicId && (lessonId ? equalId(row.lessonId, lessonId) : !row.lessonId)) };
  }
  throw new Error('عدد مواضع الاختبار كبير؛ أدر المواضع من مركز الاختبارات.');
}

// Placement writes belong to Assessment; course presentation is not an access grant.
export function CourseAssessmentPlacementEditor({ authoring, initialLessonId = '', picker, courseId, pathId, subjectId, courseReady, assessments, lessons, getCsrfToken }: Props) {
  const [assessmentId, setAssessmentId] = useState('');
  const [lessonId, setLessonId] = useState(initialLessonId);
  const [rows, setRows] = useState<AssessmentPlacement[]>([]);
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null);
  const [access, setAccess] = useState<AssessmentPlacementAccessType>('inherit');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const author = useCourseAssessmentAuthoring(authoring?.actorId || '', courseId, pathId, subjectId);
  const options = author.published && !assessments.some(item => item.id === author.published?.id) ? [author.published, ...assessments] : assessments;
  const selectedItem = options.find(item => item.id === assessmentId && item.isPublished);
  const selected = Boolean(selectedItem);
  const practice = selectedItem?.normalMode === 'practice';
  const currentRows = rows.filter(row => row.assessmentVersion === publishedVersion);
  const historicalRows = rows.filter(row => row.assessmentVersion !== publishedVersion);
  const validLesson = !lessonId || lessons.some(lesson => lesson.id === lessonId);
  useEffect(() => {
    setRows([]); setPublishedVersion(null); setLoaded(false); setError('');
    if (!selected) { setAssessmentId(''); setBusy(false); return; }
    const controller = new AbortController();
    setBusy(true);
    loadCoursePlacements(assessmentId, courseId, pathId, subjectId, lessonId, controller.signal).then(({ items, version }) => {
      if (controller.signal.aborted) return;
      setRows(items);
      setPublishedVersion(version);
      setLoaded(true);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل مواضع الاختبار.'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [assessmentId, courseId, pathId, subjectId, lessonId, revision, selected, selectedItem?.revision]);
  async function create() {
    if (!courseReady || !validLesson || !selected || !loaded || publishedVersion === null || currentRows.length || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await assessmentPlacementClient.create(assessmentId, { slot: 'course', expectedPublishedVersion: publishedVersion, pathId, subjectId, courseId, lessonId, topicId: '', accessType: access, isVisible: true, sortOrder: 0 }, await getCsrfToken());
      setNotice('تم تفعيل موضع الاختبار بنجاح.'); setRevision(value => value + 1);
      if (author.receipt?.id === assessmentId && author.receipt.lessonId === lessonId) picker?.reload();
    } catch (cause) {
      const status = (cause as { status?: number })?.status;
      const reason = cause instanceof Error ? cause.message : 'تعذر ربط الاختبار بالدورة.';
      if (status === undefined || status === 409 || status >= 500) {
        try {
          const { items, version } = await loadCoursePlacements(assessmentId, courseId, pathId, subjectId, lessonId);
          setRows(items); setPublishedVersion(version); setLoaded(true);
          const current = items.filter(row => row.assessmentVersion === version);
          if (version === publishedVersion && current.length === 1 && current[0].id && current[0].accessType === access && current[0].isVisible && current[0].sortOrder === 0) {
            setNotice('تم تأكيد ربط الاختبار من الموضع المحفوظ.');
          } else if (version !== publishedVersion) {
            setError('تغير الإصدار المنشور أثناء الربط؛ تحقق من موضع الإصدار الحالي قبل المتابعة.');
          } else if (current.length) {
            setError('يوجد موضع محفوظ بإعدادات مختلفة. راجع إعداداته دون إنشاء نسخة أخرى.');
          } else setError(reason);
        } catch { setError(reason); }
      } else setError(reason);
    }
    finally { setSaving(false); }
  }
  async function update(row: AssessmentPlacement, nextAccess: AssessmentPlacementAccessType, visible: boolean) {
    if (saving || !selected || !loaded || row.assessmentVersion !== publishedVersion) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await assessmentPlacementClient.patch(row, nextAccess, visible, row.sortOrder, await getCsrfToken());
      setRows(previous => previous.map(item => item.id === row.id ? result.placement : item));
      setNotice('تم تحديث موضع الاختبار.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحديث موضع الاختبار.'); setRevision(value => value + 1); }
    finally { setSaving(false); }
  }
  if (authoring && author.editing) return <CourseAssessmentAuthoringEditor author={authoring} model={author} pathId={pathId} subjectId={subjectId} getCsrfToken={getCsrfToken} />;
  return <section className="space-y-4 rounded-3xl border border-indigo-100 bg-white p-5 shadow-sm">
    <div><h2 className="text-lg font-black">تفعيل اختبارات وتدريبات الدورة</h2><p className="mt-1 text-sm text-gray-600">اختر اختبارًا أو تدريبًا منشورًا للتحكم في ظهوره وصلاحية الدخول إليه في هذه الدورة.</p></div>
    {!courseReady && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">اعتمد الدورة وانشرها وأظهرها أولًا، ثم فعّل الاختبارات والتدريبات هنا.</p>}
    {authoring && <CourseAssessmentAuthoringActions model={author} lessonId={lessonId} validLesson={validLesson} disabled={saving || busy} onSelect={(id, target) => { if (id === assessmentId && target === lessonId) { setRevision(value => value + 1); return; } setRows([]); setLoaded(false); setAssessmentId(id); setLessonId(target); setNotice(''); }} />}
    {picker && <CourseAssessmentSearch picker={picker} disabled={saving} />}
    <label className="block text-sm font-bold">الاختبار
      <select aria-label="اختبار الدورة" disabled={saving || picker?.loading} value={selected ? assessmentId : ''} onChange={event => { if (event.target.value === assessmentId) return; setRows([]); setLoaded(false); setAssessmentId(event.target.value); setNotice(''); }} className="mt-1 w-full rounded-xl border p-3">
        <option value="">اختر اختبارًا أو تدريبًا منشورًا</option>{options.filter(item => item.isPublished).map(item => <option key={item.id} value={item.id}>{item.title} — {item.kind === 'mock' ? 'محاكي قياس' : item.normalMode === 'practice' ? 'تدريب' : 'اختبار'}</option>)}
      </select>
    </label>
    <label className="block text-sm font-bold">مكان ظهور الاختبار
      <select aria-label="مكان الاختبار في الدورة" disabled={saving} value={lessonId} onChange={event => { if (event.target.value === lessonId) return; setRows([]); setLoaded(false); setLessonId(event.target.value); setNotice(''); }} className="mt-1 w-full rounded-xl border p-3">
        <option value="">الدورة كاملة</option>{lessons.map(lesson => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
      </select>
    </label>
    {!validLesson && <p role="alert" className="text-sm text-red-700">الدرس المختار لم يعد مرتبطًا بقسم نشط. اختر درسًا صالحًا.</p>}
    {lessonId && <p className="text-xs text-gray-600">يجب أن يكون الدرس معتمدًا وظاهرًا ومضافًا لقسم نشط في الدورة.</p>}
    {busy && <p role="status">جاري تحميل مواضع الاختبار...</p>}
    {error && <p role="alert" className="text-sm font-bold text-red-700">{error} <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>إعادة المحاولة</button></p>}
    {notice && <p role="status" className="text-sm font-bold text-emerald-700">{notice}</p>}
    {selected && loaded && publishedVersion !== null && <p className="text-sm font-bold">الإصدار المنشور: {publishedVersion}</p>}
    {selected && loaded && publishedVersion !== null && currentRows.length === 0 && <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-bold">صلاحية الاختبار <select aria-label="صلاحية الاختبار الجديد" value={access} onChange={event => setAccess(event.target.value as AssessmentPlacementAccessType)} className="block rounded-xl border p-2"><option value="inherit">حسب إعداد الاختبار</option><option value="free">مجاني</option><option value="paid">مدفوع</option><option value="package">ضمن باقة</option></select></label><button type="button" disabled={!courseReady || !validLesson || saving} onClick={() => void create()} className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white disabled:opacity-50">{practice ? 'تفعيل التدريب في الدورة' : 'تفعيل الاختبار في الدورة'}</button></div>}
    {selected && loaded && historicalRows.map(row => <p key={row.id} className="rounded-xl bg-gray-100 p-3 text-sm text-gray-600">الإصدار السابق {row.assessmentVersion} — موضع محفوظ للتاريخ، غير متاح للطلاب.</p>)}
    {selected && loaded && currentRows.map(row => <div key={row.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3"><span className="font-bold">{row.isVisible ? 'ظاهر للطلاب' : 'مخفي عن الطلاب'}</span><label className="text-sm">الصلاحية <select aria-label="صلاحية الاختبار المرتبط" disabled={saving} value={row.accessType} onChange={event => void update(row, event.target.value as AssessmentPlacementAccessType, row.isVisible)} className="rounded-xl border p-2"><option value="inherit">حسب إعداد الاختبار</option><option value="free">مجاني</option><option value="paid">مدفوع</option><option value="package">ضمن باقة</option></select></label><button type="button" disabled={saving} onClick={() => void update(row, row.accessType, !row.isVisible)} className="rounded-xl border px-4 py-2 font-bold">{row.isVisible ? 'إخفاء الاختبار' : 'إظهار الاختبار'}</button></div>)}
  </section>;
}
