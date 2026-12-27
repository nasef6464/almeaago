import { Link } from 'react-router-dom';
import { Archive, Award, BookOpen, CreditCard, ExternalLink, Eye, GraduationCap, Settings } from 'lucide-react';
import { getPathIcon, resolveColor } from '../../components/pathDisplayPresentation';
import { type PathsManagerPathTab } from '../../components/pathsManagerUrlState';
import { statusLabels } from './taxonomyAdminLabels';
import { StatusSelect } from './taxonomyAdminShared';
import { PathSubjectsTab } from './path-tabs/PathSubjectsTab';
import { PathLevelsTab } from './path-tabs/PathLevelsTab';
import { PathMockExamsTab } from './path-tabs/PathMockExamsTab';
import { PathPackagesTab } from './path-tabs/PathPackagesTab';
import { PathSettingsTab } from './path-tabs/PathSettingsTab';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function PathDetailWorkspace() {
  const {
    busy,
    pending,
    error,
    pathTab,
    setPathTab,
    setDeleteConfirm,
    selectedPath,
    levels,
    subjects,
    readinessSummary,
    resourcesLoading, resourceError, resourceErrors, setReload,
    openEditPath,
    requestStatus,
    toggleVisibility,
  } = useTaxonomyAdmin();
  const pathColor = resolveColor(selectedPath?.color);


  return (
    <section className="min-w-0 space-y-6">
      {!selectedPath ? (!busy && !error ? (
        <div className="rounded-3xl border border-dashed bg-white p-16 text-center font-bold text-gray-400">
          اختر مسارًا من القائمة الجانبية لإدارة محتواه ومواده وإعداداته.
        </div>
      ) : null) : (
        <>
          {/* Path Overview Card */}
          <article
            className="rounded-3xl border p-6 shadow-xs relative overflow-hidden"
            style={{
              backgroundColor: '#ffffff',
              borderTop: `4px solid ${pathColor.text}`,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-xs border"
                  style={{
                    backgroundColor: pathColor.soft,
                    borderColor: pathColor.border,
                    color: pathColor.text,
                  }}
                >
                  {getPathIcon(selectedPath, 'w-8 h-8 object-contain')}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-2xl font-black text-slate-900">{selectedPath.name}</h2>
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-mono font-bold text-slate-600">
                      {selectedPath.code}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                        selectedPath.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {statusLabels[selectedPath.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm text-slate-500 font-medium">
                    {selectedPath.description || 'لا يوجد وصف للمسار.'}
                  </p>
                </div>
              </div>

              <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
                <Link
                  to={`/category/${selectedPath.id}`}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
                >
                  <Eye size={14} />
                  <span>معاينة الطالب</span>
                  <ExternalLink size={12} />
                </Link>
                <button
                  type="button"
                  onClick={() => openEditPath(selectedPath)}
                  className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-black text-slate-700 shadow-xs hover:bg-gray-50 transition"
                >
                  تعديل المسار
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm({ open: true, type: 'path', id: selectedPath.id, name: selectedPath.name })}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                  title="أرشفة المسار"
                >
                  <Archive size={14} />
                </button>
                <StatusSelect
                  label={`حالة المسار حالة ${selectedPath.name}`}
                  value={selectedPath.status}
                  onChange={(v) => requestStatus('path', selectedPath.id, selectedPath.name, v)}
                />
                <button type="button" onClick={() => setDeleteConfirm({ open: true, type: 'path', id: selectedPath.id, name: selectedPath.name, action: 'delete' })} className="rounded-xl border border-rose-300 px-3 py-2 text-xs font-black text-rose-700">حذف المسار</button>
                <button type="button" disabled={!!pending} onClick={() => void toggleVisibility('path', selectedPath.id, selectedPath.isVisible)} className="rounded-xl border px-3 py-2 text-xs font-black text-indigo-700 disabled:opacity-50">{selectedPath.isVisible === false ? 'إظهار المسار على الموقع' : 'إخفاء المسار من الموقع'}</button>
              </div>
            </div>

            {/* Readiness & Summary Metrics */}
            {readinessSummary && (
              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-gray-100 pt-5">
                <div className="rounded-2xl bg-slate-50 p-3 text-center border border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500">المواد الدراسية</span>
                  <strong className="block text-xl font-black text-slate-900 mt-0.5">{subjects.length}</strong>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 text-center border border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500">المراحل التعليمية</span>
                  <strong className="block text-xl font-black text-slate-900 mt-0.5">{levels.length}</strong>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 text-center border border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500">الباقات الفعالة</span>
                  <strong className="block text-xl font-black text-emerald-700 mt-0.5">{readinessSummary.packages}</strong>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 text-center border border-slate-100">
                  <span className="text-[11px] font-bold text-slate-500">الدورات والباقات والاختبارات والمكتبة</span>
                  <strong className="block text-xl font-black text-indigo-700 mt-0.5">{readinessSummary.total}</strong>
                </div>
              </div>
            )}
          </article>

          {resourcesLoading && <p role="status" className="rounded-xl border bg-white p-3 text-sm font-bold text-slate-500">جاري تحميل محتوى المسار...</p>}
          {resourceError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">{resourceError} <button type="button" className="underline" onClick={()=>setReload(v=>v+1)}>إعادة المحاولة</button></p>}
          {/* ── 5 Core Path Tabs ── */}
          <div className="flex border-b border-gray-200 gap-2 overflow-x-auto pb-px">
            {[
              { id: 'subjects', label: `المواد الدراسية (${subjects.length})`, icon: BookOpen },
              { id: 'levels', label: `المراحل التعليمية (${levels.length})`, icon: GraduationCap },
              { id: 'mockExams', label: 'الاختبارات المحاكية', icon: Award },
              { id: 'packages', label: 'العروض والباقات', icon: CreditCard },
              { id: 'settings', label: 'إعدادات وتجربة المسار', icon: Settings },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = pathTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPathTab(tab.id as PathsManagerPathTab)}
                  className={`flex items-center gap-2 px-5 py-3 text-xs sm:text-sm font-black transition-all border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-xl shadow-xs'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <Icon size={16} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* ── TAB 1: SUBJECTS (المواد) ── */}
          {pathTab === 'subjects' && <PathSubjectsTab />}

          {/* ── TAB 2: LEVELS (المراحل) ── */}
          {pathTab === 'levels' && <PathLevelsTab />}

          {/* ── TAB 3: MOCK EXAMS (الاختبارات المحاكية) ── */}
          {pathTab === 'mockExams' && !resourcesLoading && !resourceErrors?.assessments && <PathMockExamsTab />}

          {/* ── TAB 4: PACKAGES (العروض والباقات) ── */}
          {pathTab === 'packages' && !resourcesLoading && !resourceErrors?.packages && <PathPackagesTab />}

          {/* ── TAB 5: SETTINGS (إعدادات وتجربة المسار) ── */}
          {pathTab === 'settings' && <PathSettingsTab />}
        </>
      )}
    </section>
  );
}
