import { Archive, ExternalLink, Play, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, pathPresentation } from '../../../shared/questionPresentation';
import type { TaxonomyFull } from '../../content/api/content-types';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import type { QuestionDetail, QuestionWorkflowStatus } from '../api/questionbank-client';
import { questionStatusLabel as statusLabel, questionTypeLabel as typeLabel } from '../questionLabels';
import { EditQuestionCollections } from './QuestionCollections';
import { QuestionCodeDisclosure } from './QuestionCodeDisclosure';
import { QuestionContentEditor } from './QuestionContentEditor';
import { QuestionPresentationEditor } from './QuestionPresentationEditor';
import { QuestionSectionEditor } from './QuestionSectionEditor';

type QuestionReviewDetailModalProps = {
  detail: QuestionDetail;
  isAdmin: boolean;
  user?: { id?: string } | null;
  getCsrfToken: () => Promise<string>;
  taxonomy: TaxonomyFull;
  collectionsVersion: number;
  setDetail: Dispatch<SetStateAction<QuestionDetail | null>>;
  setZoomImageUrl: Dispatch<SetStateAction<string | null>>;
  setReload: Dispatch<SetStateAction<number>>;
  workflow: (
    nextStatus: QuestionWorkflowStatus,
    targetId?: string,
    reviewerNotes?: string,
    options?: { suppressNotice?: boolean },
  ) => Promise<{ authorNotified: boolean } | null>;
  openRejectionDialog: (ids: string[], label: string) => void;
};

export function QuestionReviewDetailModal({
  detail,
  isAdmin,
  user,
  getCsrfToken,
  taxonomy,
  collectionsVersion,
  setDetail,
  setZoomImageUrl,
  setReload,
  workflow,
  openRejectionDialog,
}: QuestionReviewDetailModalProps) {
  const detailPath = taxonomy.paths.find((path) => path.id === detail.pathId);
  const presentation = pathPresentation(detail.learnerPresentation, `${detailPath?.code ?? ''} ${detailPath?.name ?? ''}`);
  const mathDirection = presentation?.mathDirection;
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <article className="w-full max-w-4xl rounded-3xl bg-white shadow-2xl p-6 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-violet-700">
              <span>النسخة {detail.currentVersion}</span>
              <QuestionCodeDisclosure key={detail.id} code={detail.questionCode} />
            </div>
            <h2 className="text-lg font-black text-gray-900">مراجعة وتعديل عرض السؤال</h2>
          </div>
          <button
            type="button"
            onClick={() => setDetail(null)}
            className="p-2 rounded-xl text-gray-600 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {isAdmin && <QuestionSectionEditor key={`${user?.id}:${detail.id}:${detail.subjectId}`} questionId={detail.id} subjectId={detail.subjectId} sections={taxonomy.sections||[]} getCsrfToken={getCsrfToken} />}
        {isAdmin && detail.pathId && detail.subjectId && <EditQuestionCollections key={detail.id}
          questionId={detail.id} pathId={detail.pathId} subjectId={detail.subjectId} scopeVersion={collectionsVersion}
          getCsrf={getCsrfToken} onSaved={() => setReload(x => x + 1)} />}
        <QuestionPresentationEditor
          key={`${detail.id}:${detail.currentVersion}`}
          question={detail}
          getCsrf={getCsrfToken}
          onUpdated={(updated) => {
            setDetail(updated);
            setReload((value) => value + 1);
          }}
        />
        <QuestionContentEditor
          key={`content:${detail.id}:${detail.currentVersion}`}
          question={detail}
          isAdmin={isAdmin}
          getCsrf={getCsrfToken}
          onUpdated={(updated) => {
            setDetail(updated);
            setReload((value) => value + 1);
          }}
        />

        <div className="rounded-2xl bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-violet-700">
              معاينة السؤال
            </span>
            <div className="flex items-center gap-1.5">
              {detail.version.optionsEmbeddedInImage ? (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black text-violet-800">
                  خيارات بالصورة
                </span>
              ) : null}
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black shadow-xs">
                {statusLabel[detail.workflowStatus]}
              </span>
            </div>
          </div>
          <h3 className="mt-2 text-base font-black leading-relaxed">
            <QuestionRichContent value={detail.version.text || 'سؤال بصري / صورة'} mathDirection={mathDirection} />
          </h3>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-500">
            <span>{typeLabel[detail.version.type]}</span>
            <span>•</span>
            <span>الصعوبة: {detail.version.difficulty || 'متوسط'}</span>
            {detail.version.source ? (
              <>
                <span>•</span>
                <span>المصدر: {detail.version.source}</span>
              </>
            ) : null}
          </div>
        </div>

        {/* صورة السؤال المعتمدة */}
        {detail.version.imageUrl || detail.version.imageAssetId ? (
          <div className="overflow-hidden rounded-2xl border border-violet-100 bg-white p-3 shadow-xs">
            <p className="mb-2 text-xs font-black text-violet-800">صورة السؤال المعتمدة:</p>
            {detail.version.imageUrl ? (
              <img loading="lazy" decoding="async"
                src={detail.version.imageUrl}
                alt={detail.questionCode}
                className="mx-auto max-h-72 sm:max-h-80 w-full rounded-xl object-contain cursor-pointer"
                onClick={() => setZoomImageUrl(detail.version.imageUrl || null)}
              />
            ) : (
              <QuestionAssetImage
                assetId={detail.version.imageAssetId}
                alt={detail.questionCode}
                className="mx-auto max-h-72 sm:max-h-80 rounded-xl object-contain"
              />
            )}
          </div>
        ) : null}

        {/* فيديو شرح السؤال */}
        {detail.version.videoUrl ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-3 text-xs font-bold text-blue-900">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                <Play size={14} className="fill-current" />
              </div>
              <div className="min-w-0">
                <p className="font-black text-blue-950">فيديو شرح حل المسألة</p>
                <p className="text-[11px] text-blue-700 font-medium truncate">{detail.version.videoUrl}</p>
              </div>
            </div>
            <a
              href={detail.version.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-black text-white hover:bg-blue-700 transition"
            >
              فتح الفيديو <ExternalLink size={12} />
            </a>
          </div>
        ) : null}

        {/* الخيارات والإجابة الصحيحة */}
        {detail.options && detail.options.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-black text-gray-500">الخيارات والإجابة المعتمدة:</p>
            <div className="grid gap-2">
              {detail.options.map((opt, i) => {
                const isCorrect = i === detail.version.correctOptionIndex;
                return (
                  <div
                    key={i}
                    className={`flex items-center justify-between rounded-xl border p-2.5 text-xs font-bold transition-colors ${
                      isCorrect
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 shadow-xs'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                          isCorrect ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {optionLabel(i, presentation)}
                      </span>
                      <QuestionRichContent value={opt.text || `خيار ${i + 1}`} mathDirection={mathDirection} />
                      {opt.assetId ? <QuestionAssetImage assetId={opt.assetId} alt={`صورة الخيار ${i + 1}`} className="max-h-32 max-w-full rounded-lg object-contain" /> : null}
                    </div>
                    {isCorrect ? (
                      <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
                        الإجابة الصحيحة ✓
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* الشرح واستراتيجية الحل */}
        {detail.version.explanation ? (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs leading-relaxed text-indigo-950">
            <b className="text-indigo-900">الشرح وتوضيح الإجابة:</b>{' '}
            <QuestionRichContent value={detail.version.explanation} mathDirection={mathDirection} />
          </div>
        ) : null}

        {detail.version.solvingStrategy ? (
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-2.5 text-xs leading-relaxed text-emerald-950">
            <b className="text-emerald-900">استراتيجية الحل السريع في قياس:</b>{' '}
            <QuestionRichContent value={detail.version.solvingStrategy} mathDirection={mathDirection} />
          </div>
        ) : null}

        {/* أزرار العمليات */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
          {detail.workflowStatus === 'draft' || detail.workflowStatus === 'rejected' ? (
            <button
              type="button"
              onClick={() => void workflow('pending_review')}
              className="rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              إرسال للمراجعة
            </button>
          ) : null}
          {isAdmin && detail.workflowStatus === 'pending_review' ? (
            <>
              <button
                type="button"
                onClick={() => void workflow('approved')}
                className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-black text-white hover:bg-emerald-600 cursor-pointer"
              >
                اعتماد
              </button>
              <button
                type="button"
                onClick={() => openRejectionDialog([detail.id], detail.questionCode)}
                className="rounded-xl bg-rose-700 px-3 py-2 text-xs font-black text-white hover:bg-rose-600 cursor-pointer"
              >
                رفض
              </button>
            </>
          ) : null}
          {isAdmin && detail.workflowStatus !== 'archived' ? (
            <button
              type="button"
              onClick={() => void workflow('archived')}
              className="rounded-xl border px-3 py-2 text-xs font-black hover:bg-gray-50 cursor-pointer"
            >
              <Archive size={14} className="inline ml-1" /> أرشفة
            </button>
          ) : null}
        </div>
      </article>
    </div>
  );
}
