import { Archive, ExternalLink, Play, X } from 'lucide-react';
import { useState, type Dispatch, type SetStateAction } from 'react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, pathPresentation, showOptionLabels, showOptionText, stripDuplicateOptionLabel } from '../../../shared/questionPresentation';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { ChoiceArtwork } from '../../learning/components/ChoiceArtwork';
import type { TaxonomyFull } from '../../content/api/content-types';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import type { QuestionDetail, QuestionWorkflowStatus } from '../api/questionbank-client';
import { questionStatusLabel as statusLabel, questionTypeLabel as typeLabel,questionDifficultyLabel } from '../questionLabels';
import { EditQuestionCollections } from './QuestionCollections';
import { QuestionCodeDisclosure } from './QuestionCodeDisclosure';
import { QuestionContentEditor } from './QuestionContentEditor';
import { QuestionPresentationEditor } from './QuestionPresentationEditor';
import { QuestionSectionEditor } from './QuestionSectionEditor';
import { resolveQuestionPreviewMedia } from '../utils/questionMedia';

type QuestionReviewDetailModalProps = {
  detail: QuestionDetail;
  previewOnly?: boolean;
  error?: string | null;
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
  previewOnly = false,
  error,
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
  const [authoringNotice, setAuthoringNotice] = useState('');
  const detailPath = taxonomy.paths.find((path) => path.id === detail.pathId);
  const presentation = pathPresentation(detail.learnerPresentation, detail.pathCode || detailPath?.code || detailPath?.name);
  const [previewWidth, setPreviewWidth] = useState<'phone' | 'tablet' | 'wide'>('wide');
  const embedded = detail.version.optionsEmbeddedInImage;
  const media = resolveQuestionPreviewMedia(detail.version.text, detail.version.imageUrl, detail.version.imageAssetId);
  const hasStemFigure = Boolean(media.resolvedImage || detail.version.imageAssetId);
  const hasChoiceImages = !embedded && detail.options.some((opt) => Boolean(opt.assetId));
  const showsOptionText = !embedded && showOptionText(presentation, false);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <article role="dialog" aria-modal="true" aria-label={previewOnly ? 'معاينة السؤال كما يراه الطالب' : 'مراجعة وتعديل عرض السؤال'} className="w-full max-w-6xl rounded-3xl bg-white shadow-2xl p-6 max-h-[92vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-violet-700">
              <span>النسخة {detail.currentVersion}</span>
              <QuestionCodeDisclosure key={detail.id} code={detail.questionCode} />
            </div>
            <h2 className="text-lg font-black text-gray-900">{previewOnly ? 'معاينة السؤال كما يراه الطالب' : 'مراجعة وتعديل عرض السؤال'}</h2>
          </div>
          <button
            type="button"
            onClick={() => setDetail(null)}
            aria-label="إغلاق تفاصيل السؤال"
            className="p-2 rounded-xl text-gray-600 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {!previewOnly && <>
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
        {authoringNotice ? <p role="status" className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">{authoringNotice}</p> : null}
        <QuestionContentEditor
          key={`content:${detail.id}:${detail.currentVersion}`}
          question={detail}
          presentation={presentation}
          skills={taxonomy.skills}
          isAdmin={isAdmin}
          getCsrf={getCsrfToken}
          onUpdated={(updated, notice) => {
            setAuthoringNotice(notice || '');
            setDetail(updated);
            setReload((value) => value + 1);
          }}
        />

        </>}

        {/* معاينة كما يراها الطالب: نفس شبكة الاختيارات وتخطيط رسمة الرأس،
            والإجابة الصحيحة علامة مراجع أسفل الاختيار لا تغيّر العرض. */}
        <div className="rounded-2xl bg-slate-50 p-4" data-learner-figure-fit={hasChoiceImages || undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-violet-700">معاينة كما يراها الطالب</span>
            <div className="flex items-center gap-1.5">
              <div role="group" aria-label="عرض المعاينة" className="flex overflow-hidden rounded-lg border border-gray-200 bg-white text-[11px] font-black">
                <button type="button" aria-pressed={previewWidth === 'phone'} onClick={() => setPreviewWidth('phone')}
                  className={`px-2.5 py-1 cursor-pointer ${previewWidth === 'phone' ? 'bg-violet-700 text-white' : 'text-gray-600'}`}>جوال</button>
                <button type="button" aria-pressed={previewWidth === 'tablet'} onClick={() => setPreviewWidth('tablet')}
                  className={`px-2.5 py-1 cursor-pointer ${previewWidth === 'tablet' ? 'bg-violet-700 text-white' : 'text-gray-600'}`}>تابلت</button>
                <button type="button" aria-pressed={previewWidth === 'wide'} onClick={() => setPreviewWidth('wide')}
                  className={`px-2.5 py-1 cursor-pointer ${previewWidth === 'wide' ? 'bg-violet-700 text-white' : 'text-gray-600'}`}>كمبيوتر</button>
              </div>
              {embedded ? (
                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-black text-violet-800">خيارات بالصورة</span>
              ) : null}
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-black shadow-xs">{statusLabel[detail.workflowStatus]}</span>
            </div>
          </div>
          {hasStemFigure ? (
            <p className="mt-2 text-xs font-black text-violet-800">
              {detail.workflowStatus === 'approved' ? 'صورة السؤال المعتمدة:'
                : detail.workflowStatus === 'archived' ? 'صورة النسخة المؤرشفة:' : 'صورة النسخة الحالية (غير معتمدة):'}
            </p>
          ) : null}
          <div data-preview-width={previewWidth}
            className={`learner-question-preview mx-auto mt-3 rounded-2xl border border-gray-100 bg-white ${previewWidth === 'phone' ? 'learner-preview-phone max-w-[390px] p-3.5' : previewWidth === 'tablet' ? 'max-w-[820px] p-3.5 sm:p-5' : 'max-w-none p-3.5 sm:p-5'}`}>
            <QuestionStemLayout
              text={!embedded && (media.displayText || !hasStemFigure) ? (
                <h3 className="text-base font-black leading-relaxed">
                  <QuestionRichContent value={media.displayText || 'سؤال بصري / صورة'} presentation={presentation} />
                </h3>
              ) : null}
              figure={hasStemFigure ? (
                <div className="overflow-hidden rounded-2xl border border-gray-100 bg-slate-50 p-2 text-center">
                  {media.resolvedImage ? (
                    <img loading="lazy" decoding="async" src={media.resolvedImage} alt={detail.version.imageAlt?.trim() || detail.questionCode}
                      className="mx-auto w-full rounded-xl object-contain cursor-zoom-in"
                      tabIndex={0}
                      onClick={() => setZoomImageUrl(media.resolvedImage || null)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setZoomImageUrl(media.resolvedImage || null);
                        }
                      }} />
                  ) : (
                    <QuestionAssetImage assetId={detail.version.imageAssetId} alt={detail.version.imageAlt?.trim() || detail.questionCode}
                      onZoom={(url) => setZoomImageUrl(url)} />
                  )}
                </div>
              ) : null}
            />
            {detail.options.length > 0 ? (
              <AutomaticChoiceGrid stemText={!embedded ? media.displayText : null} presentation={presentation} className="mt-4 gap-2" count={detail.options.length} hasImages={hasChoiceImages}
                separatesStemArtwork={hasChoiceImages && hasStemFigure}
                changeKey={JSON.stringify([detail.id, detail.currentVersion, previewWidth, detail.options])}>
                {detail.options.map((opt, i) => {
                  const isCorrect = !previewOnly && i === detail.version.correctOptionIndex;
                  const label = optionLabel(i, presentation);
                  const visibleText = stripDuplicateOptionLabel(opt.text, label, Boolean(opt.assetId), showOptionLabels(presentation, embedded));
                  return (
                    <div key={i} className={`min-w-0 rounded-xl border p-2 text-sm font-bold ${hasChoiceImages ? 'choice-artwork-tile' : ''} ${
                      isCorrect ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-100 bg-gray-50 text-gray-700'}`}>
                      <div className="min-w-0">
                        {showOptionLabels(presentation, embedded) ? <span className="me-2 inline-block min-w-7 rounded-lg bg-white p-1 text-center">{label}</span> : null}
                        {showsOptionText && visibleText ? (
                          <QuestionRichContent className="choice-fit-text" value={visibleText} presentation={presentation} />
                        ) : null}
                        {isCorrect ? <span className="mt-1 block text-[11px] font-black text-emerald-700">الإجابة الصحيحة ✓</span> : null}
                      </div>
                      {hasChoiceImages ? <ChoiceArtwork asset={opt.assetId} alt={`صورة الخيار ${label}`} onZoom={(url) => setZoomImageUrl(url)} /> : null}
                    </div>
                  );
                })}
              </AutomaticChoiceGrid>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-2 text-xs text-gray-500">
            <span>{typeLabel[detail.version.type]}</span><span>•</span>
            <span>الصعوبة: {questionDifficultyLabel(detail.version.difficulty)}</span>
            {detail.version.source ? (<><span>•</span><span>المصدر: {detail.version.source}</span></>) : null}
          </div>
        </div>

        {!previewOnly && <>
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

        {/* الشرح واستراتيجية الحل */}
        {detail.version.explanation ? (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs leading-relaxed text-indigo-950">
            <b className="text-indigo-900">الشرح وتوضيح الإجابة:</b>{' '}
            <QuestionRichContent value={detail.version.explanation} presentation={presentation} />
          </div>
        ) : null}

        {detail.version.solvingStrategy ? (
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-2.5 text-xs leading-relaxed text-emerald-950">
            <b className="text-emerald-900">استراتيجية الحل السريع في قياس:</b>{' '}
            <QuestionRichContent value={detail.version.solvingStrategy} presentation={presentation} />
          </div>
        ) : null}

        {error ? (
          <div role="alert" data-testid="question-review-modal-error" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            {error}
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
        </>}
      </article>
    </div>
  );
}
