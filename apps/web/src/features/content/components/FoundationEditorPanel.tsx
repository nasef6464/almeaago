import { ArrowRight, Eye, EyeOff, FileText, Link2, Loader2, Lock, Save, Target, Trash2, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';

import { assessmentClient } from '../../assessment/api/assessment-client';
import { assessmentPlacementClient } from '../../assessment/api/assessment-placement-client';
import type { AssessmentSummary, StaffAssessmentPlacement } from '../../assessment/api/assessment-types';
import { contentClient } from '../api/content-client';
import type {
  CreateFoundationTopicInput,
  FoundationPlacements,
  FoundationTopicDetail,
  FoundationTopicStatus,
  FoundationTopicSummary,
  LibrarySummary,
  LessonSummary,
  TaxonomyCore,
  TaxonomyFull,
  UpdateFoundationTopicInput,
} from '../api/content-types';

interface FoundationEditorPanelProps {
  topicId?: string;
  coreTaxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  initialParentTopic?: FoundationTopicSummary;
  getCsrfToken(): Promise<string>;
  onCancel(): void;
  onSaved(): void;
}

export function FoundationEditorPanel({
  topicId,
  coreTaxonomy,
  initialPathId,
  initialSubjectId,
  initialParentTopic,
  getCsrfToken,
  onCancel,
  onSaved,
}: FoundationEditorPanelProps) {
  const editing = Boolean(topicId);
  const [topic, setTopic] = useState<FoundationTopicDetail | null>(null);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>({ ...coreTaxonomy, skills: [] });
  const [taxonomyReady, setTaxonomyReady] = useState(false);
  const [placements, setPlacements] = useState<FoundationPlacements>({ lessons: [], libraryItems: [] });
  const [topicOptions, setTopicOptions] = useState<FoundationTopicSummary[]>([]);
  const [lessonOptions, setLessonOptions] = useState<LessonSummary[]>([]);
  const [libraryOptions, setLibraryOptions] = useState<LibrarySummary[]>([]);
  const [assessmentOptions, setAssessmentOptions] = useState<AssessmentSummary[]>([]);
  const [practicePlacements, setPracticePlacements] = useState<StaffAssessmentPlacement[]>([]);
  const [topicHasMore, setTopicHasMore] = useState(false);
  const [lessonHasMore, setLessonHasMore] = useState(false);
  const [libraryHasMore, setLibraryHasMore] = useState(false);
  const [assessmentHasMore, setAssessmentHasMore] = useState(false);
  const [topicSearch, setTopicSearch] = useState('');
  const [lessonSearch, setLessonSearch] = useState('');
  const [librarySearch, setLibrarySearch] = useState('');
  const [assessmentSearch, setAssessmentSearch] = useState('');
  const [debouncedTopicSearch, setDebouncedTopicSearch] = useState('');
  const [debouncedLessonSearch, setDebouncedLessonSearch] = useState('');
  const [debouncedLibrarySearch, setDebouncedLibrarySearch] = useState('');
  const [debouncedAssessmentSearch, setDebouncedAssessmentSearch] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [selectedLibraryId, setSelectedLibraryId] = useState('');
  const [selectedAssessmentId, setSelectedAssessmentId] = useState('');
  const [showStudentPreview, setShowStudentPreview] = useState(false);
  const [previewTab, setPreviewTab] = useState<'lessons' | 'quizzes' | 'support'>('lessons');
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const errorRef = useRef<HTMLDivElement | null>(null);

  function reportError(message: string) {
    setError(message);
    window.requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      errorRef.current?.focus({ preventScroll: true });
    });
  }
  const [pathId, setPathId] = useState(initialPathId);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [parentTopicId, setParentTopicId] = useState(
    initialParentTopic?.pathId === initialPathId && initialParentTopic.subjectId === initialSubjectId
      ? initialParentTopic.id : '',
  );
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [status, setStatus] = useState<FoundationTopicStatus>('active');
  const [isVisible, setIsVisible] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [skillIds, setSkillIds] = useState<string[]>([]);

  function applyTopic(row: FoundationTopicDetail) {
    setTopic(row);
    setPathId(row.pathId);
    setSubjectId(row.subjectId);
    setParentTopicId(row.parentTopicId || '');
    setCode(row.code);
    setTitle(row.title);
    setDescription(row.description || '');
    setSortOrder(row.sortOrder);
    setStatus(row.status as FoundationTopicStatus);
    setIsVisible(row.isVisible);
    setIsLocked(row.isLocked);
    setSkillIds(row.skillIds || []);
  }

  useEffect(() => {
    const controller = new AbortController();
    contentClient.taxonomyFull(controller.signal)
      .then((result) => {
        setTaxonomy(result);
        setTaxonomyReady(true);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل المهارات.');
      });
    if (topicId) {
      Promise.all([
        contentClient.foundationTopic(topicId, controller.signal),
        contentClient.foundationPlacements(topicId, controller.signal),
      ])
        .then(([topicResult, placementResult]) => {
          applyTopic(topicResult.topic);
          setPlacements(placementResult.placements);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'تعذر تحميل موضوع التأسيس.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }
    return () => controller.abort();
  }, [topicId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedTopicSearch(topicSearch.trim());
      setDebouncedLessonSearch(lessonSearch.trim());
      setDebouncedLibrarySearch(librarySearch.trim());
      setDebouncedAssessmentSearch(assessmentSearch.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [assessmentSearch, librarySearch, lessonSearch, topicSearch]);

  useEffect(() => {
    if (!pathId || !subjectId) {
      setTopicOptions([]);
      setTopicHasMore(false);
      return;
    }
    const controller = new AbortController();
    contentClient
      .foundation(
        { page: 1, limit: 50, pathId, subjectId, search: debouncedTopicSearch },
        controller.signal,
      )
      .then((result) => {
        setTopicOptions(result.items.filter((item) => item.id !== topicId));
        setTopicHasMore(result.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل موضوعات التأسيس.');
        }
      });
    return () => controller.abort();
  }, [debouncedTopicSearch, pathId, subjectId, topicId]);

  useEffect(() => {
    if (!pathId || !subjectId) {
      setLessonOptions([]);
      setLessonHasMore(false);
      return;
    }
    const controller = new AbortController();
    contentClient
      .lessons(
        { page: 1, limit: 50, pathId, subjectId, search: debouncedLessonSearch },
        controller.signal,
      )
      .then((result) => {
        setLessonOptions(result.items);
        setLessonHasMore(result.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل دروس التأسيس.');
        }
      });
    return () => controller.abort();
  }, [debouncedLessonSearch, pathId, subjectId]);

  useEffect(() => {
    if (!pathId || !subjectId) {
      setLibraryOptions([]);
      setLibraryHasMore(false);
      return;
    }
    const controller = new AbortController();
    contentClient
      .library(
        { page: 1, limit: 50, pathId, subjectId, search: debouncedLibrarySearch },
        controller.signal,
      )
      .then((result) => {
        setLibraryOptions(result.items);
        setLibraryHasMore(result.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل عناصر مكتبة التأسيس.');
        }
      });
    return () => controller.abort();
  }, [debouncedLibrarySearch, pathId, subjectId]);

  useEffect(() => {
    if (!pathId || !subjectId) {
      setAssessmentOptions([]);
      setAssessmentHasMore(false);
      return;
    }
    const controller = new AbortController();
    assessmentClient
      .list(
        { page: 1, limit: 50, pathId, subjectId, workflowStatus: 'approved', search: debouncedAssessmentSearch },
        controller.signal,
      )
      .then((result) => {
        setAssessmentOptions(result.items);
        setAssessmentHasMore(result.hasMore);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل تدريبات التأسيس.');
        }
      });
    return () => controller.abort();
  }, [debouncedAssessmentSearch, pathId, subjectId]);

  async function fetchAllTopicPracticePlacements(targetTopicId: string, signal?: AbortSignal): Promise<StaffAssessmentPlacement[]> {
    const collected: StaffAssessmentPlacement[] = [];
    let page = 1;
    let hasMore = true;
    while (hasMore) {
      const res = await assessmentPlacementClient.staffByTopic('foundation', targetTopicId, page, 100, signal);
      collected.push(...(res.items || []));
      hasMore = Boolean(res.hasMore);
      page += 1;
      if (page > 20) break;
    }
    return collected;
  }

  useEffect(() => {
    if (!topicId) {
      setPracticePlacements([]);
      return;
    }
    const controller = new AbortController();
    fetchAllTopicPracticePlacements(topicId, controller.signal)
      .then((items) => setPracticePlacements(items))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل التدريبات القصيرة المرتبطة.');
        }
      });
    return () => controller.abort();
  }, [topicId]);

  const subjects = useMemo(() => taxonomy.subjects.filter((subject) => !pathId || subject.pathId === pathId), [pathId, taxonomy.subjects]);
  const skills = useMemo(() => taxonomy.skills.filter((skill) => skill.subjectId === subjectId), [subjectId, taxonomy.skills]);
  const selectedParentOutsidePage = initialParentTopic?.id === parentTopicId
    && initialParentTopic.pathId === pathId && initialParentTopic.subjectId === subjectId
    && !topicOptions.some((item) => item.id === parentTopicId)
    ? initialParentTopic : undefined;

  useEffect(() => {
    // The topic detail may arrive before the full skill catalog.
    // Do not erase persisted relationships during this loading window.
    // The taxonomy can resolve before the edited topic detail. Do not run
    // relationship cleanup against the empty initial subject during hydration.
    if (!taxonomyReady || (editing && !topic)) return;
    if (subjectId && !subjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
      setParentTopicId('');
      setSkillIds([]);
    }
  }, [subjectId, subjects, taxonomyReady, editing, topic]);
  useEffect(() => {
    // An effect from the initial empty skill catalog must never erase IDs
    // restored by a concurrently completed topic GET.
    if (!taxonomyReady || (editing && !topic)) return;
    setSkillIds((current) => current.filter((id) => skills.some((skill) => skill.id === id)));
  }, [skills, taxonomyReady, editing, topic]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!taxonomyReady) {
      reportError('تعذر تحميل المهارات. لا يمكن حفظ تعديل قد يفقد الروابط الحالية.');
      return;
    }
    setError('');
    if (!pathId || !subjectId || !code.trim() || !title.trim() || skillIds.length === 0) {
      reportError('أكمل المسار والمادة والكود والعنوان ومهارة واحدة على الأقل.');
      return;
    }
    const base: CreateFoundationTopicInput = {
      pathId,
      subjectId,
      parentTopicId,
      code: code.trim().toUpperCase(),
      title: title.trim(),
      description: description.trim(),
      sortOrder: Math.max(0, Math.trunc(sortOrder || 0)),
      status,
      isVisible,
      isLocked,
      skillIds,
    };
    setSaving(true);
    try {
      const csrf = await getCsrfToken();
      if (topic && topicId) {
        const update: UpdateFoundationTopicInput = { ...base, expectedRevision: topic.revision };
        await contentClient.updateFoundationTopic(topicId, update, csrf);
      } else {
        await contentClient.createFoundationTopic(base, csrf);
      }
      onSaved();
    } catch (cause) {
      reportError(cause instanceof Error ? cause.message : 'تعذر حفظ موضوع التأسيس.');
    } finally {
      setSaving(false);
    }
  }

  async function refreshPlacements() {
    if (!topicId) return;
    const [result, practiceItems] = await Promise.all([
      contentClient.foundationPlacements(topicId),
      fetchAllTopicPracticePlacements(topicId),
    ]);
    setPlacements(result.placements);
    setPracticePlacements(practiceItems);
  }

  async function linkAssessment() {
    if (!topic || !topicId || !selectedAssessmentId || topic.status !== 'active') return;
    setSaving(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await assessmentPlacementClient.create(
        selectedAssessmentId,
        {
          slot: 'foundation',
          accessType: topic.isLocked ? 'package' : 'free',
          pathId: topic.pathId,
          subjectId: topic.subjectId,
          courseId: '',
          lessonId: '',
          topicId,
          isVisible: true,
          sortOrder: practicePlacements.length + 1,
        },
        csrf,
      );
      setSelectedAssessmentId('');
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر ربط التدريب القصير.');
    } finally {
      setSaving(false);
    }
  }

  async function unlinkAssessment(placement: StaffAssessmentPlacement) {
    if (!topic || !topicId || topic.status !== 'active') return;
    setSaving(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      try {
        await assessmentPlacementClient.deletePlacement(placement.placementId, csrf);
      } catch {
        // Placements referenced by historical student attempts are protected by ON DELETE RESTRICT.
        // Fall back to hiding the placement from learners while preserving attempt history.
        const freshCsrf = await getCsrfToken();
        await assessmentPlacementClient.patch(
          { id: placement.placementId, updatedAt: placement.updatedAt },
          placement.accessType,
          false,
          placement.sortOrder,
          freshCsrf,
        );
      }
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إزالة التدريب القصير.');
    } finally {
      setSaving(false);
    }
  }

  async function linkLesson() {
    if (!topic || !topicId || !selectedLessonId || topic.status !== 'active') return;
    setSaving(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.linkFoundationLesson(topicId, selectedLessonId, topic.revision, placements.lessons.length + 1, csrf);
      setTopic({ ...topic, revision: result.topicRevision });
      setSelectedLessonId('');
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر ربط الدرس.');
    } finally {
      setSaving(false);
    }
  }

  async function unlinkLesson(lessonId: string) {
    if (!topic || !topicId || topic.status !== 'active') return;
    setSaving(true);
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.unlinkFoundationLesson(topicId, lessonId, topic.revision, csrf);
      setTopic({ ...topic, revision: result.topicRevision });
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إزالة الدرس.');
    } finally {
      setSaving(false);
    }
  }

  async function linkLibrary() {
    if (!topic || !topicId || !selectedLibraryId || topic.status !== 'active') return;
    setSaving(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.linkFoundationLibraryItem(topicId, selectedLibraryId, topic.revision, placements.libraryItems.length + 1, csrf);
      setTopic({ ...topic, revision: result.topicRevision });
      setSelectedLibraryId('');
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر ربط عنصر المكتبة.');
    } finally {
      setSaving(false);
    }
  }

  async function unlinkLibrary(itemId: string) {
    if (!topic || !topicId || topic.status !== 'active') return;
    setSaving(true);
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.unlinkFoundationLibraryItem(topicId, itemId, topic.revision, csrf);
      setTopic({ ...topic, revision: result.topicRevision });
      await refreshPlacements();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إزالة عنصر المكتبة.');
    } finally {
      setSaving(false);
    }
  }

  const lessonName = (id: string) => lessonOptions.find((item) => item.id === id)?.title || id;
  const libraryName = (id: string) => libraryOptions.find((item) => item.id === id)?.title || id;

  if (loading) return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-gray-500">جاري تحميل التأسيس...</main>;

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <form onSubmit={submit} className="space-y-5">
          <section className="flex flex-col gap-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div><div className="text-xs font-black text-indigo-600">Foundation Manager</div><h1 className="mt-1 text-2xl font-black text-gray-900">{editing ? 'تعديل موضوع التأسيس' : 'إضافة موضوع تأسيس'}</h1><p className="mt-2 text-sm font-medium text-gray-500">التأسيس هيكل مستقل عن الدورات؛ الروابط إلى الدروس والمكتبة تحفظ كعلاقات فقط.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="foundation-student-preview-btn"
                onClick={() => setShowStudentPreview((current) => !current)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-black text-indigo-800"
              >
                {showStudentPreview ? <EyeOff size={18} /> : <Eye size={18} />}
                {showStudentPreview ? 'إخفاء معاينة الطالب' : 'معاينة كما يراه الطالب'}
              </button>
              <button type="button" onClick={onCancel} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-black text-gray-700"><ArrowRight size={18} />رجوع</button>
            </div>
          </section>

          {error ? <div ref={errorRef} role="alert" tabIndex={-1} aria-live="assertive" className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 focus:outline-none">{error}</div> : null}

          <section className="grid gap-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">المسار *</span><select value={pathId} onChange={(event) => { setPathId(event.target.value); setSubjectId(''); setParentTopicId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold"><option value="">اختر المسار</option>{taxonomy.paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}</select></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">المادة *</span><select disabled={!pathId} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setParentTopicId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"><option value="">اختر المادة</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الكود الثابت *</span><input disabled={editing} value={code} maxLength={80} onChange={(event) => setCode(event.target.value.toUpperCase())} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-black uppercase disabled:bg-gray-50" /></label>
            <div className="space-y-2">
              <span className="text-sm font-black text-gray-700">الموضوع الأب</span>
              <input
                value={topicSearch}
                onChange={(event) => setTopicSearch(event.target.value)}
                placeholder="ابحث عن موضوع أب..."
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
              />
              <select value={parentTopicId} onChange={(event) => setParentTopicId(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold">
                <option value="">بدون أب</option>
                {selectedParentOutsidePage ? <option value={selectedParentOutsidePage.id}>{selectedParentOutsidePage.title}</option> : null}
                {topicOptions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
              {topicHasMore ? <p className="text-xs font-bold text-amber-700">هناك نتائج أخرى؛ ضيّق البحث للوصول إليها بدون تحميل القائمة كاملة.</p> : null}
            </div>
            <label className="space-y-2 md:col-span-2"><span className="text-sm font-black text-gray-700">العنوان *</span><input value={title} maxLength={240} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" /></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الترتيب</span><input type="number" min={0} value={sortOrder} onChange={(event) => setSortOrder(Number(event.target.value))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" /></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الحالة</span><select value={status} onChange={(event) => setStatus(event.target.value as FoundationTopicStatus)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold"><option value="active">نشط</option><option value="inactive">غير نشط</option><option value="archived">مؤرشف</option></select></label>
            <label className="space-y-2 md:col-span-2"><span className="text-sm font-black text-gray-700">الوصف</span><textarea rows={5} maxLength={12000} value={description} onChange={(event) => setDescription(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium leading-7" /></label>
          </section>

          <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6"><h2 className="font-black text-gray-900">المهارات *</h2><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{!subjectId ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 sm:col-span-2 lg:col-span-3">اختر المادة أولًا لعرض المهارات المتاحة.</p> : skills.length === 0 ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 sm:col-span-2 lg:col-span-3">لا توجد مهارات مسجلة لهذه المادة؛ اختر مادة أخرى أو أضف مهارة أولًا.</p> : null}{skills.map((skill) => { const checked = skillIds.includes(skill.id); return <label key={skill.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200'}`}><input type="checkbox" checked={checked} onChange={() => setSkillIds((current) => checked ? current.filter((id) => id !== skill.id) : [...current, skill.id])} className="mt-1" /><span className="font-bold text-gray-800">{skill.name}</span></label>; })}</div></section>

          <section className="grid gap-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700"><input type="checkbox" checked={isVisible} onChange={(event) => setIsVisible(event.target.checked)} />ظاهر للمتعلم</label>
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700"><input type="checkbox" checked={isLocked} onChange={(event) => setIsLocked(event.target.checked)} />مغلق حسب الوصول</label>
          </section>

          <div className="flex justify-end"><button type="submit" disabled={saving || !taxonomyReady} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">{saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}{saving ? 'جارٍ الحفظ...' : 'حفظ الموضوع'}</button></div>
        </form>

        {editing && topic ? (
          <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <div><h2 className="text-lg font-black text-gray-900">روابط التأسيس</h2><p className="mt-1 text-sm font-medium text-gray-500">Revision {topic.revision} · الروابط متاحة فقط والموضوع نشط.</p></div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs font-bold leading-6 text-slate-600">
              خيارات الربط تُبحث خادميًا داخل نفس المسار والمادة وبحد أقصى 50 نتيجة لكل قائمة، بدل تحميل كل المحتوى.
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">الدروس</h3>
                <input
                  value={lessonSearch}
                  onChange={(event) => setLessonSearch(event.target.value)}
                  placeholder="ابحث عن درس..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {lessonHasMore ? <p className="text-xs font-bold text-amber-700">هناك دروس أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {placements.lessons.map((placement) => <div key={placement.lessonId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{lessonName(placement.lessonId)}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}</div></div><button type="button" aria-label={`إزالة الدرس: ${lessonName(placement.lessonId)}`} disabled={saving || topic.status !== 'active'} onClick={() => void unlinkLesson(placement.lessonId)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر درسًا للربط" disabled={topic.status !== 'active'} value={selectedLessonId} onChange={(event) => setSelectedLessonId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر درسًا...</option>{lessonOptions.filter((lesson) => !placements.lessons.some((placement) => placement.lessonId === lesson.id)).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}</select><button type="button" aria-label="ربط الدرس" disabled={saving || topic.status !== 'active' || !selectedLessonId} onClick={() => void linkLesson()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>

              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">التدريب القصير</h3>
                <input
                  value={assessmentSearch}
                  onChange={(event) => setAssessmentSearch(event.target.value)}
                  placeholder="ابحث عن اختبار معتمد..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {assessmentHasMore ? <p className="text-xs font-bold text-amber-700">هناك اختبارات أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {practicePlacements.map((placement) => <div key={placement.placementId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{placement.title}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}{(!placement.isVisible || !placement.isPublished || !placement.assessmentVisible || placement.workflowStatus !== 'approved') ? ' · غير ظاهر للمتعلم' : ''}</div></div><button type="button" aria-label={`إزالة التدريب: ${placement.title}`} disabled={saving || topic.status !== 'active' || !placement.isVisible} onClick={() => void unlinkAssessment(placement)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر تدريبًا للربط" disabled={topic.status !== 'active'} value={selectedAssessmentId} onChange={(event) => setSelectedAssessmentId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر تدريبًا...</option>{assessmentOptions.filter((item) => !practicePlacements.some((placement) => placement.assessmentId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button type="button" aria-label="ربط التدريب" disabled={saving || topic.status !== 'active' || !selectedAssessmentId} onClick={() => void linkAssessment()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>

              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">المكتبة</h3>
                <input
                  value={librarySearch}
                  onChange={(event) => setLibrarySearch(event.target.value)}
                  placeholder="ابحث في المكتبة..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {libraryHasMore ? <p className="text-xs font-bold text-amber-700">هناك عناصر أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {placements.libraryItems.map((placement) => <div key={placement.libraryItemId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{libraryName(placement.libraryItemId)}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}</div></div><button type="button" aria-label={`إزالة المكتبة: ${libraryName(placement.libraryItemId)}`} disabled={saving || topic.status !== 'active'} onClick={() => void unlinkLibrary(placement.libraryItemId)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر عنصر مكتبة للربط" disabled={topic.status !== 'active'} value={selectedLibraryId} onChange={(event) => setSelectedLibraryId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر عنصرًا...</option>{libraryOptions.filter((item) => !placements.libraryItems.some((placement) => placement.libraryItemId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button type="button" aria-label="ربط عنصر المكتبة" disabled={saving || topic.status !== 'active' || !selectedLibraryId} onClick={() => void linkLibrary()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>
            </div>
          </section>
        ) : null}

        {showStudentPreview ? (
          <section data-testid="foundation-student-preview" dir="rtl" className="overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-l from-indigo-900 to-[#2e2b70] p-5 text-white">
              <div>
                <div className="text-xs font-bold text-indigo-200">معاينة الطالب · التأسيس</div>
                <h2 className="mt-1 text-xl font-black">{title.trim() || 'موضوع تأسيس بدون عنوان'}</h2>
                {description.trim() ? <p className="mt-1 text-sm text-indigo-100">{description.trim()}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                <span className={`rounded-full px-3 py-1 ${isVisible && status === 'active' ? 'bg-emerald-500/20 text-emerald-100' : 'bg-amber-500/20 text-amber-100'}`}>
                  {status !== 'active' ? 'غير نشط/مؤرشف' : isVisible ? 'ظاهر للمتعلم' : 'مخفي عن المتعلم'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                  {isLocked ? <><Lock size={13} />مغلق حسب الوصول (ضمن الباقة)</> : 'متاح مجانًا'}
                </span>
              </div>
            </header>
            <div className="space-y-4 p-5">
              {(() => {
                const visiblePractices = practicePlacements.filter(
                  (p) => p.isVisible && p.isPublished && p.assessmentVisible && p.workflowStatus === 'approved',
                );
                return (
                  <>
                    {(!placements.lessons.length || !visiblePractices.length || !placements.libraryItems.length) ? (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                        تنبيه الجاهزية:
                        {!placements.lessons.length ? ' لا توجد دروس مرتبطة بعد.' : ''}
                        {!visiblePractices.length ? ' لا توجد تدريبات قصيرة مرتبطة بعد.' : ''}
                        {!placements.libraryItems.length ? ' لا توجد ملفات مكتبة مرتبطة بعد.' : ''}
                      </div>
                    ) : null}
                    <nav className="flex gap-2 border-b border-gray-200 pb-2">
                      <button type="button" onClick={() => setPreviewTab('lessons')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'lessons' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><Video size={14} />الشروحات ({placements.lessons.length})</button>
                      <button type="button" onClick={() => setPreviewTab('quizzes')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'quizzes' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><Target size={14} />التدريبات القصيرة ({visiblePractices.length})</button>
                      <button type="button" onClick={() => setPreviewTab('support')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'support' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><FileText size={14} />ملف الدعم ({placements.libraryItems.length})</button>
                    </nav>
                    {previewTab === 'lessons' ? (
                      placements.lessons.length ? (
                        <div className="space-y-2">{placements.lessons.map((p) => <div key={p.lessonId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{lessonName(p.lessonId)}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا توجد شروحات لهذا الجزء بعد.</p>
                    ) : previewTab === 'quizzes' ? (
                      visiblePractices.length ? (
                        <div className="space-y-2">{visiblePractices.map((p) => <div key={p.placementId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{p.title}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا توجد تدريبات قصيرة لهذا الجزء بعد.</p>
                    ) : (
                      placements.libraryItems.length ? (
                        <div className="space-y-2">{placements.libraryItems.map((p) => <div key={p.libraryItemId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{libraryName(p.libraryItemId)}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا يوجد ملف دعم لهذا الجزء بعد.</p>
                    )}
                  </>
                );
              })()}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
