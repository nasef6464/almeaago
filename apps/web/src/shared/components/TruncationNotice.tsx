/** Explicit banner shown whenever a list could not be loaded completely. */
export function TruncationNotice({ shown, total, label }: { shown: number; total?: number | null; label: string }) {
  return (
    <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold leading-6 text-amber-900">
      القائمة غير كاملة: يُعرض {shown} من {label}
      {typeof total === 'number' && total > shown ? ` من أصل ${total}` : '، وتوجد عناصر أقدم غير معروضة'}.
      ضيّق البحث أو الفلاتر للوصول إلى الباقي.
    </p>
  );
}
