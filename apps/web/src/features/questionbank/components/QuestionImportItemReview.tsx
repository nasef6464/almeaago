import { normalizeQuestionDifficulty } from '../questionLabels';
import type { Dispatch, SetStateAction } from 'react';
import { Trash2 } from 'lucide-react';
import { classifyVisualSimilarity, hammingDistance, suggestSkillForText } from '../utils/smartQuestionFactory';
import { optionLabel, pathPresentation, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';

export type EditableImportItem = {
  questionCode?: string;
  version?: {
    difficulty?: 'easy' | 'medium' | 'hard';
    correctOptionIndex?: number;
    imageAssetId?: string;
    explanation?: string;
    hint?: string;
    solvingStrategy?: string;
    aiContext?: {
      readableText?: string;
      speechText?: string;
      visualDescription?: string;
      optionTexts?: string[];
    };
    skillLinks?: Array<{ skillId?: string; relationType?: string }>;
    sourceMeta?: {
      learnerPresentation?: LearnerQuestionPresentation;
      sourceItemId?: string;
      printedPageNumber?: number;
      printedQuestionNumber?: number;
      dhash?: string;
      detectedText?: string;
      sourcePageAssetId?: string;
      cropRect?: { x: number; y: number; w: number; h: number };
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export function itemReviewKey(item: EditableImportItem, presentation?: LearnerQuestionPresentation, scope?: readonly string[]): string {
  // A review applies only to the exact current content and effective presentation.
  // An edit to any field invalidates the previous local ready-for-review marker.
  return JSON.stringify([item, presentation ?? null, scope ?? []]);
}

export interface QuestionImportItemReviewProps {
  parsedItems: EditableImportItem[];
  // Batch presentation chosen by the author; an item's own
  // sourceMeta.learnerPresentation always wins over this fallback.
  presentationFallback?: LearnerQuestionPresentation;
  defaultPathId: string;
  pathCodes?: Record<string, string>;
  defaultSubjectId: string;
  pending: string | null;
  skills: Array<{ id: string; name: string }>;
  reviewedKeys: Record<string, boolean>;
  setReviewedKeys: Dispatch<SetStateAction<Record<string, boolean>>>;
  expandedEditorIdx: number | null;
  setExpandedEditorIdx: Dispatch<SetStateAction<number | null>>;
  bulkDifficulty: 'easy' | 'medium' | 'hard';
  setBulkDifficulty: Dispatch<SetStateAction<'easy' | 'medium' | 'hard'>>;
  applyBulkDifficulty: () => void;
  bulkMainSkillId: string;
  setBulkMainSkillId: Dispatch<SetStateAction<string>>;
  applyBulkMainSkill: () => void;
  bankCandidates: Array<{ questionId: string; questionCode: string; dhash?: string }>;
  bankSimilarityChecked: boolean;
  bankSimilarityError: string;
  bankSimilarityMeta: { totalQuestions: number; withDHashCount: number; scannedCount: number; missingDHashCount: number } | null;
  checkBankSimilarity: () => Promise<void>;
  previewUrls: Record<string, string>;
  updateItem: (index: number, updater: (item: EditableImportItem) => EditableImportItem) => void;
  removeItem: (index: number) => void;
}

export function QuestionImportItemReview({
  parsedItems,
  presentationFallback,
  defaultPathId,
  pathCodes = {},
  defaultSubjectId,
  pending,
  skills,
  reviewedKeys,
  setReviewedKeys,
  expandedEditorIdx,
  setExpandedEditorIdx,
  bulkDifficulty,
  setBulkDifficulty,
  applyBulkDifficulty,
  bulkMainSkillId,
  setBulkMainSkillId,
  applyBulkMainSkill,
  bankCandidates,
  bankSimilarityChecked,
  bankSimilarityError,
  bankSimilarityMeta,
  checkBankSimilarity,
  previewUrls,
  updateItem,
  removeItem,
}: QuestionImportItemReviewProps) {
  const itemPath = (item: EditableImportItem) => typeof item.version?.pathId === 'string' ? item.version.pathId : defaultPathId;
  const presentationFor = (item: EditableImportItem) => pathPresentation(item.version?.sourceMeta?.learnerPresentation ?? presentationFallback, pathCodes[itemPath(item)]);
  const reviewKeyFor = (item: EditableImportItem) => itemReviewKey(item, presentationFor(item), [itemPath(item), defaultSubjectId]);

  return (
    <div data-testid="question-import-item-review" className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-slate-800">
        <span>مراجعة وتخصيص كل سؤال قبل الفحص ({parsedItems.length})</span>
        <div className="flex flex-wrap items-center gap-2">
          {defaultPathId && defaultSubjectId ? (
            <button
              type="button"
              data-testid="check-bank-similarity-btn"
              onClick={() => void checkBankSimilarity()}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-950 hover:bg-amber-100"
            >
              {bankSimilarityError
                ? 'إعادة فحص التشابه'
                : bankSimilarityChecked && bankSimilarityMeta
                  ? `تم فحص ${bankSimilarityMeta.scannedCount} من أصل ${bankSimilarityMeta.withDHashCount} ببصمة dHash${bankSimilarityMeta.missingDHashCount > 0 ? ` (${bankSimilarityMeta.missingDHashCount} بدون dHash)` : ''}`
                  : 'فحص التشابه مع بنك المادة'}
            </button>
          ) : null}
          <span className="text-emerald-800">
                جاهز للمراجعة {parsedItems.filter((it) => Boolean(reviewedKeys[reviewKeyFor(it)])).length} من {parsedItems.length} (لا يُعد اعتمادًا أكاديميًا)
          </span>
        </div>
      </div>

      <div data-testid="question-import-bulk-bar" className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-xs">
        <span className="font-bold text-slate-700">تعديل جماعي (لا يغيّر مفتاح الإجابة):</span>
        <select
          aria-label="تطبيق الصعوبة جماعيًا"
          value={bulkDifficulty}
          onChange={(e) => setBulkDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
          className="rounded-lg border bg-white px-2 py-1 font-bold"
        >
          <option value="easy">سهل</option>
          <option value="medium">متوسط</option>
          <option value="hard">صعب</option>
        </select>
        <button type="button" onClick={applyBulkDifficulty} className="rounded-lg border bg-slate-100 px-2 py-1 font-bold hover:bg-slate-200">
          تطبيق الصعوبة
        </button>
        {skills.length > 0 ? (
          <>
            <select
              aria-label="تطبيق المهارة الرئيسية جماعيًا"
              value={bulkMainSkillId}
              onChange={(e) => setBulkMainSkillId(e.target.value)}
              className="rounded-lg border bg-white px-2 py-1 font-bold"
            >
              <option value="">اختر مهارة للتطبيق...</option>
              {skills.map((sk) => (
                <option key={sk.id} value={sk.id}>{sk.name}</option>
              ))}
            </select>
            <button type="button" onClick={applyBulkMainSkill} disabled={!bulkMainSkillId} className="rounded-lg border bg-slate-100 px-2 py-1 font-bold hover:bg-slate-200 disabled:opacity-40">
              تطبيق المهارة
            </button>
          </>
        ) : null}
      </div>

      <div className="space-y-2">
        {parsedItems.map((item, idx) => {
          const v = item.version || {};
          const reviewKey = reviewKeyFor(item);
          const mainLink = Array.isArray(v.skillLinks) ? v.skillLinks.find((l) => l?.relationType === 'main') : undefined;
          const secondaryLink = Array.isArray(v.skillLinks) ? v.skillLinks.find((l) => l?.relationType === 'secondary') : undefined;
          const currentSkillId = mainLink?.skillId || '';
          const itemDHash = typeof v.sourceMeta?.dhash === 'string' ? v.sourceMeta.dhash : '';
          let batchMatch: { idx: number; dist: number; tier: string } | null = null;
          let bankMatch: { questionCode: string; dist: number; tier: string } | null = null;
          if (itemDHash) {
            for (let j = 0; j < parsedItems.length; j++) {
              if (j === idx) continue;
              const otherDHash = typeof parsedItems[j]?.version?.sourceMeta?.dhash === 'string' ? parsedItems[j]!.version!.sourceMeta!.dhash! : '';
              if (!otherDHash) continue;
              const dist = hammingDistance(itemDHash, otherDHash);
              const tier = classifyVisualSimilarity(dist);
              if (tier !== 'distinct' && (!batchMatch || dist < batchMatch.dist)) {
                batchMatch = { idx: j, dist, tier };
              }
            }
            for (const bc of bankCandidates) {
              if (!bc.dhash || bc.questionCode === item.questionCode) continue;
              const dist = hammingDistance(itemDHash, bc.dhash);
              const tier = classifyVisualSimilarity(dist);
              if (tier !== 'distinct' && (!bankMatch || dist < bankMatch.dist)) {
                bankMatch = { questionCode: bc.questionCode, dist, tier };
              }
            }
          }
          const suggestedSkill =
            typeof v.sourceMeta?.detectedText === 'string' && v.sourceMeta.detectedText
              ? suggestSkillForText(v.sourceMeta.detectedText, skills)
              : null;
          const aiCtx = v.aiContext || {};
          const itemPresentation = presentationFor(item);
          const optionTexts = Array.isArray(aiCtx.optionTexts) ? aiCtx.optionTexts : [];
          // The server materializes legacy embedded positions only when every
          // supplied AI Context answer is nonblank and the image is present.
          const authoredCount = Array.isArray(v.options) ? v.options.length : 0;
          const legacyEmbeddedCount = v.optionsEmbeddedInImage === true && Boolean(v.imageAssetId) &&
            optionTexts.every(value => typeof value === 'string' && value.trim()) ? optionTexts.length : 0;
          const count = authoredCount || legacyEmbeddedCount;
          const isEssay = v.type === 'essay';
          const optionCount = !isEssay && count >= 2 && count <= 12 ? count : 0;
          const optionIndices = Array.from({ length: optionCount }, (_, index) => index);
          const correctIndex = Number.isInteger(v.correctOptionIndex) && v.correctOptionIndex! >= 0 && v.correctOptionIndex! < optionCount ? String(v.correctOptionIndex) : '';

          return (
            <div key={`${item.questionCode || 'item'}-${idx}`} data-testid={`import-item-row-${idx}`} className="space-y-2 rounded-xl border bg-white p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="font-mono font-bold text-slate-900">
                    <span>#{idx + 1} · {item.questionCode || 'بدون رمز'}</span>
                    {v.sourceMeta?.sourceItemId ? <span className="ms-2 text-[11px] font-normal text-slate-500">({v.sourceMeta.sourceItemId})</span> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {batchMatch ? (
                      <span data-testid={`similarity-badge-${idx}`} className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                        تشابه بصري داخل الدفعة مع #{batchMatch.idx + 1} (مسافة {batchMatch.dist})
                      </span>
                    ) : null}
                    {bankMatch ? (
                      <span data-testid={`bank-similarity-badge-${idx}`} className="rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-900">
                        مرشح تشابه مع سؤال حالي <bdi dir="ltr">{bankMatch.questionCode}</bdi> (مسافة {bankMatch.dist}) — للمراجعة فقط
                      </span>
                    ) : null}
                    {suggestedSkill && suggestedSkill.skillId !== currentSkillId ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateItem(idx, (cur) => {
                            const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                              (l) => l?.relationType !== 'main',
                            );
                            return {
                              ...cur,
                              version: {
                                ...(cur.version || {}),
                                skillLinks: [{ skillId: suggestedSkill.skillId, relationType: 'main' }, ...otherLinks],
                              },
                            };
                          })
                        }
                        className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100"
                      >
                        اقتراح مهارة: {suggestedSkill.skillName} — تطبيق
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1 font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(reviewedKeys[reviewKey])}
                      onChange={(e) => setReviewedKeys((prev) => ({ ...prev, [reviewKey]: e.target.checked }))}
                    />
                  <span>جاهز للمراجعة</span>
                  </label>
                  <button
                    type="button"
                    data-testid={`toggle-ai-context-${idx}`}
                    onClick={() => setExpandedEditorIdx(expandedEditorIdx === idx ? null : idx)}
                    className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 font-bold text-sky-900 hover:bg-sky-100"
                  >
                    {expandedEditorIdx === idx ? 'إغلاق AI Context' : 'تحرير AI Context والشرح'}
                  </button>
                  <select
                    aria-label={`إجابة السؤال ${idx + 1}`}
                    value={correctIndex}
                    disabled={pending !== null || isEssay || optionCount === 0}
                    onChange={(e) => updateItem(idx, (cur) => ({ ...cur, version: { ...(cur.version || {}), correctOptionIndex: e.target.value === '' ? undefined : Number(e.target.value) } }))}
                    className="rounded-lg border bg-white px-2 py-1 font-bold"
                  >
                    <option value="">{isEssay ? 'سؤال مقالي دون مفتاح اختيارات' : optionCount ? 'غير محدد' : 'خيارات غير صالحة أو ناقصة'}</option>
                    {optionIndices.map(index => <option key={index} value={index}>{optionLabel(index, itemPresentation)} ({index})</option>)}
                  </select>
                  <select
                    aria-label={`صعوبة السؤال ${idx + 1}`}
                    value={v.difficulty ? normalizeQuestionDifficulty(v.difficulty) : 'medium'}
                    disabled={pending !== null}
                    onChange={(e) => updateItem(idx, (cur) => ({ ...cur, version: { ...(cur.version || {}), difficulty: e.target.value as 'easy' | 'medium' | 'hard' } }))}
                    className="rounded-lg border bg-white px-2 py-1 font-bold"
                  >
                    {v.difficulty && !normalizeQuestionDifficulty(v.difficulty) && <option value="">غير محدد</option>}
                    <option value="easy">سهل</option>
                    <option value="medium">متوسط</option>
                    <option value="hard">صعب</option>
                  </select>
                  {skills.length > 0 ? (
                    <select
                      aria-label={`مهارة السؤال ${idx + 1}`}
                      value={currentSkillId}
                      disabled={pending !== null}
                      onChange={(e) =>
                        updateItem(idx, (cur) => {
                          const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                            (l) => l?.relationType !== 'main',
                          );
                          return {
                            ...cur,
                            version: {
                              ...(cur.version || {}),
                              skillLinks: [{ skillId: e.target.value, relationType: 'main' }, ...otherLinks],
                            },
                          };
                        })
                      }
                      className="rounded-lg border bg-white px-2 py-1 font-bold"
                    >
                      <option value="">اختر مهارة...</option>
                      {skills.map((sk) => <option key={sk.id} value={sk.id}>{sk.name}</option>)}
                    </select>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`إزالة السؤال ${idx + 1}`}
                    disabled={pending !== null}
                    onClick={() => removeItem(idx)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 font-bold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 size={12} />
                    <span>إزالة</span>
                  </button>
                </div>
              </div>

              {expandedEditorIdx === idx ? (
                <div data-testid={`ai-context-editor-${idx}`} className="mt-2 grid gap-2 rounded-xl border border-sky-200 bg-sky-50/40 p-3 text-xs sm:grid-cols-2">
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                    <span>
                      الأصل محفوظ دون تعديل: صورة السؤال <bdi dir="ltr" className="font-mono">{v.imageAssetId || '—'}</bdi>
                      {v.sourceMeta?.sourcePageAssetId ? <> · أصل المصدر <bdi dir="ltr" className="font-mono">{v.sourceMeta.sourcePageAssetId}</bdi></> : null}
                    </span>
                    {v.sourceMeta?.cropRect ? (
                      <bdi dir="ltr" className="font-mono">
                        crop({v.sourceMeta.cropRect.x},{v.sourceMeta.cropRect.y},{v.sourceMeta.cropRect.w}×{v.sourceMeta.cropRect.h})
                      </bdi>
                    ) : null}
                  </div>
                  {v.imageAssetId && previewUrls[v.imageAssetId] ? (
                    <div className="sm:col-span-2 rounded-lg border bg-white p-2">
                      <div className="mb-1 text-[11px] font-bold text-slate-600">معاينة صورة السؤال المقصوصة للمراجع (الأصل الثابت):</div>
                      <img loading="lazy" decoding="async" src={previewUrls[v.imageAssetId]} alt={`معاينة ${item.questionCode || idx + 1}`} className="max-h-40 rounded border object-contain" />
                    </div>
                  ) : null}
                  <label className="space-y-1 font-bold sm:col-span-2">
                    <span>النص المقروء (aiContext.readableText)</span>
                    <textarea
                      dir="auto"
                      rows={2}
                      value={aiCtx.readableText || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), readableText: e.target.value } },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white p-2 font-normal"
                    />
                  </label>
                  {optionIndices.map((optIdx) => (
                    <label key={optIdx} className="space-y-1 font-bold">
                      <span>نص الخيار ({optionLabel(optIdx, itemPresentation)}) في AI Context</span>
                      <input
                        dir="auto"
                        value={optionTexts[optIdx] || ''}
                        onChange={(e) =>
                          updateItem(idx, (cur) => {
                            const prevOpts = Array.isArray(cur.version?.aiContext?.optionTexts)
                              ? [...cur.version!.aiContext!.optionTexts!]
                              : [];
                            while (prevOpts.length < optionCount) prevOpts.push('');
                            prevOpts[optIdx] = e.target.value;
                            return {
                              ...cur,
                              version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), optionTexts: prevOpts } },
                            };
                          })
                        }
                        className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                      />
                    </label>
                  ))}
                  <label className="space-y-1 font-bold">
                    <span>وصف الرسم / الشكل (aiContext.visualDescription)</span>
                    <input
                      dir="auto"
                      value={aiCtx.visualDescription || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), visualDescription: e.target.value } },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                    />
                  </label>
                  <label className="space-y-1 font-bold">
                    <span>قراءة الصوت (aiContext.speechText)</span>
                    <input
                      dir="auto"
                      value={aiCtx.speechText || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), aiContext: { ...(cur.version?.aiContext || {}), speechText: e.target.value } },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                    />
                  </label>
                  {skills.length > 0 ? (
                    <label className="space-y-1 font-bold">
                      <span>مهارة ثانوية (اختياري)</span>
                      <select
                        aria-label={`مهارة ثانوية للسؤال ${idx + 1}`}
                        value={secondaryLink?.skillId || ''}
                        onChange={(e) =>
                          updateItem(idx, (cur) => {
                            const otherLinks = (Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []).filter(
                              (l) => l?.relationType !== 'secondary',
                            );
                            const nextSec = e.target.value ? [{ skillId: e.target.value, relationType: 'secondary' }] : [];
                            return {
                              ...cur,
                              version: { ...(cur.version || {}), skillLinks: [...otherLinks, ...nextSec] },
                            };
                          })
                        }
                        className="block w-full rounded-lg border bg-white px-2 py-1 font-bold"
                      >
                        <option value="">بدون مهارة ثانوية</option>
                        {skills.map((sk) => (
                          <option key={sk.id} value={sk.id}>{sk.name}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="space-y-1 font-bold sm:col-span-2">
                    <span>الشرح المقترح في المسودة (غير معتمد أكاديميًا)</span>
                    <textarea
                      dir="auto"
                      rows={2}
                      value={v.explanation || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), explanation: e.target.value },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white p-2 font-normal"
                    />
                  </label>
                  <label className="space-y-1 font-bold">
                    <span>التلميح</span>
                    <input
                      dir="auto"
                      value={v.hint || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), hint: e.target.value },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                    />
                  </label>
                  <label className="space-y-1 font-bold">
                    <span>استراتيجية الحل</span>
                    <input
                      dir="auto"
                      value={v.solvingStrategy || ''}
                      onChange={(e) =>
                        updateItem(idx, (cur) => ({
                          ...cur,
                          version: { ...(cur.version || {}), solvingStrategy: e.target.value },
                        }))
                      }
                      className="block w-full rounded-lg border bg-white px-2 py-1 font-normal"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
