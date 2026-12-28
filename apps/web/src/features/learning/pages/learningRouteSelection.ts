import type { TaxonomySubject } from '../../content/api/content-types';

export type LearningTab = 'courses' | 'foundation' | 'questions' | 'exams' | 'mocks' | 'library';

const legacyTabMap: Record<string, LearningTab> = {
  courses: 'courses',
  skills: 'foundation',
  foundation: 'foundation',
  banks: 'questions',
  questions: 'questions',
  tests: 'exams',
  exams: 'exams',
  mocks: 'mocks',
  'mock-exams': 'exams',
  mock_exams: 'exams',
  quizzes: 'exams',
  library: 'library',
};

/** Keep the original category URL contract independent of the new Go API. */
export function parseLearningRoute(legacyPathId: string, params: URLSearchParams) {
  return {
    pathId: legacyPathId || params.get('pathId') || '',
    levelId: params.get('level') || '',
    subjectId: params.get('subjectId') || params.get('subject') || '',
    tab: legacyTabMap[params.get('tab') || 'courses'] || 'courses',
  };
}

export function subjectsForSelection(subjects: TaxonomySubject[], pathId: string, levelId: string) {
  return subjects.filter((subject) =>
    (!pathId || subject.pathId === pathId) && (!levelId || subject.levelId === levelId));
}

export interface SubjectVisibilitySettings {
  showCourses?: boolean;
  showSkills?: boolean;
  showBanks?: boolean;
  showTests?: boolean;
  showSubjectMocks?: boolean;
  showLibrary?: boolean;
}

/** Presentation preferences are not an entitlement or assessment access policy. */
export function isLearningTabVisible(tab: LearningTab, settings: SubjectVisibilitySettings): boolean {
  if (tab === 'mocks') return settings.showSubjectMocks === true;
  if (tab === 'courses') return settings.showCourses ?? true;
  if (tab === 'foundation') return settings.showSkills ?? true;
  if (tab === 'questions') return settings.showBanks ?? true;
  if (tab === 'exams') return settings.showTests ?? true;
  return settings.showLibrary ?? true;
}
