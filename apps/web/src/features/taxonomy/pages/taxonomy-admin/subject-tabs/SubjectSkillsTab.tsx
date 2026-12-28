import { Link } from 'react-router-dom';
import { Archive, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { StatusSelect } from '../taxonomyAdminShared';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectSkillsTab() {
  const {
    setDeleteConfirm,
    skillSearch,
    setSkillSearch,
    skillKindFilter,
    setSkillKindFilter,
    selectedSubject,
    subjectSkills,
    filteredSkills,
    openCreateSkill,
    openEditSkill,
    requestStatus,
    selectedPath,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-5 border shadow-xs">
        <div>
          <h3 className="text-lg font-black text-slate-900">شجرة مهارات {selectedSubject.name}</h3>
          <p className="text-xs text-slate-500 font-bold mt-1">
            المهارات الأساسية والفرعية المربوطة بأسئلة ومسائل هذه المادة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateSkill}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white shadow-xs hover:bg-indigo-700 transition"
          >
            <Plus size={15} />
            <span>إضافة مهارة</span>
          </button>
          <Link
            to="/admin-dashboard?tab=skills"
            className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 transition"
          >
            <span>مركز المهارات الكامل</span>
            <ExternalLink size={14} />
          </Link>
        </div>
      </div>

      {/* Search & Kind Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div className="relative flex-1">
          <Search size={15} className="absolute right-3 top-3 text-slate-400 pointer-events-none" />
          <input
            type="text"
            value={skillSearch}
            onChange={(e) => setSkillSearch(e.target.value)}
            placeholder="البحث في المهارات بالاسم أو الكود..."
            className="w-full rounded-xl border border-gray-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold outline-none focus:border-indigo-400 focus:bg-white transition"
          />
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(['all', 'main', 'sub'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => setSkillKindFilter(kind)}
              className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
                skillKindFilter === kind
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'border border-gray-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {kind === 'all' ? 'كافة المهارات' : kind === 'main' ? 'رئيسية فقط' : 'فرعية فقط'}
            </button>
          ))}
          <span className="text-xs font-bold text-slate-400 mr-2">
            ({filteredSkills.length} من {subjectSkills.length})
          </span>
        </div>
      </div>

      <div className="rounded-3xl border bg-white p-5 shadow-xs">
        {filteredSkills.length === 0 ? (
          <div className="text-center py-12 text-slate-400 font-bold">
            {subjectSkills.length === 0
              ? 'لا توجد مهارات مسجلة لهذه المادة بعد. اضغط «إضافة مهارة» لإنشاء أول مهارة.'
              : 'لا توجد مهارات مطابقة لمعايير البحث الحالية.'}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredSkills.map((sk) => {
              const parentSkill = sk.parentSkillId ? subjectSkills.find((p) => p.id === sk.parentSkillId) : null;
              return (
                <div
                  key={sk.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-gray-100 p-3.5 hover:bg-slate-50 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-black shrink-0 ${
                        sk.kind === 'main' ? 'bg-indigo-100 text-indigo-800' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {sk.kind === 'main' ? 'رئيسية' : 'فرعية'}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm font-black text-slate-900 truncate">{sk.name}</strong>
                        <span className="text-xs text-slate-400 font-mono shrink-0">{sk.code}</span>
                      </div>
                      {parentSkill && (
                        <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                          تابعة للمهارة الرئيسية: <span className="font-bold text-indigo-600">{parentSkill.name}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => openEditSkill(sk)}
                      className="rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-100 transition"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ open: true, type: 'skill', id: sk.id, name: sk.name })}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 transition"
                      title="أرشفة المهارة"
                      aria-label={`أرشفة المهارة ${sk.name}`}
                    >
                      <Archive size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ open: true, type: 'skill', id: sk.id, name: sk.name, action: 'delete' })}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 transition"
                      title="حذف المهارة"
                      aria-label={`حذف المهارة ${sk.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                    <StatusSelect
                      label={`حالة مهارة ${sk.name}`}
                      value={sk.status}
                      onChange={(v) => requestStatus('skill', sk.id, sk.name, v)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
