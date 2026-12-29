import {useState} from 'react';
import {QuestionQuickClassificationDialog} from './QuestionQuickClassificationDialog';
import {isClassificationTarget,validClassificationSelection} from '../utils/questionClassificationRevision';
import { AlertCircle, ChevronLeft, ChevronRight, Copy, Edit2, Eye, FilePlus2, Loader2, Trash2, Video } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import type { QuestionFilters, QuestionSummary, QuestionWorkflowStatus } from '../api/questionbank-client';
import { questionStatusLabel as statusLabel,normalizeQuestionDifficulty,questionDifficultyLabel } from '../questionLabels';
import { resolveQuestionMedia } from '../utils/questionMedia';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, pathPresentation, resolveQuestionDirection, showOptionText } from '../../../shared/questionPresentation';
import { choiceGridDirection } from '../../../shared/choiceGridLayout';

type QuestionBankTableProps = {
  rows: QuestionSummary[];
  taxonomy: TaxonomyFull;
  hasCurrentResults: boolean;
  currentRequestFailed: boolean;
  allVisibleSelected: boolean;
  selectedQuestionIds: Set<string>;
  filters: QuestionFilters;
  setFilters: Dispatch<SetStateAction<QuestionFilters>>;
  hasMore: boolean;
  isAdmin: boolean;
  getCsrf: () => Promise<string>;
  pending: string;
  setZoomImageUrl: Dispatch<SetStateAction<string | null>>;
  setReload: Dispatch<SetStateAction<number>>;
  toggleSelectAll: () => void;
  toggleSelectQuestion: (id: string) => void;
  openQuestion: (id: string, previewOnly?: boolean) => Promise<void>;
  openRejectionDialog: (ids: string[], label: string) => void;
  workflow: (
    nextStatus: QuestionWorkflowStatus,
    targetId?: string,
    reviewerNotes?: string,
    options?: { suppressNotice?: boolean },
  ) => Promise<{ authorNotified: boolean } | null>;
  duplicateQuestion: (row: QuestionSummary) => Promise<void>;
  cloneToBuilder?: (row: QuestionSummary) => Promise<void>;
  deleteQuestion: (rowId: string) => Promise<void>;
};

export function QuestionBankTable({
  rows,
  taxonomy,
  hasCurrentResults,
  currentRequestFailed,
  allVisibleSelected,
  selectedQuestionIds,
  filters,
  setFilters,
  hasMore,
  isAdmin,
  getCsrf,pending,
  setZoomImageUrl,
  setReload,
  toggleSelectAll,
  toggleSelectQuestion,
  openQuestion,
  openRejectionDialog,
  workflow,
  duplicateQuestion,
  cloneToBuilder,
  deleteQuestion,
}: QuestionBankTableProps) {
  const [classificationTargets,setClassificationTargets]=useState<QuestionSummary[]|null>(null);
  const selectedRows=rows.filter(row=>selectedQuestionIds.has(row.id));
  const bulkClassifiable=hasCurrentResults&&selectedRows.length===selectedQuestionIds.size&&validClassificationSelection(selectedRows);
  return (
    <article className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
      {isAdmin&&selectedQuestionIds.size>0?<div className="p-2 border-b"><button type="button" disabled={Boolean(pending)||!bulkClassifiable} onClick={()=>setClassificationTargets(selectedRows)} className="rounded-lg border px-3 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50">تغيير تصنيف المحدد ({selectedQuestionIds.size})</button>{!bulkClassifiable?<span className="text-xs text-slate-600 ms-2">حدد أسئلة منصة معروضة في نفس المسار والمادة.</span>:null}</div>:null}
      {classificationTargets?<QuestionQuickClassificationDialog targets={classificationTargets} skills={taxonomy.skills} getCsrf={getCsrf} onClose={()=>setClassificationTargets(null)} onUpdated={()=>setReload(value=>value+1)}/>:null}
      <div className="overflow-x-auto" role="region" aria-label="جدول بنك الأسئلة" tabIndex={0}>
        <table className="w-full text-right border-collapse">
          <thead className="bg-slate-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-4 text-center w-12">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={pending === "bulk-workflow" || !hasCurrentResults || rows.length === 0}
                  onChange={toggleSelectAll}
                  aria-label="تحديد جميع الأسئلة المعروضة"
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  title={
                    allVisibleSelected ? 'إلغاء تحديد كل الأسئلة' : 'تحديد جميع الأسئلة المعروضة'
                  }
                />
              </th>
              <th className="px-4 py-4 text-sm font-black text-gray-700 min-w-[280px]">نص السؤال</th>
              <th className="px-4 py-4 text-sm font-black text-gray-700 min-w-[150px]">المهارات الفرعية</th>
              <th className="px-4 py-4 text-sm font-black text-gray-700">الصعوبة</th>
              <th className="px-4 py-4 text-sm font-black text-gray-700 min-w-[140px]">الاستخدام والأداء</th>
              <th className="px-4 py-4 text-sm font-black text-gray-700">الحالة</th>
              <th className="px-4 py-4 text-center text-sm font-black text-gray-700 min-w-[150px]">الإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {currentRequestFailed ? (
              <tr><td colSpan={7} className="p-12 text-center text-sm font-bold text-gray-500">
                تعذر تحميل نتائج هذه الفلاتر.
                <button type="button" className="ms-2 underline" onClick={() => setReload(value => value + 1)}>إعادة المحاولة</button>
              </td></tr>
            ) : !hasCurrentResults ? (
              <tr>
                <td colSpan={7} className="p-12 text-center text-sm font-bold text-gray-600">
                  <Loader2 className="animate-spin text-violet-700 inline ml-2" size={20} />
                  جاري تحميل بنك الأسئلة والصور...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-12 text-center text-sm font-bold text-gray-600">
                  لا توجد أسئلة تطابق معايير الفلترة المحددة.
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const isSelected = selectedQuestionIds.has(row.id);
                const mainSkill = taxonomy.skills.find((s) => s.id === row.mainSkillId);
                const subSkills = taxonomy.skills.filter((s) => (row.skillIds || []).includes(s.id));
                const { displayText, resolvedImage } = resolveQuestionMedia(row.text, row.imageUrl);
                const rowPath = taxonomy.paths.find((path) => path.id === row.pathId);
                const presentation = pathPresentation(row.learnerPresentation, `${rowPath?.code ?? ''} ${rowPath?.name ?? ''}`);
                return (
                  <tr
                    key={row.id}
                    className={`hover:bg-slate-50/70 transition-colors ${isSelected ? 'bg-indigo-50/40' : ''}`}
                  >
                    <td className="px-4 py-4 text-center align-top pt-6">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        disabled={pending === "bulk-workflow"}
                        onChange={() => toggleSelectQuestion(row.id)}
                        aria-label={`تحديد السؤال ${row.questionCode}`}
                        className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </td>

                    {/* 1. نص وصورة السؤال المباشرة (مع الشارات) */}
                    <td className="px-6 py-4 align-top">
                      <div className="space-y-2.5">
                        {displayText ? (
                          <QuestionRichContent
                            as="div"
                            className="text-sm font-semibold text-gray-800 leading-relaxed max-w-[560px]"
                            value={displayText}
                            mathDirection={presentation?.mathDirection}
                            presentation={presentation}
                          />
                        ) : null}

                        {/* بطاقة صورة السؤال المباشرة الكبيرة */}
                        {resolvedImage ? (
                          <div
                            className="w-full max-w-[420px] overflow-hidden rounded-xl border border-indigo-100/90 bg-slate-50 p-2 shadow-xs group cursor-pointer hover:border-indigo-300 transition-all"
                            onClick={() => setZoomImageUrl(resolvedImage || null)}
                            title="اضغط لتكبير صورة السؤال"
                          >
                            <img
                              src={resolvedImage}
                              alt={row.questionCode}
                              className="mx-auto max-h-40 sm:max-h-48 w-auto max-w-full object-contain cursor-pointer hover:scale-[1.02] transition-transform duration-200"
                              loading="lazy"
                            />
                            <div className="line-clamp-1 text-[11px] font-bold text-gray-600 mt-1 flex items-center justify-between">
                              <span>اضغط معاينة لرؤية السؤال كاملاً.</span>
                              <Eye size={13} className="text-indigo-500" />
                            </div>
                          </div>
                        ) : row.imageAssetId ? (
                          <div
                            className="w-full max-w-[420px] overflow-hidden rounded-xl border border-indigo-100/90 bg-slate-50 p-2 shadow-xs cursor-pointer hover:border-indigo-300 transition-all"
                            onClick={() => void openQuestion(row.id)}
                          >
                            <QuestionAssetImage
                              assetId={row.imageAssetId}
                              alt={row.questionCode}
                              className="mx-auto max-h-40 sm:max-h-48 w-auto max-w-full object-contain cursor-pointer hover:scale-[1.02] transition-transform duration-200"
                            />
                            <div className="line-clamp-1 text-[11px] font-bold text-gray-600 mt-1">
                              اضغط معاينة لرؤية السؤال كاملاً.
                            </div>
                          </div>
                        ) : !displayText ? (
                          <div className="text-sm text-gray-600">سؤال بدون نص أو صورة</div>
                        ) : null}

                        {/* خيارات السؤال أ، ب، ج، د المطابقة للشكل القديم */}
                        {row.options && row.options.length > 0 && !row.optionsEmbeddedInImage && (
                          <div
                            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 max-w-[560px]"
                            dir={choiceGridDirection(resolveQuestionDirection(displayText, presentation))}
                          >
                            {row.options.map((opt) => {
                              const letter = optionLabel(opt.index, presentation);
                              const showLabels = presentation?.showOptionLabels !== false;
                              return (
                                <div
                                  key={opt.index}
                                  className="flex flex-col items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/70 text-xs font-semibold text-gray-700"
                                >
                                  {showLabels ? <span className="w-5 h-5 flex items-center justify-center rounded-md bg-indigo-100 text-indigo-700 font-bold text-[11px] shrink-0">
                                    {letter}
                                  </span> : null}
                                  {showOptionText(presentation, false) && opt.text.trim() ? <QuestionRichContent className="truncate font-medium" value={opt.text} mathDirection={presentation?.mathDirection} /> : null}
                                  {opt.assetId ? <QuestionAssetImage assetId={opt.assetId} alt={`صورة الخيار ${letter}`} onZoom={setZoomImageUrl} className="mx-auto max-h-20 max-w-full object-contain" /> : null}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* شارات السؤال المرجعية */}
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-gray-100">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-black bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {row.questionCode}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600">
                            {row.ownerType === 'teacher' ? 'سؤال معلم' : 'سؤال المنصة'}
                          </span>
                          {row.hasVideo ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                              <Video size={11} className="text-emerald-600" />
                              فيديو متوفر
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200/70">
                              <AlertCircle size={10} className="text-amber-500" />
                              بدون فيديو
                            </span>
                          )}
                          {row.hasExplanation ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-50 text-teal-700 border border-teal-200/70">
                              يحتوي شرح نصي
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/70">
                              بدون شرح
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* 2. المهارات الفرعية */}
                    <td className="px-6 py-4 align-top">
                      <div className="flex flex-col gap-1.5 max-w-[200px]">
                        {isAdmin&&isClassificationTarget(row)?<button type="button" aria-label={`تغيير تصنيف ${row.questionCode}`} disabled={Boolean(pending)||!hasCurrentResults} onClick={()=>setClassificationTargets([row])} className="text-right text-xs font-black text-indigo-700 underline disabled:opacity-50">{mainSkill?.name||'غير مرتبط'} ▾</button>:mainSkill?<div className="text-xs font-black text-gray-800">{mainSkill.name}</div>:null}
                        <div className="flex flex-col gap-1">
                          {subSkills.length > 0 ? (
                            subSkills.map((sk) => (
                              <div key={sk.id} className="flex flex-col gap-0.5">
                                {sk.code ? (
                                  <span className="inline-block w-fit px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                    {sk.code}
                                  </span>
                                ) : null}
                                {isAdmin&&isClassificationTarget(row)?<button type="button" aria-label={`تغيير تصنيف ${row.questionCode} من ${sk.name}`} disabled={Boolean(pending)||!hasCurrentResults} onClick={()=>setClassificationTargets([row])} className="text-right text-xs font-semibold text-indigo-700 underline disabled:opacity-50">{sk.name}</button>:<span className="text-xs font-semibold text-gray-700">{sk.name}</span>}
                              </div>
                            ))
                          ) : (
                            <span className="text-xs text-gray-600">غير مرتبط</span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* 3. الصعوبة */}
                    <td className="px-6 py-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                          normalizeQuestionDifficulty(row.difficulty) === 'easy'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                            : normalizeQuestionDifficulty(row.difficulty) === 'medium'
                              ? 'bg-amber-50 text-amber-700 border-amber-200/70'
                              : normalizeQuestionDifficulty(row.difficulty) === 'hard' ? 'bg-red-50 text-red-700 border-red-200/70' : 'bg-slate-50 text-slate-500 border-slate-200/70'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            normalizeQuestionDifficulty(row.difficulty) === 'easy'
                              ? 'bg-emerald-500'
                              : normalizeQuestionDifficulty(row.difficulty) === 'medium'
                                ? 'bg-amber-500'
                                : normalizeQuestionDifficulty(row.difficulty) === 'hard' ? 'bg-red-500' : 'bg-slate-400'
                          }`}
                        />
                        {questionDifficultyLabel(row.difficulty)}
                      </span>
                    </td>

                    {/* 4. الاستخدام والأداء */}
                    <td className="px-6 py-4 align-top">
                      <div className="min-w-[140px] p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs font-bold text-gray-600"
                        title="إحصاءات المحاولات والدقة والوقت غير متاحة في هذا الجدول">
                        لا تتوفر بيانات
                      </div>
                    </td>

                    {/* 5. الحالة */}
                    <td className="px-6 py-4 align-top whitespace-nowrap">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          row.workflowStatus === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : row.workflowStatus === 'pending_review'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : row.workflowStatus === 'rejected'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-gray-100 text-gray-600 border border-gray-200'
                        }`}
                      >
                        {statusLabel[row.workflowStatus]}
                      </span>
                    </td>

                    {/* 6. الإجراءات - مطابقة دقيقة 1:1 للصورة القديمة */}
                    <td className="px-4 py-4 align-top whitespace-nowrap min-w-[140px]">
                      <div className="flex flex-col items-center justify-center gap-1.5 w-full">
                        {/* الصف العلوي: اعتماد/رفض (زر واحد فقط حسب الحالة) + معاينة + نسخ */}
                        <div className="flex items-center gap-1">
                          {isAdmin && row.workflowStatus !== 'archived' && (
                            row.workflowStatus === 'approved' ? (
                              <button
                                type="button"
                                disabled={pending === "bulk-workflow"}
                                onClick={() => openRejectionDialog([row.id], row.questionCode)}
                                aria-label={`رفض ${row.questionCode}`}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer border border-rose-200/60"
                                title="رفض السؤال"
                              >
                                رفض
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={pending === "bulk-workflow"}
                                onClick={() => void workflow('approved', row.id)}
                                aria-label={`اعتماد ${row.questionCode}`}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer border border-emerald-200/60"
                                title="اعتماد السؤال"
                              >
                                اعتماد
                              </button>
                            )
                          )}
                          <button
                            type="button"
                            disabled={pending === "bulk-workflow"}
                            onClick={() => void openQuestion(row.id, true)}
                            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            title="معاينة السؤال"
                            aria-label={`معاينة السؤال ${row.questionCode} كما يراه الطالب`}
                          >
                            <Eye size={17} />
                          </button>
                          <button
                            type="button"
                            disabled={pending === "bulk-workflow"}
                            onClick={() => void duplicateQuestion(row)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                            title="نسخ السؤال"
                          >
                            <Copy size={17} />
                          </button>
                          {cloneToBuilder ? (
                            <button
                              type="button"
                              disabled={pending === "bulk-workflow"}
                              onClick={() => void cloneToBuilder(row)}
                              className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                              title="فتح نسخة في المنشئ الموحد (لنقلها لمادة أخرى)"
                              aria-label={`نسخ ${row.questionCode} إلى المنشئ الموحد`}
                            >
                              <FilePlus2 size={17} />
                            </button>
                          ) : null}
                        </div>

                        {/* الصف السفلي: تعديل + حذف */}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={pending === "bulk-workflow"}
                            onClick={() => void openQuestion(row.id)}
                            aria-label="فتح"
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="فتح"
                          >
                            <Edit2 size={17} />
                          </button>
                          <button
                            type="button"
                            disabled={pending === "bulk-workflow"}
                            onClick={() => void openQuestion(row.id)}
                            aria-label="فتح وتفاصيل"
                            className="px-2 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                            title="فتح وتفاصيل"
                          >
                            فتح وتفاصيل
                          </button>
                          <button
                            type="button"
                            disabled={pending === "bulk-workflow"}
                            onClick={() => void deleteQuestion(row.id)}
                            aria-label="أرشفة"
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            title="أرشفة السؤال"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      <div className="flex items-center justify-between p-4 border-t border-gray-100 bg-slate-50/50">
        <button
          type="button"
          disabled={pending === "bulk-workflow" || !hasCurrentResults || (filters.page || 1) <= 1}
          onClick={() => setFilters((x) => ({ ...x, page: (x.page || 1) - 1 }))}
          className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-black text-gray-700 disabled:opacity-40 hover:bg-gray-50 shadow-xs cursor-pointer"
        >
          <ChevronRight size={16} /> الصفحة السابقة
        </button>
        <span className="text-xs font-bold text-gray-500">صفحة {filters.page || 1}</span>
        <button
          type="button"
          disabled={pending === "bulk-workflow" || !hasCurrentResults || !hasMore}
          onClick={() => setFilters((x) => ({ ...x, page: (x.page || 1) + 1 }))}
          className="inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-black text-gray-700 disabled:opacity-40 hover:bg-gray-50 shadow-xs cursor-pointer"
        >
          الصفحة التالية <ChevronLeft size={16} />
        </button>
      </div>
    </article>
  );
}
