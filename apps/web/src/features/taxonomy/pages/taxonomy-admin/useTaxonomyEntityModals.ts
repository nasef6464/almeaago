import { useCallback, useReducer, type SetStateAction } from 'react';

import {
  taxonomyAdminClient,
  type AdminTaxonomyLevel,
  type AdminTaxonomyPath,
  type AdminTaxonomySkill,
  type AdminTaxonomySubject,
} from '../../api/taxonomy-admin-client';
import {
  DEFAULT_LEVEL_FORM,
  DEFAULT_PATH_FORM,
  DEFAULT_SKILL_FORM,
  DEFAULT_SUBJECT_FORM,
  levelToFormState,
  pathToFormState,
  skillToFormState,
  subjectToFormState,
  type LevelFormState,
  type PathFormState,
  type SkillFormState,
  type SubjectFormState,
} from './taxonomyEntityModalForms';
import { resolveSetStateAction } from './taxonomyStateUtils';
import type { TaxonomyRunFn } from './taxonomyStatusActionExecutor';

export type { PathFormState, LevelFormState, SubjectFormState, SkillFormState };

interface EntityModalsState {
  isPathModalOpen: boolean;
  editingPath: AdminTaxonomyPath | null;
  pathForm: PathFormState;
  isLevelModalOpen: boolean;
  editingLevel: AdminTaxonomyLevel | null;
  levelForm: LevelFormState;
  isSubjectModalOpen: boolean;
  editingSubject: AdminTaxonomySubject | null;
  subjectForm: SubjectFormState;
  isSkillModalOpen: boolean;
  editingSkill: AdminTaxonomySkill | null;
  skillForm: SkillFormState;
}

const initialState: EntityModalsState = {
  isPathModalOpen: false,
  editingPath: null,
  pathForm: DEFAULT_PATH_FORM,
  isLevelModalOpen: false,
  editingLevel: null,
  levelForm: DEFAULT_LEVEL_FORM,
  isSubjectModalOpen: false,
  editingSubject: null,
  subjectForm: DEFAULT_SUBJECT_FORM,
  isSkillModalOpen: false,
  editingSkill: null,
  skillForm: DEFAULT_SKILL_FORM,
};

type EntityModalsAction = (prev: EntityModalsState) => Partial<EntityModalsState>;

function reducer(state: EntityModalsState, patch: EntityModalsAction): EntityModalsState {
  return { ...state, ...patch(state) };
}

export type TaxonomyEntityModalsClient = Pick<
  typeof taxonomyAdminClient,
  'createPath' | 'updatePath' | 'createLevel' | 'updateLevel' | 'createSubject' | 'updateSubject' | 'createSkill' | 'updateSkill'
>;

interface UseTaxonomyEntityModalsOptions {
  pathsCount: number;
  levels: AdminTaxonomyLevel[];
  subjectsCount: number;
  subjectSkillsCount: number;
  selectedPath: AdminTaxonomyPath | null;
  selectedSubject: AdminTaxonomySubject | null;
  run: TaxonomyRunFn;
  setError: (message: string) => void;
  client?: TaxonomyEntityModalsClient;
}

export function useTaxonomyEntityModals({
  pathsCount,
  levels,
  subjectsCount,
  subjectSkillsCount,
  selectedPath,
  selectedSubject,
  run,
  setError,
  client = taxonomyAdminClient,
}: UseTaxonomyEntityModalsOptions) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const setIsPathModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isPathModalOpen: resolveSetStateAction(p.isPathModalOpen, next) })), []);
  const setEditingPath = useCallback((next: SetStateAction<AdminTaxonomyPath | null>) => dispatch((p) => ({ editingPath: resolveSetStateAction(p.editingPath, next) })), []);
  const setPathForm = useCallback((next: SetStateAction<PathFormState>) => dispatch((p) => ({ pathForm: resolveSetStateAction(p.pathForm, next) })), []);
  const setIsLevelModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isLevelModalOpen: resolveSetStateAction(p.isLevelModalOpen, next) })), []);
  const setEditingLevel = useCallback((next: SetStateAction<AdminTaxonomyLevel | null>) => dispatch((p) => ({ editingLevel: resolveSetStateAction(p.editingLevel, next) })), []);
  const setLevelForm = useCallback((next: SetStateAction<LevelFormState>) => dispatch((p) => ({ levelForm: resolveSetStateAction(p.levelForm, next) })), []);
  const setIsSubjectModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isSubjectModalOpen: resolveSetStateAction(p.isSubjectModalOpen, next) })), []);
  const setEditingSubject = useCallback((next: SetStateAction<AdminTaxonomySubject | null>) => dispatch((p) => ({ editingSubject: resolveSetStateAction(p.editingSubject, next) })), []);
  const setSubjectForm = useCallback((next: SetStateAction<SubjectFormState>) => dispatch((p) => ({ subjectForm: resolveSetStateAction(p.subjectForm, next) })), []);
  const setIsSkillModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isSkillModalOpen: resolveSetStateAction(p.isSkillModalOpen, next) })), []);
  const setEditingSkill = useCallback((next: SetStateAction<AdminTaxonomySkill | null>) => dispatch((p) => ({ editingSkill: resolveSetStateAction(p.editingSkill, next) })), []);
  const setSkillForm = useCallback((next: SetStateAction<SkillFormState>) => dispatch((p) => ({ skillForm: resolveSetStateAction(p.skillForm, next) })), []);

  const openCreatePath = () => dispatch(() => ({
    editingPath: null,
    pathForm: { ...DEFAULT_PATH_FORM, sortOrder: (pathsCount + 1) * 10 },
    isPathModalOpen: true,
  }));
  const openEditPath = (path: AdminTaxonomyPath) => dispatch(() => ({
    editingPath: path,
    pathForm: pathToFormState(path),
    isPathModalOpen: true,
  }));

  const savePath = async () => {
    const { pathForm, editingPath } = state;
    if (!pathForm.code.trim() || !pathForm.name.trim()) return setError('أدخل كود واسم المسار.');
    const { stageLabel, stageSelection, ...pathFields } = pathForm;
    const payload = {
      ...pathFields,
      code: pathForm.code.trim(),
      name: pathForm.name.trim(),
      showInHome: pathForm.showInHome,
      showInNavbar: pathForm.showInNavbar,
      settings: { stageLabel, stageSelection },
    };
    const saved = editingPath
      ? await run('update-path', (csrf) => { const { code: _code, ...patch } = payload; return client.updatePath(editingPath.id, patch, csrf).then(() => undefined); }, 'تم حفظ تعديلات المسار بنجاح.')
      : await run('create-path', (csrf) => client.createPath(payload, csrf).then(() => undefined), 'تم إنشاء المسار.');
    if (saved) setIsPathModalOpen(false);
  };

  const openCreateLevel = () => dispatch(() => ({
    editingLevel: null,
    levelForm: { ...DEFAULT_LEVEL_FORM, sortOrder: (levels.length + 1) * 10 },
    isLevelModalOpen: true,
  }));
  const openEditLevel = (lvl: AdminTaxonomyLevel) => dispatch(() => ({
    editingLevel: lvl,
    levelForm: levelToFormState(lvl),
    isLevelModalOpen: true,
  }));

  const saveLevel = async () => {
    const { levelForm, editingLevel } = state;
    if (!selectedPath || !levelForm.code.trim() || !levelForm.name.trim()) return setError('أدخل كود واسم المرحلة.');
    const saved = editingLevel
      ? await run('update-level', (csrf) => { const { code: _code, ...patch } = levelForm; return client.updateLevel(editingLevel.id, patch, csrf).then(() => undefined); }, 'تم حفظ تعديلات المرحلة بنجاح.')
      : await run('create-level', (csrf) => client.createLevel({ pathId: selectedPath.id, ...levelForm }, csrf).then(() => undefined), 'تم إنشاء المرحلة بنجاح.');
    if (saved) setIsLevelModalOpen(false);
  };

  const openCreateSubject = () => dispatch(() => ({
    editingSubject: null,
    subjectForm: { ...DEFAULT_SUBJECT_FORM, levelId: levels[0]?.id || '', sortOrder: (subjectsCount + 1) * 10, color: selectedPath?.color || 'indigo' },
    isSubjectModalOpen: true,
  }));
  const openEditSubject = (sub: AdminTaxonomySubject) => dispatch(() => ({
    editingSubject: sub,
    subjectForm: subjectToFormState(sub),
    isSubjectModalOpen: true,
  }));

  const saveSubject = async () => {
    const { subjectForm, editingSubject } = state;
    if (!selectedPath || !subjectForm.code.trim() || !subjectForm.name.trim()) return setError('أدخل كود واسم المادة.');
    const saved = editingSubject
      ? await run('update-subject', (csrf) => { const { code: _code, ...patch } = subjectForm; return client.updateSubject(editingSubject.id, patch, csrf).then(() => undefined); }, 'تم حفظ تعديلات المادة بنجاح.')
      : await run('create-subject', (csrf) => client.createSubject({ pathId: selectedPath.id, ...subjectForm }, csrf).then(() => undefined), 'تم إنشاء المادة بنجاح.');
    if (saved) setIsSubjectModalOpen(false);
  };

  const openCreateSkill = () => dispatch(() => ({
    editingSkill: null,
    skillForm: { ...DEFAULT_SKILL_FORM, sortOrder: (subjectSkillsCount + 1) * 10 },
    isSkillModalOpen: true,
  }));
  const openEditSkill = (sk: AdminTaxonomySkill) => dispatch(() => ({
    editingSkill: sk,
    skillForm: skillToFormState(sk),
    isSkillModalOpen: true,
  }));

  const saveSkill = async () => {
    const { skillForm, editingSkill } = state;
    if (!selectedSubject || !skillForm.code.trim() || !skillForm.name.trim()) return setError('أدخل كود واسم المهارة.');
    let saved: boolean;
    if (editingSkill) {
      const patch: { name: string; description: string; sortOrder: number; parentSkillId?: string } = {
        name: skillForm.name.trim(),
        description: skillForm.description.trim(),
        sortOrder: skillForm.sortOrder,
      };
      if (skillForm.parentSkillId && skillForm.parentSkillId.trim()) patch.parentSkillId = skillForm.parentSkillId.trim();
      saved = await run('update-skill', (csrf) => client.updateSkill(editingSkill.id, patch, csrf).then(() => undefined), 'تم حفظ تعديلات المهارة بنجاح.');
    } else {
      saved = await run(
        'create-skill',
        (csrf) =>
          client
            .createSkill(
              {
                subjectId: selectedSubject.id,
                code: skillForm.code.trim().toUpperCase(),
                name: skillForm.name.trim(),
                parentSkillId: skillForm.parentSkillId ? skillForm.parentSkillId.trim() : undefined,
                description: skillForm.description.trim(),
                kind: skillForm.kind,
                sortOrder: skillForm.sortOrder,
              },
              csrf,
            )
            .then(() => undefined),
        'تم إنشاء المهارة بنجاح.',
      );
    }
    if (saved) setIsSkillModalOpen(false);
  };

  return {
    ...state,
    setIsPathModalOpen,
    setEditingPath,
    setPathForm,
    setIsLevelModalOpen,
    setEditingLevel,
    setLevelForm,
    setIsSubjectModalOpen,
    setEditingSubject,
    setSubjectForm,
    setIsSkillModalOpen,
    setEditingSkill,
    setSkillForm,
    openCreatePath,
    openEditPath,
    savePath,
    openCreateLevel,
    openEditLevel,
    saveLevel,
    openCreateSubject,
    openEditSubject,
    saveSubject,
    openCreateSkill,
    openEditSkill,
    saveSkill,
  };
}
