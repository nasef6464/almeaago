import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  questionBankClient,
  QuestionBankRequestError,
  type QuestionDetail,
  type QuestionSummary,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';
import { questionStatusLabel as statusLabel } from '../questionLabels';

interface UseQuestionWorkflowActionsOptions {
  rows: QuestionSummary[];
  setRows: Dispatch<SetStateAction<QuestionSummary[]>>;
  detail: QuestionDetail | null;
  setDetail: Dispatch<SetStateAction<QuestionDetail | null>>;
  getCsrfToken: () => Promise<string>;
  setPending: Dispatch<SetStateAction<string>>;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  setReload: Dispatch<SetStateAction<number>>;
  onAllRejected?: () => void;
}

export function useQuestionWorkflowActions({
  rows,
  setRows,
  detail,
  setDetail,
  getCsrfToken,
  setPending,
  setError,
  setNotice,
  setReload,
  onAllRejected,
}: UseQuestionWorkflowActionsOptions) {
  const [rejectionTarget, setRejectionTarget] = useState<{ ids: string[]; label: string } | null>(null);
  const [rejectionNotes, setRejectionNotes] = useState('');
  const [rejectionSubmitting, setRejectionSubmitting] = useState(false);
  const operationId = useRef(0);

  async function workflow(
    nextStatus: QuestionWorkflowStatus,
    targetId?: string,
    reviewerNotes = '',
    options?: { suppressNotice?: boolean; isCurrent?: ()=>boolean },
  ): Promise<{ authorNotified: boolean } | null> {
    const qId = targetId || detail?.id;
    if (!qId) return null;
    const targetRow = targetId ? rows.find((r) => r.id === targetId) : detail;
    const version = targetRow ? targetRow.currentVersion : 1;
    const ownTag = (options?.isCurrent ? 'bulk-workflow-' : 'workflow-') + qId + '-' + (++operationId.current);
    setPending(ownTag);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (options?.isCurrent && !options.isCurrent()) return null;
      let curVer = version;
      if (
        nextStatus === 'approved' &&
        targetRow &&
        (targetRow.workflowStatus === 'draft' || targetRow.workflowStatus === 'rejected')
      ) {
        const pr = await questionBankClient.workflow(
          qId,
          curVer,
          'pending_review',
          'تقديم للمراجعة للاعتماد',
          csrf,
        );
        curVer = pr.question.currentVersion;
      }
      if (options?.isCurrent && !options.isCurrent()) return null;
      const res = await questionBankClient.workflow(qId, curVer, nextStatus, reviewerNotes.trim(), csrf, options?.isCurrent);
      if (options?.isCurrent && !options.isCurrent()) return null;
      if (detail && detail.id === qId) setDetail(res.question);
      setRows((prev) =>
        prev.map((r) =>
          r.id === qId
            ? { ...r, workflowStatus: res.question.workflowStatus, currentVersion: res.question.currentVersion }
            : r,
        ),
      );
      if (!options?.suppressNotice) {
        setNotice(
          nextStatus === 'rejected'
            ? res.authorNotified
              ? 'رُفض السؤال وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
              : 'رُفض السؤال وحُفظت ملاحظات المراجعة، ويراها المؤلف عند فتح السؤال.'
            : `تم تحديث حالة السؤال إلى «${statusLabel[nextStatus]}».`,
        );
      }
      setReload((x) => x + 1);
      return { authorNotified: Boolean(res.authorNotified) };
    } catch (e) {
      if (options?.isCurrent && !options.isCurrent()) return null;
      if (nextStatus === 'rejected' && e instanceof QuestionBankRequestError && e.status === 502) {
        const saved = (e.body as { question?: QuestionDetail } | null)?.question;
        if (saved) {
          if (detail && detail.id === qId) setDetail(saved);
          setRows((prev) =>
            prev.map((r) =>
              r.id === qId ? { ...r, workflowStatus: saved.workflowStatus, currentVersion: saved.currentVersion } : r,
            ),
          );
        }
        setError(e.message);
        setReload((x) => x + 1);
        return { authorNotified: false };
      }
      setError(e instanceof Error ? e.message : 'حدث خطأ غير متوقع');
      // A version conflict means the visible row is stale; refetch so the
      // next action sends the current version instead of conflicting again.
      if (e instanceof QuestionBankRequestError && e.status === 409) setReload((x) => x + 1);
      return null;
    } finally {
      setPending(value => value === ownTag ? '' : value);
    }
  }

  function openRejectionDialog(ids: string[], label: string) {
    if (ids.length === 0) return;
    setRejectionNotes('');
    setRejectionTarget({ ids, label });
  }

  async function submitRejection() {
    const notes = rejectionNotes.trim();
    if (!rejectionTarget || !notes || rejectionSubmitting) return;
    setRejectionSubmitting(true);
    try {
      let saved = 0;
      let notified = 0;
      for (const id of rejectionTarget.ids) {
        const result = await workflow('rejected', id, notes, { suppressNotice: rejectionTarget.ids.length > 1 });
        if (result) {
          saved += 1;
          if (result.authorNotified) notified += 1;
        }
      }
      if (rejectionTarget.ids.length > 1 && saved > 0) {
        setNotice(`رُفض ${saved} سؤال وحُفظت ملاحظات المراجعة، وأُرسل إشعار إلى مؤلفي ${notified} منها.`);
      }
      if (saved === rejectionTarget.ids.length) {
        onAllRejected?.();
        setRejectionTarget(null);
        setRejectionNotes('');
      }
    } finally {
      setRejectionSubmitting(false);
    }
  }

  return {
    rejectionTarget,
    setRejectionTarget,
    rejectionNotes,
    setRejectionNotes,
    rejectionSubmitting,
    workflow,
    openRejectionDialog,
    submitRejection,
  };
}
