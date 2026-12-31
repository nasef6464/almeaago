import { LegacyAIContextReview } from './LegacyAIContextReview';
import { QuestionSkillClassificationFields } from './QuestionSkillClassificationFields';
import { validQuestionSkillLinks } from '../utils/questionSkillClassification';
import type { TaxonomySkill } from '../../content/api/content-types';
import { QuestionFormulaButton, QuestionFormulaComposer } from './QuestionFormulaComposer';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { QuestionBankRequestError, questionBankClient, type QuestionDetail } from '../api/questionbank-client';
import { QuestionAIContextFields, legacyQuestionAIContextText, readQuestionAIContext } from './QuestionAIContextFields';
import { useRichQuestionFields } from '../hooks/useRichQuestionFields';
import { MathPhysicsToolbar } from './MathPhysicsToolbar';
import { optionLabel, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { separateFigureSourceMeta, separateFigurePreview } from '../utils/separateFigureRevision';
import { editableQuestionSource } from '../../../lib/questionMath';
import { userFacingError } from '../../../shared/api/http';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { OptionDrawing } from './LazyQuestionDrawingPad';
import { prepareDraftStemFigure } from '../utils/prepareDraftStemFigure';
import { checkQuestionAuthoringSave } from '../utils/questionAuthoringSaveCheck';

interface QuestionContentEditorProps {
  question: QuestionDetail;
  isAdmin: boolean;
  canEditClassification?: boolean;
  presentation?: LearnerQuestionPresentation;
  skills: TaxonomySkill[];
  getCsrf: () => Promise<string>;
  onUpdated: (question: QuestionDetail, warning?: string) => void;
}

type EditField = 'text' | 'explanation' | 'hint' | 'solvingStrategy' | `option-${number}`;

export function QuestionContentEditor({ question, isAdmin, canEditClassification = isAdmin && question.ownerType === 'platform', presentation, skills, getCsrf, onUpdated }: QuestionContentEditorProps) {
  const v = question.version;
  const [open, setOpen] = useState(false);
  const [skillLinks,setSkillLinks]=useState(question.skillLinks);
  const originalText = editableQuestionSource(v.text);
  const [text, setText] = useState(originalText);
  const originalOptions = question.options || [];
  const [options, setOptions] = useState<string[]>(() => originalOptions.length ? originalOptions.map((option) => editableQuestionSource(option.text)) : ['', '', '', '']);
  const [optionAssetIds, setOptionAssetIds] = useState(() => (originalOptions.length ? originalOptions.map(option => option.assetId) : ['', '', '', '']));
  const [removeStem, setRemoveStem] = useState(false);
  const [convertLegacy, setConvertLegacy] = useState(false);
  const [existingFigureLoaded, setExistingFigureLoaded] = useState(false);
  const [optionUploading, setOptionUploading] = useState(false);
  const [failedOption, setFailedOption] = useState<number | null>(null);
  const [correctIndex, setCorrectIndex] = useState<number | null>(v.correctOptionIndex ?? null);
  const [explanation, setExplanation] = useState(editableQuestionSource(v.explanation));
  const [hint, setHint] = useState(editableQuestionSource(v.hint));
  const [solvingStrategy, setSolvingStrategy] = useState(editableQuestionSource(v.solvingStrategy));
  const legacyAIText = legacyQuestionAIContextText(v.aiContext);
  const [acceptedLegacyText, setAcceptedLegacyText] = useState<string | undefined>();
  const initialAIContext = legacyAIText !== undefined && acceptedLegacyText === legacyAIText
    ? { readableText: legacyAIText } : readQuestionAIContext(v.aiContext);
  const [aiEdits, setAIEdits] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [fileError, setFileError] = useState('');
  const [candidate, setCandidate] = useState<{ name: string; bytes: Blob; remember?:(id:string,csrf?:string)=>Promise<void> } | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState('');
  const [previewConfirmed, setPreviewConfirmed] = useState(false);
  const saving = useRef(false);
  const active = useRef(true);
  const converting = v.optionsEmbeddedInImage && (convertLegacy || Boolean(candidate));
  const embedded = v.optionsEmbeddedInImage && !converting;
  const nextSourceMeta = converting ? separateFigureSourceMeta(v.sourceMeta) : v.sourceMeta;
  const effectivePresentation = presentation ?? question.learnerPresentation;
  const previewPresentation = converting ? separateFigurePreview(effectivePresentation) : effectivePresentation;
  const hasCurrentFigure = Boolean(v.imageAssetId || v.imageUrl) && !removeStem;
  const conversionReady = !converting || (Boolean(nextSourceMeta) && Boolean(text.trim()) && (v.type === 'essay' ||
    options.length >= 2 && options.every((option, index) => Boolean(option.trim() || optionAssetIds[index])) && correctIndex !== null && correctIndex >= 0 && correctIndex < options.length));
  const draftSignature = JSON.stringify([text, options, optionAssetIds, correctIndex, explanation, hint, solvingStrategy, aiEdits, acceptedLegacyText, removeStem,skillLinks,converting]);
  const latestDraft = useRef({ draftSignature, candidate, open });
  latestDraft.current = { draftSignature, candidate, open };
  useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const canReplaceStem = isAdmin && question.ownerType === 'platform' &&
    ['approved', 'pending_review', 'rejected', 'draft'].includes(question.workflowStatus);
  const saveBlocked = !initialAIContext || busy || preparing || optionUploading || failedOption !== null || versionConflict || Boolean(fileError) ||
    Boolean(candidate && (!previewConfirmed || !previewUrl || previewUrl !== loadedPreviewUrl)) ||
    (converting && (!conversionReady || !previewConfirmed || (!candidate && hasCurrentFigure && !existingFigureLoaded))) ||
    (canEditClassification&&!validQuestionSkillLinks(question.subjectId,skillLinks,skills));

  useEffect(() => {
    if (!candidate) return;
    const url = URL.createObjectURL(candidate.bytes);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [candidate]);

  function clearCandidate() {
    setCandidate(null);
    setPreviewUrl('');
    setLoadedPreviewUrl('');
    setPreviewConfirmed(false);
    setFileError('');
  }

  async function chooseStem(file: File, remember?:(id:string,csrf?:string)=>Promise<void>) {
    clearCandidate();
    setRemoveStem(false);
    setMessage('');
    setPreparing(true);
    try {
      setCandidate({ name: file.name, remember, bytes: await prepareDraftStemFigure(file) });return true;
    } catch (error) {
      setFileError(userFacingError(error, 'تعذر تجهيز صورة السؤال.'));return false;
    } finally {
      setPreparing(false);
    }
  }

  async function uploadOption(index: number, file: File, remember?:(id:string,csrf?:string)=>Promise<void>) {
    if (!canReplaceStem || busy || preparing || optionUploading || versionConflict || (failedOption !== null && failedOption !== index)) return false;
    setOptionUploading(true);
    setMessage('');
    try {
      const bytes = await prepareDraftStemFigure(file);
      const csrf = await getCsrf();
      const id = await questionBankClient.uploadDraftStemFigure(question.id, question.currentVersion, bytes, csrf);
      await remember?.(id,csrf);
      setOptionAssetIds(previous => previous.map((asset, i) => i === index ? id : asset));
      setPreviewConfirmed(false);
      setFailedOption(previous => previous === index ? null : previous);
      return true;
    } catch (error) {
      if (error instanceof QuestionBankRequestError && error.status === 409) setVersionConflict(true);
      setFailedOption(index);
      setMessage(userFacingError(error, 'تعذر رفع صورة الخيار.'));
      return false;
    } finally {
      setOptionUploading(false);
    }
  }

  const { registerFocus, insertAtCursor, handleRichPaste, formula, formulaTarget, formulaError, confirmFormula, cancelFormula } = useRichQuestionFields<EditField>({
    defaultField: 'text',
    presentation: effectivePresentation,
    contextKey: JSON.stringify([question.id,question.currentVersion,effectivePresentation?.mathDirection]),
    disabled: !open || busy || preparing || optionUploading || versionConflict || saving.current,
    getValue: (field) => {
      if (field === 'text') return text;
      if (field === 'explanation') return explanation;
      if (field === 'hint') return hint;
      if (field === 'solvingStrategy') return solvingStrategy;
      if (field.startsWith('option-')) return options[Number(field.slice(7))] ?? '';
      return text;
    },
    setValue: (field, nextValue) => {
      setPreviewConfirmed(false);
      if (field === 'text') setText(nextValue);
      else if (field === 'explanation') setExplanation(nextValue);
      else if (field === 'hint') setHint(nextValue);
      else if (field === 'solvingStrategy') setSolvingStrategy(nextValue);
      else if (field.startsWith('option-')) {
        const idx = Number(field.slice(7));
        if (Number.isInteger(idx)) {
          setOptions((prev) => prev.map((item, i) => (i === idx ? nextValue : item)));
        }
      }
    },
  });

  async function save() {
    if (saveBlocked || saving.current) return;
    const isEssay = v.type === 'essay';
    const nextOptions = (isEssay ? [] : options.map((option, index) => ({ text: option, assetId: optionAssetIds[index] ?? '' })))
      .filter(option => originalOptions.length || option.text.trim() || option.assetId);
    if (!embedded && !(previewPresentation?.showOptionLabels && previewPresentation?.showOptionText === false) && nextOptions.some(option => !option.text.trim() && !option.assetId)) {
      setMessage('أضف نصاً أو صورة لكل خيار قبل الحفظ.');
      return;
    }
    if (removeStem && (embedded || !text.trim())) {
      setMessage('اكتب نص السؤال قبل إزالة الصورة. لا يمكن إزالة صورة الخيارات المضمنة.');
      return;
    }

    if (originalOptions.some((option, index) => option.index !== index)) {
      setMessage('تعذر الحفظ لأن ترتيب الخيارات الحالي لا يمكن الاحتفاظ به.');
      return;
    }
    if (!isEssay && !embedded && nextOptions.length < 2) {
      setMessage('يلزم خياران على الأقل.');
      return;
    }
    if (candidate && !canReplaceStem) return;
    const aiContext = { ...initialAIContext, ...aiEdits };

    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const csrf = await getCsrf();
      const isCurrent = () => active.current && latestDraft.current.open && latestDraft.current.draftSignature === draftSignature && latestDraft.current.candidate === candidate;
      const check = await checkQuestionAuthoringSave({
        presentation: previewPresentation,
        version: {pathId:question.pathId, subjectId:question.subjectId, text, explanation, hint, solvingStrategy, sourceMeta:nextSourceMeta, options:nextOptions},
        csrf, excludeQuestionId:question.id, checkStem:text.trim() !== originalText.trim(), isCurrent,
        lookup:(items,token,signal)=>questionBankClient.duplicateStemPreflight(items,token,signal), confirm:message=>window.confirm(message),
      });
      if (!check.accepted) { if (active.current) setMessage(check.notice); return; }
      const imageAssetId = candidate
        ? await questionBankClient.uploadDraftStemFigure(question.id, question.currentVersion, candidate.bytes, csrf)
        : removeStem ? '' : v.imageAssetId;
      if(candidate?.remember && imageAssetId && isCurrent())await candidate.remember(imageAssetId,csrf);
      if (!isCurrent()) { if (active.current) setMessage('تغيّر السؤال أثناء الفحص؛ أعد المراجعة قبل الحفظ.'); return; }
      const response = await questionBankClient.appendVersion(
        question.id,
        question.currentVersion,
        {
          pathId: question.pathId,
          subjectId: question.subjectId,
          type: v.type,
          text,
          imageAssetId,
          imageAlt: removeStem ? '' : v.imageAlt,
          optionsEmbeddedInImage: embedded,
          correctOptionIndex: isEssay ? null : correctIndex,
          explanation,
          hint,
          solvingStrategy,
          videoUrl: v.videoUrl,
          sourceMeta: nextSourceMeta,
          aiContext,
          voiceExplanation: v.voiceExplanation,
          difficulty: v.difficulty,
          examType: v.examType,
          source: v.source,
          year: v.year,
          revisionNote: converting ? 'تحويل الصورة المجمعة إلى نص وخيارات ورسمة منفصلة' : candidate ? 'استبدال صورة السؤال من محرر المحتوى' : 'تعديل محتوى السؤال أو التلميح أو سياق الذكاء الاصطناعي',
          options: nextOptions,
          skillLinks,
        },
        csrf,
      );
      if (!active.current) return;
      onUpdated(response.question,check.notice);
      setOpen(false);
    } catch (error) {
      const conflict = error instanceof QuestionBankRequestError && error.status === 409;
      setVersionConflict(conflict);
      setMessage(conflict
        ? 'تغيّر إصدار السؤال أو حالته. أغلق المعاينة وافتح السؤال من جديد قبل الحفظ.'
        : userFacingError(error, 'تعذر حفظ تعديل السؤال.'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4" dir="rtl">
      <button
        type="button"
        onClick={() => {
          if (open) {
            clearCandidate();
            setFailedOption(null);
            setRemoveStem(false);
            setConvertLegacy(false);
            setExistingFigureLoaded(false);
            setOptionAssetIds(originalOptions.length ? originalOptions.map(option => option.assetId) : ['', '', '', '']);
            if (legacyAIText !== undefined) {
              setAcceptedLegacyText(undefined);
              setAIEdits({});
            }
          }
          setOpen((prev) => !prev);
        }}
        disabled={busy || preparing || optionUploading}
        className="font-black text-amber-900 cursor-pointer"
      >
        {open ? 'إغلاق محرر نص السؤال والمعادلات' : 'تعديل نص السؤال والمعادلات والخيارات'}
      </button>

      {open ? (
        <div className="mt-3 space-y-3">
          {canReplaceStem ? (
            <div className="space-y-2 rounded-xl border border-indigo-100 bg-white p-3 text-xs">
              <label className="block font-black text-indigo-950" htmlFor={`stem-replacement-${question.id}`}>استبدال صورة السؤال</label>
              <p className="text-slate-700">اختر صورة WebP أو PNG أو JPEG. عاينها قبل الحفظ؛ لن تتغير الصورة السابقة.</p>
              <OptionDrawing index={-1} assetId={v.imageAssetId} disabled={busy||preparing||versionConflict} upload={(_,file,remember)=>chooseStem(file,remember)}/>
              {question.workflowStatus === 'rejected' ? (
                <p className="text-amber-800">بعد الحفظ، استخدم «إرسال للمراجعة» لإعادة تقديم السؤال.</p>
              ) : (
                <p className="text-slate-700">يُحفظ التعديل في إصدار ينتظر المراجعة، دون اعتماد تلقائي.</p>
              )}
              <input
                id={`stem-replacement-${question.id}`}
                type="file"
                accept="image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg"
                disabled={busy || preparing || optionUploading}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void chooseStem(file);
                }}
                className="block max-w-full text-xs"
              />
              {v.optionsEmbeddedInImage ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 space-y-1">
                  <p className="font-bold text-amber-900">هذا سؤال من الصور المجمعة القديمة. لتحويله إلى النظام الجديد، يجب أن تكون الصورة رسمة فقط أو تُزال، ويُعرض النص وكل اختيار مستقلًا.</p>
                  <label className="flex items-center gap-2 font-black">
                    <input type="checkbox" checked={converting} disabled={busy || preparing || optionUploading || Boolean(candidate)} onChange={event => {setConvertLegacy(event.target.checked);setExistingFigureLoaded(false);setPreviewConfirmed(false);if(!event.target.checked)setRemoveStem(false);}} />
                    عرض نص السؤال والخيارات مع الرسمة المنفصلة
                  </label>
                  {candidate ? <p>الصورة البديلة تُعامل كرسمة منفصلة؛ راجع المعاينة قبل الحفظ.</p> : null}
                  {converting && !conversionReady ? <p role="status">أكمل نص السؤال والاختيارات والإجابة الصحيحة قبل التحويل.</p> : null}
                  {converting && !nextSourceMeta ? <p role="alert">تعذر حفظ إعدادات العرض القديمة دون فقد بياناتها. لم يُسمح بالتحويل.</p> : null}
                </div>
              ) : null}
              {!embedded && (v.imageAssetId || v.imageUrl) && !candidate ? (
                <button type="button" disabled={busy || preparing || optionUploading} onClick={() => {setRemoveStem(previous => !previous);setPreviewConfirmed(false);setExistingFigureLoaded(false);}} className="text-rose-700 font-bold underline">
                  {removeStem ? 'تراجع عن إزالة صورة السؤال' : 'إزالة صورة السؤال الحالية'}
                </button>
              ) : null}
              {removeStem ? <p role="status">ستُزال الصورة من الإصدار الجديد فقط.</p> : null}
              {preparing ? <p role="status">جارٍ تجهيز الصورة للمعاينة…</p> : null}
              {fileError ? <p role="alert" className="text-rose-700">{fileError}</p> : null}
              {candidate || fileError ? (
                <button type="button" className="font-bold text-indigo-800 underline" disabled={busy} onClick={clearCandidate}>
                  إلغاء استبدال الصورة
                </button>
              ) : null}
            </div>
          ) : null}
          <MathPhysicsToolbar
            onOpenFormula={()=>formula.openFormula()}
            onInsertSnippet={(snippet) => { if (!saving.current) insertAtCursor(snippet); }}
            previewText={text}
            previewOptions={v.type === 'essay' ? [] : options}
            previewExplanation={explanation}
            previewPresentation={previewPresentation}
            previewChoiceAssetIds={optionAssetIds}
            previewOptionsEmbedded={embedded}
            previewPersistedOptionCount={originalOptions.length}
            previewRequired={Boolean(candidate) || converting}
            previewStem={candidate && previewUrl ? (
              <figure className="overflow-hidden rounded-lg border border-emerald-100 bg-white p-2">
                <figcaption className="mb-2 break-words text-xs font-bold text-emerald-900">الصورة البديلة: <bdi>{candidate.name}</bdi></figcaption>
                <img
                  key={previewUrl}
                  src={previewUrl}
                  alt="معاينة الصورة البديلة للسؤال"
                  className="mx-auto max-h-72 max-w-full object-contain"
                  onLoad={() => setLoadedPreviewUrl(previewUrl)}
                  onError={() => setFileError('تعذر عرض الصورة البديلة. اختر صورة أخرى.')}
                />
              </figure>
            ) : !candidate && !removeStem && (v.imageUrl || v.imageAssetId) ? (
              <div key={String(converting)} onLoadCapture={() => setExistingFigureLoaded(true)} onErrorCapture={() => {setExistingFigureLoaded(false);setPreviewConfirmed(false);}}>
                <QuestionAssetImage assetId={v.imageUrl || v.imageAssetId} alt={v.imageAlt || 'صورة السؤال الحالية'} />
              </div>
            ) : null}
            previewFooter={candidate || converting ? (
              <label className="flex items-center gap-2 pt-1 text-xs font-bold text-emerald-900">
                <input
                  type="checkbox"
                  checked={previewConfirmed}
                  disabled={busy || Boolean(fileError) || (candidate ? !previewUrl || loadedPreviewUrl !== previewUrl : hasCurrentFigure && !existingFigureLoaded)}
                  onChange={(event) => setPreviewConfirmed(event.target.checked)}
                />
                {candidate ? 'راجعت الصورة البديلة مع نص السؤال والخيارات' : 'راجعت النص والاختيارات وتأكدت أن الصورة رسمة منفصلة فقط أو تمت إزالتها'}
              </label>
            ) : null}
          />

          <fieldset disabled={busy || preparing || optionUploading} className="min-w-0 space-y-3" onChangeCapture={() => setPreviewConfirmed(false)}>
            {canEditClassification?<QuestionSkillClassificationFields subjectId={question.subjectId} skills={skills} value={skillLinks} original={question.skillLinks} onChange={setSkillLinks}/>:null}
            <QuestionFormulaButton field="text" formula={formula}/>
            <textarea ref={formula.registerField('text')}
              aria-label="تعديل نص السؤال"
              dir="auto"
              value={text}
              onFocus={registerFocus('text')}
              onPaste={handleRichPaste('text')}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className="w-full rounded-xl border bg-white p-3 text-sm leading-relaxed"
              placeholder="نص السؤال... يدعم لصق النص والمعادلات من Word"
            />

            {v.type !== 'essay' ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {options.map((opt, idx) => (
                  <div key={idx} className="space-y-1"><div className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-600">{optionLabel(idx, previewPresentation)}</span>
                    <input
                      aria-label={`تعديل الخيار ${idx + 1}`} ref={formula.registerField(`option-${idx}`)}
                      dir="auto"
                      value={opt}
                      onFocus={registerFocus(`option-${idx}`)}
                      onPaste={handleRichPaste(`option-${idx}`)}
                      onChange={(e) =>
                        setOptions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                      }
                      className="min-w-0 flex-1 rounded-xl border bg-white p-2 text-xs"
                    />
                    <input
                      type="radio"
                      name={`edit-correct-${question.id}`}
                      checked={correctIndex === idx}
                      onChange={() => setCorrectIndex(idx)}
                      aria-label={`تحديد الخيار ${idx + 1} كإجابة صحيحة`}
                      className="accent-emerald-600"
                    />
                  </div>
                  <QuestionFormulaButton field={`option-${idx}`} formula={formula}/>
                  {canReplaceStem && !embedded ? (
                    <div className="space-y-1">
                      {optionAssetIds[idx] ? <QuestionAssetImage assetId={optionAssetIds[idx]} alt={`صورة الخيار ${idx + 1}`} className="max-h-24 max-w-full object-contain" /> : null}
                      <OptionDrawing index={idx} assetId={optionAssetIds[idx]} upload={uploadOption} disabled={versionConflict||(failedOption!==null&&failedOption!==idx)}/>
                      <input type="file" aria-label={`تعديل صورة الخيار ${idx + 1}`} accept="image/webp,image/png,image/jpeg" disabled={failedOption !== null && failedOption !== idx} onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = '';
                        if (file) void uploadOption(idx, file);
                      }} className="block max-w-full text-xs" />
                      {failedOption === idx ? <button type="button" onClick={() => { setFailedOption(null); setMessage(''); }} className="text-indigo-700 text-xs underline">إلغاء محاولة رفع صورة الخيار {idx + 1}</button> : null}
                      {optionAssetIds[idx] ? <button type="button" onClick={() => { setPreviewConfirmed(false); setOptionAssetIds(previous => previous.map((id, index) => index === idx ? '' : id)); if (failedOption === idx) { setFailedOption(null); setMessage(''); } }} className="text-rose-700 text-xs underline">إزالة صورة الخيار {idx + 1}</button> : null}
                    </div>
                  ) : null}
                  </div>
                ))}
              </div>
            ) : null}

            <QuestionFormulaButton field="explanation" formula={formula}/>
            <textarea ref={formula.registerField('explanation')}
              aria-label="تعديل شرح السؤال"
              dir="auto"
              value={explanation}
              onFocus={registerFocus('explanation')}
              onPaste={handleRichPaste('explanation')}
              onChange={(e) => setExplanation(e.target.value)}
              rows={2}
              className="w-full rounded-xl border bg-white p-2.5 text-xs leading-relaxed"
              placeholder="الشرح وتوضيح الإجابة..."
            />

          <QuestionFormulaButton field="hint" formula={formula}/>
          <label className="block space-y-1 text-sm font-semibold">
            <span>التلميح</span>
            <textarea
              aria-label="تعديل تلميح السؤال" ref={formula.registerField('hint')}
              dir="auto"
              value={hint}
              onFocus={registerFocus('hint')}
              onPaste={handleRichPaste('hint')}
              onChange={(e) => setHint(e.target.value)}
              rows={2}
              className="w-full rounded-xl border bg-white p-2.5 text-xs leading-relaxed"
            />
          </label>

          <QuestionFormulaButton field="solvingStrategy" formula={formula}/>
          <textarea ref={formula.registerField('solvingStrategy')}
            aria-label="تعديل استراتيجية الحل"
            dir="auto"
            value={solvingStrategy}
            onFocus={registerFocus('solvingStrategy')}
            onPaste={handleRichPaste('solvingStrategy')}
            onChange={(e) => setSolvingStrategy(e.target.value)}
            rows={2}
            className="w-full rounded-xl border bg-white p-2.5 text-xs leading-relaxed"
            placeholder="استراتيجية الحل السريع..."
          />

          {legacyAIText !== undefined?<LegacyAIContextReview text={legacyAIText} accepted={acceptedLegacyText===legacyAIText}
            onAccept={accepted=>{setAcceptedLegacyText(accepted?legacyAIText:undefined);setAIEdits({});}}/>:null}
          {initialAIContext ? (
            <QuestionAIContextFields initial={{ ...initialAIContext, ...aiEdits }}
              onChange={(key, value) => setAIEdits((previous) => ({ ...previous, [key]: value }))} />
          ) : (
            <p role="alert" className="text-xs text-rose-700">{legacyAIText !== undefined
              ? 'لن يُسمح بالحفظ حتى مراجعة النص والموافقة صراحةً على تحويله.'
              : 'تعذر قراءة سياق الذكاء الاصطناعي الحالي بأمان دون فقدان بياناته. لم يُسمح بالحفظ.'}</p>
          )}
          </fieldset>

          {message ? (
            <p role="alert" className="text-xs font-bold text-rose-700">
              {message}
            </p>
          ) : null}

          <button
            type="button"
            disabled={saveBlocked}
            onClick={() => void save()}
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'جارٍ الحفظ...' : 'حفظ التعديل كإصدار جديد'}
          </button>
        </div>
      ) : null}
      {formulaTarget?<QuestionFormulaComposer field={formulaTarget.field} range={formulaTarget.range} mathDirection={effectivePresentation?.mathDirection} presentation={effectivePresentation} error={formulaError} onConfirm={confirmFormula} onCancel={cancelFormula}/>:formulaError?<p role="alert">{formulaError}</p>:null}
    </section>
  );
}
