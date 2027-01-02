import { useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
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
import { checkQuestionAuthoringSave } from '../utils/questionAuthoringSaveCheck';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';

interface UseQuestionBankMutationsOptions {
  userId: string;
  isAdmin: boolean;
  taxonomy: TaxonomyFull;
  rows: QuestionSummary[];
  setRows: Dispatch<SetStateAction<QuestionSummary[]>>;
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
  const { askConfirm, confirmDialog } = useConfirmDialog();
  // Fences the async archive confirm dialog: a filter/user scope change
  // while it is open must write nothing (generation pattern, as in the
  // question bulk actions).
  const scopeGeneration = useRef(0);
  useLayoutEffect(() => {
    scopeGeneration.current += 1;
    return () => { scopeGeneration.current += 1; };
  }, [filterScopeKey, userId]);
  const [detail, setDetail] = useState<QuestionDetail | null>(null);
  const [previewOnly, setPreviewOnly] = useState(false);
  const latestDetailRequest = useRef<AbortController | null>(null);
  const detailUserRef = useRef(userId);
  detailUserRef.current = userId;
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [create, setCreate] = useState<QuestionCreateState>(createEmptyQuestionState);
  const active = useRef(true);
  const latestCreate = useRef({ create, showCreate });
  latestCreate.current = { create, showCreate };
  useEffect(() => { active.current = true; return () => { active.current = false; latestDetailRequest.current?.abort(); }; }, []);
  useEffect(() => {
    latestDetailRequest.current?.abort();
    setDetail(null);
    setPreviewOnly(false);
    setZoomImageUrl(null);
    setPending(value => value.startsWith('detail-') ? '' : value);
  }, [userId, setPending]);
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
    scopeKey: JSON.stringify([create.questionCode.trim(), create.pathId, create.subjectId, create.type]),
    isAdmin,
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
    isCurrent?:()=>boolean,
  ): Promise<T | null> {
    setPending(tag);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (isCurrent && !isCurrent()) return null;
      const result = await action(csrf);
      if ((!isCurrent || isCurrent()) && success) setNotice(success);
      return result;
    } catch (e) {
      if (!isCurrent || isCurrent()) setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع');
      return null;
    } finally {
      setPending(value=>value===tag?'':value);
    }
  }

  const bulk = useQuestionBankBulkActions({
    rows,
    setRows,
    filterScopeKey,
    hasCurrentResults,
    bulkBankId,
    setNotice,
    setPending,
    setReload,
    run,
    workflow: workflowActions.workflow,
    openRejectionDialog: workflowActions.openRejectionDialog,
    askConfirm,
  });
  const { setSelectedQuestionIds } = bulk;
  useEffect(() => {
    clearSelectionRef.current = () => setSelectedQuestionIds(new Set());
  }, [setSelectedQuestionIds]);

  const autoGenerateCode = () =>
    setCreate((prev) => ({ ...prev, questionCode: `Q-${Date.now().toString().slice(-6)}` }));
  const updateOption = (index: number, value: string) =>
    setCreate((x) => ({ ...x, options: x.options.map((v, i) => (i === index ? value : v)) }));

  async function openQuestion(id: string, asLearner = false) {
    latestDetailRequest.current?.abort();
    const controller = new AbortController();
    latestDetailRequest.current = controller;
    const current = () => active.current && !controller.signal.aborted &&
      latestDetailRequest.current === controller && detailUserRef.current === userId;
    setPending('detail-' + id);
    setError('');
    setDetail(null);
    try {
      const response = await questionBankClient.get(id, controller.signal);
      if (!current()) return;
      if (response.question.id !== id) throw new Error('تعذر تأكيد هوية السؤال');
      setPreviewOnly(asLearner);
      setDetail(response.question);
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : 'تعذر تحميل تفاصيل السؤال');
    } finally {
      if (current()) setPending(value => value === 'detail-' + id ? '' : value);
    }
  }

  async function cloneToBuilder(row: QuestionSummary) {
    if (pending === 'media' || pending === 'create' || mediaUpload.isOptionUploading()) return null;
    return run(
      'clone-builder-' + row.id,
      async () => {
        const q = (await questionBankClient.get(row.id)).question;
        mediaUpload.resetPrivateMedia();
        setCreate((prev) => ({ ...buildClonedCreateState(q, row, prev), imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false, showOptionText: true, optionAssetIds: ['', '', '', ''] }));
        setShowCreate(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return true;
      },
      'تم فتح نسخة نصية من السؤال. أعد رفع صورة الرأس والخيارات المستقلة قبل الحفظ.',
    );
  }

  async function duplicateQuestion(row: QuestionSummary) {
    await run('duplicate-' + row.id, async (csrf) => {
      const full = await questionBankClient.get(row.id);
      const { payload } = buildDuplicateQuestionPayload(full.question, row, taxonomy);
      const res = await questionBankClient.create(payload, csrf);
      setReload(value => value + 1);
      setNotice(`تم نسخ السؤال بنجاح بالكود الجديد: ${res.question.questionCode}`);
    });
  }

  // Archive-only (owner decision): no hard delete from the bank UI. The
  // unified confirm dialog and scope fence from the compose are preserved;
  // a filter/user change while the dialog is open writes nothing.
  async function archiveQuestion(rowId: string) {
    const row = rows.find((r) => r.id === rowId);
    const code = row?.questionCode || 'هذا السؤال';
    const generationBeforeConfirm = scopeGeneration.current;
    const isCurrent = () => scopeGeneration.current === generationBeforeConfirm;
    if (
      !(await askConfirm({
        title: 'تأكيد أرشفة السؤال',
        description: `أرشفة السؤال ${code}؟ سيبقى محفوظًا مع تاريخه ولا يظهر في الاستهلاك.`,
        confirmLabel: 'أرشفة',
      }))
    ) {
      return;
    }
    if (scopeGeneration.current !== generationBeforeConfirm) return;
    await workflowActions.workflow('archived', rowId, 'تمت الأرشفة من بنك الأسئلة', { isCurrent });
  }

  async function createQuestion(keepOpen = false, keepMediaAndPassage = false) {
    if (pending === 'media' || mediaUpload.isOptionUploading() || mediaUpload.failedOptionUpload !== null) return setError('أعد رفع صورة الخيار أو ألغ محاولة الرفع قبل الحفظ.');
    const reservationId = isAdmin ? mediaUpload.creationReservationId() : '';
    if (isAdmin && (create.imageAssetId || create.optionAssetIds.some(Boolean)) && !reservationId) return setError('حجز الصور غير صالح. أعد تجهيز الصور قبل الحفظ.');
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
        const isCurrent = () => active.current && latestCreate.current.showCreate && latestCreate.current.create === create;
        const check = await checkQuestionAuthoringSave({ version: built.payload.version, csrf, isCurrent,
          lookup: (items, token, signal) => questionBankClient.duplicateStemPreflight(items, token, signal),
          confirm: (message) => askConfirm({ title: 'تنبيهات قبل الحفظ', description: message, confirmLabel: 'متابعة الحفظ', variant: 'primary' }),
        });
        if (!check.accepted) { if (active.current) setNotice(check.notice); return; }
        if (!isCurrent() || (reservationId && mediaUpload.creationReservationId() !== reservationId)) {
          if (active.current) setError('تغيّر السؤال أو انتهى حجز الوسائط. أعد الفحص قبل الحفظ.'); return;
        }
        const result = await questionBankClient.create({ ...built.payload, ...(reservationId ? { creationReservationId: reservationId } : {}) }, csrf);
        setDetail(result.question);
        setShowCreate(keepOpen);
        if (isAdmin) mediaUpload.resetPrivateMedia();
        else if (!(keepOpen && keepMediaAndPassage)) {
          mediaUpload.setMediaAsset(null);
          mediaUpload.setMediaFile(null);
          mediaUpload.setImagePreviewUrl('');
        }
        setCreate((prev) => buildNextQuestionCreateState(prev, keepOpen, keepMediaAndPassage));
        setReload((x) => x + 1);
        setNotice(['تم إنشاء السؤال كمسودة بإصدار أول.', check.notice].filter(Boolean).join(' '));
      },
    );
  }

  return {
    detail, setDetail, previewOnly, zoomImageUrl, setZoomImageUrl,
    showCreate, setShowCreate, create, setCreate,
    createCollections, createSubjects, createMainSkills, createSubSkills,
    autoGenerateCode, updateOption, openQuestion, cloneToBuilder,
    duplicateQuestion, archiveQuestion, createQuestion,
    ...bulk, ...workflowActions, ...mediaUpload,
    confirmDialog,
  };
}
