import { Archive, ChevronLeft, Plus, Search } from 'lucide-react';
import { getSubjectIcon, resolveColor } from '../../../components/pathDisplayPresentation';
import { StatusSelect } from '../taxonomyAdminShared';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function PathSubjectsTab() {
  const {
    pending,
    setSelectedSubjectId,
    setSubjectTab,
    setDeleteConfirm,
    subjectSearch,
    setSubjectSearch,
    levelFilter,
    setLevelFilter,
    selectedPath,
    levels,
    subjects,
    filteredSubjects,
    openCreateSubject,
    openEditSubject,
    requestStatus,
    toggleVisibility,
  } = useTaxonomyAdmin();
  if (!selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="font-black text-slate-900 text-base">المواد المندرجة تحت {selectedPath.name}</h3>
          <p className="text-xs text-slate-400 font-bold mt-0.5">
            انقر على أي مادة لفتح مساحة عمل وإدارة محتواها الكامل.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateSubject}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-indigo-700 transition"
        >
          <Plus size={15} />
          <span>إضافة مادة</span>
        </button>
      </div>
  
      {/* Search & Level Filters for Subjects */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div className="relative flex-1">
          <Search size={15} className="absolute right-3 top-3 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={subjectSearch}
            onChange={(e) => setSubjectSearch(e.target.value)}
            placeholder="البحث في مواد المسار بالاسم أو الكود..."
            className="w-full rounded-xl border border-gray-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold outline-none focus:border-indigo-400 focus:bg-white transition"
          />
        </div>
        {levels.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <label className="text-xs font-black text-slate-500 whitespace-nowrap">المرحلة الدراسية:</label>
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold shadow-xs focus:border-indigo-400 outline-none"
            >
              <option value="all">كافة المراحل ({subjects.length})</option>
              {levels.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  {lvl.name} ({subjects.filter((s) => s.levelId === lvl.id).length})
                </option>
              ))}
              <option value="none">مواد عامة بدون مرحلة</option>
            </select>
          </div>
        )}
        <span className="text-xs font-bold text-slate-400 mr-2 shrink-0 self-center">
          ({filteredSubjects.length} من {subjects.length})
        </span>
      </div>
  
      {filteredSubjects.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-white p-12 text-center text-slate-400 font-bold">
          {subjects.length === 0
            ? 'لا توجد مواد مسجلة لهذا المسار بعد. اضغط «إضافة مادة» لإنشاء أول مادة.'
            : 'لا توجد مواد مطابقة لمعايير البحث الحالية.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {filteredSubjects.map((sub) => {
            const subTone = resolveColor(sub.color || selectedPath.color);
            const lvl = levels.find((l) => l.id === sub.levelId);
            return (
              <div
                key={sub.id}
                className="group relative flex flex-col justify-between rounded-3xl border border-gray-100 bg-white p-5 shadow-xs hover:shadow-md transition-all overflow-hidden"
                style={{ borderTop: `4px solid ${subTone.text}` }}
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-2xl text-xl shadow-2xs border"
                      style={{
                        backgroundColor: subTone.soft,
                        borderColor: subTone.border,
                        color: subTone.text,
                      }}
                    >
                      {getSubjectIcon(sub, 'w-6 h-6 object-contain')}
                    </div>
                    <StatusSelect
                      label={`حالة ${sub.name}`}
                      value={sub.status}
                      onChange={(v) => requestStatus('subject', sub.id, sub.name, v)}
                    />
                  </div>
  
                  <h4 className="text-base font-black text-slate-900">{sub.name}</h4>
                  <div className="flex items-center gap-2 text-xs text-slate-400 font-mono mt-1">
                    <span>{sub.code}</span>
                    {lvl && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                        {lvl.name}
                      </span>
                    )}
                  </div>
                </div>
  
                <div className="mt-5 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex max-w-full min-w-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditSubject(sub)}
                      className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-50 transition"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ open: true, type: 'subject', id: sub.id, name: sub.name })}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 transition"
                      title="أرشفة المادة"
                    >
                      <Archive size={13} />
                    </button>
                    <button type="button" onClick={() => setDeleteConfirm({ open: true, type: 'subject', id: sub.id, name: sub.name, action: 'delete' })} className="rounded-xl border border-rose-300 px-2 py-1.5 text-xs font-black text-rose-700">حذف</button>
                    <button type="button" disabled={!!pending} onClick={() => void toggleVisibility('subject', sub.id, sub.isVisible)} className="rounded-xl border px-2 py-1.5 text-xs font-black text-indigo-700 disabled:opacity-50">{sub.isVisible === false ? 'إظهار المادة' : 'إخفاء المادة'}</button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSubjectId(sub.id);
                      setSubjectTab('courses');
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
                  >
                    <span>مساحة العمل</span>
                    <ChevronLeft size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
