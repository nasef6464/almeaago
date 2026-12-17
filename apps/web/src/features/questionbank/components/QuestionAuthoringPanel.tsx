import { BookOpen, ImageUp, Trash2, Video, XCircle } from 'lucide-react';
import type { ClipboardEvent, Dispatch, SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import type { MediaAsset, QuestionCollection, QuestionType } from '../api/questionbank-client';
import type { QuestionCreateState } from '../questionCreate';
import { questionTypeLabel as typeLabel } from '../questionLabels';
import { QuestionCollectionChecks } from './QuestionCollections';
import { QuestionDrawingPad } from './QuestionDrawingPad';

type QuestionCollectionsState = { loading: boolean; error: string; items: QuestionCollection[] };

type QuestionAuthoringPanelProps = {
  setShowCreate: (value: boolean) => void;
  create: QuestionCreateState;
  setCreate: Dispatch<SetStateAction<QuestionCreateState>>;
  taxonomy: TaxonomyFull;
  createSubjects: TaxonomyFull['subjects'];
  createMainSkills: TaxonomyFull['skills'];
  createSubSkills: TaxonomyFull['skills'];
  isAdmin: boolean;
  createCollections: QuestionCollectionsState;
  mediaFile: File | null;
  mediaAsset: MediaAsset | null;
  imagePreviewUrl: string;
  pending: string;
  showDrawingPad: boolean;
  setShowDrawingPad: Dispatch<SetStateAction<boolean>>;
  autoGenerateCode: () => void;
  handlePasteImage: (event: ClipboardEvent) => void;
  handleInsertDrawing: (dataUrl: string) => void | Promise<void>;
  selectImage: (file: File) => void;
  removeImage: () => void;
  uploadMedia: () => Promise<void>;
  createQuestion: () => Promise<void>;
  updateOption: (index: number, value: string) => void;
};

export function QuestionAuthoringPanel({
  setShowCreate,
  create,
  setCreate,
  taxonomy,
  createSubjects,
  createMainSkills,
  createSubSkills,
  isAdmin,
  createCollections,
  mediaFile,
  mediaAsset,
  imagePreviewUrl,
  pending,
  showDrawingPad,
  setShowDrawingPad,
  autoGenerateCode,
  handlePasteImage,
  handleInsertDrawing,
  selectImage,
  removeImage,
  uploadMedia,
  createQuestion,
  updateOption,
}: QuestionAuthoringPanelProps) {
  return (
    <section
      onPaste={handlePasteImage}
      className="rounded-3xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm sm:p-5"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-black text-amber-700">AUTHORING · UNIFIED BUILDER</p>
          <h2 className="text-xl font-black">
            منشئ الأسئلة الموحد (يدعم لصق الصور مباشرة Ctrl+V وفيديو الشرح وسياق AI)
          </h2>
        </div>
        <button
          type="button"
          aria-label="إغلاق إنشاء السؤال"
          onClick={() => setShowCreate(false)}
          className="cursor-pointer"
        >
          <XCircle size={20} />
        </button>
      </div>

      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-black text-amber-900">
            <BookOpen size={16} className="text-amber-700" />
            <span>النص القرائي / قطعة الفهم (استيعاب المقروء - اختياري)</span>
          </div>
          <button
            type="button"
            onClick={() => setCreate((prev) => ({ ...prev, showPassage: !prev.showPassage }))}
            className="text-xs font-black text-amber-800 hover:underline cursor-pointer"
          >
            {create.showPassage ? 'إخفاء القطعة' : '+ إضافة قطعة للسؤال'}
          </button>
        </div>
        {create.showPassage ? (
          <textarea
            rows={4}
            value={create.passage}
            onChange={(e) => setCreate({ ...create, passage: e.target.value })}
            placeholder="أدخل نص القطعة أو المقال القرائي هنا..."
            className="w-full rounded-xl border border-amber-300 bg-white p-3 text-sm font-medium leading-relaxed outline-none focus:border-amber-500"
          />
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex gap-2">
              <input
                aria-label="كود السؤال الجديد"
                value={create.questionCode}
                onChange={(e) => setCreate({ ...create, questionCode: e.target.value })}
                placeholder="الكود الثابت (مثال: Q-ALG-01)"
                className="min-w-0 flex-1 rounded-xl border p-2.5 font-bold"
              />
              <button
                type="button"
                onClick={autoGenerateCode}
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-black text-indigo-700 hover:bg-indigo-50 shrink-0 cursor-pointer"
                title="توليد كود تلقائي"
              >
                كود تلقائي
              </button>
            </div>
            <select
              aria-label="نوع السؤال الجديد"
              value={create.type}
              onChange={(e) => setCreate({ ...create, type: e.target.value as QuestionType })}
              className="rounded-xl border p-2.5"
            >
              {Object.entries(typeLabel).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label="مسار السؤال الجديد"
              value={create.pathId}
              onChange={(e) =>
                setCreate({ ...create, pathId: e.target.value, subjectId: '', sectionId: '', collectionIds: [], mainSkillId: '', subSkillId: '' })
              }
              className="rounded-xl border p-2.5"
            >
              <option value="">اختر المسار</option>
              {taxonomy.paths.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select
              aria-label="مادة السؤال الجديد"
              value={create.subjectId}
              onChange={(e) =>
                setCreate({ ...create, subjectId: e.target.value, sectionId: '', collectionIds: [], mainSkillId: '', subSkillId: '' })
              }
              className="rounded-xl border p-2.5"
            >
              <option value="">اختر المادة</option>
              {createSubjects.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>
          {isAdmin && create.subjectId && <QuestionCollectionChecks collections={createCollections.items}
            ids={create.collectionIds} onChange={ids => setCreate(prev => ({ ...prev, collectionIds: ids }))} />}
          {isAdmin && createCollections.error && <p role="alert" className="text-xs text-rose-700">{createCollections.error}</p>}
          {isAdmin && <label className="block text-xs font-bold text-slate-700">قسم السؤال (اختياري)<select aria-label="قسم السؤال الجديد" value={create.sectionId} onChange={event=>setCreate({...create,sectionId:event.target.value})} disabled={!create.subjectId} className="mt-1 w-full rounded-xl border p-2.5"><option value="">بدون قسم</option>{(taxonomy.sections||[]).filter(section=>section.subjectId===create.subjectId).map(section=><option key={section.id} value={section.id}>{section.name}</option>)}</select></label>}
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label="المهارة الرئيسية للسؤال"
              value={create.mainSkillId}
              onChange={(e) => setCreate({ ...create, mainSkillId: e.target.value, subSkillId: '' })}
              className="rounded-xl border p-2.5"
            >
              <option value="">المهارة الرئيسية</option>
              {createMainSkills.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select
              aria-label="المهارة الفرعية للسؤال"
              value={create.subSkillId}
              onChange={(e) => setCreate({ ...create, subSkillId: e.target.value })}
              className="rounded-xl border p-2.5"
            >
              <option value="">مهارة فرعية اختيارية</option>
              {createSubSkills.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-black text-slate-700 flex items-center gap-1.5">
                <Video size={14} className="text-blue-600" />
                رابط فيديو شرح السؤال (اختياري)
              </label>
              <input
                type="url"
                value={create.videoUrl}
                onChange={(e) => setCreate({ ...create, videoUrl: e.target.value })}
                placeholder="https://... فيديو شرح حل المسألة"
                className="w-full rounded-xl border p-2 text-xs font-medium"
              />
            </div>
            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  aria-label="الاختيارات وقيمها داخل صورة السؤال"
                  checked={create.optionsEmbeddedInImage}
                  onChange={(e) =>
                    setCreate({
                      ...create,
                      optionsEmbeddedInImage: e.target.checked,
                      showOptionText: !e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                <span>الاختيارات وقيمها داخل صورة السؤال</span>
              </label>
            </div>
          </div>

          <textarea
            aria-label="نص السؤال الجديد"
            value={create.text}
            onPaste={handlePasteImage}
            onChange={(e) => setCreate({ ...create, text: e.target.value })}
            placeholder="نص السؤال... يمكنك لصق صورة السؤال مباشرة هنا بالضغط على Ctrl+V"
            className="min-h-24 w-full rounded-xl border p-3 leading-relaxed"
          />
          <fieldset className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
            <legend className="px-1 text-xs font-black text-indigo-900">طريقة عرض السؤال والخيارات</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">
                رقم السؤال (اختياري)
                <input
                  aria-label="رقم السؤال الاختياري"
                  maxLength={50}
                  value={create.questionNumber}
                  onChange={(e) => setCreate({ ...create, questionNumber: e.target.value })}
                  placeholder="اتركه فارغاً لاستخدام ترقيم الاختبار"
                  className="mt-1 w-full rounded-xl border bg-white p-2"
                />
              </label>
              <label className="text-xs font-bold text-slate-700">
                حروف الاختيارات الافتراضية
                <select
                  aria-label="حروف الاختيارات الافتراضية"
                  value={create.optionLabelStyle}
                  onChange={(e) =>
                    setCreate({ ...create, optionLabelStyle: e.target.value as 'arabic' | 'latin' })
                  }
                  className="mt-1 w-full rounded-xl border bg-white p-2"
                >
                  <option value="arabic">أ، ب، ج، د</option>
                  <option value="latin">A, B, C, D</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-700">
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار رقم السؤال"
                  checked={create.showQuestionNumber}
                  onChange={(e) => setCreate({ ...create, showQuestionNumber: e.target.checked })}
                />{' '}
                إظهار رقم السؤال
              </label>
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار رموز الاختيارات"
                  checked={create.showOptionLabels}
                  onChange={(e) => setCreate({ ...create, showOptionLabels: e.target.checked })}
                />{' '}
                إظهار رموز الاختيارات
              </label>
              <label>
                <input
                  type="checkbox"
                  aria-label="إظهار نص الاختيارات"
                  checked={create.showOptionText}
                  onChange={(e) => setCreate({ ...create, showOptionText: e.target.checked })}
                />{' '}
                إظهار نص الاختيارات
              </label>
            </div>
          </fieldset>
          {create.type !== 'essay' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {create.options.map((v, i) => (
                <label key={i} className="text-xs font-bold">
                  الخيار {['أ', 'ب', 'ج', 'د'][i] || i + 1}
                  <div className="mt-1 flex gap-2">
                    <input
                      aria-label={`رمز الخيار ${i + 1}`}
                      maxLength={24}
                      value={create.optionLabels[i]}
                      onChange={(e) =>
                        setCreate((prev) => ({
                          ...prev,
                          optionLabels: prev.optionLabels.map((label, index) =>
                            index === i ? e.target.value : label
                          ),
                        }))
                      }
                      placeholder={
                        create.optionLabelStyle === 'latin'
                          ? ['A', 'B', 'C', 'D'][i]
                          : ['أ', 'ب', 'ج', 'د'][i]
                      }
                      className="w-16 rounded-xl border p-2 text-center text-xs"
                    />
                    <input
                      aria-label={`نص الخيار ${i + 1}`}
                      value={v}
                      onChange={(e) => updateOption(i, e.target.value)}
                      placeholder={
                        create.optionsEmbeddedInImage
                          ? `قيمة الخيار في الصورة (أو الرمز)`
                          : `محتوى الخيار ${i + 1}`
                      }
                      className="min-w-0 flex-1 rounded-xl border p-2 text-xs"
                    />
                    <input
                      aria-label={`الإجابة الصحيحة ${i + 1}`}
                      type="radio"
                      name="correct-option"
                      checked={create.correctOptionIndex === i}
                      onChange={() => setCreate({ ...create, correctOptionIndex: i })}
                      className="accent-emerald-600"
                    />
                  </div>
                </label>
              ))}
            </div>
          ) : null}
        </div>

        <div className="space-y-3">
          <textarea
            aria-label="شرح السؤال الجديد"
            value={create.explanation}
            onChange={(e) => setCreate({ ...create, explanation: e.target.value })}
            placeholder="الشرح وتوضيح الإجابة الصحيحة..."
            className="min-h-20 w-full rounded-xl border p-3 leading-relaxed"
          />
          <textarea
            aria-label="استراتيجية الحل السريع للسؤال"
            value={create.solvingStrategy}
            onChange={(e) => setCreate({ ...create, solvingStrategy: e.target.value })}
            placeholder="استراتيجية قياس والحل السريع..."
            className="min-h-16 w-full rounded-xl border p-3 leading-relaxed"
          />

          {/* Upload image box */}
          <div data-testid="question-image-upload" className="rounded-2xl border border-violet-200 bg-white p-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageUp size={18} className="text-violet-700" />
                <h3 className="font-black text-sm">صورة السؤال — لصق أو رفع فوري</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDrawingPad((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
                  data-testid="question-editor-toggle-drawing"
                >
                  <span>📐 {showDrawingPad ? 'إخفاء لوحة الرسم' : 'رسم شكل هندسي'}</span>
                </button>
                {imagePreviewUrl || mediaAsset || create.imageAssetId ? (
                  <button
                    type="button"
                    onClick={removeImage}
                    disabled={pending === 'create'}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <Trash2 size={14} /> إزالة الصورة
                  </button>
                ) : null}
              </div>
            </div>

            {showDrawingPad && (
              <div className="mt-3">
                <QuestionDrawingPad
                  onInsertImage={(dataUrl) => void handleInsertDrawing(dataUrl)}
                  onClose={() => setShowDrawingPad(false)}
                />
              </div>
            )}

            <div className="mt-3 space-y-2" onPaste={handlePasteImage}>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">وصف صورة السؤال (النص البديل)</label>
                <input
                  aria-label="وصف صورة السؤال"
                  type="text"
                  value={create.imageAlt}
                  onChange={(e) => setCreate({ ...create, imageAlt: e.target.value })}
                  placeholder="وصف صورة السؤال أو النص البديل..."
                  className="w-full rounded-xl border bg-white p-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                <input
                  aria-label="ملف صورة السؤال"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={pending === 'media' || pending === 'create'}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    if (file) selectImage(file);
                    e.target.value = '';
                  }}
                  className="block w-full min-w-0 text-xs text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => void uploadMedia()}
                  disabled={!mediaFile || Boolean(mediaAsset) || pending === 'media' || pending === 'create'}
                  className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {pending === 'media' ? 'جارٍ التحقق…' : 'رفع وتحقق'}
                </button>
              </div>
              {mediaFile && (
                <div className="space-y-1 text-xs">
                  <bdi className="block break-all text-slate-700">{mediaFile.name}</bdi>
                  <p role="status" className={`font-bold ${mediaAsset ? 'text-emerald-700' : 'text-slate-600'}`}>
                    {mediaAsset ? 'تم التحقق من الصورة وهي جاهزة للحفظ.' : pending === 'media' ? 'جارٍ رفع الصورة والتحقق منها…' : 'ارفع الصورة وتحقق منها قبل حفظ السؤال.'}
                  </p>
                </div>
              )}
              {imagePreviewUrl ? (
                <div className="mt-2 overflow-hidden rounded-xl border border-violet-100 bg-slate-50 p-2 text-center">
                  <img loading="lazy" decoding="async"
                    src={imagePreviewUrl}
                    alt="معاينة صورة السؤال"
                    className="mx-auto max-h-48 rounded-lg object-contain"
                  />
                </div>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            disabled={pending === 'create' || pending === 'media' || Boolean(mediaFile && !mediaAsset)}
            onClick={() => void createQuestion()}
            className="w-full rounded-xl bg-slate-950 py-3 font-black text-white shadow-sm transition hover:bg-slate-900 disabled:opacity-50 cursor-pointer"
          >
            {pending === 'create' ? 'جاري الحفظ...' : 'حفظ السؤال كمسودة'}
          </button>
        </div>
      </div>
    </section>
  );
}
