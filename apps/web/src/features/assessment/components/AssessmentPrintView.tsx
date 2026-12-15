import React, { useEffect, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { summarizePrintImages, type PrintImageSummary } from './printImageReadiness';

export type PrintVariant = 'student' | 'answer-key';

interface PrintOption { index: number; text: string }
interface PrintQuestion {
  number: number; sectionId?: string; type: string; text: string;
  imageUrl?: string; imageAlt?: string; optionsInImage?: boolean;
  points: number; options: PrintOption[];
  correctOptionIndex?: number; explanation?: string;
}
interface PrintDocument {
  assessmentId: string; code: string; title: string; version: number;
  variant: PrintVariant; schoolName?: string; subjectName?: string;
  sections: Array<{ id: string; title: string; sortOrder: number }>;
  questions: PrintQuestion[];
}

const optionLabel = (index: number) => ['أ', 'ب', 'ج', 'د', 'هـ', 'و'][index] ?? String(index + 1);

// Printable assessment copy. The student variant payload contains no answer
// or explanation at all (server-side); the answer key is a separate request
// and a separate sheet. Saving as PDF uses the browser print dialog.
export const AssessmentPrintView: React.FC<{
  assessmentId: string;
  variant: PrintVariant;
  onClose: () => void;
}> = ({ assessmentId, variant, onClose }) => {
  const [doc, setDoc] = useState<PrintDocument | null>(null);
  const [error, setError] = useState('');
  const [imageSummary, setImageSummary] = useState<PrintImageSummary>({ ready: false, failedQuestionNumbers: [] });
  const [imageRetry, setImageRetry] = useState(0);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/v1/assessments/${assessmentId}/print?variant=${variant}`, {
          credentials: 'include', headers: { Accept: 'application/json' },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body?.message || 'تعذر تجهيز نسخة الطباعة لنطاقك.');
        if (!cancelled) setDoc(body.document as PrintDocument);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'تعذر تجهيز نسخة الطباعة.');
      }
    })();
    return () => { cancelled = true; };
  }, [assessmentId, variant]);

  // Print stays blocked until every question image actually loaded; a
  // failed image is named by question number instead of silently
  // producing an incomplete PDF.
  useEffect(() => {
    if (!doc) return;
    const images = Array.from(sheetRef.current?.querySelectorAll<HTMLImageElement>('img[data-question-number]') ?? []);
    const failed = new Set<number>();
    const update = () => setImageSummary(summarizePrintImages(images.map((img) => ({
      questionNumber: Number(img.dataset.questionNumber),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      failed: failed.has(Number(img.dataset.questionNumber)),
    }))));
    const cleanups = images.map((img) => {
      const onLoad = () => update();
      const onError = () => { failed.add(Number(img.dataset.questionNumber)); update(); };
      img.addEventListener('load', onLoad);
      img.addEventListener('error', onError);
      return () => { img.removeEventListener('load', onLoad); img.removeEventListener('error', onError); };
    });
    update();
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [doc, imageRetry]);

  const isKey = variant === 'answer-key';
  const today = new Date().toLocaleDateString('ar-EG');
  const sectionTitle = (id?: string) => doc?.sections.find((s) => s.id === id)?.title;

  return (
    <div className="assessment-print-overlay fixed inset-0 z-[70] overflow-y-auto bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={isKey ? 'مفتاح إجابة الاختبار' : 'نسخة طالب للطباعة'}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .assessment-print-sheet, .assessment-print-sheet * { visibility: visible !important; }
          .assessment-print-sheet { position: absolute; inset: 0; margin: 0; box-shadow: none !important; }
          .assessment-print-toolbar { display: none !important; }
        }
        @page { size: A4; margin: 14mm 12mm 16mm; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 10pt; } }
        .assessment-print-sheet { direction: rtl; }
        .assessment-print-question { break-inside: avoid; }
        .assessment-print-section { break-before: page; }
        .assessment-print-section:first-of-type { break-before: auto; }
      `}</style>
      <div className="assessment-print-toolbar mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2">
        <p className="text-sm font-black text-white">{isKey ? 'مفتاح الإجابة — منفصل عن نسخة الطالب' : 'نسخة الطالب — بلا إجابات'}</p>
        <div className="flex gap-2">
          <button
            onClick={() => window.print()}
            disabled={!doc || !imageSummary.ready}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white disabled:opacity-50"
          >
            <Printer size={16} /> طباعة / حفظ PDF
          </button>
          <button onClick={onClose} aria-label="إغلاق الطباعة" className="rounded-xl bg-white p-2"><X size={18} /></button>
        </div>
      </div>
      {error ? <p role="alert" className="mx-auto max-w-3xl rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p> : null}
      {doc && imageSummary.failedQuestionNumbers.length > 0 ? (
        <div role="alert" className="assessment-print-toolbar mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <span>لم تُحمَّل صورة السؤال {imageSummary.failedQuestionNumbers.join('، ')}، فالطباعة موقوفة حتى لا تخرج نسخة ناقصة.</span>
          <button onClick={() => setImageRetry((n) => n + 1)} className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-white">إعادة تحميل الصور</button>
        </div>
      ) : null}
      {!doc && !error ? <p role="status" className="mx-auto max-w-3xl rounded-xl bg-white p-4 text-sm">جار تجهيز نسخة الطباعة…</p> : null}
      {doc ? (
        <div ref={sheetRef} className="assessment-print-sheet mx-auto max-w-3xl bg-white p-8 text-right shadow-2xl" data-testid="assessment-print-sheet">
          <header className="border-b-2 border-slate-800 pb-4 text-center">
            {doc.schoolName ? <p className="text-lg font-black">{doc.schoolName}</p> : null}
            <h1 className="mt-1 text-2xl font-black">{doc.title}{isKey ? ' — مفتاح الإجابة' : ''}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {doc.subjectName ? `${doc.subjectName} · ` : ''}رمز الاختبار: {doc.code} · الإصدار {doc.version} · {doc.questions.length} سؤالًا
            </p>
            {!isKey ? (
              <div className="mt-4 grid grid-cols-3 gap-4 text-right text-sm font-bold">
                <span>الاسم: ………………………</span>
                <span>الفصل: ………………………</span>
                <span>التاريخ: {today}</span>
              </div>
            ) : <p className="mt-2 text-sm font-bold text-rose-700">نسخة المعلم فقط — لا تُسلَّم للطالب</p>}
          </header>
          {isKey ? (
            <table className="mt-6 w-full border-collapse text-sm">
              <thead><tr className="bg-slate-100">
                <th className="border p-2">السؤال</th><th className="border p-2">الإجابة الصحيحة</th>
                <th className="border p-2">الدرجة</th><th className="border p-2">الشرح</th>
              </tr></thead>
              <tbody>
                {doc.questions.map((q) => (
                  <tr key={q.number}>
                    <td className="border p-2 text-center font-black">{q.number}</td>
                    <td className="border p-2">
                      {q.correctOptionIndex != null
                        ? `${optionLabel(q.correctOptionIndex)} — ${q.options.find((o) => o.index === q.correctOptionIndex)?.text ?? ''}`
                        : 'مقالي — يصحح يدويًا'}
                    </td>
                    <td className="border p-2 text-center">{q.points}</td>
                    <td className="border p-2">{q.explanation || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ol className="mt-6 space-y-6">
              {doc.questions.map((q, i) => {
                const title = sectionTitle(q.sectionId);
                const showSection = title && sectionTitle(doc.questions[i - 1]?.sectionId) !== title;
                return (
                  <React.Fragment key={q.number}>
                    {showSection ? <li className="assessment-print-section list-none border-b pb-1 text-lg font-black">{title}</li> : null}
                    <li className="assessment-print-question list-none">
                      <p className="font-bold">{q.number}. {q.text} <span className="text-xs text-slate-500">({q.points} درجة)</span></p>
                      {q.imageUrl ? <img key={`${q.number}-${imageRetry}`} data-question-number={q.number} src={q.imageUrl} alt={q.imageAlt || 'صورة السؤال'} className="mt-2 max-h-72 max-w-full object-contain" /> : null}
                      {q.imageUrl && imageSummary.failedQuestionNumbers.includes(q.number) ? (
                        <p className="mt-2 rounded-lg border border-dashed border-rose-400 p-3 text-sm font-bold text-rose-700">صورة السؤال {q.number} لم تُحمَّل — أعد تحميل الصور قبل الطباعة.</p>
                      ) : null}
                      {q.options.length > 0 && !q.optionsInImage ? (
                        <ul className="mt-2 grid grid-cols-2 gap-2">
                          {q.options.map((o) => (
                            <li key={o.index} className="rounded-lg border p-2">{optionLabel(o.index)}) {o.text}</li>
                          ))}
                        </ul>
                      ) : null}
                      {q.type === 'essay' || q.options.length === 0 ? (
                        <div className="mt-3 space-y-4" aria-label="مساحة الإجابة">
                          {[0, 1, 2, 3].map((line) => <div key={line} className="border-b border-dotted border-slate-400">&nbsp;</div>)}
                        </div>
                      ) : null}
                    </li>
                  </React.Fragment>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}
    </div>
  );
};
