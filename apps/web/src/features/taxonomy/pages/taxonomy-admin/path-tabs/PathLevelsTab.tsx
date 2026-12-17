import { Archive, Plus } from 'lucide-react';
import { getLevelIcon } from '../../../components/pathDisplayPresentation';
import { StatusSelect } from '../taxonomyAdminShared';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function PathLevelsTab() {
  const {
    pending,
    setDeleteConfirm,
    selectedPath,
    levels,
    subjects,
    openCreateLevel,
    openEditLevel,
    requestStatus,
    toggleVisibility,
  } = useTaxonomyAdmin();
  if (!selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="font-black text-slate-900 text-base">المراحل الدراسية في {selectedPath.name}</h3>
          <p className="text-xs text-slate-400 font-bold mt-0.5">
            تقسيم المسار إلى مراحل دراسية يسهل على الطالب اختيار صفه الدراسي.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateLevel}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-sky-800 transition"
        >
          <Plus size={15} />
          <span>إضافة مرحلة</span>
        </button>
      </div>
  
      {levels.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-white p-12 text-center text-slate-400 font-bold">
          لا توجد مراحل مسجلة (هذا المسار يعتبر مساراً مباشراً بدون مراحل مثل مسار القدرات).
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {levels.map((lvl) => {
            const levelSubjects = subjects.filter((s) => s.levelId === lvl.id);
            return (
              <div
                key={lvl.id}
                className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-800 text-xl border border-sky-100">
                      {getLevelIcon(lvl, 'w-6 h-6 object-contain')}
                    </div>
                    <StatusSelect
                      label={`حالة ${lvl.name}`}
                      value={lvl.status}
                      onChange={(v) => requestStatus('level', lvl.id, lvl.name, v)}
                    />
                  </div>
                  <h4 className="text-base font-black text-slate-900">{lvl.name}</h4>
                  <p className="text-xs text-slate-400 font-mono mt-0.5">{lvl.code}</p>
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                    <span>{levelSubjects.length} مواد مرتبطة</span>
                  </div>
                </div>
                <div className="mt-5 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => openEditLevel(lvl)}
                    className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-50 transition"
                  >
                    تعديل المرحلة
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ open: true, type: 'level', id: lvl.id, name: lvl.name })}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 transition"
                    title="أرشفة المرحلة"
                  >
                    <Archive size={13} />
                  </button>
                  <button type="button" onClick={() => setDeleteConfirm({ open: true, type: 'level', id: lvl.id, name: lvl.name, action: 'delete' })} className="rounded-xl border border-rose-300 px-2 py-1.5 text-xs font-black text-rose-700">حذف</button>
                  <button type="button" disabled={!!pending} onClick={() => void toggleVisibility('level', lvl.id, lvl.isVisible)} className="rounded-xl border px-2 py-1.5 text-xs font-black text-indigo-700 disabled:opacity-50">{lvl.isVisible === false ? 'إظهار المرحلة' : 'إخفاء المرحلة'}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
