import { Link } from 'react-router-dom';
import { Boxes, ChevronLeft, Eye, EyeOff, Pencil, Search, Trash2 } from 'lucide-react';
import { getPathIcon, resolveColor } from '../../components/pathDisplayPresentation';
import { statusLabels } from './taxonomyAdminLabels';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function PathSidebar() {
  const {
    data,
    busy,
    pending,
    error,
    selectedPathId,
    setSelectedPathId,
    setSelectedSubjectId,
    setDeleteConfirm,
    pathSearch,
    setPathSearch,
    pathStatusFilter,
    setPathStatusFilter,
    filteredPaths,
    openEditPath,
    toggleVisibility,
  } = useTaxonomyAdmin();

  return (
    <aside className="space-y-4">
      <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Boxes size={18} className="text-indigo-600" />
            <h2 className="text-base font-black text-slate-900">شجرة المسارات</h2>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-black text-indigo-700">
            {busy && data.paths.length === 0 ? '...' : `${filteredPaths.length} من ${data.paths.length}`}
          </span>
        </div>
    
        {/* Path Search & Status Filters */}
        <div className="space-y-2 mb-3">
          <div className="relative">
            <Search size={14} className="absolute right-3 top-2.5 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={pathSearch}
              onChange={(e) => setPathSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الرمز..."
              className="w-full rounded-xl border border-gray-200 bg-slate-50 py-1.5 pr-8 pl-3 text-xs font-bold outline-none focus:border-indigo-400 focus:bg-white transition"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[11px] font-black">
            {(['all', 'active', 'inactive', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPathStatusFilter(st)}
                className={`rounded-lg px-2 py-1 transition ${
                  pathStatusFilter === st
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st === 'all' ? 'الكل' : statusLabels[st]}
              </button>
            ))}
          </div>
        </div>
    
        <div className="space-y-2 max-h-[550px] overflow-y-auto pl-1">
          {filteredPaths.length === 0 ? (!busy && !error ? (
            <div className="text-center py-8 text-xs text-slate-400 font-bold border border-dashed rounded-2xl p-4">
              لا توجد مسارات مطابقة لمعايير البحث الحالية.
            </div>
          ) : null) : (
            filteredPaths.map((path) => {
              const isSelected = selectedPathId === path.id;
              const pathTone = resolveColor(path.color);
              return (
                <div
                  key={path.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${path.name} ${path.code} ${statusLabels[path.status]}`}
                  onClick={() => {
                    setSelectedPathId(path.id);
                    setSelectedSubjectId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedPathId(path.id);
                      setSelectedSubjectId(null);
                    }
                  }}
                  className={`group relative flex flex-col gap-2 rounded-2xl border p-3 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-indigo-400 bg-indigo-50/70 shadow-xs ring-2 ring-indigo-500/20'
                      : 'border-gray-100 bg-white hover:border-gray-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg shadow-2xs border"
                      style={{
                        backgroundColor: pathTone.soft,
                        borderColor: pathTone.border,
                        color: pathTone.text,
                      }}
                    >
                      {getPathIcon(path, 'w-6 h-6 object-contain')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <strong className="block break-words text-sm font-black text-slate-900">{path.name}</strong>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 font-mono mt-0.5">
                        <span className="break-all">{path.code}</span>
                        <span className={`text-[10px] font-black ${path.status === 'active' ? 'text-emerald-600' : 'text-slate-400'}`}>
                          • {statusLabels[path.status]}
                        </span>
                      </div>
                    </div>
                  </div>
    
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <button type="button" disabled={!!pending} onClick={(e) => { e.stopPropagation(); void toggleVisibility('path', path.id, path.isVisible); }} aria-label={`${path.isVisible === false ? 'إظهار' : 'إخفاء'} المسار ${path.name}`} title={path.isVisible === false ? 'إظهار المسار على الموقع' : 'إخفاء المسار من الموقع'} className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-100 disabled:opacity-50">
                      {path.isVisible === false ? <EyeOff size={15}/> : <Eye size={15}/>}
                    </button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); openEditPath(path); }} aria-label={`تعديل بيانات ${path.name}`} className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-100"><Pencil size={15}/></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setDeleteConfirm({open:true,type:'path',id:path.id,name:path.name,action:'delete'}); }} aria-label={`حذف المسار ${path.name}`} title="حذف المسار" className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 size={15}/></button>
                    <Link
                      to={`/category/${path.id}`}
                      target="_blank"
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-100 hover:text-indigo-700 transition"
                      title="معاينة المسار في نافذة جديدة"
                    >
                      <Eye size={15} />
                    </Link>
                    <ChevronLeft size={16} className={`transition-transform ${isSelected ? '-translate-x-1 text-indigo-600' : 'text-slate-300'}`} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
