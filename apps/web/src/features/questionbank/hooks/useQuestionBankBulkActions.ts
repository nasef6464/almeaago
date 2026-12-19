import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import {
  questionBankClient,
  type QuestionSummary,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';

interface UseQuestionBankBulkActionsOptions {
  rows: QuestionSummary[];
  setRows: Dispatch<SetStateAction<QuestionSummary[]>>;
  filterScopeKey: string;
  hasCurrentResults: boolean;
  bulkBankId: string;
  setNotice: Dispatch<SetStateAction<string>>;
  setReload: Dispatch<SetStateAction<number>>;
  run: <T>(tag: string, action: (csrf: string) => Promise<T>, success?: string) => Promise<T | null>;
  workflow: (status: QuestionWorkflowStatus, targetId: string) => Promise<unknown>;
  openRejectionDialog: (ids: string[], label: string) => void;
}

export function useQuestionBankBulkActions({
  rows,
  setRows,
  filterScopeKey,
  hasCurrentResults,
  bulkBankId,
  setNotice,
  setReload,
  run,
  workflow,
  openRejectionDialog,
}: UseQuestionBankBulkActionsOptions) {
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(() => new Set());
  const allVisibleSelected =
    hasCurrentResults && rows.length > 0 && rows.every((row) => selectedQuestionIds.has(row.id));

  useEffect(() => {
    setSelectedQuestionIds(new Set());
  }, [filterScopeKey]);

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
    setSelectedQuestionIds(allVisibleSelected ? new Set() : new Set(rows.map((r) => r.id)));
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
    if (
      !window.confirm(
        `هل أنت متأكد من الحذف النهائي لـ ${count} سؤال/أسئلة محددة؟ الأسئلة المرتبطة باختبارات أو محاولات نشطة لن تُحذف.`,
      )
    ) {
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
        setNotice(
          `تم حذف ${res.deletedIds.length} سؤال نهائيًا، وتعذر حذف ${res.blocked.length} لارتباطه باختبارات أو محاولات نشطة.`,
        );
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
    await run('bank-members', async (csrf) => {
      const response = await questionBankClient.changeCollectionMembers(
        bulkBankId,
        [...selectedQuestionIds],
        operation,
        csrf,
      );
      setNotice(`تم تعديل عضوية ${response.changed} سؤال في البنك.`);
      setSelectedQuestionIds(new Set());
      setReload((x) => x + 1);
    });
  }

  return {
    selectedQuestionIds,
    setSelectedQuestionIds,
    allVisibleSelected,
    toggleSelectQuestion,
    toggleSelectAll,
    bulkApproveSelected,
    bulkRejectSelected,
    bulkDeleteSelected,
    bulkArchiveSelected,
    bulkBankMembershipChange,
  };
}
