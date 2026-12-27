import { type KeyboardEvent } from 'react';
import { BookOpen, ClipboardCheck, Factory, FolderKanban, MessageSquareText } from 'lucide-react';

export type QuestionFactoryWorkspaceTab = 'bank' | 'factory' | 'collections' | 'review' | 'student-notes';

interface QuestionFactoryWorkspaceNavProps {
  activeTab: QuestionFactoryWorkspaceTab;
  isAdmin: boolean;
  pendingReview?: number | null;
  disabled?: boolean;
  onChange: (tab: QuestionFactoryWorkspaceTab) => void;
}

const TAB_META = [
  { id: 'bank', label: 'بنك الأسئلة', icon: BookOpen },
  { id: 'factory', label: 'مصنع الأسئلة', icon: Factory },
  { id: 'collections', label: 'المجموعات', icon: FolderKanban, adminOnly: true },
  { id: 'review', label: 'المراجعة', icon: ClipboardCheck },
  { id: 'student-notes', label: 'ملاحظات الطلاب', icon: MessageSquareText, adminOnly: true },
] as const;

export function QuestionFactoryWorkspaceNav({
  activeTab,
  isAdmin,
  pendingReview = null,
  disabled = false,
  onChange,
}: QuestionFactoryWorkspaceNavProps) {
  const visibleTabs = TAB_META.filter((tab) => !('adminOnly' in tab) || !tab.adminOnly || isAdmin);

  function moveTabFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = visibleTabs.findIndex((tab) => tab.id === activeTab);
    const delta = event.key === 'ArrowRight' ? -1 : 1;
    const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? visibleTabs.length - 1 : (index + delta + visibleTabs.length) % visibleTabs.length;
    const next = visibleTabs[nextIndex];
    if (!next) return;
    onChange(next.id);
    document.getElementById(`question-factory-tab-${next.id}`)?.focus();
  }

  return (
    <section aria-label="مساحة عمل بنك الأسئلة" className="rounded-2xl border bg-white p-2 shadow-sm">
      <div role="tablist" aria-label="مساحة عمل بنك الأسئلة" aria-orientation="horizontal" onKeyDown={moveTabFocus} className="flex flex-wrap items-center gap-1.5">
        {visibleTabs.map((tab) => {
          const selected = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              id={`question-factory-tab-${tab.id}`}
              type="button"
              role="tab"
              disabled={disabled}
              aria-selected={selected}
              aria-controls="question-factory-workspace-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-black transition-colors ${
                selected
                  ? 'bg-violet-700 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-violet-50 hover:text-violet-800'
              }`}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.id === 'review' && pendingReview != null ? (
                <span className={`rounded-lg px-1.5 py-0.5 text-[11px] font-black ${
                  selected ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
                }`}>
                  {pendingReview}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
