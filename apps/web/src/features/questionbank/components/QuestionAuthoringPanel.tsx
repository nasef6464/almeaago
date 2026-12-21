import { useQuestionImageExtraction } from './useQuestionImageExtraction';
import { BookOpen, PlusCircle, Video, XCircle } from 'lucide-react';
import { useState, type ClipboardEvent, type Dispatch, type SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import type { MediaAsset, QuestionCollection, QuestionType } from '../api/questionbank-client';
import { useRichQuestionFields } from '../hooks/useRichQuestionFields';
import type { QuestionCreateState } from '../questionCreate';
import { questionTypeLabel as typeLabel } from '../questionLabels';
import { MathPhysicsToolbar } from './MathPhysicsToolbar';
import { QuestionCollectionChecks } from './QuestionCollections';
import { QuestionMediaUploadBox } from './QuestionMediaUploadBox';
import { QuestionFigureLibrary } from './QuestionFigureLibrary';
import { resolveQuestionPresentationDefaults } from '../utils/questionPresentationDefaults';

type QuestionCollectionsState = { loading: boolean; error: string; items: QuestionCollection[] };
// OCR disabled until an authoring-only multimodal endpoint verifies the image.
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
  getCsrfToken?: () => Promise<string>;
  createQuestion: (keepOpen?: boolean, keepMediaAndPassage?: boolean) => Promise<void>;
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
  getCsrfToken,
  createQuestion,
  updateOption,
}: QuestionAuthoringPanelProps) {
  type TargetField = 'text' | 'passage' | 'explanation' | 'solvingStrategy' | `option-${number}`;
  const [keepMediaAndPassage, setKeepMediaAndPassage] = useState(false);
  const { ocrBusy, ocrStatus, handleExtractFromImage } = useQuestionImageExtraction({
    getCsrfToken, mediaFile, imagePreviewUrl, pathId: create.pathId, setCreate,
  });

  const { registerFocus, insertAtCursor, handleRichPaste } = useRichQuestionFields<TargetField>({
    defaultField: 'text',
    getValue: (field) => {
      if (field === 'text') return create.text;
      if (field === 'passage') return create.passage;
      if (field === 'explanation') return create.explanation;
      if (field === 'solvingStrategy') return create.solvingStrategy;
      if (field.startsWith('option-')) return create.options[Number(field.slice(7))] ?? '';
      return create.text;
    },
    setValue: (field, nextValue) => {
      if (field === 'text') setCreate((prev) => ({ ...prev, text: nextValue }));
      else if (field === 'passage') setCreate((prev) => ({ ...prev, passage: nextValue }));
      else if (field === 'explanation') setCreate((prev) => ({ ...prev, explanation: nextValue }));
      else if (field === 'solvingStrategy') setCreate((prev) => ({ ...prev, solvingStrategy: nextValue }));
      else if (field.startsWith('option-')) {
        const idx = Number(field.slice(7));
        if (Number.isInteger(idx)) updateOption(idx, nextValue);
      }
    },
    onImagePaste: handlePasteImage,
  });

  return (
    <section
      data-testid="question-authoring-panel"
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

      <nav aria-label="أقسام محرر السؤال" className="mt-4 flex flex-wrap gap-1.5 rounded-2xl border border-amber-200 bg-white/70 p-2">
        <a href="#qf-editor-classification" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">التصنيف والهوية</a>
        <a href="#qf-editor-content" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">المحتوى العلمي</a>
        <a href="#qf-editor-options" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">الاختيارات والإجابة</a>
        <a href="#qf-editor-explanation" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">الشرح والتلميحات</a>
        <a href="#qf-editor-display" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">إعدادات العرض</a>
        <a href="#qf-editor-source-ai" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">المصدر والذكاء الاصطناعي</a>
        <a href="#qf-editor-review" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">التحقق والمعاينة</a>
      </nav>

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
            onFocus={registerFocus('passage')}
            onPaste={handleRichPaste('passage')}
            onChange={(e) => setCreate({ ...create, passage: e.target.value })}
            placeholder="أدخل نص القطعة أو المقال القرائي هنا..."
            className="w-full rounded-xl border border-amber-300 bg-white p-3 text-sm font-medium leading-relaxed outline-none focus:border-amber-500"
          />
        ) : null}
      </div>

      <h3 id="qf-editor-classification" className="mt-5 scroll-mt-24 text-sm font-black text-amber-900">التصنيف والهوية</h3>
      <div className="mt-2 grid gap-3 lg:grid-cols-2">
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
            <label className="text-xs font-bold text-slate-700">مستوى الصعوبة
              <select aria-label="مستوى صعوبة السؤال الجديد" value={create.difficulty} onChange={(e) => setCreate({ ...create, difficulty: e.target.value })} className="mt-1 w-full rounded-xl border bg-white p-2.5">
                <option value="Easy">سهل</option>
                <option value="Medium">متوسط</option>
                <option value="Hard">صعب</option>
              </select>
            </label>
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
              onChange={(e) => {
                const subjectId = e.target.value;
                const defaults = resolveQuestionPresentationDefaults(
                  createSubjects.find((subject) => subject.id === subjectId),
                  taxonomy.paths.find((path) => path.id === create.pathId),
                );
                setCreate({ ...create, subjectId, sectionId: '', collectionIds: [], mainSkillId: '', subSkillId: '', ...defaults });
              }}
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

          <h3 id="qf-editor-content" className="mt-5 scroll-mt-24 text-sm font-black text-amber-900">المحتوى العلمي</h3>
          <div className="mt-2">
            <MathPhysicsToolbar onInsertSnippet={insertAtCursor} previewText={create.text} previewOptions={create.options} previewExplanation={create.explanation} previewPresentation={{...create}} />
          </div>

          <textarea
            aria-label="نص السؤال الجديد"
            dir="auto"
            value={create.text}
            onFocus={registerFocus('text')}
            onPaste={handleRichPaste('text')}
            onChange={(e) => setCreate({ ...create, text: e.target.value })}
            placeholder="نص السؤال... يدعم لصق النص والمعادلات من Word أو لصق صورة مباشرة بالضغط على Ctrl+V"
            className="min-h-24 w-full rounded-xl border bg-white p-3 leading-relaxed"
          />
          <QuestionFigureLibrary onInsert={handleInsertDrawing} />
          <h3 id="qf-editor-display" className="mt-4 scroll-mt-24 text-sm font-black text-indigo-900">إعدادات العرض</h3>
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
              <label className="text-xs font-bold text-slate-700">اتجاه الرياضيات<select aria-label="اتجاه الرياضيات الافتراضي" value={create.mathDirection ?? 'ltr'} onChange={(e) => setCreate({ ...create, mathDirection: e.target.value as 'ltr' | 'rtl' })} className="mt-1 w-full rounded-xl border bg-white p-2"><option value="ltr">LTR — KaTeX</option><option value="rtl">RTL — arabicRtlMath</option></select></label>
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
          <h3 id="qf-editor-options" className="mt-4 scroll-mt-24 text-sm font-black text-amber-900">الاختيارات والإجابة</h3>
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
                      dir="auto"
                      value={v}
                      onFocus={registerFocus(`option-${i}`)}
                      onPaste={handleRichPaste(`option-${i}`)}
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
          <h3 id="qf-editor-explanation" className="scroll-mt-24 text-sm font-black text-amber-900">الشرح والتلميحات</h3>
          <textarea
            aria-label="شرح السؤال الجديد"
            dir="auto"
            value={create.explanation}
            onFocus={registerFocus('explanation')}
            onPaste={handleRichPaste('explanation')}
            onChange={(e) => setCreate({ ...create, explanation: e.target.value })}
            placeholder="الشرح وتوضيح الإجابة الصحيحة..."
            className="min-h-20 w-full rounded-xl border p-3 leading-relaxed"
          />
          <textarea
            aria-label="استراتيجية الحل السريع للسؤال"
            dir="auto"
            value={create.solvingStrategy}
            onFocus={registerFocus('solvingStrategy')}
            onPaste={handleRichPaste('solvingStrategy')}
            onChange={(e) => setCreate({ ...create, solvingStrategy: e.target.value })}
            placeholder="استراتيجية قياس والحل السريع..."
            className="min-h-16 w-full rounded-xl border p-3 leading-relaxed"
          />

          <label className="block text-xs font-bold text-slate-700">تلميح السؤال (اختياري)
            <textarea aria-label="تلميح السؤال الجديد" dir="auto" value={create.hint} onChange={(e) => setCreate({ ...create, hint: e.target.value })} placeholder="تلميح قصير يساعد الطالب دون كشف الإجابة..." className="mt-1 min-h-12 w-full rounded-xl border p-2.5" />
          </label>
          <QuestionMediaUploadBox
            imageAlt={create.imageAlt}
            onImageAltChange={(value) => setCreate((prev) => ({ ...prev, imageAlt: value }))}
            imageAssetId={create.imageAssetId}
            mediaFile={mediaFile}
            mediaAsset={mediaAsset}
            imagePreviewUrl={imagePreviewUrl}
            pending={pending}
            showDrawingPad={showDrawingPad}
            setShowDrawingPad={setShowDrawingPad}
            handlePasteImage={handlePasteImage}
            handleInsertDrawing={handleInsertDrawing}
            selectImage={selectImage}
            removeImage={removeImage}
            uploadMedia={uploadMedia}
            canExtractOcr={false}
            ocrBusy={ocrBusy}
            ocrStatus={ocrStatus}
            onExtractFromImage={handleExtractFromImage}
          />

          <section id="qf-editor-source-ai" className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-white p-3">
            <h3 className="text-sm font-black text-slate-900">المصدر والذكاء الاصطناعي</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">نوع الاختبار
                <input aria-label="نوع اختبار السؤال الجديد" value={create.examType} onChange={(e) => setCreate({ ...create, examType: e.target.value })} placeholder="مثال: قدرات، تحصيلي، مدرسي" className="mt-1 w-full rounded-xl border p-2 text-xs" />
              </label>
              <label className="text-xs font-bold text-slate-700">المصدر
                <input aria-label="مصدر السؤال الجديد" value={create.source} onChange={(e) => setCreate({ ...create, source: e.target.value })} placeholder="مثال: manual أو اسم الكتاب" className="mt-1 w-full rounded-xl border p-2 text-xs" />
              </label>
            </div>
            <details className="rounded-lg border border-slate-200 p-2">
              <summary className="cursor-pointer text-xs font-bold text-slate-800">سياق الذكاء الاصطناعي والشرح الصوتي (اختياري)</summary>
              <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={create.showAiContext} onChange={(e) => setCreate({ ...create, showAiContext: e.target.checked })} /> إظهار سياق الذكاء الاصطناعي
              </label>
              <label className="mt-2 block text-xs font-bold text-slate-700">النص المقروء للذكاء الاصطناعي
                <textarea aria-label="نص سؤال قابل للقراءة للذكاء الاصطناعي" value={create.aiReadableText} onChange={(e) => setCreate({ ...create, aiReadableText: e.target.value })} className="mt-1 min-h-12 w-full rounded-lg border p-2 text-xs" />
              </label>
              <label className="mt-2 block text-xs font-bold text-slate-700">وصف الرسم للذكاء الاصطناعي
                <textarea aria-label="وصف الرسم للذكاء الاصطناعي" value={create.aiVisualDescription} onChange={(e) => setCreate({ ...create, aiVisualDescription: e.target.value })} className="mt-1 min-h-12 w-full rounded-lg border p-2 text-xs" />
              </label>
              <label className="mt-2 flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={create.showVoiceExplanation} onChange={(e) => setCreate({ ...create, showVoiceExplanation: e.target.checked })} /> إظهار الشرح الصوتي
              </label>
              <label className="mt-2 block text-xs font-bold text-slate-700">ملاحظات الشرح الصوتي
                <textarea aria-label="ملاحظات الشرح الصوتي" value={create.voiceNotes} onChange={(e) => setCreate({ ...create, voiceNotes: e.target.value })} className="mt-1 min-h-10 w-full rounded-lg border p-2 text-xs" />
              </label>
            </details>
          </section>

          <label className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-xs font-bold text-indigo-950 cursor-pointer">
            <input
              type="checkbox"
              checked={keepMediaAndPassage}
              onChange={(e) => setKeepMediaAndPassage(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>تثبيت القطعة القرائية والصورة للسؤال التالي (للأسئلة المرتبطة بنفس النص أو الرسمة)</span>
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={pending === 'create' || pending === 'media' || Boolean(mediaFile && !mediaAsset)}
              onClick={() => void createQuestion(false, false)}
              className="w-full rounded-xl bg-slate-950 py-3 font-black text-white shadow-sm transition hover:bg-slate-900 disabled:opacity-50 cursor-pointer"
            >
              {pending === 'create' ? 'جاري الحفظ...' : 'حفظ السؤال كمسودة'}
            </button>
            <button
              type="button"
              disabled={pending === 'create' || pending === 'media' || Boolean(mediaFile && !mediaAsset)}
              onClick={() => void createQuestion(true, keepMediaAndPassage)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-600 py-3 font-black text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <PlusCircle size={16} />
              <span>{pending === 'create' ? 'جاري الحفظ...' : 'حفظ وإضافة التالي بنفس السياق'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
