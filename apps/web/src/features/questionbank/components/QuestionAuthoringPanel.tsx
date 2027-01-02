import { QuestionFormulaButton } from './QuestionTextTools';
import { QuestionFormulaComposer } from './QuestionFormulaComposer';
import type { QuestionFormulaField } from '../utils/questionFormulaComposer';
import { useQuestionImageExtraction } from './useQuestionImageExtraction';
import { BookOpen, PlusCircle, Video, XCircle } from 'lucide-react';
import { useState, type ClipboardEvent, type Dispatch, type SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import type { MediaAsset, QuestionCollection, QuestionType } from '../api/questionbank-client';
import { useRichQuestionFields } from '../hooks/useRichQuestionFields';
import type { QuestionCreateState } from '../questionCreate';
import { questionTypeLabel as typeLabel } from '../questionLabels';
import { QuestionCollectionChecks } from './QuestionCollections';
import { QuestionMediaUploadBox } from './QuestionMediaUploadBox';
import { QuestionEditorSectionNav } from './QuestionEditorSectionNav';
import { QuestionDifficultyField } from './QuestionAuthoringMetadataFields';
import { QuestionContentSection } from './QuestionContentSection';
import { QuestionDisplaySettingsSection } from './QuestionDisplaySettingsSection';
import { QuestionOptionsSection } from './QuestionOptionsSection';
import { QuestionExplanationSection } from './QuestionExplanationSection';
import { QuestionSourceAiSection } from './QuestionSourceAiSection';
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
  handleInsertDrawing: (dataUrl: string, remember?:(id:string,csrf?:string)=>Promise<boolean>) => void | Promise<void>;
  selectImage: (file: File) => void;
  removeImage: () => void;
  uploadMedia: () => Promise<void>;
  uploadOptionImage: (index: number, file: File, remember?:(id:string,csrf?:string)=>Promise<boolean>) => Promise<boolean>;
  failedOptionUpload: number | null;
  cancelFailedOptionUpload: () => void;
  resetPrivateMedia: () => void;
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
  uploadOptionImage,
  failedOptionUpload,
  cancelFailedOptionUpload,
  resetPrivateMedia,
  getCsrfToken,
  createQuestion,
  updateOption,
}: QuestionAuthoringPanelProps) {
  type TargetField = QuestionFormulaField;
  const [keepMediaAndPassage, setKeepMediaAndPassage] = useState(false);
  const { ocrBusy, ocrStatus, handleExtractFromImage } = useQuestionImageExtraction({
    getCsrfToken, mediaFile, imagePreviewUrl, pathId: create.pathId, setCreate,
  });
  const { registerFocus, insertAtCursor, handleRichPaste, formula, formulaTarget, formulaError, confirmFormula, cancelFormula } = useRichQuestionFields<TargetField>({
    defaultField: 'text',
    presentation: {mathDirection:create.mathDirection, numericStyle:create.numericStyle},
    contextKey: JSON.stringify([create.questionCode,create.pathId,create.subjectId,create.type,create.mathDirection]),
    disabled: Boolean(pending),
    getValue: (field) => {
      if (field === 'text') return create.text;
      if (field === 'passage') return create.passage;
      if (field === 'explanation') return create.explanation;
      if (field === 'hint') return create.hint;
      if (field === 'solvingStrategy') return create.solvingStrategy;
      if (field.startsWith('option-')) return create.options[Number(field.slice(7))] ?? '';
      return create.text;
    },
    setValue: (field, nextValue) => {
      if (field === 'text') setCreate((prev) => ({ ...prev, text: nextValue }));
      else if (field === 'passage') setCreate((prev) => ({ ...prev, passage: nextValue }));
      else if (field === 'explanation') setCreate((prev) => ({ ...prev, explanation: nextValue }));
      else if (field === 'hint') setCreate(prev=>({...prev,hint:nextValue}));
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
          disabled={Boolean(pending)}
          onClick={() => setShowCreate(false)}
          className="cursor-pointer"
        >
          <XCircle size={20} />
        </button>
      </div>
      <QuestionEditorSectionNav />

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
          <>
          <QuestionFormulaButton field="passage" formula={formula}/>
          <textarea ref={formula.registerField('passage')}
            dir="auto"
            rows={4}
            value={create.passage}
            onFocus={registerFocus('passage')}
            onPaste={handleRichPaste('passage')}
            onChange={(e) => setCreate({ ...create, passage: e.target.value })}
            placeholder="أدخل نص القطعة أو المقال القرائي هنا..."
            className="w-full rounded-xl border border-amber-300 bg-white p-3 text-sm font-medium leading-relaxed outline-none focus:border-amber-500"
          />
          </>
        ) : null}
      </div>

      <h3 id="qf-editor-classification" className="mt-5 scroll-mt-24 text-sm font-black text-amber-900">التصنيف والهوية</h3>
      <div className="mt-2 grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex gap-2">
              <input
                aria-label="كود السؤال الجديد"
                disabled={Boolean(pending)}
                value={create.questionCode}
                onChange={(e) => setCreate({ ...create, questionCode: e.target.value })}
                placeholder="الكود الثابت (مثال: Q-ALG-01)"
                className="min-w-0 flex-1 rounded-xl border p-2.5 font-bold"
              />
              <button
                type="button"
                onClick={autoGenerateCode}
                disabled={Boolean(pending)}
                className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-black text-indigo-700 hover:bg-indigo-50 shrink-0 cursor-pointer"
                title="توليد كود تلقائي"
              >
                كود تلقائي
              </button>
            </div>
            <select
              aria-label="نوع السؤال الجديد"
                disabled={Boolean(pending)}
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
          <QuestionDifficultyField create={create} setCreate={setCreate} />
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              aria-label="مسار السؤال الجديد"
                disabled={Boolean(pending)}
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
                disabled={Boolean(pending)}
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
            <div className="flex items-end text-xs font-bold text-slate-700">
              ارفع صورة رأس السؤال والخيارات كلًّا على حدة؛ لا تجمع الخيارات في صورة الرأس.
            </div>
          </div>

          <QuestionContentSection create={create} setCreate={setCreate} insertAtCursor={insertAtCursor} formula={formula} registerFocus={registerFocus} handleRichPaste={handleRichPaste} handleInsertDrawing={handleInsertDrawing} />
          <QuestionDisplaySettingsSection create={create} setCreate={setCreate} />
          <QuestionOptionsSection allowArtwork={isAdmin} pending={pending} uploadOptionImage={uploadOptionImage} failedOptionUpload={failedOptionUpload} cancelFailedOptionUpload={cancelFailedOptionUpload} create={create} setCreate={setCreate} updateOption={updateOption} formula={formula} registerFocus={registerFocus} handleRichPaste={handleRichPaste} />
        </div>

        <div className="space-y-3">
          <QuestionExplanationSection create={create} setCreate={setCreate} formula={formula} registerFocus={registerFocus} handleRichPaste={handleRichPaste} />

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

          {isAdmin && (mediaFile || imagePreviewUrl || create.imageAssetId || create.optionAssetIds.some(Boolean) || failedOptionUpload !== null) ? (
            <button type="button" disabled={Boolean(pending)} onClick={resetPrivateMedia} className="text-xs font-bold text-rose-700 underline">إعادة تجهيز صور السؤال والخيارات</button>
          ) : null}

          <QuestionSourceAiSection create={create} setCreate={setCreate} />

          <label className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-xs font-bold text-indigo-950 cursor-pointer">
            <input
              type="checkbox"
              checked={keepMediaAndPassage}
              onChange={(e) => setKeepMediaAndPassage(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>{isAdmin ? "تثبيت القطعة القرائية للسؤال التالي؛ أعد رفع الصورة للحفاظ على خصوصية الإصدار" : "تثبيت القطعة القرائية والصورة للسؤال التالي (للأسئلة المرتبطة بنفس النص أو الرسمة)"}</span>
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={pending === 'create' || pending === 'media' || failedOptionUpload !== null || Boolean(mediaFile && !mediaAsset)}
              onClick={() => void createQuestion(false, false)}
              className="w-full rounded-xl bg-slate-950 py-3 font-black text-white shadow-sm transition hover:bg-slate-900 disabled:opacity-50 cursor-pointer"
            >
              {pending === 'create' ? 'جاري الحفظ...' : 'حفظ السؤال كمسودة'}
            </button>
            <button
              type="button"
              disabled={pending === 'create' || pending === 'media' || failedOptionUpload !== null || Boolean(mediaFile && !mediaAsset)}
              onClick={() => void createQuestion(true, keepMediaAndPassage)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-600 py-3 font-black text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <PlusCircle size={16} />
              <span>{pending === 'create' ? 'جاري الحفظ...' : 'حفظ وإضافة التالي بنفس السياق'}</span>
            </button>
          </div>
        </div>
      </div>
      {formulaTarget?<QuestionFormulaComposer field={formulaTarget.field} range={formulaTarget.range} mathDirection={create.mathDirection} presentation={{...create,numericStyle:create.numericStyle??'context'}} error={formulaError} onConfirm={confirmFormula} onCancel={cancelFormula}/>:formulaError?<p role="alert">{formulaError}</p>:null}
    </section>
  );
}
