import type { CourseAssessmentOptions } from '../hooks/useCourseAssessmentOptions';

export function CourseAssessmentSearch({ picker, disabled }: { picker: CourseAssessmentOptions; disabled?: boolean }) {
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
      <label className="block text-sm font-bold">ابحث في اختبارات المسار والمادة
        <input aria-label="البحث في الاختبارات المعتمدة" value={picker.search} disabled={disabled} onChange={event => picker.setSearch(event.target.value)} className="mt-1 w-full rounded-lg border p-2" placeholder="اسم الاختبار أو رمزه" />
      </label>
      {picker.loading ? <p role="status" className="text-sm">جاري تحميل الاختبارات...</p> : picker.error ?
        <p role="alert" className="text-sm text-rose-700">{picker.error} <button type="button" disabled={disabled} onClick={picker.reload} className="underline">إعادة تحميل الاختبارات</button></p> :
        <p className="text-xs text-gray-600">{picker.items.length ? `${picker.items.length} اختبار منشور في هذه الصفحة` : 'لا توجد اختبارات منشورة في هذه الصفحة.'}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" disabled={disabled || picker.loading || picker.page <= 1} onClick={() => picker.setPage(picker.page - 1)} className="rounded-lg border p-2 disabled:opacity-50">الاختبارات السابقة</button>
        <span>صفحة الاختبارات {picker.page}</span>
        <button type="button" disabled={disabled || picker.loading || !picker.hasMore} onClick={() => picker.setPage(picker.page + 1)} className="rounded-lg border p-2 disabled:opacity-50">الاختبارات التالية</button>
      </div>
    </div>
  );
}
