import { useEffect, useRef, useState } from 'react';
import { QuestionBankRequestError, questionBankClient, type QuestionDetail } from '../api/questionbank-client';
import { QuestionAIContextFields, readQuestionAIContext } from './QuestionAIContextFields';
import { useRichQuestionFields } from '../hooks/useRichQuestionFields';
import { MathPhysicsToolbar } from './MathPhysicsToolbar';
import { optionLabel } from '../../../shared/questionPresentation';
import { userFacingError } from '../../../shared/api/http';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';
import { prepareDraftStemFigure } from '../utils/prepareDraftStemFigure';

interface QuestionContentEditorProps {
  question: QuestionDetail;
  isAdmin: boolean;
  getCsrf: () => Promise<string>;
  onUpdated: (question: QuestionDetail) => void;
}

type EditField = 'text' | 'explanation' | 'hint' | 'solvingStrategy' | `option-${number}`;

export function QuestionContentEditor({ question, isAdmin, getCsrf, onUpdated }: QuestionContentEditorProps) {
  const v = question.version;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(v.text || '');
  const originalOptions = question.options || [];
  const [options, setOptions] = useState<string[]>(() => originalOptions.length ? originalOptions.map((option) => option.text) : ['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState<number | null>(v.correctOptionIndex ?? null);
  const [explanation, setExplanation] = useState(v.explanation || '');
  const [hint, setHint] = useState(v.hint || '');
  const [solvingStrategy, setSolvingStrategy] = useState(v.solvingStrategy || '');
  const initialAIContext = readQuestionAIContext(v.aiContext);
  const [aiEdits, setAIEdits] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const [message, setMessage] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [fileError, setFileError] = useState('');
  const [candidate, setCandidate] = useState<{ name: string; bytes: Blob } | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loadedPreviewUrl, setLoadedPreviewUrl] = useState('');
  const [previewConfirmed, setPreviewConfirmed] = useState(false);
  const saving = useRef(false);
  const canReplaceStem = isAdmin && question.ownerType === 'platform' &&
    ['approved', 'pending_review', 'rejected'].includes(question.workflowStatus);
  const saveBlocked = !initialAIContext || busy || preparing || versionConflict || Boolean(fileError) ||
    Boolean(candidate && (!previewConfirmed || !previewUrl || previewUrl !== loadedPreviewUrl));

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

  async function chooseStem(file: File) {
    clearCandidate();
    setMessage('');
    setPreparing(true);
    try {
      setCandidate({ name: file.name, bytes: await prepareDraftStemFigure(file) });
    } catch (error) {
      setFileError(userFacingError(error, 'تعذر تجهيز صورة السؤال.'));
    } finally {
      setPreparing(false);
    }
  }

  const { registerFocus, insertAtCursor, handleRichPaste } = useRichQuestionFields<EditField>({
    defaultField: 'text',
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
    const nextOptions = (originalOptions.length ? options : isEssay ? [] : options.filter((option) => option.trim()))
      .map((option, index) => ({ text: option, assetId: originalOptions[index]?.assetId ?? '' }));

    if (originalOptions.some((option, index) => option.index !== index)) {
      setMessage('تعذر الحفظ لأن ترتيب الخيارات الحالي لا يمكن الاحتفاظ به.');
      return;
    }
    if (!isEssay && !v.optionsEmbeddedInImage && nextOptions.length < 2) {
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
      const imageAssetId = candidate
        ? await questionBankClient.uploadDraftStemFigure(question.id, question.currentVersion, candidate.bytes, csrf)
        : v.imageAssetId;
      const response = await questionBankClient.appendVersion(
        question.id,
        question.currentVersion,
        {
          pathId: question.pathId,
          subjectId: question.subjectId,
          type: v.type,
          text,
          imageAssetId,
          imageAlt: v.imageAlt,
          optionsEmbeddedInImage: v.optionsEmbeddedInImage,
          correctOptionIndex: isEssay ? null : correctIndex,
          explanation,
          hint,
          solvingStrategy,
          videoUrl: v.videoUrl,
          sourceMeta: v.sourceMeta,
          aiContext,
          voiceExplanation: v.voiceExplanation,
          difficulty: v.difficulty,
          examType: v.examType,
          source: v.source,
          year: v.year,
          revisionNote: candidate ? 'استبدال صورة السؤال من محرر المحتوى' : 'تعديل محتوى السؤال أو التلميح أو سياق الذكاء الاصطناعي',
          options: nextOptions,
          skillLinks: question.skillLinks,
        },
        csrf,
      );
      onUpdated(response.question);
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
          if (open) clearCandidate();
          setOpen((prev) => !prev);
        }}
        disabled={busy || preparing}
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
              {question.workflowStatus === 'rejected' ? (
                <p className="text-amber-800">بعد الحفظ، استخدم «إرسال للمراجعة» لإعادة تقديم السؤال.</p>
              ) : (
                <p className="text-slate-700">يُحفظ التعديل في إصدار ينتظر المراجعة، دون اعتماد تلقائي.</p>
              )}
              <input
                id={`stem-replacement-${question.id}`}
                type="file"
                accept="image/webp,image/png,image/jpeg,.webp,.png,.jpg,.jpeg"
                disabled={busy || preparing}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void chooseStem(file);
                }}
                className="block max-w-full text-xs"
              />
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
            onInsertSnippet={(snippet) => { if (!saving.current) insertAtCursor(snippet); }}
            previewText={text}
            previewOptions={v.type === 'essay' ? [] : options}
            previewExplanation={explanation}
            previewPresentation={question.learnerPresentation}
            previewChoiceAssetIds={originalOptions.map((option) => option.assetId)}
            previewOptionsEmbedded={v.optionsEmbeddedInImage}
            previewPersistedOptionCount={originalOptions.length}
            previewRequired={Boolean(candidate)}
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
            ) : !candidate && (v.imageUrl || v.imageAssetId) ? (
              <QuestionAssetImage assetId={v.imageUrl || v.imageAssetId} alt={v.imageAlt || 'صورة السؤال الحالية'} />
            ) : null}
            previewFooter={candidate ? (
              <label className="flex items-center gap-2 pt-1 text-xs font-bold text-emerald-900">
                <input
                  type="checkbox"
                  checked={previewConfirmed}
                  disabled={busy || !previewUrl || loadedPreviewUrl !== previewUrl || Boolean(fileError)}
                  onChange={(event) => setPreviewConfirmed(event.target.checked)}
                />
                راجعت الصورة البديلة مع نص السؤال والخيارات
              </label>
            ) : null}
          />

          <fieldset disabled={busy} className="min-w-0 space-y-3" onChangeCapture={() => setPreviewConfirmed(false)}>
            <textarea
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
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-xs font-black text-slate-600">{optionLabel(idx, question.learnerPresentation)}</span>
                    <input
                      aria-label={`تعديل الخيار ${idx + 1}`}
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
                ))}
              </div>
            ) : null}

            <textarea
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

          <label className="block space-y-1 text-sm font-semibold">
            <span>التلميح</span>
            <textarea
              aria-label="تعديل تلميح السؤال"
              dir="auto"
              value={hint}
              onFocus={registerFocus('hint')}
              onPaste={handleRichPaste('hint')}
              onChange={(e) => setHint(e.target.value)}
              rows={2}
              className="w-full rounded-xl border bg-white p-2.5 text-xs leading-relaxed"
            />
          </label>

          <textarea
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

          {initialAIContext ? (
            <QuestionAIContextFields initial={{ ...initialAIContext, ...aiEdits }}
              onChange={(key, value) => setAIEdits((previous) => ({ ...previous, [key]: value }))} />
          ) : (
            <p role="alert" className="text-xs text-rose-700">تعذر قراءة سياق الذكاء الاصطناعي الحالي دون فقدان بياناته. لم يُسمح بالحفظ.</p>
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
    </section>
  );
}
