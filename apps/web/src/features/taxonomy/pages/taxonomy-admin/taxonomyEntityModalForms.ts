import { pathCardVisible } from '../../../../shared/pathCardVisibility';
import type {
  AdminTaxonomyLevel,
  AdminTaxonomyPath,
  AdminTaxonomySkill,
  AdminTaxonomySubject,
} from '../../api/taxonomy-admin-client';

export interface PathFormState {
  code: string;
  name: string;
  parentPathId: string;
  description: string;
  sortOrder: number;
  color: string;
  icon: string;
  iconUrl: string;
  iconStyle: string;
  showInHome: boolean;
  showInNavbar: boolean;
  showSubjectCards: boolean;
  showMockExamCard: boolean;
  showPackageCard: boolean;
  stageLabel: string;
  stageSelection: string;
}

export interface LevelFormState {
  code: string;
  name: string;
  sortOrder: number;
  icon: string;
  iconUrl: string;
}

export interface SubjectFormState {
  code: string;
  name: string;
  levelId: string;
  sortOrder: number;
  color: string;
  icon: string;
  iconUrl: string;
  iconStyle: string;
}

export interface SkillFormState {
  code: string;
  name: string;
  parentSkillId: string;
  description: string;
  kind: 'main' | 'sub';
  sortOrder: number;
}

export const DEFAULT_PATH_FORM: PathFormState = {
  code: '',
  name: '',
  parentPathId: '',
  description: '',
  sortOrder: 0,
  color: 'indigo',
  icon: '📚',
  iconUrl: '',
  iconStyle: 'default',
  showInHome: true,
  showInNavbar: true,
  showSubjectCards: true,
  showMockExamCard: true,
  showPackageCard: true,
  stageLabel: 'اختر المرحلة الدراسية',
  stageSelection: 'optional',
};

export const DEFAULT_LEVEL_FORM: LevelFormState = {
  code: '',
  name: '',
  sortOrder: 0,
  icon: '🎓',
  iconUrl: '',
};

export const DEFAULT_SUBJECT_FORM: SubjectFormState = {
  code: '',
  name: '',
  levelId: '',
  sortOrder: 0,
  color: 'indigo',
  icon: '📖',
  iconUrl: '',
  iconStyle: 'default',
};

export const DEFAULT_SKILL_FORM: SkillFormState = {
  code: '',
  name: '',
  parentSkillId: '',
  description: '',
  kind: 'main',
  sortOrder: 1,
};

export function pathToFormState(path: AdminTaxonomyPath): PathFormState {
  return {
    code: path.code,
    name: path.name,
    parentPathId: path.parentPathId || '',
    description: path.description || '',
    sortOrder: path.sortOrder || 0,
    color: path.color || 'indigo',
    icon: path.icon || '📚',
    iconUrl: path.iconUrl || '',
    iconStyle: path.iconStyle || 'default',
    showInHome: path.showInHome !== false,
    showInNavbar: path.showInNavbar !== false,
    showSubjectCards: pathCardVisible(path, 'showSubjectCards'),
    showMockExamCard: pathCardVisible(path, 'showMockExamCard'),
    showPackageCard: pathCardVisible(path, 'showPackageCard'),
    stageLabel: String(path.settings?.stageLabel || 'اختر المرحلة الدراسية'),
    stageSelection: String(path.settings?.stageSelection || 'optional'),
  };
}

export function levelToFormState(lvl: AdminTaxonomyLevel): LevelFormState {
  return {
    code: lvl.code,
    name: lvl.name,
    sortOrder: lvl.sortOrder || 0,
    icon: lvl.icon || '🎓',
    iconUrl: lvl.iconUrl || '',
  };
}

export function subjectToFormState(sub: AdminTaxonomySubject): SubjectFormState {
  return {
    code: sub.code,
    name: sub.name,
    levelId: sub.levelId || '',
    sortOrder: sub.sortOrder || 0,
    color: sub.color || 'indigo',
    icon: sub.icon || '📖',
    iconUrl: sub.iconUrl || '',
    iconStyle: sub.iconStyle || 'default',
  };
}

export function skillToFormState(sk: AdminTaxonomySkill): SkillFormState {
  return {
    code: sk.code,
    name: sk.name,
    parentSkillId: sk.parentSkillId || '',
    description: sk.description || '',
    kind: sk.kind || 'main',
    sortOrder: sk.sortOrder || 1,
  };
}
