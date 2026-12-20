import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';
import { assessmentPlacementClient } from '../../assessment/api/assessment-placement-client';
import type { AssessmentSummary, StaffAssessmentPlacement } from '../../assessment/api/assessment-types';
import { contentClient } from '../api/content-client';
import type { CreateFoundationTopicInput, FoundationPlacements, FoundationTopicDetail, FoundationTopicStatus, FoundationTopicSummary, LibrarySummary, LessonSummary, TaxonomyCore, TaxonomyFull, UpdateFoundationTopicInput } from '../api/content-types';

export interface FoundationEditorPanelProps {
  topicId?: string;
  coreTaxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  initialParentTopic?: FoundationTopicSummary;
  getCsrfToken(): Promise<string>;
  onCancel(): void;
  onSaved(): void;
}

export function useFoundationEditor({
  topicId,
  coreTaxonomy,
  initialPathId,
  initialSubjectId,
  initialParentTopic,
  getCsrfToken,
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


  return {
    editing, topic, taxonomy, taxonomyReady,
    placements, topicOptions, lessonOptions, libraryOptions,
    assessmentOptions, practicePlacements, topicHasMore, lessonHasMore,
    libraryHasMore, assessmentHasMore, topicSearch, setTopicSearch,
    lessonSearch, setLessonSearch, librarySearch, setLibrarySearch,
    assessmentSearch, setAssessmentSearch, selectedLessonId, setSelectedLessonId,
    selectedLibraryId, setSelectedLibraryId, selectedAssessmentId, setSelectedAssessmentId,
    showStudentPreview, setShowStudentPreview, previewTab, setPreviewTab,
    loading, saving, error, errorRef,
    pathId, setPathId, subjectId, setSubjectId,
    parentTopicId, setParentTopicId, code, setCode,
    title, setTitle, description, setDescription,
    sortOrder, setSortOrder, status, setStatus,
    isVisible, setIsVisible, isLocked, setIsLocked,
    skillIds, setSkillIds, subjects, skills,
    selectedParentOutsidePage, submit, linkAssessment, unlinkAssessment,
    linkLesson, unlinkLesson, linkLibrary, unlinkLibrary,
    lessonName, libraryName,
  };
}
