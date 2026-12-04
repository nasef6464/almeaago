import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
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

export function QuestionImportPanel({ getCsrfToken, onImported, collectionId }: {
  getCsrfToken: () => Promise<string>;
  collectionId?: string; onImported: () => void;
}) {
  const [allowRepeatedImages,setAllowRepeatedImages]=useState(false);
  const [batchId, setBatchId] = useState('');
  const [text, setText] = useState('[]');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState<'check' | 'write' | null>(null);
  const [error, setError] = useState('');
  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';

  function clearReport() {
    setResult(null);
    setError('');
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
