import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  questionBankClient,
  type QuestionSummary,
  type QuestionWorkflowStatus,
} from '../api/questionbank-client';
import type { ConfirmRequestOptions } from '../../../shared/components/ConfirmDialog';

interface UseQuestionBankBulkActionsOptions {
  rows: QuestionSummary[];
  setRows: Dispatch<SetStateAction<QuestionSummary[]>>;
  filterScopeKey: string;
  hasCurrentResults: boolean;
  bulkBankId: string;
  setNotice: Dispatch<SetStateAction<string>>;
  setPending: Dispatch<SetStateAction<string>>;
  setReload: Dispatch<SetStateAction<number>>;
  run: <T>(tag: string, action: (csrf: string) => Promise<T>, success?: string, isCurrent?:()=>boolean) => Promise<T | null>;
  workflow: (status: QuestionWorkflowStatus, targetId: string, notes?: string, options?: {suppressNotice?:boolean; isCurrent?:()=>boolean}) => Promise<unknown>;
  openRejectionDialog: (ids: string[], label: string) => void;
  askConfirm: (options: ConfirmRequestOptions) => Promise<boolean>;
}

export function useQuestionBankBulkActions({
  rows,
  setRows,
  filterScopeKey,
  hasCurrentResults,
  bulkBankId,
  setNotice,
  setPending,
  setReload,
  run,
  workflow,
  openRejectionDialog,
  askConfirm,
}: UseQuestionBankBulkActionsOptions) {
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(() => new Set());
  const allVisibleSelected =
    hasCurrentResults && rows.length > 0 && rows.every((row) => selectedQuestionIds.has(row.id));

  const [bulkPending,setBulkPending] = useState(false);
  const scopeGeneration = useRef(0);
  const activeBatch = useRef(false);
  useLayoutEffect(() => {
    scopeGeneration.current += 1;
    setSelectedQuestionIds(new Set());
    setBulkPending(false);
    setPending(value=>value.startsWith("bulk-workflow-")?"":value);
    activeBatch.current = false;
    return () => { scopeGeneration.current += 1; };
  }, [filterScopeKey,setPending]);

  function toggleSelectQuestion(id: string) {
    if (activeBatch.current) return;
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (activeBatch.current || !hasCurrentResults || !rows.length) return;
    setSelectedQuestionIds(allVisibleSelected ? new Set() : new Set(rows.map((r) => r.id)));
  }

  async function applySelectedWorkflow(status: 'approved' | 'archived', selectedIds?: string[]) {
    if (activeBatch.current || !hasCurrentResults || !(selectedIds?.length ?? selectedQuestionIds.size)) return;
    const ids = selectedIds ?? [...selectedQuestionIds];
    // Every write has a visible, exact version; never invent version 1 for a stale hidden selection.
    if (!ids.every(id=>rows.some(row=>row.id===id))) return;
    const generation = scopeGeneration.current;
    const isCurrent = () => scopeGeneration.current === generation;
    activeBatch.current = true;
    setBulkPending(true);
    const succeeded = new Set<string>();
    let skipped = 0;
    try {
      for (const id of ids) {
        if (!isCurrent()) return;
        const row = rows.find(item=>item.id===id)!;
        // Do not claim a mutation from a possibly stale browser summary.
        if (row.workflowStatus === status) { skipped++; continue; }
        const result = await workflow(status,id,'',{suppressNotice:true,isCurrent});
        if (result) succeeded.add(id);
      }
      if (!isCurrent()) return;
      setSelectedQuestionIds(prev=>new Set([...prev].filter(id=>!succeeded.has(id))));
      setNotice(`${status === 'approved' ? 'تم اعتماد' : 'تمت أرشفة'} ${succeeded.size} سؤال، وتعذر تنفيذ الإجراء على ${ids.length-succeeded.size-skipped}.${skipped ? ` تم تخطي ${skipped} سؤال لظهوره بالحالة المطلوبة قبل التنفيذ؛ جارٍ تحديث القائمة للتحقق.` : ''}`);
      if (skipped) setReload(v=>v+1);
    } finally {
      if (isCurrent()) { activeBatch.current=false; setBulkPending(false); }
    }
  }

  async function bulkApproveSelected() {
    await applySelectedWorkflow('approved');
  }

  function bulkRejectSelected() {
    openRejectionDialog(Array.from(selectedQuestionIds), `${selectedQuestionIds.size} سؤال محدد`);
  }

  async function bulkArchiveSelected() {
    const ids = Array.from(selectedQuestionIds);
    const generationBeforeConfirm = scopeGeneration.current;
    if (!(await askConfirm({ title: 'تأكيد الأرشفة', description: `هل أنت متأكد من أرشفة ${ids.length} سؤال/أسئلة محددة؟`, confirmLabel: 'أرشفة' }))) {
      return;
    }
    if (scopeGeneration.current !== generationBeforeConfirm) return;
    await applySelectedWorkflow('archived', ids);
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
    bulkPending,
    selectedQuestionIds,
    setSelectedQuestionIds,
    allVisibleSelected,
    toggleSelectQuestion,
    toggleSelectAll,
    bulkApproveSelected,
    bulkRejectSelected,
    bulkArchiveSelected,
    bulkBankMembershipChange,
  };
}
