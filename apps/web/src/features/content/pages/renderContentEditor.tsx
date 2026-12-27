import { CourseCreatePanel } from '../components/CourseCreatePanel';
import { CourseEditorPanel } from '../components/CourseEditorPanel';
import { LessonEditorPanel } from '../components/LessonEditorPanel';
import { LibraryEditorPanel } from '../components/LibraryEditorPanel';
import { FoundationEditorPanel } from '../components/FoundationEditorPanel';
import type { useContentWorkspace } from './useContentWorkspace';

type Workspace = ReturnType<typeof useContentWorkspace>;

export function renderContentEditor(workspace: Workspace) {
  const {
    user, isAdmin, taxonomy, pathId, subjectId, getCsrfToken,
    teacherRequiresExactScope, setSearchParams, setTab, setPage, setReloadKey,
    editingTopicId, setEditingTopicId, editingLibraryId, setEditingLibraryId,
    editingLessonId, setEditingLessonId, editingCourseId, setEditingCourseId,
    creatingCourse, setCreatingCourse,
  } = workspace;
  if (!user) return null;

  if (editingTopicId !== null) {
    return (
      <FoundationEditorPanel
        topicId={editingTopicId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        getCsrfToken={getCsrfToken}
        onCancel={() => setEditingTopicId(null)}
        onSaved={() => {
          setEditingTopicId(null);
          setTab('foundation');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingLibraryId !== null) {
    return (
      <LibraryEditorPanel
        itemId={editingLibraryId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => { setEditingLibraryId(null); setSearchParams(prev=>{const q=new URLSearchParams(prev);q.delete('editLibrary');q.delete('createLibrary');return q;}); }}
        onSaved={() => {
          setEditingLibraryId(null);
          setSearchParams(prev=>{const q=new URLSearchParams(prev);q.delete('editLibrary');q.delete('createLibrary');q.set('tab','library');return q;});
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingLessonId !== null) {
    return (
      <LessonEditorPanel
        lessonId={editingLessonId || undefined}
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => setEditingLessonId(null)}
        onSaved={() => {
          setEditingLessonId(null);
          setTab('lessons');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  if (editingCourseId) {
    return (
      <CourseEditorPanel
        key={`${user.id}:${editingCourseId}`}
        actorId={user.id}
        courseId={editingCourseId}
        coreTaxonomy={taxonomy}
        isAdmin={isAdmin}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => { setEditingCourseId(''); setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('editCourse'); return next; }); }}
        onChanged={() => setReloadKey((value) => value + 1)}
      />
    );
  }

  if (creatingCourse) {
    return (
      <CourseCreatePanel
        coreTaxonomy={taxonomy}
        initialPathId={pathId}
        initialSubjectId={subjectId}
        lockScope={teacherRequiresExactScope}
        getCsrfToken={getCsrfToken}
        onCancel={() => setCreatingCourse(false)}
        onCreated={() => {
          setCreatingCourse(false);
          setTab('courses');
          setPage(1);
          setReloadKey((value) => value + 1);
        }}
      />
    );
  }

  return null;
}
