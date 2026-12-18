import { Award, ChevronRight, Search, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TaxonomyCore } from '../../content/api/content-types';

const subjectHeaderColors: Record<string, string> = {
  purple: '#7c3aed',
  violet: '#7c3aed',
  blue: '#2563eb',
  sky: '#0284c7',
  cyan: '#0891b2',
  teal: '#0d9488',
  emerald: '#10b981',
  green: '#16a34a',
  lime: '#65a30d',
  yellow: '#ca8a04',
  amber: '#f59e0b',
  orange: '#ea580c',
  red: '#dc2626',
  rose: '#f43f5e',
  pink: '#db2777',
  fuchsia: '#c026d3',
  indigo: '#4f46e5',
  slate: '#475569',
  gray: '#6b7280',
};

export function subjectHeaderColor(value?: string): string {
  if (value && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(value)) return value;
  return value ? subjectHeaderColors[value.toLowerCase()] || '#4f46e5' : '#4f46e5';
}

interface LearningSpaceHeaderProps {
  isLoggedIn: boolean;
  legacySubjectScreen: boolean;
  pathId: string;
  subjectId: string;
  effectivePathId: string;
  selectedLevelId?: string;
  currentPath?: TaxonomyCore['paths'][number];
  currentSubject?: TaxonomyCore['subjects'][number];
  currentLevel?: NonNullable<TaxonomyCore['levels']>[number];
  onNavigateBack: (url: string) => void;
}

export function LearningSpaceHeader({
  isLoggedIn,
  legacySubjectScreen,
  pathId,
  effectivePathId,
  selectedLevelId,
  currentPath,
  currentSubject,
  currentLevel,
  onNavigateBack,
}: LearningSpaceHeaderProps) {
  return (
    <>
      {!isLoggedIn && !legacySubjectScreen && (
        <div className="mx-auto max-w-7xl px-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/90 p-3 sm:px-5 shadow-xs">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-indigo-950">
              <Sparkles size={16} className="text-amber-500 shrink-0" />
              <span>مرحباً بك! تصفح دروس التأسيس والتدريبات، وسجّل الدخول لحفظ تقدّمك ونتائجك.</span>
            </div>
            <Link
              to={`/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}`}
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-black text-white hover:bg-indigo-700 transition shadow-xs"
            >
              تسجيل الدخول
            </Link>
          </div>
        </div>
      )}
      {legacySubjectScreen ? (
        <header
          className="relative overflow-hidden py-4 text-white shadow-xs sm:py-5"
          style={{ backgroundColor: subjectHeaderColor(currentSubject?.color || currentPath?.color) }}
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.18),transparent_55%)]" />
          <div className="relative z-10 mx-auto flex max-w-7xl flex-col justify-between gap-3 px-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-1 flex items-center gap-2">
                <span className="inline-flex rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-white/95">
                  {currentLevel ? `${currentLevel.name} • ` : ''}مسار {currentPath?.name}
                </span>
              </div>
              <h1 className="break-words text-xl font-black leading-tight sm:text-2xl lg:text-3xl">
                {currentPath && currentSubject
                  ? `${currentPath.name} (${currentSubject.name})`
                  : currentSubject?.name}
              </h1>
              {currentSubject && <h2 className="text-sm font-bold text-white/90">{currentSubject.name}</h2>}
              <p className="mt-0.5 text-xs text-white/80 sm:text-sm">مساحة التعلم الذكية: تأسيس، تدريب، واختبارات</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const query = new URLSearchParams();
                if (selectedLevelId) query.set('level', selectedLevelId);
                onNavigateBack(`/category/${encodeURIComponent(effectivePathId)}${query.size ? `?${query}` : ''}`);
              }}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white/95 hover:bg-white/20 sm:self-center"
            >
              <ChevronRight size={16} /> عودة لصفحة المسار
            </button>
          </div>
        </header>
      ) : (
        <section className="relative overflow-hidden bg-[#2e2b70] py-7 sm:py-9">
          <div className="relative z-10 mx-auto max-w-7xl px-4 text-center">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-black text-indigo-100 backdrop-blur-sm">
              <Award size={14} className="text-amber-300" />
              مساحة التعلم
            </div>
            <h1 className="text-2xl font-black leading-tight text-white sm:text-3xl">
              {currentPath && currentSubject
                ? `${currentPath.name} (${currentSubject.name})`
                : 'تعلّم حسب المسار والمادة'}
            </h1>
            <p className="mx-auto mt-2 max-w-2xl text-sm font-bold text-indigo-200 sm:text-base">
              تأسيس، تدريب، اختبارات ومحتوى داعم في مساحة واحدة.
            </p>
            {pathId ? (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => {
                    const q = new URLSearchParams();
                    if (selectedLevelId) q.set('level', selectedLevelId);
                    onNavigateBack(`/category/${encodeURIComponent(pathId)}${q.toString() ? `?${q.toString()}` : ''}`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/25 backdrop-blur-sm shadow-sm"
                >
                  <ChevronRight size={16} />
                  <span>عودة لصفحة المسار</span>
                </button>
              </div>
            ) : null}
          </div>
          <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-indigo-400/10" />
          <div className="pointer-events-none absolute -bottom-12 left-8 h-32 w-32 rounded-full bg-amber-400/10" />
        </section>
      )}
    </>
  );
}

export function LearningSpaceScopeFilters({
  pathId,
  subjectId,
  paths,
  subjects,
  onChangePath,
  onChangeSubject,
}: {
  pathId: string;
  subjectId: string;
  paths: TaxonomyCore['paths'];
  subjects: TaxonomyCore['subjects'];
  onChangePath: (pathId: string) => void;
  onChangeSubject: (subjectId: string) => void;
}) {
  return (
    <section className="grid gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:grid-cols-2">
      <label className="relative">
        <Search className="pointer-events-none absolute right-3 top-3 text-gray-400" size={17} />
        <select
          aria-label="المسار"
          value={pathId}
          onChange={(event) => onChangePath(event.target.value)}
          className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2.5 pl-3 pr-10 font-bold outline-none focus:border-amber-400"
        >
          <option value="">اختر المسار</option>
          {paths.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>

      <select
        aria-label="المادة"
        value={subjectId}
        disabled={!pathId}
        onChange={(event) => onChangeSubject(event.target.value)}
        className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 font-bold outline-none focus:border-amber-400 disabled:opacity-50"
      >
        <option value="">اختر المادة</option>
        {subjects.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </section>
  );
}
