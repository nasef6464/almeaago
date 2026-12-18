import { Award, BookOpen, FileText, LayoutGrid, MessageSquare, Target, Video, X } from 'lucide-react';
import { useTrainerDashboard } from './TrainerDashboardContext';
import { TrainerOverviewTab } from './tabs/TrainerOverviewTab';
import { TrainerCoursesTab } from './tabs/TrainerCoursesTab';
import { TrainerLiveSessionsTab } from './tabs/TrainerLiveSessionsTab';
import { TrainerQuizzesTab } from './tabs/TrainerQuizzesTab';
import { TrainerQuestionsTab } from './tabs/TrainerQuestionsTab';
import { TrainerSkillsTab } from './tabs/TrainerSkillsTab';
import { TrainerQaTab } from './tabs/TrainerQaTab';

export function TrainerWorkspace() {
  const { activeTab, setActiveTab, feedback, setFeedback, errorBanner, setErrorBanner } = useTrainerDashboard();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4">
      <div className="bg-white rounded-3xl p-2 shadow-sm border border-slate-100 flex items-center gap-1.5 overflow-x-auto">
        {[
          { id: 'overview', label: 'نظرة عامة', icon: LayoutGrid },
          { id: 'courses', label: 'دوراتي ومساراتي', icon: BookOpen },
          { id: 'live-sessions', label: 'اللقاءات المباشرة', icon: Video },
          { id: 'quizzes', label: 'الاختبارات والتقييمات', icon: FileText },
          { id: 'questions', label: 'بنك الأسئلة والتمارين', icon: Target },
          { id: 'skills', label: 'رادار إتقان المتدربين', icon: Award },
          { id: 'qa', label: 'استفسارات الطلاب', icon: MessageSquare },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'text-slate-600 hover:text-indigo-600 hover:bg-slate-50'
              }`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div role="status" className="mt-4 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-black text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-emerald-600 hover:text-emerald-800">
            <X size={16} />
          </button>
        </div>
      )}

      {errorBanner && (
        <div role="alert" className="mt-4 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs font-black text-rose-800 flex items-center justify-between">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner('')} className="text-rose-600 hover:text-rose-800">
            <X size={16} />
          </button>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && <TrainerOverviewTab />}

      {/* TAB 2: COURSES */}
      {activeTab === 'courses' && <TrainerCoursesTab />}

      {/* TAB 3: LIVE SESSIONS */}
      {activeTab === 'live-sessions' && <TrainerLiveSessionsTab />}

      {/* TAB 4: QUIZZES */}
      {activeTab === 'quizzes' && <TrainerQuizzesTab />}

      {/* TAB 5: QUESTIONS BANK */}
      {activeTab === 'questions' && <TrainerQuestionsTab />}

      {/* TAB 6: SKILLS RADAR */}
      {activeTab === 'skills' && <TrainerSkillsTab />}

      {/* TAB 7: Q&A */}
      {activeTab === 'qa' && <TrainerQaTab />}
    </div>
  );
}
