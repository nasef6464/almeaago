import React, { useEffect, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { summarizePrintImages, type PrintImageSummary } from './printImageReadiness';
import { printOptionLabel } from './printOptionLabel';
import { printDocumentUrl, type PrintMode } from './printDocumentUrl';

export type PrintVariant = 'student' | 'answer-key';
export type { PrintMode };

interface PrintOption { index: number; text: string }
interface PrintQuestion {
  number: number; sectionId?: string; type: string; text: string;
  imageUrl?: string; imageAlt?: string; optionsInImage?: boolean;
  points: number; options: PrintOption[];
  correctOptionIndex?: number; explanation?: string;
}
interface PrintDocument {
  assessmentId: string; code: string; title: string; version: number;
  variant: PrintVariant; mode: PrintMode; isDraft: boolean;
  schoolName?: string; subjectName?: string;
  sections: Array<{ id: string; title: string; sortOrder: number }>;
  questions: PrintQuestion[];
}

// Printable assessment copy. The student variant payload contains no answer
// or explanation at all (server-side); the answer key is a separate request
// and a separate sheet. Saving as PDF uses the browser print dialog.
//
// Design (owner direction 2026-12-14): every question is an organised card
// with a numbered badge and a points pill, choices sit on a light tint with
// a Latin letter badge (A B C D, then E F ...), and the answer key uses the
// same letters. print-color-adjust: exact keeps the tints in the PDF, and
// borders/text stay dark enough to read in grayscale printing.
export const AssessmentPrintView: React.FC<{
  assessmentId: string;
  variant: PrintVariant;
  onClose: () => void;
}> = ({ assessmentId, variant, onClose }) => {
  // Switching between the student sheet and the answer key pins the
  // version already on screen (doc.version), so a republish between the
  // two prints can never make the key disagree with the sheet.
  const [activeVariant, setActiveVariant] = useState<PrintVariant>(variant);
  // Distribution printing serves published versions only (owner decision
  // 2026-12-15); a draft opens only through the explicit staff preview
  // offered after the distribution refusal, and its sheet is labelled.
  const [mode, setMode] = useState<PrintMode>('distribution');
  const [pinnedVersion, setPinnedVersion] = useState<number | null>(null);
  const [doc, setDoc] = useState<PrintDocument | null>(null);
  const [error, setError] = useState('');
  const [notPublished, setNotPublished] = useState(false);
  const [imageSummary, setImageSummary] = useState<PrintImageSummary>({ ready: false, failedQuestionNumbers: [] });
  const [imageRetry, setImageRetry] = useState(0);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(printDocumentUrl(assessmentId, activeVariant, pinnedVersion, mode), {
          credentials: 'include', headers: { Accept: 'application/json' },
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!cancelled && res.status === 409 && mode === 'distribution') setNotPublished(true);
          throw new Error(body?.message || 'تعذر تجهيز نسخة الطباعة لنطاقك.');
        }
        if (!cancelled) setDoc(body.document as PrintDocument);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'تعذر تجهيز نسخة الطباعة.');
      }
    })();
    return () => { cancelled = true; };
  }, [assessmentId, activeVariant, pinnedVersion, mode]);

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

  const isKey = activeVariant === 'answer-key';
  const shownVersion = doc?.version ?? pinnedVersion;
  const switchVariant = () => {
    if (doc) setPinnedVersion(doc.version);
    setActiveVariant(isKey ? 'student' : 'answer-key');
    setDoc(null);
    setError('');
    setNotPublished(false);
    setImageSummary({ ready: false, failedQuestionNumbers: [] });
  };
  const openDraftPreview = () => {
    setMode('preview');
    setDoc(null);
    setError('');
    setNotPublished(false);
    setImageSummary({ ready: false, failedQuestionNumbers: [] });
  };
  const today = new Date().toLocaleDateString('ar-EG');
  const sectionTitle = (id?: string) => doc?.sections.find((s) => s.id === id)?.title;

  return (
    <div className="assessment-print-overlay fixed inset-0 z-[70] overflow-y-auto bg-black/50 px-4 pb-4 pt-24" role="dialog" aria-modal="true" aria-label={isKey ? 'مفتاح إجابة الاختبار' : 'نسخة طالب للطباعة'}>
      <style>{`
        @media print {
          /* The app page background must not paint the tail of the last
             printed page grey. */
          html, body { background: #fff !important; }
          /* Only the sheet prints, in normal flow so it paginates: an
             absolutely positioned sheet inside the fixed scrolling
             overlay clipped to a single page. */
          body *:not(:has(.assessment-print-sheet)):not(.assessment-print-sheet):not(.assessment-print-sheet *) {
            display: none !important;
          }
          .assessment-print-overlay {
            position: static !important; overflow: visible !important;
            height: auto !important; padding: 0 !important; background: none !important;
          }
          .assessment-print-sheet {
            position: static; max-width: none; margin: 0; padding: 0;
            box-shadow: none !important;
          }
        }
        @page { size: A4; margin: 14mm 12mm 16mm; @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-size: 10pt; } }
        .assessment-print-sheet { direction: rtl; color: #1e293b; }
        .assessment-print-sheet, .assessment-print-sheet * {
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .assessment-print-header { border-bottom: 3px solid #4f46e5; }
        .assessment-print-school { color: #4338ca; }
        .assessment-print-meta { color: #475569; }
        .assessment-print-identity {
          background: #eef2ff; border: 1px solid #a5b4fc; border-radius: 10px;
        }
        .assessment-print-section {
          break-before: page; break-after: avoid;
          background: #f0fdfa; border: 1px solid #5eead4;
          border-inline-start: 5px solid #0d9488; border-radius: 10px;
          color: #115e59; padding: 8px 14px;
        }
        .assessment-print-section:first-of-type { break-before: auto; }
        .assessment-print-question {
          break-inside: avoid;
          background: #fbfbff; border: 1.5px solid #818cf8; border-radius: 14px;
          padding: 14px 16px;
        }
        .assessment-print-qhead { display: flex; align-items: flex-start; gap: 10px; }
        .assessment-print-qnumber {
          flex: none; min-width: 32px; height: 32px; padding: 0 6px;
          display: inline-flex; align-items: center; justify-content: center;
          background: #4f46e5; color: #fff; border-radius: 999px;
          font-weight: 900; font-size: 15px; line-height: 1;
        }
        .assessment-print-qtext { flex: 1; font-weight: 800; color: #0f172a; line-height: 1.9; }
        .assessment-print-points {
          flex: none; background: #f0fdfa; border: 1px solid #2dd4bf;
          color: #0f766e; border-radius: 999px; padding: 2px 10px;
          font-size: 12px; font-weight: 900; white-space: nowrap;
        }
        .assessment-print-image {
          display: block; margin: 10px auto 2px; max-width: 100%; max-height: 288px;
          object-fit: contain; border: 1px solid #cbd5e1; border-radius: 10px; background: #fff;
        }
        .assessment-print-options {
          display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
          margin-top: 12px; list-style: none; padding: 0;
        }
        .assessment-print-options--stacked { grid-template-columns: 1fr; }
        .assessment-print-option {
          break-inside: avoid; display: flex; align-items: flex-start; gap: 9px;
          background: #eef2ff; border: 1px solid #a5b4fc; border-radius: 10px;
          padding: 8px 10px; line-height: 1.8;
        }
        .assessment-print-letter {
          flex: none; width: 26px; height: 26px; margin-top: 1px;
          display: inline-flex; align-items: center; justify-content: center;
          background: #fff; border: 1.5px solid #4f46e5; color: #4338ca;
          border-radius: 999px; font-weight: 900; font-size: 13px; line-height: 1;
          direction: ltr; unicode-bidi: isolate;
        }
        .assessment-print-essay-line { border-bottom: 1.5px dotted #64748b; }
        .assessment-print-key { width: 100%; border-collapse: collapse; font-size: 14px; }
        .assessment-print-key th {
          background: #4f46e5; color: #fff; border: 1px solid #4338ca; padding: 8px;
        }
        .assessment-print-key td { border: 1px solid #a5b4fc; padding: 8px; vertical-align: top; }
        .assessment-print-key tbody tr:nth-child(even) td { background: #eef2ff; }
        .assessment-print-key tr { break-inside: avoid; }
        .assessment-print-key-answer { display: flex; align-items: flex-start; gap: 9px; line-height: 1.8; }
        .assessment-print-draft-banner {
          background: #fff7ed; border: 2px dashed #ea580c; border-radius: 10px;
          color: #9a3412; padding: 10px 14px; font-weight: 900; text-align: center;
        }
      `}</style>
      <div className="assessment-print-toolbar mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2">
        <p className="text-sm font-black text-white">
          {isKey ? 'مفتاح الإجابة — منفصل عن نسخة الطالب' : 'نسخة الطالب — بلا إجابات'}
          {shownVersion != null ? ` · الإصدار ${shownVersion}` : ''}
          {doc?.isDraft ? ' · مسودة — معاينة طاقم فقط' : ''}
        </p>
        <div className="flex gap-2">
          {shownVersion != null ? (
            <button
              onClick={switchVariant}
              className="rounded-xl bg-white px-4 py-2 text-sm font-black text-indigo-700"
            >
              {isKey ? `نسخة الطالب — نفس الإصدار ${shownVersion}` : `مفتاح الإجابة — نفس الإصدار ${shownVersion}`}
            </button>
          ) : null}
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
      {error ? (
        <div role="alert" className="assessment-print-toolbar mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <span>{error}</span>
          {notPublished ? (
            <button onClick={openDraftPreview} className="shrink-0 rounded-lg bg-orange-600 px-3 py-1.5 text-white">معاينة مسودة للطاقم</button>
          ) : null}
        </div>
      ) : null}
      {doc && imageSummary.failedQuestionNumbers.length > 0 ? (
        <div role="alert" className="assessment-print-toolbar mx-auto mb-3 flex max-w-3xl items-center justify-between gap-2 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">
          <span>لم تُحمَّل صورة السؤال {imageSummary.failedQuestionNumbers.join('، ')}، فالطباعة موقوفة حتى لا تخرج نسخة ناقصة.</span>
          <button onClick={() => setImageRetry((n) => n + 1)} className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-white">إعادة تحميل الصور</button>
        </div>
      ) : null}
      {!doc && !error ? <p role="status" className="mx-auto max-w-3xl rounded-xl bg-white p-4 text-sm">جار تجهيز نسخة الطباعة…</p> : null}
      {doc ? (
        <div ref={sheetRef} className="assessment-print-sheet mx-auto max-w-3xl bg-white p-8 text-right shadow-2xl" data-testid="assessment-print-sheet">
          {doc.isDraft ? (
            <p className="assessment-print-draft-banner mb-4">مسودة — معاينة طاقم فقط، لا توزع على الطلاب</p>
          ) : null}
          <header className="assessment-print-header pb-4 text-center">
            {doc.schoolName ? <p className="assessment-print-school text-lg font-black">{doc.schoolName}</p> : null}
            <h1 className="mt-1 text-2xl font-black">{doc.title}{isKey ? ' — مفتاح الإجابة' : ''}</h1>
            <p className="assessment-print-meta mt-1 text-sm">
              {doc.subjectName ? `${doc.subjectName} · ` : ''}رمز الاختبار: {doc.code} · الإصدار {doc.version} · {doc.questions.length} سؤالًا
            </p>
            {!isKey ? (
              <div className="assessment-print-identity mt-4 grid grid-cols-3 gap-4 p-3 text-right text-sm font-bold">
                <span>الاسم: ………………………</span>
                <span>الفصل: ………………………</span>
                <span>التاريخ: {today}</span>
              </div>
            ) : <p className="mt-2 text-sm font-bold text-rose-700">نسخة المعلم فقط — لا تُسلَّم للطالب</p>}
          </header>
          {isKey ? (
            <table className="assessment-print-key mt-6">
              <thead><tr>
                <th>السؤال</th><th>الإجابة الصحيحة</th>
                <th>الدرجة</th><th>الشرح</th>
              </tr></thead>
              <tbody>
                {doc.questions.map((q) => (
                  <tr key={q.number}>
                    <td className="text-center font-black">{q.number}</td>
                    <td>
                      {q.correctOptionIndex != null ? (
                        <span className="assessment-print-key-answer">
                          <span className="assessment-print-letter">{printOptionLabel(q.correctOptionIndex)}</span>
                          <span>{q.options.find((o) => o.index === q.correctOptionIndex)?.text ?? ''}</span>
                        </span>
                      ) : 'مقالي — يصحح يدويًا'}
                    </td>
                    <td className="text-center">{q.points}</td>
                    <td>{q.explanation || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <ol className="mt-6 space-y-4">
              {doc.questions.map((q, i) => {
                const title = sectionTitle(q.sectionId);
                const showSection = title && sectionTitle(doc.questions[i - 1]?.sectionId) !== title;
                // Long choice text stacks in one column instead of
                // squeezing into two narrow columns.
                const stacked = q.options.some((o) => o.text.length > 60);
                return (
                  <React.Fragment key={q.number}>
                    {showSection ? <li className="assessment-print-section list-none text-lg font-black">{title}</li> : null}
                    <li className="assessment-print-question list-none">
                      <div className="assessment-print-qhead">
                        <span className="assessment-print-qnumber">{q.number}</span>
                        <p className="assessment-print-qtext">{q.text}</p>
                        <span className="assessment-print-points">{q.points} درجة</span>
                      </div>
                      {q.imageUrl ? <img key={`${q.number}-${imageRetry}`} data-question-number={q.number} src={q.imageUrl} alt={q.imageAlt || 'صورة السؤال'} className="assessment-print-image" /> : null}
                      {q.imageUrl && imageSummary.failedQuestionNumbers.includes(q.number) ? (
                        <p className="mt-2 rounded-lg border border-dashed border-rose-400 p-3 text-sm font-bold text-rose-700">صورة السؤال {q.number} لم تُحمَّل — أعد تحميل الصور قبل الطباعة.</p>
                      ) : null}
                      {q.options.length > 0 && !q.optionsInImage ? (
                        <ul className={`assessment-print-options${stacked ? ' assessment-print-options--stacked' : ''}`}>
                          {q.options.map((o) => (
                            <li key={o.index} className="assessment-print-option">
                              <span className="assessment-print-letter">{printOptionLabel(o.index)}</span>
                              <span>{o.text}</span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {q.type === 'essay' || q.options.length === 0 ? (
                        <div className="mt-3 space-y-4" aria-label="مساحة الإجابة">
                          {[0, 1, 2, 3].map((line) => <div key={line} className="assessment-print-essay-line">&nbsp;</div>)}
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
