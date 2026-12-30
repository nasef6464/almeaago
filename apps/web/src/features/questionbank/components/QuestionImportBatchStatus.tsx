import { ImportStaffOptions } from './QuestionImportStaffDirectory';
import type { Dispatch, SetStateAction } from 'react';
import type {
  ImportBatchDetails,
  QuestionCoverage,
  QuestionWorkflowStatus,
} from '../api/questionbank-client';

export interface QuestionImportBatchStatusProps {
  batchDetails: ImportBatchDetails;
  workflowStateById: Record<string, { currentVersion: number; workflowStatus: QuestionWorkflowStatus }>;
  isAdmin: boolean;
  busy: boolean;
  eligibleStaff: Array<{ id: string; name: string; email: string }>;
  rowAssignments: Record<string, { teacherId: string; reviewerId: string }>;
  setRowAssignments: Dispatch<SetStateAction<Record<string, { teacherId: string; reviewerId: string }>>>;
  assignBusyId: string;
  saveRowAssignment: (questionId: string) => Promise<void>;
  workflowNotes: Record<string, string>;
  setWorkflowNotes: Dispatch<SetStateAction<Record<string, string>>>;
  workflowBusyId: string;
  runQuestionWorkflow: (questionId: string, nextStatus: QuestionWorkflowStatus) => Promise<void>;
  coverageSummary: QuestionCoverage | null;
}

export function QuestionImportBatchStatus({
  batchDetails,
  workflowStateById,
  isAdmin,
  busy,
  eligibleStaff,
  rowAssignments,
  setRowAssignments,
  assignBusyId,
  saveRowAssignment,
  workflowNotes,
  setWorkflowNotes,
  workflowBusyId,
  runQuestionWorkflow,
  coverageSummary,
}: QuestionImportBatchStatusProps) {
  return (
    <div
      data-testid="question-import-batch-status"
      className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-800"
    >
      <div>
        الدفعة <bdi dir="ltr">{batchDetails.batchId}</bdi> · الحالة: <span>{batchDetails.status}</span> · المدرجة:{' '}
        {batchDetails.insertedCount} / {batchDetails.requestedCount}
      </div>
      {Array.isArray(batchDetails.questions) && batchDetails.questions.length > 0 ? (
        <div data-testid="batch-workflow-handoff" className="space-y-2 border-t border-slate-200 pt-2">
          <div className="text-slate-900">إسناد ومراجعة واعتماد أسئلة الدفعة (تُحفظ افتراضيًا كقيد مراجعة pending_review، ولا تظهر للطالب قبل الاعتماد):</div>
          {batchDetails.questions.map((q) => {
            const st = workflowStateById[q.ID]?.workflowStatus || q.WorkflowStatus;
            const rowDraft = rowAssignments[q.ID];
            const assignmentDirty = Boolean(rowDraft && (rowDraft.teacherId !== (q.AssignedTeacherID || '') ||
              rowDraft.reviewerId !== (q.AssignedReviewerID || '')));
            const rowLocked = busy || batchDetails.status !== 'imported';

            const canSubmitForReview = st === 'draft' || st === 'rejected';
            const canApprove = isAdmin && st === 'pending_review';
            const canReject = isAdmin && (st === 'pending_review' || st === 'approved');
            return (
              <div
                key={q.ID}
                data-testid={`batch-workflow-row-${q.QuestionCode}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-2 font-normal"
              >
                <div>
                  <bdi dir="ltr" className="font-mono font-bold text-slate-900">
                    {q.QuestionCode}
                  </bdi>
                  <span className="ms-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold">{st}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {isAdmin ? (
                    <>
                      <select
                        aria-label={`مؤلف ${q.QuestionCode}`}
                        disabled={rowLocked}
                        value={rowAssignments[q.ID]?.teacherId ?? q.AssignedTeacherID ?? ''}
                        onChange={(e) =>
                          setRowAssignments((prev) => ({
                            ...prev,
                            [q.ID]: {
                              teacherId: e.target.value,
                              reviewerId: prev[q.ID]?.reviewerId ?? q.AssignedReviewerID ?? '',
                            },
                          }))
                        }
                        className="rounded border bg-white px-1.5 py-1 text-xs"
                      >
                        <option value="">بلا مؤلف</option>
                        <ImportStaffOptions staff={eligibleStaff} currentId={rowAssignments[q.ID]?.teacherId ?? q.AssignedTeacherID ?? ''} />
                      </select>
                      <select
                        aria-label={`مراجع ${q.QuestionCode}`}
                        disabled={rowLocked}
                        value={rowAssignments[q.ID]?.reviewerId ?? q.AssignedReviewerID ?? ''}
                        onChange={(e) =>
                          setRowAssignments((prev) => ({
                            ...prev,
                            [q.ID]: {
                              teacherId: prev[q.ID]?.teacherId ?? q.AssignedTeacherID ?? '',
                              reviewerId: e.target.value,
                            },
                          }))
                        }
                        className="rounded border bg-white px-1.5 py-1 text-xs"
                      >
                        <option value="">بلا مراجع</option>
                        <ImportStaffOptions staff={eligibleStaff} currentId={rowAssignments[q.ID]?.reviewerId ?? q.AssignedReviewerID ?? ''} />
                      </select>
                      <button
                        type="button"
                        disabled={rowLocked || assignBusyId === q.ID || !assignmentDirty}
                        onClick={() => void saveRowAssignment(q.ID)}
                        className="rounded border border-indigo-300 bg-indigo-50 px-2 py-1 font-bold text-indigo-900 hover:bg-indigo-100 disabled:opacity-40"
                      >
                        حفظ الإسناد
                      </button>
                    </>
                  ) : null}
                  <input
                    aria-label={`ملاحظة مراجعة ${q.QuestionCode}`}
                    disabled={rowLocked}
                    placeholder="سبب الإرجاع أو ملاحظة المراجع..."
                    value={workflowNotes[q.ID] || ''}
                    onChange={(e) => setWorkflowNotes((prev) => ({ ...prev, [q.ID]: e.target.value }))}
                    className="w-48 rounded border bg-white px-2 py-1 text-xs"
                  />
                  {canSubmitForReview ? (
                    <button
                      type="button"
                      disabled={rowLocked || workflowBusyId === q.ID}
                      onClick={() => void runQuestionWorkflow(q.ID, 'pending_review')}
                      className="rounded border border-sky-300 bg-sky-50 px-2 py-1 font-bold text-sky-900 hover:bg-sky-100 disabled:opacity-40"
                    >
                      تقديم للمراجعة
                    </button>
                  ) : null}
                  {canReject ? (
                    <button
                      type="button"
                      disabled={rowLocked || workflowBusyId === q.ID}
                      onClick={() => void runQuestionWorkflow(q.ID, 'rejected')}
                      className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-40"
                    >
                      إرجاع للتعديل
                    </button>
                  ) : null}
                  {canApprove ? (
                    <button
                      type="button"
                      disabled={rowLocked || workflowBusyId === q.ID}
                      onClick={() => void runQuestionWorkflow(q.ID, 'approved')}
                      className="rounded border border-emerald-300 bg-emerald-600 px-2 py-1 font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                    >
                      اعتماد مباشر
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      {coverageSummary ? (
        <div
          data-testid="batch-coverage-gaps"
          className="flex flex-wrap gap-3 border-t border-slate-200 pt-2 text-[11px] text-slate-700"
        >
          <span>تغطية المادة: الإجمالي {coverageSummary.questionsTotal}</span>
          <span>المعتمد {coverageSummary.approved}</span>
          <span>بانتظار المراجعة {coverageSummary.pendingReview}</span>
          <span>غير مرتبط مهاريًا {coverageSummary.unlinked}</span>
          <span>تغطية المهارات الرئيسية {coverageSummary.mainSkillCoverage}</span>
        </div>
      ) : null}
    </div>
  );
}
