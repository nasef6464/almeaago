// During rolling deployment, the old API rejects unknown JSON fields.
// A new bank defaults to showLibrary=false on both schemas. Omit that
// redundant field on create; never silently downgrade an explicit enable.
export function collectionSavePayload<T extends { id: string; showLibrary?: boolean }>(form: T, existing?: { showLibrary?: boolean }): Omit<T, 'showLibrary'> & { showLibrary?: boolean } {
  const payload = { ...form };
  if (payload.showLibrary === false && (!payload.id || (existing !== undefined && existing.showLibrary === undefined))) {
    delete payload.showLibrary;
  }
  return payload;
}

export function collectionSaveFailure(error: unknown, requestedLibrary: boolean): string {
  const status = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
  if (status === 400) return requestedLibrary
    ? 'تعذر حفظ البنك: الطلب غير مقبول. تحقق من اكتمال تحديث خدمة المكتبة وصحة البيانات.'
    : 'تعذر حفظ البنك: الخادم رفض بيانات الطلب. تحقق من البيانات وتوافق إصدار الخدمة.';
  if (status === 401) return 'انتهت الجلسة. سجل الدخول ثم أعد المحاولة.';
  if (status === 403) return 'تعذر حفظ البنك: لا توجد صلاحية كافية أو انتهت جلسة التحقق.';
  if (status === 409) return 'تعذر حفظ البنك: يوجد تعارض في البيانات. حدّث القائمة وتحقق من الاسم ثم أعد المحاولة.';
  if (typeof status === 'number' && status >= 500) return 'تعذر حفظ البنك: حدث خطأ في الخادم. حدّث القائمة قبل إعادة المحاولة.';
  return 'تعذر تأكيد حفظ البنك. تحقق من الاتصال وحدّث القائمة قبل إعادة المحاولة.';
}
