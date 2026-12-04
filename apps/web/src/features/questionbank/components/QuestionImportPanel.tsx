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

export function QuestionImportPanel({ getCsrfToken, onImported, collectionId, defaultPathId = '', defaultSubjectId = '', defaultSkillId = '', skills = [] }: {
  getCsrfToken: () => Promise<string>;
  collectionId?: string;
  defaultPathId?: string;
  defaultSubjectId?: string;
  defaultSkillId?: string;
  skills?: Array<{ id: string; name: string; code?: string }>;
  onImported: () => void;
}) {
  const [allowRepeatedImages,setAllowRepeatedImages]=useState(false);
  const [batchId, setBatchId] = useState('');
  const [text, setText] = useState('[]');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, setPending] = useState<'check' | 'write' | 'upload' | null>(null);
  const [error, setError] = useState('');
  const [docCode, setDocCode] = useState('DOC01');
  const [pdfPage, setPdfPage] = useState(1);
  const [printedPage, setPrintedPage] = useState(1);
  const [startQuestionNum, setStartQuestionNum] = useState(1);
  const [skillId, setSkillId] = useState(defaultSkillId);
  const [defaultDifficulty, setDefaultDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [defaultCorrectIndex, setDefaultCorrectIndex] = useState<string>('');
  const [uploadStatus, setUploadStatus] = useState('');
  const canImport = result?.status === 'PASS' && result.mode === 'DRY_RUN';

  function clearReport() {
    setResult(null);
    setError('');
  }

  async function handleBatchImageUpload(files: FileList | null) {
    if (!files || files.length === 0 || pending) return;
    clearReport();
    setUploadStatus('');
    let existing: unknown[];
    try {
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) throw new Error();
      existing = parsed;
    } catch {
      setError('حقل JSON الحالي غير صالح. صحّح القائمة الحالية قبل إضافة صور جديدة.');
      return;
    }
    if (existing.length + files.length > 100) {
      setError('إجمالي عناصر الدفعة بعد الرفع يتجاوز الحد الأقصى (100 سؤال).');
      return;
    }
    if (files.length > 25) {
      setError('الحد الأقصى للرفع في المرة الواحدة هو 25 صورة.');
      return;
    }
    const frozenDocCode = docCode.trim().toUpperCase();
    if (!/^[A-Z0-9_]{2,24}$/.test(frozenDocCode)) {
      setError('أدخل رمز مستند صالحًا (2 إلى 24 حرفًا أو رقمًا بالإنجليزية).');
      return;
    }
    if (pdfPage < 1 || printedPage < 1 || startQuestionNum < 0) {
      setError('أرقام الصفحة والسؤال يجب أن تكون صحيحة وموجبة.');
      return;
    }
    if (defaultCorrectIndex === '') {
      setError('حدّد الإجابة الصحيحة الافتراضية أو عدّل كل سؤال قبل الاستيراد.');
      return;
    }
    const frozenSkillId = skillId.trim();
    if (!frozenSkillId) {
      setError('اختر مهارة رئيسية صالحة قبل رفع دفعة الأسئلة.');
      return;
    }
    const frozenPdfPage = pdfPage;
    const frozenPrintedPage = printedPage;
    const frozenStartNum = startQuestionNum;
    const frozenPathId = defaultPathId;
    const frozenSubjectId = defaultSubjectId;
    const frozenDifficulty = defaultDifficulty;
    const frozenCorrect = Number(defaultCorrectIndex);

    setPending('upload');
    const working = [...existing];
    let uploadedCount = 0;
    try {
      const csrf = await getCsrfToken().catch(() => {
        throw new Error('تعذر تأكيد جلسة الدخول. حدّث الصفحة ثم أعد المحاولة.');
      });
      const pdf3 = String(frozenPdfPage).padStart(3, '0');
      const p3 = String(frozenPrintedPage).padStart(3, '0');
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const qNum = frozenStartNum + i;
        const q2 = String(qNum).padStart(2, '0');
        const questionCode = `QDR-QNT-${frozenDocCode}-P${p3}-Q${q2}`;
        const sourceItemId = `${frozenDocCode}-PDF${pdf3}-P${p3}-N${q2}`;
        setUploadStatus(`جارٍ تحويل ورفع صورة ${i + 1} من ${files.length} إلى WebP على R2...`);
        const asset = await questionBankClient.uploadAsset(file, questionCode, 'question_import_image', csrf);
        working.push({
          questionCode,
          version: {
            pathId: frozenPathId,
            subjectId: frozenSubjectId,
            type: 'mcq',
            difficulty: frozenDifficulty,
            text: '',
            optionsEmbeddedInImage: true,
            correctOptionIndex: frozenCorrect,
            options: [
              { text: 'أ', assetId: '' },
              { text: 'ب', assetId: '' },
              { text: 'ج', assetId: '' },
              { text: 'د', assetId: '' },
            ],
            imageAssetId: asset.id,
            skillLinks: [{ skillId: frozenSkillId, relationType: 'main' }],
            sourceMeta: {
              documentCode: frozenDocCode,
              sourceItemId,
              imageHash: asset.sha256,
              pdfPageIndex: frozenPdfPage,
              printedPageNumber: frozenPrintedPage,
              printedQuestionNumber: qNum,
            },
          },
        });
        uploadedCount++;
        setText(JSON.stringify(working, null, 2));
      }
      if (!batchId.trim()) {
        setBatchId(`BATCH_${frozenDocCode}_P${p3}`);
      }
      setUploadStatus(`تم تحويل ورفع ${uploadedCount} صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.`);
    } catch (failure) {
      const baseMsg = failure instanceof Error ? failure.message : 'تعذر رفع صور الدفعة إلى R2.';
      setError(uploadedCount > 0 ? `${baseMsg} (تم حفظ ${uploadedCount} صورة مرفوعة في القائمة دون فقدها).` : baseMsg);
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
            <input aria-label="رمز المستند" dir="ltr" value={docCode} onChange={e => setDocCode(e.target.value)} disabled={pending !== null} placeholder="DOC01" className="w-20 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            <input aria-label="صفحة PDF" type="number" min={1} value={pdfPage} onChange={e => setPdfPage(Number(e.target.value) || 1)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <input aria-label="الصفحة المطبوعة" type="number" min={1} value={printedPage} onChange={e => setPrintedPage(Number(e.target.value) || 1)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <input aria-label="أول رقم سؤال" type="number" min={0} value={startQuestionNum} onChange={e => setStartQuestionNum(Number(e.target.value) || 0)} disabled={pending !== null} className="w-16 rounded-lg border bg-white px-2 py-1 text-xs" />
            <select aria-label="الصعوبة الافتراضية" value={defaultDifficulty} onChange={e => setDefaultDifficulty(e.target.value as 'easy' | 'medium' | 'hard')} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">صعب</option>
            </select>
            <select aria-label="الإجابة الصحيحة" value={defaultCorrectIndex} onChange={e => setDefaultCorrectIndex(e.target.value)} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
              <option value="">اختر الإجابة...</option>
              <option value="0">أ (0)</option>
              <option value="1">ب (1)</option>
              <option value="2">ج (2)</option>
              <option value="3">د (3)</option>
            </select>
            {skills.length > 0 ? (
              <select aria-label="المهارة الرئيسية للاستيراد" value={skillId} onChange={e => setSkillId(e.target.value)} disabled={pending !== null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
                <option value="">اختر المهارة الرئيسية...</option>
                {skills.map(sk => (
                  <option key={sk.id} value={sk.id}>{sk.name}</option>
                ))}
              </select>
            ) : (
              <input aria-label="المهارة الرئيسية للاستيراد" dir="ltr" value={skillId} onChange={e => setSkillId(e.target.value)} disabled={pending !== null} placeholder="Skill UUID" className="w-40 rounded-lg border bg-white px-2 py-1 text-xs font-mono" />
            )}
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
