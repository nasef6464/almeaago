import { useRef, useState } from 'react';
import { QuestionBankRequestError, questionBankClient, type QuestionDetail } from '../api/questionbank-client';
import { QuestionAIContextFields, readQuestionAIContext } from './QuestionAIContextFields';
import { useRichQuestionFields } from '../hooks/useRichQuestionFields';
import { MathPhysicsToolbar } from './MathPhysicsToolbar';
import { optionLabel } from '../../../shared/questionPresentation';

const objectValue = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

interface QuestionContentEditorProps {
  question: QuestionDetail;
  getCsrf: () => Promise<string>;
  onUpdated: (question: QuestionDetail) => void;
}

type EditField = 'text' | 'explanation' | 'hint' | 'solvingStrategy' | `option-${number}`;

export function QuestionContentEditor({ question, getCsrf, onUpdated }: QuestionContentEditorProps) {
  const v = question.version;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(v.text || '');
  const originalOptions = question.options || [];
  const [options, setOptions] = useState<string[]>(() => originalOptions.length
    ? originalOptions.map((option) => option.text) : ['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState<number | null>(v.correctOptionIndex ?? null);
  const [explanation, setExplanation] = useState(v.explanation || '');
  const [hint, setHint] = useState(v.hint || '');
  const [solvingStrategy, setSolvingStrategy] = useState(v.solvingStrategy || '');
  const initialAIContext = readQuestionAIContext(v.aiContext);
  const [aiEdits, setAIEdits] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const [message, setMessage] = useState('');
  const saving = useRef(false);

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
    if (versionConflict || saving.current || !initialAIContext) return;
    const isEssay = v.type === 'essay';
    const nextOptions = isEssay ? [] : (originalOptions.length ? options : options.filter((o) => o.trim()))
      .map((optText, index) => ({ text: optText, assetId: originalOptions[index]?.assetId ?? '' }));
    if (originalOptions.some((option, index) => option.index !== index)) {
      setMessage('تعذر الحفظ لأن ترتيب الخيارات الحالي لا يمكن الاحتفاظ به.');
      return;
    }
    if (!isEssay && !v.optionsEmbeddedInImage && nextOptions.length < 2) {
      setMessage('يلزم خياران على الأقل.');
      return;
    }
    const aiContext = { ...initialAIContext, ...aiEdits };

    saving.current = true;
    setBusy(true);
    setMessage('');
    try {
      const response = await questionBankClient.appendVersion(
        question.id,
        question.currentVersion,
        {
          pathId: question.pathId,
          subjectId: question.subjectId,
          type: v.type,
          text,
          imageAssetId: v.imageAssetId,
          imageAlt: v.imageAlt,
          optionsEmbeddedInImage: v.optionsEmbeddedInImage,
          correctOptionIndex: isEssay ? null : correctIndex,
          explanation,
          hint,
          solvingStrategy,
          videoUrl: v.videoUrl,
          sourceMeta: objectValue(v.sourceMeta),
          aiContext,
          voiceExplanation: objectValue(v.voiceExplanation),
          difficulty: v.difficulty,
          examType: v.examType,
          source: v.source,
          year: v.year,
          revisionNote: 'تعديل محتوى السؤال أو التلميح أو سياق الذكاء الاصطناعي',
          options: nextOptions,
          skillLinks: question.skillLinks,
        },
        await getCsrf(),
      );
      onUpdated(response.question);
      setOpen(false);
    } catch (error) {
      const conflict = error instanceof QuestionBankRequestError && error.status === 409;
      setVersionConflict(conflict);
      setMessage(conflict ? 'تغيّر إصدار السؤال أو حالته. أغلق المعاينة وافتح السؤال من جديد قبل الحفظ.'
        : error instanceof Error ? error.message : 'تعذر حفظ تعديل السؤال');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4" dir="rtl">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={busy}
        className="font-black text-amber-900 cursor-pointer"
      >
        {open ? 'إغلاق محرر نص السؤال والمعادلات' : 'تعديل نص السؤال والمعادلات والخيارات'}
      </button>

      {open ? (
        <div className="mt-3 space-y-3">
          <MathPhysicsToolbar
            onInsertSnippet={(snippet) => { if (!saving.current) insertAtCursor(snippet); }}
            previewText={text}
            previewOptions={v.type === 'essay' ? [] : options}
            previewExplanation={explanation}
            previewPresentation={question.learnerPresentation}
          />

          <fieldset disabled={busy} className="min-w-0 space-y-3">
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
            disabled={busy || versionConflict || !initialAIContext}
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
