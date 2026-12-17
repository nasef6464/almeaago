import { Award, BookOpen, CheckCircle2, FileQuestion, Library, Settings, Target } from 'lucide-react';
import { AdminBreadcrumbHeader } from '../../components/AdminBreadcrumbHeader';
import { getSubjectIcon, resolveColor } from '../../components/pathDisplayPresentation';
import { type PathsManagerSubjectTab } from '../../components/pathsManagerUrlState';
import { TaxonomyFeedbackBanners } from './taxonomyAdminShared';
import { SubjectFoundationTab } from './subject-tabs/SubjectFoundationTab';
import { SubjectSkillsTab } from './subject-tabs/SubjectSkillsTab';
import { SubjectCoursesTab } from './subject-tabs/SubjectCoursesTab';
import { SubjectQuestionsTab } from './subject-tabs/SubjectQuestionsTab';
import { SubjectExamsTab } from './subject-tabs/SubjectExamsTab';
import { SubjectLibraryTab } from './subject-tabs/SubjectLibraryTab';
import { SubjectSettingsTab } from './subject-tabs/SubjectSettingsTab';
import { SubjectWorkspaceModals } from './TaxonomyModals';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function SubjectWorkspace() {
  const {
    setSelectedSubjectId,
    subjectTab,
    setSubjectTab,
    selectedPath,
    selectedSubject,
    levels,
    openEditSubject,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;
  const subjectColor = resolveColor(selectedSubject.color || selectedPath.color);
  const parentLevel = levels.find((l) => l.id === selectedSubject.levelId);

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-6 pb-16 font-sans">
      {/* Breadcrumb Header */}
      <AdminBreadcrumbHeader
        breadcrumbs={[
          { label: 'إدارة المسارات', onClick: () => { setSelectedSubjectId(null); } },
          { label: selectedPath.name, onClick: () => { setSelectedSubjectId(null); } },
          { label: selectedSubject.name, active: true },
        ]}
        title={selectedSubject.name}
        subtitle={`مساحة عمل وإدارة محتوى المادة (${selectedSubject.code})`}
        icon={getSubjectIcon(selectedSubject, 'w-8 h-8')}
        badge={
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black"
            style={{ backgroundColor: subjectColor.soft, color: subjectColor.text }}
          >
            {parentLevel ? parentLevel.name : 'مادة مباشرة'}
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => openEditSubject(selectedSubject)}
            className="rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-black text-gray-700 shadow-xs hover:bg-gray-50 transition"
          >
            تعديل بيانات المادة
          </button>
        }
        onBack={() => setSelectedSubjectId(null)}
        backLabel={`العودة لمسار ${selectedPath.name}`}
      />
    
      {/* Feedback Messages */}
      <TaxonomyFeedbackBanners />
    
      {/* Subject Workspace Tabs */}
      <div className="flex border-b border-gray-200 gap-2 overflow-x-auto pb-px">
        {[
          { id: 'courses', label: 'الدورات التدريبية', icon: BookOpen },
          { id: 'foundation', label: 'إدارة التأسيس والمواضيع', icon: Target },
          { id: 'skills', label: 'شجرة المهارات', icon: Award },
          { id: 'questions', label: 'بنك الأسئلة والتدريب', icon: FileQuestion },
          { id: 'exams', label: 'الاختبارات والتقييمات', icon: CheckCircle2 },
          { id: 'library', label: 'المكتبة والمراجع', icon: Library },
          { id: 'settings', label: 'إعدادات المادة', icon: Settings },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subjectTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubjectTab(tab.id as PathsManagerSubjectTab)}
              className={`flex items-center gap-2 px-5 py-3 text-xs sm:text-sm font-black transition-all border-b-2 -mb-px whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-indigo-600 text-indigo-700 bg-white rounded-t-xl'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <Icon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    
      {/* Tab Content: Foundation Topics & Lessons */}
      {subjectTab === 'foundation' && <SubjectFoundationTab />}
    
      {/* Tab Content: Skills */}
      {subjectTab === 'skills' && <SubjectSkillsTab />}
    
      {/* Tab Content: Courses */}
      {subjectTab === 'courses' && <SubjectCoursesTab />}
    
      {/* Tab Content: Questions & Drills */}
      {subjectTab === 'questions' && <SubjectQuestionsTab />}
    
      {/* Tab Content: Quizzes & Assessments */}
      {subjectTab === 'exams' && <SubjectExamsTab />}
    
      {/* Tab Content: Library */}
      {subjectTab === 'library' && <SubjectLibraryTab />}
    
      {/* Tab Content: Subject Settings */}
      {subjectTab === 'settings' && <SubjectSettingsTab />}
    
      {/* Modals for Subject Workspace */}
      <SubjectWorkspaceModals />
    </main>
  );
}
