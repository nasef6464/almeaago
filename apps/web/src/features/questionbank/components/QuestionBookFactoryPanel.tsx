import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { detectCandidateRegionsFromPdfPage } from '../utils/smartQuestionFactory';
import { computeSha256Hex } from '../utils/webpCropFidelity';
import { QuestionBookLocalReviewPanel } from './QuestionBookLocalReviewPanel';
import type { BookImportHandoff, BookPageAnalysis } from '../utils/questionBookHandoff';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

const MAX_BOOK_PDF_BYTES = 15 * 1024 * 1024;
const MAX_BOOK_PDF_PAGES = 200;

const MAX_PAGE_CANDIDATES = 100;
const ANALYSIS_SCALE = 1.2;

export function QuestionBookFactoryPanel({ canOpenImport, pathId, subjectId, onOpenImport }: { canOpenImport: boolean; pathId: string; subjectId: string; onOpenImport: (book: BookImportHandoff) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [analysis, setAnalysis] = useState<BookImportHandoff | null>(null);
  const generation = useRef(0);
  const taskRef = useRef<ReturnType<typeof pdfjsLib.getDocument> | null>(null);

  useEffect(() => () => {
    generation.current++;
    void taskRef.current?.destroy().catch(() => undefined);
    taskRef.current = null;
  }, []);

  function cancelAnalysis() {
    generation.current++;
    void taskRef.current?.destroy().catch(() => undefined);
    taskRef.current = null;
    setAnalysis(null);
    setError('');
    setBusy(false);
  }

  async function analyze(file: File) {
    const gen = ++generation.current;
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
      const sha256 = await computeSha256Hex(buffer);
      if (generation.current !== gen) return;
      loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer), disableAutoFetch: true, disableStream: true });
      taskRef.current = loadingTask;
      document = await loadingTask.promise;
      if (generation.current !== gen) return;
      if (document.numPages < 1 || document.numPages > MAX_BOOK_PDF_PAGES) {
        setError('عدد صفحات الكتاب يجب أن يكون بين 1 و' + MAX_BOOK_PDF_PAGES + ' صفحة.');
        return;
      }
      setProgress({ done: 0, total: document.numPages });
      const pages: BookPageAnalysis[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const viewport = page.getViewport({ scale: ANALYSIS_SCALE });
        const regions = await detectCandidateRegionsFromPdfPage(page, ANALYSIS_SCALE);
        if (generation.current !== gen) return;
        pages.push({ page: pageNumber, count: regions.length, width: Math.floor(viewport.width), height: Math.floor(viewport.height), candidates: regions.slice(0, MAX_PAGE_CANDIDATES) });
        page.cleanup();
        setProgress({ done: pageNumber, total: document.numPages });
      }
      setAnalysis({ file, sha256, pageCount: document.numPages, selectedPage: 1, pages });
    } catch {
      if (generation.current === gen) setError('تعذر تحليل ملف الكتاب. تأكد من أن الملف PDF سليم وغير مشفّر.');
    } finally {
      if (loadingTask && taskRef.current === loadingTask) {
        taskRef.current = null;
        await loadingTask.destroy().catch(() => undefined);
      }
      if (generation.current === gen) setBusy(false);
    }
  }

  const candidateCount = analysis?.pages.reduce((sum, page) => sum + page.count, 0) ?? 0;

  return (
    <section aria-labelledby="book-factory-heading" className="space-y-4 rounded-3xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm sm:p-5" aria-busy={busy}>
      <header>
        <p className="text-xs font-black text-emerald-800">QF-9 · BOOK INTAKE</p>
        <h2 id="book-factory-heading" className="text-xl font-black text-slate-900">مصنع الكتب — تحليل PDF قبل الاستيراد</h2>
        <p className="mt-2 text-sm leading-7 text-slate-700">ارفع ملف كتاب PDF لتحليل صفحاته محليًا في المتصفح واكتشاف مرشحي الأسئلة لكل صفحة. لا يُرفع الملف تلقائيًا ولا يُنشئ أسئلة؛ بعد التحليل اختر صفحة البدء للانتقال بالملف نفسه والمرشحات إلى أداة القص والمراجعة البشرية.</p>
      </header>

      <label className="block rounded-2xl border border-dashed border-emerald-300 bg-white p-4 text-sm font-bold text-slate-800">
        اختر ملف كتاب PDF (حتى 200 صفحة و15 ميجابايت)
        <input type="file" accept="application/pdf,.pdf" aria-label="اختيار ملف كتاب PDF" disabled={busy} className="mt-2 block w-full text-sm" onChange={(event) => { const file = event.target.files?.[0] ?? null; event.currentTarget.value = ''; if (file) void analyze(file); }} />
      </label>

      {busy ? <div className="flex flex-wrap items-center gap-2"><p role="status" className="text-sm font-bold text-emerald-800">جارٍ تحليل الصفحة {progress.done} من {progress.total}…</p><button type="button" onClick={cancelAnalysis} className="rounded-lg border px-3 py-2 text-xs font-bold">إلغاء التحليل</button></div> : null}
      {error ? <p role="alert" className="text-sm font-bold text-red-700">{error}</p> : null}

      {analysis ? (
        <div className="space-y-3">
          <p data-testid="book-analysis-summary" className="rounded-xl border border-emerald-300 bg-white p-3 text-sm font-black text-emerald-900">
            تم تحليل «{analysis.file.name}»: {analysis.pageCount} صفحة، والعثور على {candidateCount} مرشح سؤال في {analysis.pages.filter((page) => page.count > 0).length} صفحة.
          </p>
          {candidateCount === 0 ? <p className="text-sm text-slate-700">لم يُعثر على مرشحين آليين. استخدم أداة قص الصفحات في الاستيراد الجماعي لاختيار المناطق يدويًا.</p> : null}
          <fieldset>
            <legend className="mb-2 text-sm font-black">اختر صفحة البدء في أداة القص</legend>
            <ol aria-label="صفحات الكتاب المحللة" className="space-y-2">
              {analysis.pages.map((page) => (
                <li key={page.page} className="rounded-xl border border-emerald-100 bg-white p-3 text-xs text-slate-700">
                  <label className="flex items-center gap-2 font-black text-slate-900">
                    <input type="radio" name="book-start-page" aria-label={`بدء القص من الصفحة ${page.page}`} checked={analysis.selectedPage === page.page} onChange={() => setAnalysis((prev) => prev ? { ...prev, selectedPage: page.page } : prev)} />
                    الصفحة {page.page} — {page.count} مرشح
                  </label>
                  <ul className="mt-1 space-y-1">
                    {page.candidates.slice(0, 3).map((candidate) => <li key={candidate.id} className="line-clamp-2">{candidate.textPreview || '(منطقة رسم/صورة)'}</li>)}
                  </ul>
                  {page.count > MAX_PAGE_CANDIDATES ? <p>سيُنقل أول {MAX_PAGE_CANDIDATES} مرشحًا؛ يمكن إعادة اقتراح المناطق في أداة القص.</p> : null}
                </li>
              ))}
            </ol>
          </fieldset>
          <QuestionBookLocalReviewPanel key={analysis.sha256+':'+analysis.selectedPage+':'+pathId+':'+subjectId} book={analysis} pathId={pathId} subjectId={subjectId} />
          <p className="text-xs font-bold text-slate-600">هذه المرشحات مساعدة قراءة آلية فقط، وليست اعتمادًا للمحتوى. أكمل القص والمراجعة والاعتماد من الاستيراد الجماعي.</p>
          {!canOpenImport ? <p role="status" className="text-xs font-bold text-amber-900">اختر المسار والمادة من فلاتر المركز قبل الانتقال للقص.</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!canOpenImport || busy} onClick={() => onOpenImport(analysis)} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">فتح الاستيراد الجماعي</button>
            <button type="button" onClick={cancelAnalysis} className="rounded-xl border px-4 py-2 text-sm font-bold">إلغاء الكتاب</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
