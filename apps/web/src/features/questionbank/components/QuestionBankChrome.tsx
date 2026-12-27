import { type ReactNode } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  HelpCircle,
  Plus,
  RefreshCcw,
  Send,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function QuestionBankAuthGuard({
  variant,
  email,
}: {
  variant: 'unauthenticated' | 'forbidden';
  email?: string;
}) {
  if (variant === 'unauthenticated') {
    return (
      <main
        dir="rtl"
        className="min-h-[50vh] flex flex-col items-center justify-center p-10 text-center space-y-4"
      >
        <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-2 border border-amber-200">
          <ShieldCheck size={32} />
        </div>
        <h2 className="text-xl font-black text-gray-800">
          يرجى تسجيل الدخول للوصول إلى مركز بنك الأسئلة
        </h2>
        <p className="text-sm font-bold text-gray-500 max-w-md">
          يتطلب بنك الأسئلة صلاحيات مدير المنصة أو مشرف التأليف.
        </p>
        <Link
          to="/login"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-black hover:bg-indigo-700 transition-colors shadow-sm"
        >
          تسجيل الدخول الآن
        </Link>
      </main>
    );
  }
  return (
    <main
      dir="rtl"
      className="min-h-[50vh] flex flex-col items-center justify-center p-10 text-center space-y-4"
    >
      <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-2 border border-rose-200">
        <AlertCircle size={32} />
      </div>
      <h2 className="text-xl font-black text-rose-800">
        مركز بنك الأسئلة متاح للمشرفين على التأليف فقط
      </h2>
      <p className="text-sm font-bold text-gray-500 max-w-md">
        حسابك الحالي ({email}) لا يمتلك صلاحيات إدارة المحتوى. يرجى الدخول بحساب المشرف/المدير.
      </p>
      <Link
        to="/login"
        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-slate-800 text-white font-black hover:bg-slate-900 transition-colors"
      >
        التبديل إلى حساب المدير
      </Link>
    </main>
  );
}

export function QuestionBankHeader({
  authoringBusy = false,
  isAdmin,
  showCollectionManager,
  onRefresh,
  onToggleCreate,
  onToggleCollections,
}: {
  isAdmin: boolean;
  showCollectionManager: boolean;
  authoringBusy?: boolean;
  onRefresh: () => void;
  onToggleCreate: () => void;
  onToggleCollections: () => void;
}) {
  return (
    <header className="rounded-3xl bg-gradient-to-l from-violet-800 via-slate-900 to-slate-950 p-5 text-white shadow-xl sm:p-7">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="flex items-center gap-2 text-xs font-black text-violet-200">
            <HelpCircle size={17} /> QUESTION BANK
          </p>
          <h1 className="mt-2 text-2xl font-black sm:text-3xl">مركز بنك الأسئلة</h1>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-slate-300">
            التأليف بإصدارات ثابتة، التصنيف المهاري، المراجعة والاعتماد، وعرض مصور فوري للسؤال
            مطابق لنظام قياس 1:1.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-black cursor-pointer"
          >
            <RefreshCcw size={17} /> تحديث
          </button>
          <button
            type="button"
            disabled={authoringBusy}
            onClick={onToggleCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-black text-slate-950 cursor-pointer"
          >
            <Plus size={17} /> سؤال جديد
          </button>
          {isAdmin && (
            <button
              type="button"
              className="rounded-xl border border-white/30 px-4 py-2 text-sm font-bold"
              aria-expanded={showCollectionManager}
              disabled={authoringBusy}
              onClick={onToggleCollections}
            >
              إدارة البنوك
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export function QuestionBankMetricsGrid({
  hasCurrentResults,
  coverage,
  pendingReviewInScope,
}: {
  hasCurrentResults: boolean;
  pendingReviewInScope: number | null;
  coverage: {
    questionsTotal: number;
    approved: number;
    pendingReview: number;
    unlinked: number;
    mainSkillCoverage: number;
    subSkillCoverage: number;
  };
}) {
  return (
    <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Stat icon={<BarChart3 size={18} />} label="إجمالي مطابق" value={hasCurrentResults ? coverage.questionsTotal : null} />
      <Stat icon={<CheckCircle2 size={18} />} label="معتمد" value={hasCurrentResults ? coverage.approved : null} />
      <Stat icon={<Send size={18} />} label="بانتظار المراجعة (قبل فلتر الحالة)" value={hasCurrentResults ? pendingReviewInScope : null} />
      <Stat icon={<Target size={18} />} label="غير مرتبط مهارياً" value={hasCurrentResults ? coverage.unlinked : null} />
      <Stat icon={<Target size={18} />} label="تغطية رئيسية" value={hasCurrentResults ? coverage.mainSkillCoverage : null} />
      <Stat icon={<Target size={18} />} label="تغطية فرعية" value={hasCurrentResults ? coverage.subSkillCoverage : null} />
    </section>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number | null }) {
  return (
    <article className="rounded-2xl border bg-white p-4 shadow-sm">
      <div className="text-violet-700">{icon}</div>
      <p className="mt-2 text-xs font-bold text-gray-500">{label}</p>
      <p className="text-2xl font-black">{value ?? '—'}</p>
    </article>
  );
}
