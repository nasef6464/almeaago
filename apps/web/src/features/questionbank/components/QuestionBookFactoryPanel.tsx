import { useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { detectCandidateRegionsFromPdfPage } from '../utils/smartQuestionFactory';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

const MAX_BOOK_PDF_BYTES = 15 * 1024 * 1024;
const MAX_BOOK_PDF_PAGES = 200;

type BookPageResult = { page: number; count: number; samples: string[] };
type BookAnalysis = { fileName: string; pageCount: number; candidateCount: number; pages: BookPageResult[] };

export function QuestionBookFactoryPanel({ onOpenImport }: { onOpenImport: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [analysis, setAnalysis] = useState<BookAnalysis | null>(null);

  async function analyze(file: File) {
    setError('');
    setAnalysis(null);
    setProgress({ done: 0, total: 0 });
    if (file.size <= 0 || file.size > MAX_BOOK_PDF_BYTES) {
      setError('حجم ملف الكتاب يجب أن يكون بين 1 بايت و15 ميجابايت.');
      return;
    }
    if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('الرجاء اختيار ملف PDF صالح للكتاب.');
      return;
    }
    setBusy(true);
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    let document: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']> | null = null;
    try {
      const buffer = await file.arrayBuffer();
      loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer), disableAutoFetch: true, disableStream: true });
      document = await loadingTask.promise;
      if (document.numPages < 1 || document.numPages > MAX_BOOK_PDF_PAGES) {
        setError('عدد صفحات الكتاب يجب أن يكون بين 1 و' + MAX_BOOK_PDF_PAGES + ' صفحة.');
        return;
      }
      setProgress({ done: 0, total: document.numPages });
      const pages: BookPageResult[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const regions = await detectCandidateRegionsFromPdfPage(page, 1.2);
        pages.push({ page: pageNumber, count: regions.length, samples: regions.slice(0, 3).map((region) => region.textPreview || '(منطقة رسم/صورة)') });
        setProgress({ done: pageNumber, total: document.numPages });
      }
      setAnalysis({ fileName: file.name, pageCount: document.numPages, candidateCount: pages.reduce((sum, page) => sum + page.count, 0), pages });
    } catch {
      setError('تعذر تحليل ملف الكتاب. تأكد من أن الملف PDF سليم وغير مشفّر.');
    } finally {
      if (loadingTask) await loadingTask.destroy();
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="book-factory-heading" className="space-y-4 rounded-3xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm sm:p-5" aria-busy={busy}>
      <header>
        <p className="text-xs font-black text-emerald-800">QF-9A · BOOK INTAKE</p>
        <h2 id="book-factory-heading" className="text-xl font-black text-slate-900">مصنع الكتب — تحليل PDF قبل الاستيراد</h2>
        <p className="mt-2 text-sm leading-7 text-slate-700">ارفع ملف كتاب PDF لتحليل صفحاته محليًا في المتصفح واكتشاف مرشحي الأسئلة لكل صفحة. لا يُرفع الملف تلقائيًا ولا يُنشئ أسئلة؛ بعد التحليل تفتح الاستيراد الجماعي لقص الصفحات واعتمادها بشريًا.</p>
      </header>

      <label className="block rounded-2xl border border-dashed border-emerald-300 bg-white p-4 text-sm font-bold text-slate-800">
        اختر ملف كتاب PDF (حتى 200 صفحة و15 ميجابايت)
        <input type="file" accept="application/pdf,.pdf" aria-label="اختيار ملف كتاب PDF" disabled={busy} className="mt-2 block w-full text-sm" onChange={(event) => { const file = event.target.files?.[0] ?? null; event.currentTarget.value = ''; if (file) void analyze(file); }} />
      </label>

      {busy ? <p role="status" className="text-sm font-bold text-emerald-800">جارٍ تحليل الصفحة {progress.done} من {progress.total}…</p> : null}
      {error ? <p role="alert" className="text-sm font-bold text-red-700">{error}</p> : null}

      {analysis ? (
        <div className="space-y-3">
          <p data-testid="book-analysis-summary" className="rounded-xl border border-emerald-300 bg-white p-3 text-sm font-black text-emerald-900">
            تم تحليل «{analysis.fileName}»: {analysis.pageCount} صفحة، والعثور على {analysis.candidateCount} مرشح سؤال في {analysis.pages.filter((page) => page.count > 0).length} صفحة.
          </p>
          {analysis.candidateCount === 0 ? (
            <p className="text-sm text-slate-700">لم يُعثر على مرشحين آليين. استخدم أداة قص الصفحات في الاستيراد الجماعي لاختيار المناطق يدويًا.</p>
          ) : (
            <ol aria-label="صفحات الكتاب المحللة" className="space-y-2">
              {analysis.pages.filter((page) => page.count > 0).map((page) => (
                <li key={page.page} className="rounded-xl border border-emerald-100 bg-white p-3 text-xs text-slate-700">
                  <div className="font-black text-slate-900">الصفحة {page.page} — {page.count} مرشح</div>
                  <ul className="mt-1 space-y-1">
                    {page.samples.map((sample, index) => <li key={index} className="line-clamp-2">{sample}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs font-bold text-slate-600">هذه المرشحات مساعدة قراءة آلية فقط، وليست اعتمادًا للمحتوى. أكمل القص والمراجعة والاعتماد من الاستيراد الجماعي.</p>
          <button type="button" onClick={onOpenImport} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white">فتح الاستيراد الجماعي</button>
        </div>
      ) : null}
    </section>
  );
}
