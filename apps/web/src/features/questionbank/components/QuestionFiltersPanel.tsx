import { AlertCircle, FileImage, Filter, RotateCcw, Search, Video } from 'lucide-react';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { TaxonomyFull } from '../../content/api/content-types';
import type { QuestionCollection, QuestionFilters, QuestionType, QuestionWorkflowStatus } from '../api/questionbank-client';
import { questionStatusLabel as statusLabel, questionTypeLabel as typeLabel } from '../questionLabels';
import { defaultQuestionFilters } from '../questionFilters';

type FilterCollectionsState = { loading: boolean; error: string; items: QuestionCollection[] };

type QuestionFiltersPanelProps = {
  resultCount: { rowsCount: number; filteredTotal: number; hasMore: boolean } | null;
  filters: QuestionFilters;
  workflowLocked?: boolean;
  setFilters: Dispatch<SetStateAction<QuestionFilters>>;
  clearLinkedSkill: () => void;
  taxonomy: TaxonomyFull;
  subjects: TaxonomyFull['subjects'];
  skills: TaxonomyFull['skills'];
  isAdmin: boolean;
  filterCollections: FilterCollectionsState;
  tahsiliPath: TaxonomyFull['paths'][number] | undefined;
};

export function QuestionFiltersPanel({
  resultCount,
  filters,
  workflowLocked = false,
  setFilters,
  clearLinkedSkill,
  taxonomy,
  subjects,
  skills,
  isAdmin,
  filterCollections,
  tahsiliPath,
}: QuestionFiltersPanelProps) {
  const { rowsCount, filteredTotal, hasMore } = resultCount ?? { rowsCount: 0, filteredTotal: null, hasMore: false };
  const [searchDraft, setSearchDraft] = useState(filters.search || '');
  useEffect(() => {
    setSearchDraft(filters.search || '');
  }, [filters.search]);
  useEffect(() => {
    if (searchDraft === (filters.search || '')) return;
    const timer = window.setTimeout(() => {
      setFilters((x) => ((x.search || '') === searchDraft ? x : { ...x, search: searchDraft, page: 1 }));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchDraft, filters.search, setFilters]);
  const totalMatchesPage = filteredTotal !== null && Number.isSafeInteger(filteredTotal) &&
    filteredTotal >= rowsCount && (!hasMore || filteredTotal > rowsCount);
  return (
    <section className="rounded-3xl border bg-white p-4 shadow-sm sm:p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter size={18} className="text-violet-700" />
          <h2 className="font-black text-gray-900">البحث وفلاتر التصفية المتقدمة</h2>
        </div>
        <span data-testid="question-filter-result-count" className="text-xs font-bold text-gray-600">
          {filteredTotal === null ? 'عدد النتائج غير متاح' : totalMatchesPage
            ? `${rowsCount} سؤال معروض من ${filteredTotal} نتيجة`
            : `${rowsCount}${hasMore ? ' +' : ''} سؤال معروض`}
        </span>
      </div>

      {/* Level 1: Scope Selectors & Search */}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <label className="relative md:col-span-2">
          <Search className="absolute right-3 top-3 text-gray-600" size={16} />
          <input
            aria-label="بحث بنك الأسئلة"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="ابحث بالكود أو نص السؤال..."
            className="w-full rounded-xl border py-2.5 pr-9 pl-3 text-sm font-medium"
          />
        </label>
        <select
          aria-label="مسار فلتر الأسئلة"
          value={filters.pathId || ''}
          onChange={(e) => {
            clearLinkedSkill();
            setFilters((x) => ({ ...x, pathId: e.target.value, subjectId: '', collectionId: '', mainSkillId: '', page: 1 }));
          }}
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">كل المسارات</option>
          {taxonomy.paths.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          aria-label="مادة فلتر الأسئلة"
          value={filters.subjectId || ''}
          onChange={(e) => {
            const subjectId = e.target.value;
            const subject = taxonomy.subjects.find((item) => item.id === subjectId);
            clearLinkedSkill();
            setFilters((x) => ({ ...x, pathId: subject?.pathId ?? x.pathId, subjectId, collectionId: '', mainSkillId: '', page: 1 }));
          }}
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">كل المواد</option>
          {subjects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        {isAdmin && <select aria-label="بنك فلتر الأسئلة" className="rounded-xl border p-2.5 text-sm"
          value={filters.collectionId || ''} disabled={!filters.subjectId || filterCollections.loading || Boolean(filterCollections.error)}
          onChange={e => setFilters(x => ({ ...x, collectionId: e.target.value, page: 1 }))}>
          <option value="">{filterCollections.error || (filterCollections.loading ? 'جارٍ تحميل البنوك…' : 'كل البنوك')}</option>
          {filterCollections.items.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>}
        <select
          aria-label="حالة فلتر الأسئلة"
          disabled={workflowLocked}
          value={filters.workflowStatus || ''}
          onChange={(e) =>
            setFilters((x) => ({ ...x, workflowStatus: e.target.value as QuestionWorkflowStatus | '', page: 1 }))
          }
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">كل الحالات</option>
          {Object.entries(statusLabel).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="نوع فلتر الأسئلة"
          value={filters.type || ''}
          onChange={(e) => setFilters((x) => ({ ...x, type: e.target.value as QuestionType | '', page: 1 }))}
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">كل الأنواع</option>
          {Object.entries(typeLabel).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="مهارة رئيسية فلتر الأسئلة"
          value={filters.mainSkillId || ''}
          onChange={(e) => setFilters((x) => ({ ...x, mainSkillId: e.target.value, page: 1 }))}
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">كل المهارات الرئيسية</option>
          {skills
            .filter((x) => x.kind === 'main' || !x.parentSkillId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
        <select
          aria-label="ارتباط مهاري فلتر الأسئلة"
          value={filters.linked === undefined || filters.linked === '' ? '' : String(filters.linked)}
          onChange={(e) =>
            setFilters((x) => ({ ...x, linked: e.target.value === '' ? '' : e.target.value === 'true', page: 1 }))
          }
          className="rounded-xl border p-2.5 text-sm font-medium bg-slate-50"
        >
          <option value="">الارتباط المهاري: الكل</option>
          <option value="true">مرتبط بمهارة</option>
          <option value="false">غير مرتبط بمهارة</option>
        </select>
      </div>

      {/* Level 2: Quick Interactive Filter Pills (فلاتر التصفية السريعة كما في القديم) */}
      <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* فلتر فيديو الشرح */}
          <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-gray-200">
            <span className="text-xs font-bold text-gray-500 px-2 flex items-center gap-1">
              <Video size={14} className="text-indigo-600" />
              فيديو الشرح:
            </span>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withVideo: '', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withVideo === '' || filters.withVideo === undefined
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withVideo: true, page: 1 }))}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withVideo === true
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100'
              }`}
            >
              <Video size={12} />
              يحتوي فيديو شرح
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withVideo: false, page: 1 }))}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withVideo === false
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-700 bg-amber-50/70 hover:bg-amber-100'
              }`}
            >
              <AlertCircle size={12} />
              لا يحتوي فيديو
            </button>
          </div>

          {/* فلتر الشرح النصي */}
          <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-gray-200">
            <span className="text-xs font-bold text-gray-500 px-2">الشرح النصي:</span>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withExplanation: '', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withExplanation === '' || filters.withExplanation === undefined
                  ? 'bg-slate-700 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withExplanation: true, page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withExplanation === true
                  ? 'bg-emerald-600 text-white'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              موجود
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withExplanation: false, page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withExplanation === false
                  ? 'bg-rose-600 text-white'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              بدون شرح
            </button>
          </div>

          {/* فلتر مستوى الصعوبة */}
          <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-gray-200">
            <span className="text-xs font-bold text-gray-500 px-2 flex items-center gap-1">
              <Filter size={13} className="text-purple-600" />
              الصعوبة:
            </span>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, difficulty: '', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                !filters.difficulty
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, difficulty: 'Easy', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.difficulty === 'Easy'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              سهل
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, difficulty: 'Medium', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.difficulty === 'Medium'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              متوسط
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, difficulty: 'Hard', page: 1 }))}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.difficulty === 'Hard'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              صعب
            </button>
          </div>

          {/* فلتر الصور */}
          <div className="flex items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-gray-200">
            <span className="text-xs font-bold text-gray-500 px-2 flex items-center gap-1">
              <FileImage size={13} className="text-sky-600" />
              الصور:
            </span>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withImage: '', page: 1 }))}
              aria-pressed={filters.withImage === undefined || filters.withImage === ''}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withImage === undefined || filters.withImage === ''
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withImage: true, page: 1 }))}
              aria-pressed={filters.withImage === true}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withImage === true
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <FileImage size={12} />
              مصور فقط
            </button>
            <button
              type="button"
              onClick={() => setFilters((x) => ({ ...x, withImage: false, page: 1 }))}
              aria-pressed={filters.withImage === false}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                filters.withImage === false
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-amber-700 hover:bg-amber-50'
              }`}
            >
              نصي فقط
            </button>
          </div>

          <button
            type="button"
            disabled={!tahsiliPath}
            onClick={() => {
              if (!tahsiliPath) return;
              clearLinkedSkill();
              setFilters(prev => ({ ...defaultQuestionFilters, pathId: tahsiliPath.id, withImage: true, workflowStatus: workflowLocked ? prev.workflowStatus : defaultQuestionFilters.workflowStatus }));
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl bg-violet-100 text-violet-800 border border-violet-200 hover:bg-violet-200 disabled:opacity-50"
          >
            <FileImage size={13} />
            أسئلة التحصيلي المصورة
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            clearLinkedSkill();
            setFilters(prev => ({ ...defaultQuestionFilters, workflowStatus: workflowLocked ? prev.workflowStatus : defaultQuestionFilters.workflowStatus }));
          }}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-red-600 px-3 py-1.5 rounded-lg"
        >
          <RotateCcw size={13} />
          إعادة ضبط الفلاتر
        </button>
      </div>
    </section>
  );
}
