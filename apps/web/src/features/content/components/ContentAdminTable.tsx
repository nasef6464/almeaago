import { AlertTriangle, CheckCircle2, Eye, Trash2 } from 'lucide-react';
import type { ContentWorkflowStatus, CourseSummary, LessonSummary, LibrarySummary, TaxonomyCore } from '../api/content-types';
import { getCourseReadinessMeta } from '../hooks/useContentModeration';
import {
  isCourseRow,
  isFoundationRow,
  isLessonRow,
  isLibraryRow,
  workflow,
  workflowClass,
  workflowLabels,
  type ContentRow,
} from '../utils/contentAdminHelpers';
import { DataTable } from '../../../shared/components/DataTable';

interface WorkflowActionButtonsProps {
  workflowStatus: ContentWorkflowStatus;
  isAdmin: boolean;
  disabled: boolean;
  onTransition: (next: ContentWorkflowStatus) => void;
  onReject: () => void;
}

function WorkflowActionButtons({ workflowStatus, isAdmin, disabled, onTransition, onReject }: WorkflowActionButtonsProps) {
  return (
    <>
      {workflowStatus === 'draft' || workflowStatus === 'rejected' ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onTransition('pending_review')}
          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-black text-amber-800 disabled:opacity-50"
        >
          إرسال للمراجعة
        </button>
      ) : null}
      {workflowStatus === 'pending_review' && !isAdmin ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onTransition('draft')}
          className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 disabled:opacity-50"
        >
          سحب للمسودة
        </button>
      ) : null}
      {workflowStatus === 'pending_review' && isAdmin ? (
        <>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onTransition('approved')}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 disabled:opacity-50"
          >
            اعتماد
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onReject}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-800 disabled:opacity-50"
          >
            رفض
          </button>
        </>
      ) : null}
    </>
  );
}

interface ContentAdminTableProps {
  scopedRows: ContentRow[];
  taxonomy: TaxonomyCore;
  isAdmin: boolean;
  selectedIds: string[];
  onToggleSelectAll: () => void;
  onToggleSelectRow: (id: string) => void;
  mutatingIds: { course: string; lesson: string; library: string };
  onEdit: {
    course: (id: string) => void;
    lesson: (id: string) => void;
    library: (id: string) => void;
    foundation: (id: string) => void;
  };
  onPreviewCourse: (row: CourseSummary) => void;
  onPrepareCourse: (row: CourseSummary) => Promise<void>;
  onToggleCoursePublication: (row: CourseSummary) => Promise<void>;
  onWorkflow: {
    course: (row: CourseSummary, status: ContentWorkflowStatus) => Promise<boolean>;
    lesson: (row: LessonSummary, status: ContentWorkflowStatus) => Promise<boolean>;
    library: (row: LibrarySummary, status: ContentWorkflowStatus) => Promise<boolean>;
  };
  onReject: {
    course: (row: CourseSummary) => void;
    lesson: (row: LessonSummary) => void;
    library: (row: LibrarySummary) => void;
  };
  onDeleteRow: (row: ContentRow) => Promise<void>;
}

/**
 * Main tabular list view for courses, lessons, library items, and foundation topics.
 */
export function ContentAdminTable({
  scopedRows,
  taxonomy,
  isAdmin,
  selectedIds,
  onToggleSelectAll,
  onToggleSelectRow,
  mutatingIds,
  onEdit,
  onPreviewCourse,
  onPrepareCourse,
  onToggleCoursePublication,
  onWorkflow,
  onReject,
  onDeleteRow,
}: ContentAdminTableProps) {
  return (
    <DataTable
      caption="قائمة المحتوى"
      containerClassName=""
      scrollClassName="overflow-x-auto"
      tableClassName="w-full min-w-[820px] text-right text-sm"
      theadClassName="bg-gray-50 text-xs font-black text-gray-500"
      tbodyClassName="divide-y divide-gray-100"
      rowClassName="text-gray-700 hover:bg-gray-50/70"
      emptyContent={null}
      rows={scopedRows}
      rowKey={(row)=>row.id}
      columns={[
            {id:'select',header:<><input
                type="checkbox"
                aria-label="تحديد جميع العناصر"
                checked={scopedRows.length > 0 && selectedIds.length === scopedRows.length}
                onChange={onToggleSelectAll}
                className="h-4 w-4 rounded border-gray-300 text-indigo-600"
              /></>,headerClassName:'w-10 px-3 py-3',className:'px-3 py-4',cell:(row)=>{ const type = 'level' in row ? row.level : 'type' in row ? row.type : 'code' in row ? row.code : '-'; return <><input
                    type="checkbox"
                    aria-label={`تحديد ${row.title}`}
                    checked={selectedIds.includes(row.id)}
                    onChange={() => onToggleSelectRow(row.id)}
                    className="h-4 w-4 rounded border-gray-300 text-indigo-600"
                  /></>; }},
            {id:'title',header:'العنوان',headerClassName:'px-4 py-3',className:'px-4 py-4',cell:(row)=>{ return <><div className="font-black text-gray-900">{row.title}</div></>; }},
            {id:'pathSubject',header:'المسار / المادة',headerClassName:'px-4 py-3',className:'px-4 py-4',cell:(row)=>{ const path = taxonomy.paths.find((item) => item.id === row.pathId); const subject = taxonomy.subjects.find((item) => item.id === row.subjectId); return <><div className="font-bold">{path?.name || row.pathId}</div>
                  <div className="mt-1 text-xs text-gray-500">{subject?.name || row.subjectId}</div></>; }},
            {id:'status',header:'الحالة',headerClassName:'px-4 py-3',className:'px-4 py-4',cell:(row)=>{ const status = workflow(row); return <><div className="flex flex-wrap items-center gap-1.5">
                    {status ? (
                      <span className={`rounded-full px-3 py-1 text-xs font-black ${workflowClass(status)}`}>
                        {workflowLabels[status]}
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">
                        {'status' in row ? row.status : '-'}
                      </span>
                    )}
                    {isCourseRow(row) &&
                      (() => {
                        const rMeta = getCourseReadinessMeta(row);
                        return (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-black ${rMeta.className}`}
                            title={rMeta.issues.join('، ') || 'جاهز للطالب'}
                          >
                            {rMeta.isReady ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                            {rMeta.label}
                          </span>
                        );
                      })()}
                  </div></>; }},
            {id:'visibility',header:'الظهور',headerClassName:'px-4 py-3',className:'px-4 py-4',cell:(row)=>{ return <><span
                    className={`rounded-full px-3 py-1 text-xs font-black ${row.isVisible ? 'bg-sky-50 text-sky-700' : 'bg-gray-100 text-gray-500'}`}
                  >
                    {row.isVisible ? 'ظاهر' : 'مخفي'}
                  </span></>; }},
            {id:'type',header:'النوع / المستوى',headerClassName:'px-4 py-3',className:'px-4 py-4 font-bold text-gray-600',cell:(row)=>{ const type = 'level' in row ? row.level : 'type' in row ? row.type : 'code' in row ? row.code : '-'; return <>{type || '-'}</>; }},
            {id:'updated',header:'آخر تحديث',headerClassName:'px-4 py-3',className:'px-4 py-4 text-xs font-bold text-gray-500',cell:(row)=>{ return <>{new Date(row.updatedAt).toLocaleString('ar-SA')}</>; }},
            {id:'actions',header:'إجراءات',headerClassName:'px-4 py-3',className:'px-4 py-4',cell:(row)=>{ const type = 'level' in row ? row.level : 'type' in row ? row.type : 'code' in row ? row.code : '-'; return <>{isCourseRow(row) ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={mutatingIds.course === row.id}
                        onClick={() => onEdit.course(row.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50 cursor-pointer"
                      >
                        تعديل / المنهج
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewCourse(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-black text-gray-700 hover:bg-gray-100 cursor-pointer"
                        title="معاينة الدورة"
                      >
                        <Eye size={13} />
                        معاينة
                      </button>
                      {(() => {
                        const rMeta = getCourseReadinessMeta(row);
                        if (!rMeta.isReady && isAdmin && !rMeta.offerIssue) {
                          return (
                            <button
                              type="button"
                              disabled={mutatingIds.course === row.id}
                              onClick={() => void onPrepareCourse(row)}
                              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-black text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                              title={rMeta.issues.join('، ')}
                            >
                              تجهيز للطالب
                            </button>
                          );
                        }
                        return null;
                      })()}
                      <WorkflowActionButtons
                        workflowStatus={row.workflowStatus}
                        isAdmin={isAdmin}
                        disabled={mutatingIds.course === row.id}
                        onTransition={(next) => void onWorkflow.course(row, next)}
                        onReject={() => onReject.course(row)}
                      />
                      {row.workflowStatus === 'approved' && isAdmin ? (
                        <button
                          type="button"
                          disabled={mutatingIds.course === row.id}
                          onClick={() => void onToggleCoursePublication(row)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-black text-indigo-800 disabled:opacity-50"
                        >
                          {row.isPublished ? 'إلغاء النشر' : 'نشر'}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void onDeleteRow(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={13} />
                        حذف
                      </button>
                    </div>
                  ) : isLessonRow(row) ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={mutatingIds.lesson === row.id}
                        onClick={() => onEdit.lesson(row.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50"
                      >
                        تعديل
                      </button>
                      <WorkflowActionButtons
                        workflowStatus={row.workflowStatus}
                        isAdmin={isAdmin}
                        disabled={mutatingIds.lesson === row.id}
                        onTransition={(next) => void onWorkflow.lesson(row, next)}
                        onReject={() => onReject.lesson(row)}
                      />
                      <button
                        type="button"
                        onClick={() => void onDeleteRow(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={13} />
                        حذف
                      </button>
                    </div>
                  ) : isLibraryRow(row) ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={mutatingIds.library === row.id}
                        onClick={() => onEdit.library(row.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800 disabled:opacity-50"
                      >
                        تعديل
                      </button>
                      <WorkflowActionButtons
                        workflowStatus={row.workflowStatus}
                        isAdmin={isAdmin}
                        disabled={mutatingIds.library === row.id}
                        onTransition={(next) => void onWorkflow.library(row, next)}
                        onReject={() => onReject.library(row)}
                      />
                      <button
                        type="button"
                        onClick={() => void onDeleteRow(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={13} />
                        حذف
                      </button>
                    </div>
                  ) : isFoundationRow(row) ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onEdit.foundation(row.id)}
                        className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-black text-blue-800"
                      >
                        تعديل / روابط
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteRow(row)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 size={13} />
                        حذف
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-gray-400">—</span>
                  )}</>; }},
      ]}
    />
  );
}
