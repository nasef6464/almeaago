import { externalFetch } from '../../../shared/api/http';
import {
  AlertCircle,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ImagePlus,
  Plus,
  RefreshCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  UploadCloud,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyFull } from '../../content/api/content-types';
import { QuestionImportPanel } from '../components/QuestionImportPanel';
import { WrittenQuestionUpdatePanel } from '../components/WrittenQuestionUpdatePanel';
import { QuestionReviewDetailModal } from '../components/QuestionReviewDetailModal';
import { QuestionRejectionDialog } from '../components/QuestionRejectionDialog';
import { QuestionFiltersPanel } from '../components/QuestionFiltersPanel';
import { QuestionAuthoringPanel } from '../components/QuestionAuthoringPanel';
import { useQuestionMediaUpload } from '../hooks/useQuestionMediaUpload';
import { useQuestionWorkflowActions } from '../hooks/useQuestionWorkflowActions';
import { buildClonedCreateState, buildDuplicateQuestionPayload } from '../utils/questionCloneHelpers';
import { QuestionBankTable } from '../components/QuestionBankTable';
import { QuestionBulkActions } from '../components/QuestionBulkActions';
import { MatchingCollectionMembers } from '../components/MatchingCollectionMembers';
import { CollectionsManager, useQuestionCollections } from '../components/QuestionCollections';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import {
  questionBankClient,
  QuestionBankRequestError,
  type MediaAsset,
  type QuestionCreateWrite,
  type QuestionDetail,
  type QuestionFilters,
  type QuestionSummary,
  type QuestionType,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';
import { questionStatusLabel as statusLabel } from '../questionLabels';
import { defaultQuestionFilters } from '../questionFilters';
import type { QuestionCreateState } from '../questionCreate';

const EMPTY_TAXONOMY: TaxonomyFull = { paths: [], subjects: [], skills: [] };
export { resolveQuestionMedia } from '../utils/questionMedia';


export function QuestionBankAdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  function clearLinkedSkill() {
    if (!searchParams.has('skillId')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('skillId');
    setSearchParams(next, { replace: true });
  }
  const selectedSkillId = searchParams.get('skillId')?.trim() || '';
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const isAdmin = Boolean(user?.role === 'admin' || user?.roles?.includes('admin'));
  const isTeacher = Boolean(user?.role === 'teacher' || user?.roles?.includes('teacher') || isAdmin);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>(EMPTY_TAXONOMY);
  const [filters, setFilters] = useState<QuestionFilters>(defaultQuestionFilters);
  const effectiveFilters = useMemo<QuestionFilters>(() => ({
    ...filters,
    skillIds: selectedSkillId ? [selectedSkillId] : filters.skillIds,
  }), [filters, selectedSkillId]);
  const filterScopeKey = JSON.stringify({ ...effectiveFilters, page: 0, limit: 0 });
  const matchingScopeKey = JSON.stringify([filterScopeKey, user?.id, isAdmin]);
  const [matchingResult, setMatchingResult] = useState<{ scope: string; changed: number } | null>(null);
  useEffect(() => setMatchingResult(null), [matchingScopeKey]);
  const [rows, setRows] = useState<QuestionSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [coverage, setCoverage] = useState({
    questionsTotal: 0,
    approved: 0,
    pendingReview: 0,
    unlinked: 0,
    mainSkillCoverage: 0,
    subSkillCoverage: 0,
  });
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([effectiveFilters, reload, user?.id, isAdmin]);
  const [confirmedRequest, setConfirmedRequest] = useState('');
  const [failedRequest, setFailedRequest] = useState('');
  const hasCurrentResults = !busy && confirmedRequest === requestKey;
  const currentRequestFailed = !busy && failedRequest === requestKey;
  const [detail, setDetail] = useState<QuestionDetail | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [bulkBankId,setBulkBankId]=useState('');
  const {
    rejectionTarget,
    setRejectionTarget,
    rejectionNotes,
    setRejectionNotes,
    rejectionSubmitting,
    workflow,
    openRejectionDialog,
    submitRejection,
  } = useQuestionWorkflowActions({
    rows,
    setRows,
    detail,
    setDetail,
    getCsrfToken,
    setPending,
    setError,
    setNotice,
    setReload,
    onAllRejected: () => setSelectedQuestionIds(new Set()),
  });
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(() => new Set());
  const allVisibleSelected = hasCurrentResults && rows.length > 0 && rows.every(row => selectedQuestionIds.has(row.id));

  useEffect(() => {
    setSelectedQuestionIds(new Set());
  }, [filterScopeKey]);

  const [showCollectionManager, setShowCollectionManager] = useState(false);
  const [collectionsVersion, setCollectionsVersion] = useState(0);
  const filterCollections = useQuestionCollections(isAdmin ? filters.pathId || '' : '', filters.subjectId || '', collectionsVersion);
  const [showCreate, setShowCreate] = useState(false);
  const [create, setCreate] = useState<QuestionCreateState>({
    questionCode: '',
    sectionId: '',
    collectionIds: [] as string[],
    pathId: '',
    subjectId: '',
    type: 'mcq' as QuestionType,
    text: '',
    difficulty: 'Medium',
    examType: '',
    source: 'manual',
    explanation: '',
    hint: '',
    solvingStrategy: '',
    videoUrl: '',
    imageAssetId: '',
    imageAlt: '',
    optionsEmbeddedInImage: false,
    questionNumber: '',
    showQuestionNumber: true,
    showOptionLabels: true,
    showOptionText: true,
    optionLabelStyle: 'arabic' as 'arabic' | 'latin',
    optionLabels: ['', '', '', ''],
    passage: '',
    showPassage: false,
    showAiContext: false,
    showVoiceExplanation: false,
    aiReadableText: '',
    aiSpeechText: '',
    aiVisualDescription: '',
    voiceNotes: '',
    mainSkillId: '',
    subSkillId: '',
    correctOptionIndex: 0,
    options: ['', '', '', ''],
  });
  const createCollections = useQuestionCollections(isAdmin ? create.pathId : '', create.subjectId, collectionsVersion);

  function autoGenerateCode() {
    const code = `Q-${Date.now().toString().slice(-6)}`;
    setCreate((prev) => ({ ...prev, questionCode: code }));
  }
  const {
    mediaFile,
    setMediaFile,
    mediaAsset,
    setMediaAsset,
    imagePreviewUrl,
    setImagePreviewUrl,
    showDrawingPad,
    setShowDrawingPad,
    selectImage,
    handleInsertDrawing,
    handlePasteImage,
    removeImage,
    uploadMedia,
  } = useQuestionMediaUpload({
    pending,
    setPending,
    setError,
    setNotice,
    getCsrfToken,
    questionCode: create.questionCode,
    setCreate,
  });

  useEffect(() => {
    const c = new AbortController();
    contentClient
      .taxonomyFull(c.signal)
      .then(setTaxonomy)
      .catch((e) => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات التصنيف');
      });
    return () => c.abort();
  }, []);

  const tahsiliPath = taxonomy.paths.find((path) => /^(TAH|TAHSILI)$/i.test(path.code) || path.name.trim() === 'التحصيلي');
  const subjects = useMemo(
    () => taxonomy.subjects.filter((s) => !filters.pathId || s.pathId === filters.pathId),
    [taxonomy, filters.pathId]
  );
  const skills = useMemo(() => {
    if (filters.subjectId) return taxonomy.skills.filter((skill) => skill.subjectId === filters.subjectId);
    if (!filters.pathId) return taxonomy.skills;
    const subjectIds = new Set(subjects.map((subject) => subject.id));
    return taxonomy.skills.filter((skill) => subjectIds.has(skill.subjectId));
  }, [taxonomy.skills, subjects, filters.pathId, filters.subjectId]);

  const selectedSkillName = useMemo(() => {
    if (!selectedSkillId) return '';
    return taxonomy.skills.find((s) => s.id === selectedSkillId)?.name || '';
  }, [taxonomy.skills, selectedSkillId]);

  const createSubjects = useMemo(
    () => taxonomy.subjects.filter((s) => !create.pathId || s.pathId === create.pathId),
    [taxonomy, create.pathId]
  );
  const createMainSkills = useMemo(
    () => taxonomy.skills.filter((s) => s.subjectId === create.subjectId && (s.kind === 'main' || !s.parentSkillId)),
    [taxonomy, create.subjectId]
  );
  const createSubSkills = useMemo(
    () =>
      taxonomy.skills.filter((s) => {
        if (s.subjectId !== create.subjectId) return false;
        if (!create.mainSkillId) return s.kind === 'sub' || Boolean(s.parentSkillId);
        return s.parentSkillId === create.mainSkillId;
      }),
    [taxonomy, create.subjectId, create.mainSkillId]
  );

  useEffect(() => {
    if (authLoading || (!isAdmin && !isTeacher)) return;
    const c = new AbortController();
    setBusy(true);
    setFailedRequest('');
    setError('');
    Promise.all([
      questionBankClient.list(effectiveFilters, c.signal),
      questionBankClient.coverage(effectiveFilters, c.signal),
    ])
      .then(async ([page, cov]) => {
        if (c.signal.aborted) return;
        setHasMore(page.hasMore);
        setCoverage({
          questionsTotal: cov.questionsTotal,
          approved: cov.approved,
          pendingReview: cov.pendingReview,
          unlinked: cov.unlinked,
          mainSkillCoverage: cov.mainSkillCoverage,
          subSkillCoverage: cov.subSkillCoverage,
        });

        const needsHydration = page.items.length > 0 && page.items.some((r) => ((!r.text || !r.text.trim()) && !r.imageUrl) || !r.options);
        setRows(page.items);

        if (needsHydration && !c.signal.aborted) {
          const hydratedItems = [...page.items];
          const batchSize = 10;
          for (let i = 0; i < hydratedItems.length; i += batchSize) {
            if (c.signal.aborted) return;
            const chunk = hydratedItems.slice(i, i + batchSize);
            await Promise.all(
              chunk.map(async (item, idx) => {
                try {
                  const detail = await questionBankClient.get(item.id, c.signal);
                  if (detail.question?.version) {
                    hydratedItems[i + idx] = {
                      ...item,
                      text: detail.question.version.text || item.text,
                      imageAssetId: detail.question.version.imageAssetId || item.imageAssetId,
                      imageUrl: detail.question.version.imageUrl || item.imageUrl,
                      optionsEmbeddedInImage: detail.question.version.optionsEmbeddedInImage,
                      options: detail.question.options || item.options,
                    };
                  }
                } catch {
                  // ignore detail fetch errors
                }
              }),
            );
            if (!c.signal.aborted) {
              setRows([...hydratedItems]);
            }
          }
        }
        if (!c.signal.aborted) setConfirmedRequest(requestKey);
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        setConfirmedRequest('');
        setFailedRequest(requestKey);
        setSelectedQuestionIds(new Set());
        setError(e instanceof Error ? e.message : 'تعذر تحميل بنك الأسئلة');
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [authLoading, effectiveFilters, isAdmin, isTeacher, requestKey]);

  async function run<T>(tag: string, action: (csrf: string) => Promise<T>, success?: string): Promise<T | null> {
    setPending(tag);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await action(csrf);
      if (success) setNotice(success);
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع');
      return null;
    } finally {
      setPending('');
    }
  }

  async function openQuestion(id: string) {
    setPending('detail-' + id);
    setError('');
    try {
      const r = await questionBankClient.get(id);
      setDetail(r.question);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل تفاصيل السؤال');
    } finally {
      setPending('');
    }
  }

  async function cloneToBuilder(row: QuestionSummary) {
    await run('clone-builder-' + row.id, async () => {
      const full = await questionBankClient.get(row.id);
      const q = full.question;
      setMediaAsset(null);
      setMediaFile(null);
      setImagePreviewUrl(q.version.imageUrl || '');
      setCreate((prev) => buildClonedCreateState(q, row, prev));
      setShowCreate(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 'تم فتح نسخة من السؤال في المنشئ الموحد — يمكنك تغيير المسار أو المادة وحفظه.');
  }

  async function duplicateQuestion(row: QuestionSummary) {
    await run('duplicate-' + row.id, async (csrf) => {
      const full = await questionBankClient.get(row.id);
      const { payload, links } = buildDuplicateQuestionPayload(full.question, row, taxonomy);
      const res = await questionBankClient.create(payload, csrf);
      const mainLink = links.find((l) => l.relationType === 'main');
      const newSummary: QuestionSummary = {
        id: res.question.id,
        questionCode: res.question.questionCode,
        currentVersion: res.question.currentVersion,
        workflowStatus: res.question.workflowStatus,
        ownerType: res.question.ownerType,
        ownerId: res.question.ownerId,
        pathId: res.question.pathId,
        subjectId: res.question.subjectId,
        assignedTeacherId: res.question.assignedTeacherId,
        type: res.question.version.type,
        difficulty: res.question.version.difficulty,
        examType: res.question.version.examType,
        source: res.question.version.source,
        year: res.question.version.year,
        hasImage: Boolean(res.question.version.imageAssetId || res.question.version.imageUrl),
        hasVideo: Boolean(res.question.version.videoUrl),
        hasExplanation: Boolean(res.question.version.explanation),
        text: res.question.version.text,
        imageUrl: res.question.version.imageUrl,
        imageAssetId: res.question.version.imageAssetId,
        optionsEmbeddedInImage: res.question.version.optionsEmbeddedInImage,
        mainSkillId: mainLink ? mainLink.skillId : '',
        skillIds: links.map((l) => l.skillId),
        updatedAt: new Date().toISOString(),
      };
      setRows((prev) => [newSummary, ...prev]);
      setCoverage((prev) => ({
        ...prev,
        questionsTotal: prev.questionsTotal + 1,
      }));
      setNotice(`تم نسخ السؤال بنجاح بالكود الجديد: ${res.question.questionCode}`);
    });
  }

  async function deleteQuestion(rowId: string) {
    const row = rows.find((r) => r.id === rowId);
    const code = row?.questionCode || 'هذا السؤال';
    if (!window.confirm(`هل أنت متأكد من حذف السؤال ${code} نهائيًا؟ (إذا كان مرتبطًا باختبارات أو محاولات نشطة ستتمكن من أرشفته بدل الحذف)`)) {
      return;
    }
    await run('delete-' + rowId, async (csrf) => {
      try {
        await questionBankClient.deleteQuestion(rowId, csrf);
        setRows((prev) => prev.filter((r) => r.id !== rowId));
        setSelectedQuestionIds((prev) => {
          if (!prev.has(rowId)) return prev;
          const next = new Set(prev);
          next.delete(rowId);
          return next;
        });
        setCoverage((prev) => ({
          ...prev,
          questionsTotal: Math.max(0, prev.questionsTotal - 1),
        }));
        setNotice(`تم حذف السؤال ${code} نهائيًا بنجاح`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('مرتبط') || msg.includes('نشطة')) {
          if (window.confirm(`${msg}\nهل تريد أرشفة السؤال ${code} بدلًا من الحذف النهائي؟`)) {
            const version = row ? row.currentVersion : 1;
            await questionBankClient.workflow(rowId, version, 'archived', 'تمت الأرشفة لوجود ارتباطات نشطة', csrf);
            setRows((prev) => prev.filter((r) => r.id !== rowId));
            setSelectedQuestionIds((prev) => {
              if (!prev.has(rowId)) return prev;
              const next = new Set(prev);
              next.delete(rowId);
              return next;
            });
            setNotice(`تمت أرشفة السؤال ${code} بنجاح`);
            return;
          }
        }
        throw err;
      }
    });
  }

  function updateOption(index: number, value: string) {
    setCreate((x) => ({ ...x, options: x.options.map((v, i) => (i === index ? value : v)) }));
  }

  async function createQuestion(keepOpen = false, keepMediaAndPassage = false) {
    if (mediaFile && !mediaAsset) return setError('أكمل التحقق من صورة السؤال قبل الحفظ.');
    if (!create.questionCode.trim() || !create.pathId || !create.subjectId || !create.mainSkillId)
      return setError('الكود والمسار والمادة والمهارة الرئيسية مطلوبة.');
    const optionRows = create.options.map((text, index) => ({ text: text.trim(), index })).filter((row) => row.text);
    const imageOptionTexts = create.options
      .slice(0, create.type === 'true_false' ? 2 : create.options.length)
      .map((text) => text.trim());
    const retainOptionPositions = create.optionsEmbeddedInImage || (!create.showOptionText && create.showOptionLabels);
    const options =
      create.type === 'essay'
        ? []
        : retainOptionPositions
          ? imageOptionTexts.map((text) => ({ text, assetId: '' }))
          : optionRows.map(({ text }) => ({ text, assetId: '' }));
    if (create.type !== 'essay' && options.length < 2) return setError('يلزم خياران على الأقل.');
    const correctOptionIndex =
      create.type === 'essay'
        ? null
        : retainOptionPositions
          ? create.correctOptionIndex
          : optionRows.findIndex((row) => row.index === create.correctOptionIndex);
    if (
      correctOptionIndex === -1 ||
      (retainOptionPositions && correctOptionIndex !== null && correctOptionIndex >= imageOptionTexts.length)
    )
      return setError('يرجى اختيار إجابة صحيحة من الاختيارات الموجودة.');
    const skillLinks = [
      { skillId: create.mainSkillId, relationType: 'main' as const },
      ...(create.subSkillId ? [{ skillId: create.subSkillId, relationType: 'sub' as const }] : []),
    ];

    const sourceMeta: Record<string, unknown> = {};
    if (!create.showOptionLabels && !create.showOptionText)
      return setError('أظهر رمز الخيار أو نصه حتى يستطيع الطالب اختيار الإجابة.');
    if (!create.showOptionLabels && create.optionsEmbeddedInImage && imageOptionTexts.some((text) => !text))
      return setError('أظهر رموز الخيارات أو اكتب نصاً لكل خيار حتى يستطيع الطالب التمييز بينها.');
    const selectedLabels = retainOptionPositions
      ? create.optionLabels.slice(0, imageOptionTexts.length)
      : optionRows.map((row) => create.optionLabels[row.index]);
    sourceMeta.learnerPresentation = {
      ...(create.questionNumber.trim() ? { questionNumber: create.questionNumber.trim() } : {}),
      showQuestionNumber: create.showQuestionNumber,
      showOptionLabels: create.showOptionLabels,
      showOptionText: create.showOptionText,
      optionLabelStyle: create.optionLabelStyle,
      ...(selectedLabels.some((label) => label.trim())
        ? { optionLabels: selectedLabels.map((label) => label.trim()) }
        : {}),
    };
    if (create.passage.trim()) {
      sourceMeta.passage = create.passage.trim();
    }

    const aiContext: Record<string, unknown> = {};
    if (create.aiReadableText.trim()) aiContext.readableText = create.aiReadableText.trim();
    if (create.aiSpeechText.trim()) aiContext.speechText = create.aiSpeechText.trim();
    if (create.aiVisualDescription.trim()) aiContext.visualDescription = create.aiVisualDescription.trim();
    if (create.optionsEmbeddedInImage && imageOptionTexts.every(Boolean)) {
      aiContext.optionTexts = imageOptionTexts;
    }

    const voiceExplanation: Record<string, unknown> = {};
    if (create.voiceNotes.trim()) voiceExplanation.notes = create.voiceNotes.trim();

    await run('create', async (csrf) => {
      const result = await questionBankClient.create(
        {
          questionCode: create.questionCode.trim(),
          sectionId: isAdmin ? create.sectionId : '',
          collectionIds: isAdmin ? create.collectionIds : undefined,
          ownerType: isAdmin ? 'platform' : 'teacher',
          ownerId: isAdmin ? '' : user?.id || '',
          assignedTeacherId: isAdmin ? '' : user?.id || '',
          version: {
            pathId: create.pathId,
            subjectId: create.subjectId,
            type: create.type,
            text: create.text.trim(),
            imageAssetId: create.imageAssetId,
            imageAlt: create.imageAlt.trim(),
            optionsEmbeddedInImage: create.optionsEmbeddedInImage,
            correctOptionIndex,
            explanation: create.explanation.trim(),
            hint: create.hint.trim(),
            solvingStrategy: create.solvingStrategy.trim(),
            videoUrl: create.videoUrl.trim(),
            sourceMeta,
            aiContext,
            voiceExplanation,
            difficulty: create.difficulty,
            examType: create.examType.trim(),
            source: create.source.trim(),
            year: null,
            revisionNote: '',
            options,
            skillLinks,
          },
        },
        csrf
      );
      setDetail(result.question);
      setShowCreate(keepOpen);
      const retainMedia = keepOpen && keepMediaAndPassage;
      if (!retainMedia) {
        setMediaAsset(null);
        setMediaFile(null);
        setImagePreviewUrl('');
      }
      setCreate((prev) => ({
        questionCode: keepOpen ? `Q-${Math.random().toString(36).substring(2, 7).toUpperCase()}` : '',
        sectionId: keepOpen ? prev.sectionId : '',
        collectionIds: keepOpen ? prev.collectionIds : [],
        pathId: keepOpen ? prev.pathId : '',
        subjectId: keepOpen ? prev.subjectId : '',
        type: keepOpen ? prev.type : 'mcq',
        text: '',
        difficulty: keepOpen ? prev.difficulty : 'Medium',
        examType: keepOpen ? prev.examType : '',
        source: keepOpen ? prev.source : 'manual',
        explanation: '',
        hint: '',
        solvingStrategy: '',
        videoUrl: '',
        imageAssetId: retainMedia ? prev.imageAssetId : '',
        imageAlt: retainMedia ? prev.imageAlt : '',
        optionsEmbeddedInImage: retainMedia ? prev.optionsEmbeddedInImage : false,
        questionNumber: '',
        showQuestionNumber: keepOpen ? prev.showQuestionNumber : true,
        showOptionLabels: keepOpen ? prev.showOptionLabels : true,
        showOptionText: keepOpen ? prev.showOptionText : true,
        optionLabelStyle: keepOpen ? prev.optionLabelStyle : 'arabic',
        optionLabels: ['', '', '', ''],
        passage: retainMedia ? prev.passage : '',
        showPassage: retainMedia ? prev.showPassage : false,
        showAiContext: false,
        showVoiceExplanation: false,
        aiReadableText: '',
        aiSpeechText: '',
        aiVisualDescription: '',
        voiceNotes: '',
        mainSkillId: keepOpen ? prev.mainSkillId : '',
        subSkillId: keepOpen ? prev.subSkillId : '',
        correctOptionIndex: 0,
        options: ['', '', '', ''],
      }));
      setReload((x) => x + 1);
    }, 'تم إنشاء السؤال كمسودة بإصدار أول. تم حفظ السؤال الجديد كمسودة معتمدة.');
  }

  function toggleSelectQuestion(id: string) {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (!hasCurrentResults || !rows.length) return;
    if (allVisibleSelected) {
      setSelectedQuestionIds(new Set());
    } else {
      setSelectedQuestionIds(new Set(rows.map((r) => r.id)));
    }
  }

  async function bulkApproveSelected() {
    for (const id of Array.from(selectedQuestionIds)) {
      await workflow('approved', id);
    }
    setSelectedQuestionIds(new Set());
  }

  function bulkRejectSelected() {
    openRejectionDialog(Array.from(selectedQuestionIds), `${selectedQuestionIds.size} سؤال محدد`);
  }

  async function bulkDeleteSelected() {
    const count = selectedQuestionIds.size;
    if (!window.confirm(`هل أنت متأكد من الحذف النهائي لـ ${count} سؤال/أسئلة محددة؟ الأسئلة المرتبطة باختبارات أو محاولات نشطة لن تُحذف.`)) {
      return;
    }
    const ids = Array.from(selectedQuestionIds);
    await run('bulk-delete', async (csrf) => {
      const res = await questionBankClient.bulkDelete(ids, csrf);
      if (res.deletedIds.length > 0) {
        const deletedSet = new Set(res.deletedIds);
        setRows((prev) => prev.filter((r) => !deletedSet.has(r.id)));
        setSelectedQuestionIds((prev) => {
          const next = new Set(prev);
          res.deletedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
      if (res.blocked.length > 0) {
        setNotice(`تم حذف ${res.deletedIds.length} سؤال نهائيًا، وتعذر حذف ${res.blocked.length} لارتباطه باختبارات أو محاولات نشطة.`);
      } else {
        setNotice(`تم حذف ${res.deletedIds.length} سؤال نهائيًا بنجاح`);
      }
    });
  }

  async function bulkArchiveSelected() {
    const count = selectedQuestionIds.size;
    if (!window.confirm(`هل أنت متأكد من أرشفة ${count} سؤال/أسئلة محددة؟`)) {
      return;
    }
    const ids = Array.from(selectedQuestionIds);
    for (const id of ids) {
      await workflow('archived', id);
    }
    setRows((prev) => prev.filter((r) => !ids.includes(r.id)));
    setSelectedQuestionIds(new Set());
    setNotice(`تمت أرشفة ${count} سؤال بنجاح`);
  }

  async function bulkBankMembershipChange(operation: 'add' | 'remove') {
    await run('bank-members', async csrf => {
      const response = await questionBankClient.changeCollectionMembers(bulkBankId, [...selectedQuestionIds], operation, csrf);
      setNotice(`تم تعديل عضوية ${response.changed} سؤال في البنك.`);
      setSelectedQuestionIds(new Set());
      setReload(x => x + 1);
    });
  }

  if (authLoading) return <main className="p-10 text-center font-black">جاري التحقق من الصلاحيات...</main>;
  if (!user) {
    return (
      <main dir="rtl" className="min-h-[50vh] flex flex-col items-center justify-center p-10 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2 border border-amber-200">
          <ShieldCheck size={32} />
        </div>
        <h2 className="text-xl font-black text-gray-800">يرجى تسجيل الدخول للوصول إلى مركز بنك الأسئلة</h2>
        <p className="text-sm font-bold text-gray-500 max-w-md">
          يتطلب بنك الأسئلة صلاحيات مدير المنصة أو مشرف التأليف.
        </p>
        <Link
          to="/login"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-black hover:bg-indigo-700 transition-colors shadow-sm"
        >
          تسجيل الدخول الآن
        </Link>
      </main>
    );
  }
  if (!isAdmin && !isTeacher) {
    return (
      <main dir="rtl" className="min-h-[50vh] flex flex-col items-center justify-center p-10 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-2 border border-rose-200">
          <AlertCircle size={32} />
        </div>
        <h2 className="text-xl font-black text-rose-800">مركز بنك الأسئلة متاح للمشرفين على التأليف فقط</h2>
        <p className="text-sm font-bold text-gray-500 max-w-md">
          حسابك الحالي ({user.email}) لا يمتلك صلاحيات إدارة المحتوى. يرجى الدخول بحساب المشرف/المدير.
        </p>
        <Link
          to="/login"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-800 text-white font-black hover:bg-slate-900 transition-colors"
        >
          التبديل إلى حساب المدير
        </Link>
      </main>
    );
  }

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-5 pb-12" data-testid="question-bank-admin">
      {/* Header */}
      <header className="rounded-3xl bg-gradient-to-l from-violet-800 via-slate-900 to-slate-950 p-5 text-white shadow-xl sm:p-7">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-xs font-black text-violet-200">
              <HelpCircle size={17} /> QUESTION BANK
            </p>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">مركز بنك الأسئلة</h1>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-300">
              التأليف بإصدارات ثابتة، التصنيف المهاري، المراجعة والاعتماد، وعرض مصور فوري للسؤال
              مطابق لنظام قياس 1:1.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setReload((x) => x + 1)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-black cursor-pointer"
            >
              <RefreshCcw size={17} /> تحديث
            </button>
            <button
              type="button"
              onClick={() => {
                if (!showCreate && filters.pathId && filters.subjectId) {
                  setCreate(prev => ({ ...prev, pathId: filters.pathId || '', subjectId: filters.subjectId || '',
                    sectionId: '', mainSkillId: '', subSkillId: '', collectionIds: filters.collectionId ? [filters.collectionId] : [] }));
                }
                setShowCreate(x => !x);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-950 cursor-pointer"
            >
              <Plus size={17} /> سؤال جديد
            </button>
            {isAdmin && <button type="button" className="rounded-xl border border-white/30 px-4 py-2 text-sm font-bold"
              aria-expanded={showCollectionManager} onClick={() => setShowCollectionManager(x => !x)}>إدارة البنوك</button>}
          </div>
        </div>
      </header>

      {isAdmin && showCollectionManager && <section className="rounded-2xl border bg-white p-4">
        <CollectionsManager key={`${filters.pathId}:${filters.subjectId}`} pathId={filters.pathId || ''}
          subjectId={filters.subjectId || ''} collections={filterCollections.items}
          loading={filterCollections.loading} loadError={filterCollections.error}
          onRetry={() => setCollectionsVersion(x => x + 1)}
          getCsrf={getCsrfToken}
          paths={taxonomy.paths} subjects={taxonomy.subjects}
          onSelectScope={(p, s) => { clearLinkedSkill(); setFilters(prev => ({ ...prev, page: 1, pathId: p, subjectId: s, collectionId: '', mainSkillId: '', skillIds: [] })); }}
          onSaved={() => setCollectionsVersion(x => x + 1)} />
      </section>}

      {selectedSkillId ? (
        <section
          aria-label="نطاق المهارة المحددة"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm font-bold text-indigo-900"
        >
          <span>الأسئلة المرتبطة بالمهارة: {selectedSkillName || 'مهارة محددة'}</span>
          <Link
            to="/admin-dashboard/questions"
            className="rounded-xl border border-indigo-300 bg-white px-3 py-2 text-indigo-700"
          >
            عرض جميع الأسئلة
          </Link>
        </section>
      ) : null}

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 font-bold text-rose-700">{error}</div> : null}
      {notice ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div> : null}

      {matchingResult?.scope === matchingScopeKey && isAdmin ? (
        <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 font-bold text-emerald-700">تم تعديل عضوية {matchingResult.changed} سؤالًا.</p>
      ) : null}

      {/* Metric Cards */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat icon={<BarChart3 size={18} />} label="إجمالي مطابق" value={hasCurrentResults ? coverage.questionsTotal : null} />
        <Stat icon={<CheckCircle2 size={18} />} label="معتمد" value={hasCurrentResults ? coverage.approved : null} />
        <Stat icon={<Send size={18} />} label="بانتظار المراجعة" value={hasCurrentResults ? coverage.pendingReview : null} />
        <Stat icon={<Target size={18} />} label="غير مرتبط مهارياً" value={hasCurrentResults ? coverage.unlinked : null} />
        <Stat icon={<Target size={18} />} label="تغطية رئيسية" value={hasCurrentResults ? coverage.mainSkillCoverage : null} />
        <Stat icon={<Target size={18} />} label="تغطية فرعية" value={hasCurrentResults ? coverage.subSkillCoverage : null} />
      </section>

      <QuestionFiltersPanel
        rowsCount={rows.length}
        hasMore={hasMore}
        filters={filters}
        setFilters={setFilters}
        clearLinkedSkill={clearLinkedSkill}
        taxonomy={taxonomy}
        subjects={subjects}
        skills={skills}
        isAdmin={isAdmin}
        filterCollections={filterCollections}
        tahsiliPath={tahsiliPath}
      />

      {/* Authoring / Create Drawer */}
      {showCreate ? (
        <QuestionAuthoringPanel
          setShowCreate={setShowCreate}
          create={create}
          setCreate={setCreate}
          taxonomy={taxonomy}
          createSubjects={createSubjects}
          createMainSkills={createMainSkills}
          createSubSkills={createSubSkills}
          isAdmin={isAdmin}
          createCollections={createCollections}
          mediaFile={mediaFile}
          mediaAsset={mediaAsset}
          imagePreviewUrl={imagePreviewUrl}
          pending={pending}
          showDrawingPad={showDrawingPad}
          setShowDrawingPad={setShowDrawingPad}
          autoGenerateCode={autoGenerateCode}
          handlePasteImage={handlePasteImage}
          handleInsertDrawing={handleInsertDrawing}
          selectImage={selectImage}
          removeImage={removeImage}
          uploadMedia={uploadMedia}
          getCsrfToken={getCsrfToken}
          createQuestion={createQuestion}
          updateOption={updateOption}
        />
      ) : null}

      {hasCurrentResults && isAdmin && filterCollections.items.length > 0 && (
        <MatchingCollectionMembers
          key={matchingScopeKey}
          filters={effectiveFilters} banks={filterCollections.items}
          getCsrf={getCsrfToken}
          onStart={() => setMatchingResult(null)}
          onApplied={changed => {
            setMatchingResult({ scope: matchingScopeKey, changed });
            setSelectedQuestionIds(new Set());
            setReload(x=>x+1);
          }}
        />
      )}

      {/* Bulk Action Bar */}
      <QuestionBulkActions
        hasCurrentResults={hasCurrentResults}
        isAdmin={isAdmin}
        selectedCount={selectedQuestionIds.size}
        banks={filterCollections.items}
        bulkBankId={bulkBankId}
        setBulkBankId={setBulkBankId}
        pending={pending}
        onApproveSelected={bulkApproveSelected}
        onRejectSelected={bulkRejectSelected}
        onDeleteSelected={bulkDeleteSelected}
        onArchiveSelected={bulkArchiveSelected}
        onBankMembershipChange={bulkBankMembershipChange}
        onClearSelection={() => setSelectedQuestionIds(new Set())}
      />

      {/* Full-Width Questions Table (1:1 Legacy Parity with Images 2 & 3) */}
      <QuestionBankTable
        rows={rows}
        taxonomy={taxonomy}
        hasCurrentResults={hasCurrentResults}
        currentRequestFailed={currentRequestFailed}
        allVisibleSelected={allVisibleSelected}
        selectedQuestionIds={selectedQuestionIds}
        filters={filters}
        setFilters={setFilters}
        hasMore={hasMore}
        isAdmin={isAdmin}
        setZoomImageUrl={setZoomImageUrl}
        setReload={setReload}
        toggleSelectAll={toggleSelectAll}
        toggleSelectQuestion={toggleSelectQuestion}
        openQuestion={openQuestion}
        openRejectionDialog={openRejectionDialog}
        workflow={workflow}
        duplicateQuestion={duplicateQuestion}
        cloneToBuilder={cloneToBuilder}
        deleteQuestion={deleteQuestion}
      />

      {/* Modal 1: Image Zoom Modal */}
      {zoomImageUrl ? (
        <QuestionImageZoomModal imageUrl={zoomImageUrl} onClose={() => setZoomImageUrl(null)} />
      ) : null}

      {/* Modal 2: Question Presentation & Review Panel (Modal Overlay) */}
      {detail ? (
        <QuestionReviewDetailModal
          detail={detail}
          isAdmin={isAdmin}
          user={user}
          getCsrfToken={getCsrfToken}
          taxonomy={taxonomy}
          collectionsVersion={collectionsVersion}
          setDetail={setDetail}
          setZoomImageUrl={setZoomImageUrl}
          setReload={setReload}
          workflow={workflow}
          openRejectionDialog={openRejectionDialog}
        />
      ) : null}

      {isAdmin && <WrittenQuestionUpdatePanel skills={taxonomy.skills} getCsrfToken={getCsrfToken} onUpdated={() => setReload(value => value + 1)} />}

      {isAdmin && <QuestionImportPanel key={filters.collectionId||'unscoped'} collectionId={filters.collectionId} defaultPathId={filters.pathId} defaultSubjectId={filters.subjectId} defaultSkillId={filters.mainSkillId || selectedSkillId} skills={skills.filter((s) => s.kind === 'main')} getCsrfToken={getCsrfToken} onImported={() => setReload(value => value + 1)} />}

      <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm leading-7 text-violet-950">
        <b>حدود الملكية:</b> Taxonomy يملك شجرة التصنيف، Media يملك دورة حياة الملف وR2، Question Bank يحتفظ
        بالمعرفات والعلاقات والإصدارات فقط.
      </section>
      {rejectionTarget ? (
        <QuestionRejectionDialog
          rejectionTarget={rejectionTarget}
          rejectionNotes={rejectionNotes}
          rejectionSubmitting={rejectionSubmitting}
          setRejectionTarget={setRejectionTarget}
          setRejectionNotes={setRejectionNotes}
          submitRejection={submitRejection}
        />
      ) : null}
    </main>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number | null }) {
  return (
    <article className="rounded-2xl border bg-white p-4 shadow-sm">
      <div className="text-violet-700">{icon}</div>
      <p className="mt-2 text-xs font-bold text-gray-500">{label}</p>
      <p className="text-2xl font-black">{value ?? "—"}</p>
    </article>
  );
}
