import type { ImportResult } from '../api/questionbank-client';

const statusLabels: Record<ImportResult['status'], string> = {
  PASS: 'الدفعة جاهزة للاستيراد.',
  INVALID: 'تحتاج الدفعة إلى تصحيح.',
  CONFLICT: 'بعض الأسئلة تتعارض مع أسئلة موجودة.',
  IMPORTED: 'تم حفظ الدفعة كقيد مراجعة (pending_review).',
};

const issueLabels: Readonly<Record<string, string>> = {
  INVALID_TAXONOMY: 'تصنيف السؤال غير صالح. راجع المسار والمادة والمهارة.',
  INVALID_SOURCE_META: 'أكمل بيانات مصدر السؤال.',
  INVALID_SOURCE_IDENTITY: 'راجع صفحة المصدر ورقم السؤال وبصمة الصورة.',
  QUESTION_CODE_MISMATCH: 'رمز السؤال لا يطابق بيانات المصدر.',
  SOURCE_ITEM_MISMATCH: 'معرف عنصر المصدر لا يطابق بيانات السؤال.',
  OPTION_TOO_LONG: 'تجاوز نص أحد الاختيارات ٢٠٠٠٠ بايت. اختصره قبل الاستيراد.',
  INVALID_QUESTION: 'راجع بيانات السؤال وإجابته وتصنيفه.',
  REVISION_NOTE_TOO_LONG: 'ملاحظة التعديل (revisionNote) تتجاوز 1000 بايت بترميز UTF-8. اختصرها وأعد الفحص.',
  IMAGE_REQUIRED: 'أرفق صورة WebP موثقة للسؤال.',
  MEDIA_NOT_VERIFIED: 'صورة السؤال غير متاحة. تحقق من رفعها وتوثيقها.',
  MEDIA_IDENTITY_MISMATCH: 'الصورة الموثقة لا تطابق رمز السؤال أو بصمة الصورة.',
  DUPLICATE_QUESTION_CODE: 'رمز السؤال مكرر في الدفعة.',
  DUPLICATE_SOURCE_ITEM_ID: 'معرف عنصر المصدر مكرر في الدفعة.',
  DUPLICATE_IMAGE_HASH: 'صورة السؤال مكررة في الدفعة.',
  INVALID_SOURCE_PDF_HASH: 'بصمة ملف PDF المصدر غير صالحة.',
  INVALID_SOURCE_PAGE_HASH: 'بصمة صفحة المصدر المصيّرة غير صالحة.',
  INVALID_PDF_PAGE_RANGE: 'رقم صفحة PDF خارج عدد صفحات الملف.',
  INVALID_CROP_RECT: 'إحداثيات منطقة القص غير صالحة.',
  CROP_RECT_OUT_OF_BOUNDS: 'منطقة القص تتجاوز أبعاد صفحة المصدر.',
  SOURCE_PAGE_MEDIA_NOT_VERIFIED: 'أصل صفحة المصدر غير موثق أو غير متاح.',
  SOURCE_PAGE_MEDIA_INVALID: 'أصل صفحة المصدر يجب أن يكون ملفًا خاصًا نشطًا.',
  SOURCE_PAGE_HASH_MISMATCH: 'بصمة أصل صفحة المصدر لا تطابق البيانات المرسلة.',
  SOURCE_ARCHIVE_HASH_CONFLICT: 'بصمة PDF المصدر تتعارض مع بصمة الملف المؤرشف.',
  CROP_DIMENSIONS_MISMATCH: 'أبعاد القص المرسلة لا تطابق إحداثيات منطقة القص.',
  NOT_READY_FOR_REVIEW: 'السؤال غير مكتمل للاعتماد: أضف الشرح المطلوب للسؤال المصور والإجابة الصحيحة.',
  TAXONOMY_SNAPSHOT_MISMATCH: 'بصمة التصنيف مفقودة أو قديمة. أعد تنزيل حزمة التصدير ثم أعد فحص الدفعة.',
};

export function ImportReport({ result }: { result: ImportResult }) {
  const rejected = result.status === 'INVALID' || result.status === 'CONFLICT';
  return (
    <div
      className={`rounded-xl border p-3 text-sm ${
        rejected ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'
      }`}
    >
      <p role={rejected ? 'alert' : 'status'} className="font-black">
        {statusLabels[result.status]}
      </p>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        <div>
          <dt className="text-xs">عدد العناصر</dt>
          <dd className="font-bold">{result.requested}</dd>
        </div>
        <div>
          <dt className="text-xs">اجتازت الفحص الأولي</dt>
          <dd className="font-bold">{result.prepared}</dd>
        </div>
        <div>
          <dt className="text-xs">حُفظت كقيد مراجعة</dt>
          <dd className="font-bold">{result.inserted}</dd>
        </div>
      </dl>
      {result.issues.length > 0 && (
        <ul aria-label="ملاحظات الفحص" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.issues.map((issue, index) => (
            <li key={`${issue.index}-${issue.code}-${index}`}>
              <span className="font-bold">{issue.index < 0 ? 'الدفعة' : `العنصر ${issue.index + 1}`}</span>{' '}
              {issue.questionCode && (
                <>
                  <bdi className="break-all">{issue.questionCode}</bdi>{' '}
                </>
              )}
              <span>{issueLabels[issue.code] ?? 'راجع بيانات هذا العنصر ثم أعد الفحص.'}</span>
            </li>
          ))}
        </ul>
      )}
      {result.warningsUnavailable && <p role="status" className="mt-3 text-amber-950">لم يكتمل فحص تكرار النص في البنك. راجع الأسئلة يدويًا؛ هذا التنبيه لا يمنع الاستيراد.</p>}
      {Boolean(result.warnings?.length) && (
        <ul aria-label="تنبيهات تكرار النص" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.warnings?.map(warning => (
            <li key={warning.index}>العنصر {warning.index + 1}: {warning.existing && 'له نص مطابق في بنك الأسئلة. '}{warning.withinBatch && 'له نص مطابق في الدفعة. '}{warning.duplicateChoices && 'فيه اختياران ظاهران متطابقان؛ إن كانا كذلك في المصدر أبقهما كما هما. '}راجع الاختيارات والرسم قبل الاستيراد؛ التنبيه لا يمنع الحفظ.</li>
          ))}
        </ul>
      )}
      {result.conflicts.length > 0 && (
        <ul aria-label="الأسئلة المتعارضة" className="mt-3 list-disc space-y-2 ps-5 text-amber-950">
          {result.conflicts.map((conflict) => (
            <li key={conflict.ID}>
              <bdi className="break-all font-bold">{conflict.QuestionCode}</bdi>{' '}
              {conflict.ImportBatchID ? (
                <>
                  مرتبط بالدفعة <bdi className="break-all">{conflict.ImportBatchID}</bdi>
                </>
              ) : (
                'موجود في بنك الأسئلة.'
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
