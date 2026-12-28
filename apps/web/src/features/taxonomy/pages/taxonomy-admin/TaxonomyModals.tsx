import { TaxonomyPathModal } from '../../components/TaxonomyPathModal';
import { TaxonomyLevelModal } from '../../components/TaxonomyLevelModal';
import { TaxonomySubjectModal } from '../../components/TaxonomySubjectModal';
import { TaxonomySkillModal } from '../../components/TaxonomySkillModal';
import { TaxonomyPackageModal } from '../../components/TaxonomyPackageModal';
import { TaxonomyMockModal } from '../../components/TaxonomyMockModal';
import { TaxonomyLibraryModal } from '../../components/TaxonomyLibraryModal';
import { TaxonomyDeleteModal } from '../../components/TaxonomyDeleteModal';
import { taxonomyDeleteTypeLabel } from './taxonomyAdminLabels';
import { useTaxonomyAdmin } from './TaxonomyAdminContext';

export function PathWorkspaceModals() {
  const {
    data,
    busy,
    pending,
    error,
    isPathModalOpen,
    setIsPathModalOpen,
    editingPath,
    pathForm,
    setPathForm,
    isLevelModalOpen,
    setIsLevelModalOpen,
    editingLevel,
    levelForm,
    setLevelForm,
    isSubjectModalOpen,
    setIsSubjectModalOpen,
    editingSubject,
    subjectForm,
    setSubjectForm,
    isPackageModalOpen,
    setIsPackageModalOpen,
    pkgForm,
    setPkgForm,
    isSkillModalOpen,
    setIsSkillModalOpen,
    editingSkill,
    skillForm,
    setSkillForm,
    isMockModalOpen,
    setIsMockModalOpen,
    mockForm,
    setMockForm,
    isLibraryModalOpen,
    setIsLibraryModalOpen,
    libraryForm,
    setLibraryForm,
    deleteConfirm,
    selectedPath,
    levels,
    subjects,
    selectedSubject,
    subjectSkills,
    savePath,
    saveLevel,
    saveSubject,
    saveSkill,
    createPathPackage,
    createMockExam,
    createLibraryItem,
    archiveDeleteTarget,
    confirmDeleteTarget,
    cancelDeleteDialog,
  } = useTaxonomyAdmin();
  return (
    <>
      {isPathModalOpen && (
              <TaxonomyPathModal
                paths={data.paths}
                editingPath={editingPath}
                pathForm={pathForm}
                setPathForm={setPathForm}
                pending={pending}
                error={error}
                onClose={() => setIsPathModalOpen(false)}
                onSave={savePath}
              />
            )}
            {isLevelModalOpen && (
              <TaxonomyLevelModal
                editingLevel={editingLevel}
                levelForm={levelForm}
                setLevelForm={setLevelForm}
                pending={pending}
                error={error}
                onClose={() => setIsLevelModalOpen(false)}
                onSave={saveLevel}
              />
            )}
            {isSubjectModalOpen && (
              <TaxonomySubjectModal
                levels={levels}
                editingSubject={editingSubject}
                subjectForm={subjectForm}
                setSubjectForm={setSubjectForm}
                pending={pending}
                error={error}
                onClose={() => setIsSubjectModalOpen(false)}
                onSave={saveSubject}
              />
            )}
            {isPackageModalOpen && (
              <TaxonomyPackageModal
                selectedPath={selectedPath}
                subjects={subjects}
                pkgForm={pkgForm}
                setPkgForm={setPkgForm}
                pending={pending}
                error={error}
                onClose={() => setIsPackageModalOpen(false)}
                onSave={createPathPackage}
              />
            )}
            {isMockModalOpen && (
              <TaxonomyMockModal
                selectedPath={selectedPath}
                mockForm={mockForm}
                setMockForm={setMockForm}
                busy={busy}
                onClose={() => setIsMockModalOpen(false)}
                onSave={createMockExam}
              />
            )}
            {isLibraryModalOpen && (
              <TaxonomyLibraryModal
                selectedPath={selectedPath}
                selectedSubject={selectedSubject}
                libraryForm={libraryForm}
                setLibraryForm={setLibraryForm}
                busy={busy}
                onClose={() => setIsLibraryModalOpen(false)}
                onSave={createLibraryItem}
              />
            )}
            {isSkillModalOpen && (
              <TaxonomySkillModal
                selectedSubject={selectedSubject}
                subjectSkills={subjectSkills}
                editingSkill={editingSkill}
                skillForm={skillForm}
                setSkillForm={setSkillForm}
                busy={busy}
                onClose={() => setIsSkillModalOpen(false)}
                onSave={saveSkill}
              />
            )}
            {deleteConfirm?.open && (
              <TaxonomyDeleteModal
                deleteConfirm={deleteConfirm}
                typeLabel={taxonomyDeleteTypeLabel(deleteConfirm.type)}
                error={error}
                pending={pending}
                onCancel={cancelDeleteDialog}
                onArchiveInstead={archiveDeleteTarget}
                onConfirm={confirmDeleteTarget}
              />
            )}
    </>
  );
}

export function SubjectWorkspaceModals() {
  const {
    busy,
    pending,
    error,
    isSubjectModalOpen,
    setIsSubjectModalOpen,
    editingSubject,
    subjectForm,
    setSubjectForm,
    isSkillModalOpen,
    setIsSkillModalOpen,
    editingSkill,
    skillForm,
    setSkillForm,
    isLibraryModalOpen,
    setIsLibraryModalOpen,
    libraryForm,
    setLibraryForm,
    deleteConfirm,
    selectedPath,
    levels,
    selectedSubject,
    subjectSkills,
    saveSubject,
    saveSkill,
    createLibraryItem,
    archiveDeleteTarget,
    confirmDeleteTarget,
    cancelDeleteDialog,
  } = useTaxonomyAdmin();
  return (
    <>
      {isSubjectModalOpen && (
              <TaxonomySubjectModal
                levels={levels}
                editingSubject={editingSubject}
                subjectForm={subjectForm}
                setSubjectForm={setSubjectForm}
                pending={pending}
                error={error}
                onClose={() => setIsSubjectModalOpen(false)}
                onSave={saveSubject}
              />
            )}
            {isSkillModalOpen && (
              <TaxonomySkillModal
                selectedSubject={selectedSubject}
                subjectSkills={subjectSkills}
                editingSkill={editingSkill}
                skillForm={skillForm}
                setSkillForm={setSkillForm}
                busy={busy}
                onClose={() => setIsSkillModalOpen(false)}
                onSave={saveSkill}
              />
            )}
            {isLibraryModalOpen && (
              <TaxonomyLibraryModal
                selectedPath={selectedPath}
                selectedSubject={selectedSubject}
                libraryForm={libraryForm}
                setLibraryForm={setLibraryForm}
                busy={busy}
                onClose={() => setIsLibraryModalOpen(false)}
                onSave={createLibraryItem}
              />
            )}
            {deleteConfirm?.open && (
              <TaxonomyDeleteModal
                deleteConfirm={deleteConfirm}
                typeLabel={taxonomyDeleteTypeLabel(deleteConfirm.type)}
                error={error}
                pending={pending}
                onCancel={cancelDeleteDialog}
                onArchiveInstead={archiveDeleteTarget}
                onConfirm={confirmDeleteTarget}
              />
            )}
    </>
  );
}
