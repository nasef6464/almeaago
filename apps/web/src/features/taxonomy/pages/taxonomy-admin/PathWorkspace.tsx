import { Boxes, Loader2, Plus, RefreshCcw } from 'lucide-react';
import { TaxonomyFeedbackBanners } from './taxonomyAdminShared';
import { PathSidebar } from './PathSidebar';
import { PathDetailWorkspace } from './PathDetailWorkspace';
import { PathWorkspaceModals } from './TaxonomyModals';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function PathWorkspace() {
  const {
    busy,
    pending,
    setReload,
    openCreatePath,
  } = useTaxonomyAdmin();

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16 font-sans" data-testid="taxonomy-admin-page">
      {/* ── Top Header Banner ── */}
      <header className="rounded-3xl bg-gradient-to-l from-indigo-900 via-slate-900 to-slate-950 p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-black text-indigo-300 mb-2">
              <Boxes size={18} />
              <span>PATHS & CURRICULUM COMMAND CENTER</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black">إدارة المسارات والمناهج</h1>
            <p className="mt-2 max-w-3xl text-xs sm:text-sm leading-6 text-slate-300 font-medium">
              مركز القيادة المتكامل للتحكم بالمسارات التعليمية، المراحل الدراسية، المواد، الاختبارات المحاكية، والباقات.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCreatePath}
              disabled={busy || Boolean(pending)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-black text-white shadow-lg hover:bg-indigo-500 transition cursor-pointer"
            >
              <Plus size={16} />
              <span>إضافة مسار جديد</span>
            </button>
            <button
              type="button"
              onClick={() => setReload((x) => x + 1)}
              disabled={busy || Boolean(pending)}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-black text-white hover:bg-white/20 transition cursor-pointer"
            >
              <RefreshCcw size={16} />
              <span>تحديث</span>
            </button>
          </div>
        </div>
      </header>

      {/* ── Feedback Banners ── */}
      <TaxonomyFeedbackBanners />
      {busy ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border bg-white p-8 font-black text-gray-500">
          <Loader2 className="animate-spin" size={20} /> جاري تحميل شجرة المسارات...
        </div>
      ) : null}

      {/* ── Main Two-Column Layout (Sidebar + Path Workspace) ── */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* ── Right Column: Paths List Sidebar ── */}
        <PathSidebar />

        {/* ── Left Column: Active Path Workspace ── */}
        <PathDetailWorkspace />
      </section>

      {/* ── Modals ── */}
      <PathWorkspaceModals />
    </main>
  );
}
