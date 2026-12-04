import { useState } from 'react';
import { ImagePlus, Loader2, ShieldCheck } from 'lucide-react';
import { questionBankClient, type ImportResult } from '../api/questionbank-client';

const statusLabels: Record<ImportResult['status'], string> = {
  PASS: 'الدفعة جاهزة للاستيراد.',
  INVALID: 'تحتاج الدفعة إلى تصحيح.',
  CONFLICT: 'بعض الأسئلة تتعارض مع أسئلة موجودة.',
  IMPORTED: 'تم حفظ الأسئلة كمسودات.',
};

const issueLabels: Readonly<Record<string, string>> = {
  INVALID_TAXONOMY: 'تصنيف السؤال غير صالح. راجع المسار والمادة والمهارة.',
  INVALID_SOURCE_META: 'أكمل بيانات مصدر السؤال.',
  INVALID_SOURCE_IDENTITY: 'راجع صفحة المصدر ورقم السؤال وبصمة الصورة.',
  QUESTION_CODE_MISMATCH: 'رمز السؤال لا يطابق بيانات المصدر.',
  SOURCE_ITEM_MISMATCH: 'معرف عنصر المصدر لا يطابق بيانات السؤال.',
  INVALID_QUESTION: 'راجع بيانات السؤال وإجابته وتصنيفه.',
  IMAGE_REQUIRED: 'أرفق صورة WebP موثقة للسؤال.',
  MEDIA_NOT_VERIFIED: 'صورة السؤال غير متاحة. تحقق من رفعها وتوثيقها.',
  MEDIA_IDENTITY_MISMATCH: 'الصورة الموثقة لا تطابق رمز السؤال أو بصمة الصورة.',
  DUPLICATE_QUESTION_CODE: 'رمز السؤال مكرر في الدفعة.',
  DUPLICATE_SOURCE_ITEM_ID: 'معرف عنصر المصدر مكرر في الدفعة.',
  DUPLICATE_IMAGE_HASH: 'صورة السؤال مكررة في الدفعة.',
};

function ImportReport({ result }: { result: ImportResult }) {
  const rejected = result.status === 'INVALID' || result.status === 'CONFLICT';
  return (
    <div className={`rounded-xl border p-3 text-sm ${rejected ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
      <p role={rejected ? 'alert' : 'status'} className="font-black">{statusLabels[result.status]}</p>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <div><dt className="text-xs">عدد العناصر</dt><dd className="font-bold">{result.requested}</dd></div>
        <div><dt className="text-xs">اجتازت الفحص الأولي</dt><dd className="font-bold">{result.prepared}</dd></div>
        <div><dt className="text-xs">حُفظت كمسودات</dt><dd className="font-bold">{result.inserted}</dd></div>
      </dl>
      {result.issues.length > 0 && (
        <ul aria-label="ملاحظات الفحص" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.issues.map((issue, index) => (
            <li key={`${issue.index}-${issue.code}-${index}`}>
              <span className="font-bold">العنصر {issue.index + 1}</span>{' '}
              {issue.questionCode && <><bdi className="break-all">{issue.questionCode}</bdi>{' '}</>}
              <span>{issueLabels[issue.code] ?? 'راجع بيانات هذا العنصر ثم أعد الفحص.'}</span>
            </li>
          ))}
        </ul>
      )}
      {result.conflicts.length > 0 && (
        <ul aria-label="الأسئلة المتعارضة" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.conflicts.map(conflict => (
            <li key={conflict.ID}>
              <bdi className="break-all font-bold">{conflict.QuestionCode}</bdi>{' '}
              {conflict.ImportBatchID ? <>مرتبط بالدفعة <bdi className="break-all">{conflict.ImportBatchID}</bdi></> : 'موجود في بنك الأسئلة.'}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function QuestionImportPanel({ getCsrfToken, onImported, collectionId, defaultPathId = '', defaultSubjectId = '' }: {
  getCsrfToken: () => Promise<string>;
  collectionId?: string;
  defaultPathId?: string;
  defaultSubjectId?: string;
  onImported: () => void;
}) {
  const [allowRepeatedImages,setAllowRepeatedImages]=useState(false);
  const [batchId, setBatchId] = useState('');
  const [text, setText] = useState('[]');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState<'check' | 'write' | 'upload' | null>(null);
  const [error, setError] = useState('');
  const [docCode, setDocCode] = useState('DOC01');
  const [codePrefix, setCodePrefix] = useState('IMP');
  const [uploadStatus, setUploadStatus] = useState('');
  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';

  function clearReport() {
    setResult(null);
    setError('');
  }

  async function handleBatchImageUpload(files: FileList | null) {
    if (!files || files.length === 0 || pending) return;
    if (files.length > 25) {
      setError('الحد الأقصى للرفع في المرة الواحدة هو 25 صورة.');
      return;
    }
    clearReport();
    setUploadStatus('');
    setPending('upload');
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const prefix = codePrefix.trim().toUpperCase() || 'IMP';
      const documentCode = docCode.trim().toUpperCase() || 'DOC01';
      let existing: unknown[] = [];
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) existing = parsed;
      } catch {
        existing = [];
      }
      const generated: unknown[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const qNum = existing.length + i + 1;
        const qNumStr = String(qNum).padStart(2, '0');
        const questionCode = `${prefix}-${documentCode}-P001-Q${qNumStr}`;
        setUploadStatus(`جارٍ تحويل ورفع صورة ${i + 1} من ${files.length} إلى WebP على R2...`);
        const asset = await questionBankClient.uploadAsset(file, questionCode, 'question_import_image', csrf);
        generated.push({
          questionCode,
          version: {
            pathId: defaultPathId,
            subjectId: defaultSubjectId,
            type: 'mcq',
            difficulty: 'medium',
            stem: '',
            options: ['أ', 'ب', 'ج', 'د'],
            correctAnswer: 0,
            imageAssetId: asset.id,
            sourceMeta: {
              documentCode,
              sourceItemId: `${documentCode}-P001-Q${qNumStr}`,
              imageHash: asset.sha256,
              pdfPageIndex: 1,
              printedPageNumber: 1,
              printedQuestionNumber: qNum,
            },
          },
        });
      }
      const combined = [...existing, ...generated];
      setText(JSON.stringify(combined, null, 2));
      if (!batchId.trim()) {
        setBatchId(`BATCH_${documentCode}_${Date.now()}`);
      }
      setUploadStatus(`تم تحويل ورفع ${generated.length} صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر رفع صور الدفعة إلى R2.');
    } finally {
      setPending(null);
    }
  }

  async function submit(dryRun: boolean) {
    if (pending || (!dryRun && !canImport)) return;
    clearReport();
    if (!batchId.trim()) {
      setError('أدخل معرف دفعة الاستيراد.');
      return;
    }
    let items: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 100) throw new Error();
      items = parsed;
    } catch {
      setError('أدخل قائمة بصيغة JSON تحتوي على سؤال واحد إلى 100 سؤال.');
      return;
    }
    setPending(dryRun ? 'check' : 'write');
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const report = await questionBankClient.importBatch(batchId.trim(), dryRun, items, csrf, {allowRepeatedImages:allowRepeatedImages||undefined,collectionIds:collectionId?[collectionId]:undefined});
      setResult(report);
      if (!dryRun && report.status === 'IMPORTED') onImported();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'تعذر تنفيذ الطلب.');
    } finally {
      setPending(null);
    }
  }

  return (
    <section aria-labelledby="question-import-heading" className="space-y-4 rounded-3xl border bg-white p-4 shadow-sm sm:p-5" dir="rtl">
      <header>
        <h2 id="question-import-heading" className="flex items-center gap-2 font-black">
          <ShieldCheck size={18} className="text-sky-700" aria-hidden="true" /> استيراد الأسئلة
        </h2>
        <p className="mt-2 text-sm leading-7 text-gray-600">افحص دفعة من 100 سؤال كحد أقصى، ثم احفظ الأسئلة كمسودات للمراجعة.</p>
      </header>
      <div data-testid="question-import-media-factory" className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-black text-indigo-950">مصنع الصور الجماعي (تحويل WebP + بصمة SHA-256 + رفع R2)</div>
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="بادئة رمز السؤال" dir="ltr" value={codePrefix} onChange={e => setCodePrefix(e.target.value)} disabled={pending !== null} placeholder="IMP" className="w-20 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            <input aria-label="رمز المستند" dir="ltr" value={docCode} onChange={e => setDocCode(e.target.value)} disabled={pending !== null} placeholder="DOC01" className="w-24 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white hover:bg-indigo-700">
              {pending === 'upload' ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
              <span>رفع صور الأسئلة (WebP/R2)</span>
              <input type="file" multiple accept="image/png,image/jpeg,image/webp" disabled={pending !== null} className="hidden" onChange={e => void handleBatchImageUpload(e.target.files)} />
            </label>
          </div>
        </div>
        {uploadStatus && <p role="status" className="text-xs font-bold text-indigo-900">{uploadStatus}</p>}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>معرف دفعة الاستيراد</span>
          <input dir="ltr" value={batchId} onChange={event => { setBatchId(event.target.value); clearReport(); }} disabled={pending !== null} className="block w-full rounded-xl border p-2.5 text-sm" />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-bold">
          <span>عناصر الدفعة بصيغة JSON</span>
          <textarea dir="ltr" spellCheck={false} value={text} onChange={event => { setText(event.target.value); clearReport(); }} disabled={pending !== null} className="block min-h-40 w-full rounded-xl border p-3 font-mono text-xs" />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={allowRepeatedImages} disabled={pending !== null}
          onChange={event => { setAllowRepeatedImages(event.target.checked); clearReport(); }} />
        <span>السماح بصورة سبق إدراجها من مصدر مختلف. يظل المصدر نفسه غير قابل للتكرار.</span>
      </label>
      {collectionId && <p className="text-xs">تُربط الدفعة بالبنك المحدد في فلتر المركز.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending !== null} onClick={() => void submit(true)} className="min-h-11 rounded-xl bg-sky-700 px-4 py-2 text-sm font-black text-white disabled:opacity-50">فحص الدفعة قبل الاستيراد</button>
        <button type="button" disabled={!canImport || pending !== null} onClick={() => void submit(false)} className="min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-black text-white disabled:opacity-40">استيراد الأسئلة كمسودات</button>
      </div>
      {pending && <p role="status" className="text-sm font-bold text-sky-900">{pending === 'check' ? 'جارٍ فحص الدفعة…' : 'جارٍ حفظ الأسئلة كمسودات…'}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</p>}
      {result && <ImportReport result={result} />}
    </section>
  );
}
