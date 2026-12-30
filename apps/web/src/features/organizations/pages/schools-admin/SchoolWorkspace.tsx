import { ArrowRight, Edit2, Printer, Trash2, UserCheck } from 'lucide-react';
import { SkeletonTable, SkeletonMetricCard } from '../../../../components/ui/Skeleton';
import { useSchoolsAdmin } from './SchoolsAdminContext';
import { SchoolOverviewTab } from './tabs/SchoolOverviewTab';
import { SchoolClassesTab } from './tabs/SchoolClassesTab';
import { SchoolPackagesTab } from './tabs/SchoolPackagesTab';
import { SchoolRelationsTab } from './tabs/SchoolRelationsTab';
import { SchoolImportTab } from './tabs/SchoolImportTab';
import { SchoolReportsTab } from './tabs/SchoolReportsTab';
import { SchoolContractTab } from './tabs/SchoolContractTab';

export function SchoolWorkspace() {
  const { selectedSchool, setSelectedSchool, refreshPortfolio, activeTab, setActiveTab, workspaceLoading, facts, factsError, factsLoading, refreshSchoolFacts, directorsList, setIsRenameOpen, setIsDeleteConfirmOpen, activeAccessCodesCount, workspaceReadiness, openAssignDirectorModal, isImporting, contractSaving, codeActionBusy } = useSchoolsAdmin();

  if (!selectedSchool) return null;

  return (
    /* ── Mode 2: School Selected -> Dedicated School Workspace ── */
    <div className="space-y-6">
      {/* Workspace Top Header Bar */}
      <div className="rounded-3xl border border-indigo-100 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {setSelectedSchool(null);refreshPortfolio()}}
              disabled={isImporting || contractSaving || codeActionBusy}
              className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-600 hover:text-indigo-800"
            >
              <ArrowRight size={14} />
              <span>العودة لمحفظة المدارس</span>
            </button>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-black text-gray-900">{selectedSchool.name}</h1>
              <h2 className="sr-only">إدارة المدارس والشركاء</h2>
              <span className="font-mono text-xs font-bold rounded-lg bg-gray-100 px-2.5 py-1 text-gray-600">
                {selectedSchool.code}
              </span>
              <span className="rounded-full bg-emerald-50 border border-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-700">
                {selectedSchool.status === "active" ? "نشطة" : selectedSchool.status === "archived" ? "مؤرشفة" : "غير نشطة"}
              </span>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAssignDirectorModal}
              disabled={contractSaving||codeActionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
              data-testid="assign-director-btn"
            >
              <UserCheck size={14} />
              <span>{directorsList.length > 0 ? 'تغيير مدير المدرسة' : 'تعيين مدير المدرسة'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsRenameOpen(true)}
              disabled={contractSaving||codeActionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              <Edit2 size={14} />
              <span>تعديل الاسم</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('reports')}
              disabled={contractSaving||codeActionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              <Printer size={14} />
              <span>فتح تقرير التسليم</span>
            </button>
            <button
              type="button"
              onClick={() => setIsDeleteConfirmOpen(true)}
              disabled={isImporting || contractSaving || codeActionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 size={14} />
              <span>أرشفة</span>
            </button>
          </div>
        </div>

        {/* Quick Metrics Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-gray-100 pt-3 sm:grid-cols-5 text-center text-xs">
          <div className="p-2">
            <span className="text-gray-400 font-bold">الفصول النشطة: </span>
            <span className="font-black text-gray-800">{facts?.classesCount??"غير متاح"}</span>
          </div>
          <div className="p-2">
            <span className="text-gray-400 font-bold">عضويات الطلاب: </span>
            <span className="font-black text-gray-800">{facts?.studentsCount??"غير متاح"}</span>
          </div>
          <div className="p-2">
            <span className="text-gray-400 font-bold">المعلمون النشطون: </span>
            <span className="font-black text-gray-800">{facts?.teachersCount??"غير متاح"}</span>
          </div>
          <div className="p-2">
            <span className="text-gray-400 font-bold">الأكواد النشطة: </span>
            <span className="font-black text-gray-800">{activeAccessCodesCount??"غير متاح"}</span>
          </div>
          <div className="p-2">
            <span className="text-gray-400 font-bold">الجاهزية (آخر قراءة): </span>
            <span
              className={`font-black ${
                workspaceReadiness.percent===null?'text-gray-600':workspaceReadiness.percent >= 80
                  ? 'text-emerald-700'
                  : workspaceReadiness.percent >= 40
                    ? 'text-amber-700'
                    : 'text-rose-700'
              }`}
            >
              {workspaceReadiness.percent===null?'بيانات غير مكتملة':workspaceReadiness.percent === 100
                ? '100% مكتمل'
                : `${workspaceReadiness.percent}% (${workspaceReadiness.done}/${workspaceReadiness.total})`}
            </span>
            {factsError&&<button type="button" className="block mx-auto mt-1 font-bold underline text-rose-700" onClick={refreshSchoolFacts}>إعادة قراءة الجاهزية</button>}
            {factsLoading&&<p role="status" className="text-[10px] text-gray-500">جارٍ قراءة حقائق المدرسة…</p>}
          </div>
        </div>
      </div>

      {/* Workspace Tabs Navigation */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-gray-100 bg-white p-1.5 shadow-sm">
        {(
          [
            { id: 'overview', label: '🏠 نظرة عامة والعمليات' },
            { id: 'classes', label: '🏫 الفصول وكشف الطلاب' },
            { id: 'packages', label: '📦 باقات الوصول والأكواد' },
            { id: 'relations', label: '👥 المجتمع المدرسي والعلاقات' },
            { id: 'import', label: '📥 الاستيراد الجماعي' },
            { id: 'reports', label: '📊 تقارير التسليم والجاهزية' },
            { id: 'contract', label: '⚙️ العقد والإعدادات' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            disabled={contractSaving||codeActionBusy}
            onClick={() => setActiveTab(tab.id)}
            className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${activeTab === tab.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-100'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Workspace Tabs Content */}
      {workspaceLoading ? (
        <div
          className="space-y-6 mt-6"
          role="status"
          aria-busy="true"
          aria-label="جاري تحميل بيانات مساحة عمل المدرسة..."
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonMetricCard key={i} />
            ))}
          </div>
          <SkeletonTable columns={6} rows={6} />
        </div>
      ) : (
        <>
          {/* ── Workspace Tab 1: Overview ── */}
      {activeTab === 'overview' && <SchoolOverviewTab />}

      {/* ── Workspace Tab 2: Classes & Student Roster ── */}
      {activeTab === 'classes' && <SchoolClassesTab key={selectedSchool.id} />}

      {/* ── Workspace Tab 3: Packages & Access Codes ── */}
      {activeTab === 'packages' && <SchoolPackagesTab />}

      {/* ── Workspace Tab 4: Relations ── */}
      {activeTab === 'relations' && <SchoolRelationsTab />}

      {/* ── Workspace Tab 5: Bulk Import ── */}
      {activeTab === 'import' && <SchoolImportTab />}

      {/* ── Workspace Tab 6: Reports & Handover ── */}
      {activeTab === 'reports' && <SchoolReportsTab key={selectedSchool.id} />}

      {/* ── Workspace Tab 7: Contract & Safety ── */}
      {activeTab === 'contract' && <SchoolContractTab />}
        </>
      )}
    </div>
  );
}
