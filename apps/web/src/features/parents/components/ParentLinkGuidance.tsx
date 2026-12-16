import { Link2 } from 'lucide-react';

export function ParentLinkGuidance() {
  return (
    <section className="flex items-start gap-3 rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs dark:border-indigo-900/60 dark:bg-slate-900">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300" aria-hidden="true">
        <Link2 size={20} />
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-black text-slate-900 dark:text-slate-50">ربط حساب ولي الأمر</h3>
        <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
          تواصل مع إدارة المدرسة أو المشرف الأكاديمي التابع لها بخصوص ربط حساب ولي الأمر. لا يتوفر الربط باستخدام رمز.
        </p>
      </div>
    </section>
  );
}
