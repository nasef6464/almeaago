import { useState } from 'react';

const textFields = [
  ['readableText', 'النص المقروء للسؤال'],
  ['speechText', 'نص القراءة الصوتية'],
  ['visualDescription', 'وصف الرسم أو الشكل'],
] as const;
const listFields = [
  ['concepts', 'المفاهيم المرتبطة'],
  ['requiredData', 'البيانات اللازمة للحل'],
] as const;
const mathFields = [
  ['latex', 'صيغة LaTeX'],
  ['spokenArabic', 'قراءة المعادلة بالعربية'],
] as const;

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

export function readQuestionAIContext(value: unknown): Record<string, unknown> | undefined {
  return value == null ? {} : record(value);
}

// Unclassified historical text is never a canonical context until staff
// explicitly reviews it. Reject encoded/fenced/quoted structured material.
export function legacyQuestionAIContextText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || /^[{\["'“”‘’<`]/u.test(trimmed) || /(?:```|~~~|["'][^"'\n]+["']\s*:)/u.test(trimmed)) return undefined;
  return value;
}

const stringValue = (value: unknown) => typeof value === 'string' ? value : '';
const areaStyle = 'w-full rounded-lg border bg-white p-2 text-sm leading-relaxed';

export function QuestionAIContextFields({ initial, onChange }: {
  initial: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
}) {
  const [lists, setLists] = useState(() => Object.fromEntries(listFields.map(([key]) => [
    key, Array.isArray(initial[key]) ? initial[key].filter((item) => typeof item === 'string').join('\n') : '',
  ])));
  const [math, setMath] = useState(() => (Array.isArray(initial.mathExpressions) ? initial.mathExpressions : [])
    .map((item, index) => ({ id: index, value: item as unknown })));
  const [nextMathId, setNextMathId] = useState(math.length);

  function setMathRows(next: typeof math) {
    setMath(next);
    onChange('mathExpressions', next.map(({ value }) => value).filter((value) => {
      const row = record(value);
      return !row || Object.keys(row).some((key) => key !== 'latex' && key !== 'spokenArabic')
        || Boolean(stringValue(row.latex).trim() || stringValue(row.spokenArabic).trim());
    }));
  }

  return (
    <details className="space-y-3 rounded-xl border border-amber-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-bold text-amber-950">سياق الذكاء الاصطناعي</summary>
      <p className="text-xs text-slate-700">اكتب ما يحتاجه المساعد لفهم السؤال. لا يغير هذا القسم إجابة السؤال أو ترتيب خياراته.</p>
      {textFields.map(([key, label]) => (
        <label key={key} className="block space-y-1 text-sm font-semibold">
          <span>{label}</span>
          <textarea className={areaStyle} rows={2} dir="auto" defaultValue={stringValue(initial[key])}
            onChange={(event) => onChange(key, event.target.value)} />
        </label>
      ))}
      {listFields.map(([key, label]) => (
        <label key={key} className="block space-y-1 text-sm font-semibold">
          <span>{label} (عنصر في كل سطر)</span>
          <textarea className={areaStyle} rows={2} dir="auto" value={lists[key]}
            onChange={(event) => {
              const raw = event.target.value;
              setLists((prev) => ({ ...prev, [key]: raw }));
              onChange(key, raw.split('\n').map((line) => line.trim()).filter(Boolean));
            }} />
        </label>
      ))}
      <div className="space-y-2">
        {math.map(({ id, value }, index) => (
          <div key={id} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-2">
            {mathFields.map(([key, label]) => (
              <label key={key} className="block space-y-1 text-sm font-semibold">
                <span>{label} {index + 1}</span>
                <input dir={key === 'latex' ? 'ltr' : 'auto'} className={areaStyle} value={stringValue(record(value)?.[key])}
                  onChange={(event) => {
                    const text = event.target.value;
                    setMathRows(math.map((row) => row.id === id ? { id, value: { ...record(value), [key]: text } } : row));
                  }} />
              </label>
            ))}
            <button className="justify-self-start text-xs font-semibold text-rose-800" type="button"
              onClick={() => setMathRows(math.filter((row) => row.id !== id))}>إزالة المعادلة {index + 1}</button>
          </div>
        ))}
        <button type="button" disabled={math.length >= 20} className="text-xs font-bold text-indigo-800 disabled:opacity-50"
          onClick={() => { setMath([...math, { id: nextMathId, value: {} }]); setNextMathId(nextMathId + 1); }}>
          إضافة معادلة لسياق الذكاء
        </button>
      </div>
    </details>
  );
}
