import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import {
  questionBankClient,
  type QuestionDetail,
  type QuestionSummary,
} from '../api/questionbank-client';
import { useQuestionCollections } from '../components/QuestionCollections';
import type { QuestionCreateState } from '../questionCreate';
import { buildClonedCreateState, buildDuplicateQuestionPayload } from '../utils/questionCloneHelpers';
import {
  buildNextQuestionCreateState,
  buildQuestionCreatePayload,
  createEmptyQuestionState,
} from '../utils/questionCreateBuilder';
import { useQuestionBankBulkActions } from './useQuestionBankBulkActions';
import { useQuestionMediaUpload } from './useQuestionMediaUpload';
import { useQuestionWorkflowActions } from './useQuestionWorkflowActions';

interface CoverageState {
  questionsTotal: number;
  approved: number;
  pendingReview: number;
  unlinked: number;
  mainSkillCoverage: number;
  subSkillCoverage: number;
}

interface UseQuestionBankMutationsOptions {
  userId: string;
  isAdmin: boolean;
  taxonomy: TaxonomyFull;
  rows: QuestionSummary[];
  setRows: Dispatch<SetStateAction<QuestionSummary[]>>;
  setCoverage: Dispatch<SetStateAction<CoverageState>>;
  filterScopeKey: string;
  hasCurrentResults: boolean;
  collectionsVersion: number;
  bulkBankId: string;
  pending: string;
  setPending: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
  setReload: Dispatch<SetStateAction<number>>;
  getCsrfToken: () => Promise<string>;
}

export function useQuestionBankMutations({
  userId,
  isAdmin,
  taxonomy,
  rows,
  setRows,
  setCoverage,
  filterScopeKey,
  hasCurrentResults,
  collectionsVersion,
  bulkBankId,
  pending,
  setPending,
  setError,
  setNotice,
  setReload,
  getCsrfToken,
}: UseQuestionBankMutationsOptions) {
  const [detail, setDetail] = useState<QuestionDetail | null>(null);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [create, setCreate] = useState<QuestionCreateState>(createEmptyQuestionState);
  const createCollections = useQuestionCollections(
    isAdmin ? create.pathId : '',
    create.subjectId,
    collectionsVersion,
  );

  const clearSelectionRef = useRef<() => void>(() => {});
  const workflowActions = useQuestionWorkflowActions({
    rows,
    setRows,
    detail,
    setDetail,
    getCsrfToken,
    setPending,
    setError,
    setNotice,
    setReload,
    onAllRejected: () => clearSelectionRef.current(),
  });

  const mediaUpload = useQuestionMediaUpload({
    pending,
    setPending,
    setError,
    setNotice,
    getCsrfToken,
    questionCode: create.questionCode,
    setCreate,
  });

  const createSubjects = useMemo(
    () => taxonomy.subjects.filter((s) => !create.pathId || s.pathId === create.pathId),
    [taxonomy, create.pathId],
  );
  const createMainSkills = useMemo(
    () =>
      taxonomy.skills.filter(
        (s) => s.subjectId === create.subjectId && (s.kind === 'main' || !s.parentSkillId),
      ),
    [taxonomy, create.subjectId],
  );
  const createSubSkills = useMemo(
    () =>
      taxonomy.skills.filter((s) => {
        if (s.subjectId !== create.subjectId) return false;
        if (!create.mainSkillId) return s.kind === 'sub' || Boolean(s.parentSkillId);
        return s.parentSkillId === create.mainSkillId;
      }),
    [taxonomy, create.subjectId, create.mainSkillId],
  );

  async function run<T>(
    tag: string,
    action: (csrf: string) => Promise<T>,
    success?: string,
  ): Promise<T | null> {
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

  const bulk = useQuestionBankBulkActions({
    rows,
    setRows,
    filterScopeKey,
    hasCurrentResults,
    bulkBankId,
    setNotice,
    setReload,
    run,
    workflow: workflowActions.workflow,
    openRejectionDialog: workflowActions.openRejectionDialog,
  });
  const { setSelectedQuestionIds } = bulk;
  useEffect(() => {
    clearSelectionRef.current = () => setSelectedQuestionIds(new Set());
  }, [setSelectedQuestionIds]);

  const autoGenerateCode = () =>
    setCreate((prev) => ({ ...prev, questionCode: `Q-${Date.now().toString().slice(-6)}` }));
  const updateOption = (index: number, value: string) =>
    setCreate((x) => ({ ...x, options: x.options.map((v, i) => (i === index ? value : v)) }));

  async function openQuestion(id: string) {
    setPending('detail-' + id);
    setError('');
    try {
      setDetail((await questionBankClient.get(id)).question);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل تفاصيل السؤال');
    } finally {
      setPending('');
    }
  }

  async function cloneToBuilder(row: QuestionSummary) {
    await run(
      'clone-builder-' + row.id,
      async () => {
        const q = (await questionBankClient.get(row.id)).question;
        mediaUpload.setMediaAsset(null);
        mediaUpload.setMediaFile(null);
        mediaUpload.setImagePreviewUrl(q.version.imageUrl || '');
        setCreate((prev) => buildClonedCreateState(q, row, prev));
        setShowCreate(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      'تم فتح نسخة من السؤال في المنشئ الموحد — يمكنك تغيير المسار أو المادة وحفظه.',
    );
  }

  async function duplicateQuestion(row: QuestionSummary) {
    await run('duplicate-' + row.id, async (csrf) => {
      const full = await questionBankClient.get(row.id);
      const { payload, links } = buildDuplicateQuestionPayload(full.question, row, taxonomy);
      const res = await questionBankClient.create(payload, csrf);
      const mainLink = links.find((l) => l.relationType === 'main');
      const v = res.question.version;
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
        type: v.type,
        difficulty: v.difficulty,
        examType: v.examType,
        source: v.source,
        year: v.year,
        hasImage: Boolean(v.imageAssetId || v.imageUrl),
        hasVideo: Boolean(v.videoUrl),
        hasExplanation: Boolean(v.explanation),
        text: v.text,
        imageUrl: v.imageUrl,
        imageAssetId: v.imageAssetId,
        optionsEmbeddedInImage: v.optionsEmbeddedInImage,
        mainSkillId: mainLink ? mainLink.skillId : '',
        skillIds: links.map((l) => l.skillId),
        updatedAt: new Date().toISOString(),
      };
      setRows((prev) => [newSummary, ...prev]);
      setCoverage((prev) => ({ ...prev, questionsTotal: prev.questionsTotal + 1 }));
      setNotice(`تم نسخ السؤال بنجاح بالكود الجديد: ${res.question.questionCode}`);
    });
  }

  function removeRowFromState(rowId: string) {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    bulk.setSelectedQuestionIds((prev) => {
      if (!prev.has(rowId)) return prev;
      const next = new Set(prev);
      next.delete(rowId);
      return next;
    });
  }

  async function deleteQuestion(rowId: string) {
    const row = rows.find((r) => r.id === rowId);
    const code = row?.questionCode || 'هذا السؤال';
    if (
      !window.confirm(
        `هل أنت متأكد من حذف السؤال ${code} نهائيًا؟ (إذا كان مرتبطًا باختبارات أو محاولات نشطة ستتمكن من أرشفته بدل الحذف)`,
      )
    ) {
      return;
    }
    await run('delete-' + rowId, async (csrf) => {
      try {
        await questionBankClient.deleteQuestion(rowId, csrf);
        removeRowFromState(rowId);
        setCoverage((prev) => ({ ...prev, questionsTotal: Math.max(0, prev.questionsTotal - 1) }));
        setNotice(`تم حذف السؤال ${code} نهائيًا بنجاح`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (
          (msg.includes('مرتبط') || msg.includes('نشطة')) &&
          window.confirm(`${msg}\nهل تريد أرشفة السؤال ${code} بدلًا من الحذف النهائي؟`)
        ) {
          await questionBankClient.workflow(
            rowId,
            row ? row.currentVersion : 1,
            'archived',
            'تمت الأرشفة لوجود ارتباطات نشطة',
            csrf,
          );
          removeRowFromState(rowId);
          setNotice(`تمت أرشفة السؤال ${code} بنجاح`);
          return;
        }
        throw err;
      }
    });
  }

  async function createQuestion(keepOpen = false, keepMediaAndPassage = false) {
    const built = buildQuestionCreatePayload({
      create,
      hasPendingMediaFile: Boolean(mediaUpload.mediaFile),
      hasUploadedMediaAsset: Boolean(mediaUpload.mediaAsset),
      isAdmin,
      userId,
    });
    if (!built.ok) return setError(built.error);
    await run(
      'create',
      async (csrf) => {
        const result = await questionBankClient.create(built.payload, csrf);
        setDetail(result.question);
        setShowCreate(keepOpen);
        if (!(keepOpen && keepMediaAndPassage)) {
          mediaUpload.setMediaAsset(null);
          mediaUpload.setMediaFile(null);
          mediaUpload.setImagePreviewUrl('');
        }
        setCreate((prev) => buildNextQuestionCreateState(prev, keepOpen, keepMediaAndPassage));
        setReload((x) => x + 1);
      },
      'تم إنشاء السؤال كمسودة بإصدار أول. تم حفظ السؤال الجديد كمسودة معتمدة.',
    );
  }

  return {
    detail, setDetail, zoomImageUrl, setZoomImageUrl,
    showCreate, setShowCreate, create, setCreate,
    createCollections, createSubjects, createMainSkills, createSubSkills,
    autoGenerateCode, updateOption, openQuestion, cloneToBuilder,
    duplicateQuestion, deleteQuestion, createQuestion,
    ...bulk, ...workflowActions, ...mediaUpload,
  };
}
