import { useState, type Dispatch, type SetStateAction } from 'react';
import { contentClient } from '../api/content-client';
import type { CourseDetail, CourseModule } from '../api/content-types';

interface UseCourseCurriculumArgs {
  courseId: string;
  course: CourseDetail | null;
  setCourse: Dispatch<SetStateAction<CourseDetail | null>>;
  modules: CourseModule[];
  setModules: Dispatch<SetStateAction<CourseModule[]>>;
  canMutate: boolean;
  getCsrfToken: () => Promise<string>;
  refreshModules: () => Promise<void>;
  setMutating: (value: boolean) => void;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  onChanged: () => void;
}

/**
 * Encapsulates course module, lesson placement, preview toggle, and ordering mutations.
 */
export function useCourseCurriculum({
  courseId,
  course,
  setCourse,
  modules,
  setModules,
  canMutate,
  getCsrfToken,
  refreshModules,
  setMutating,
  setError,
  setNotice,
  onChanged,
}: UseCourseCurriculumArgs) {
  const [selectedLessonByModule, setSelectedLessonByModule] = useState<Record<string, string>>({});
  const [previewByModule, setPreviewByModule] = useState<Record<string, boolean>>({});

  async function addModule() {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.createCourseModule(
        courseId,
        {
          expectedRevision: course.revision,
          title: 'قسم جديد',
          description: '',
          sortOrder: modules.length + 1,
          status: 'active',
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إضافة القسم.');
    } finally {
      setMutating(false);
    }
  }

  function patchModule(moduleId: string, patch: Partial<CourseModule>) {
    setModules((current) =>
      current.map((module) => (module.id === moduleId ? { ...module, ...patch } : module)),
    );
  }

  async function saveModule(module: CourseModule, status: 'active' | 'archived' = module.status) {
    if (!course || !canMutate) return;
    const titleValue = module.title.trim();
    if (!titleValue) {
      setError('اكتب اسم القسم قبل الحفظ.');
      return;
    }
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.updateCourseModule(
        courseId,
        module.id,
        {
          expectedRevision: course.revision,
          title: titleValue,
          description: module.description.trim(),
          sortOrder: Math.max(0, module.sortOrder),
          status,
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ القسم.');
    } finally {
      setMutating(false);
    }
  }

  async function attachLesson(module: CourseModule) {
    if (!course || !canMutate) return;
    const lessonId = selectedLessonByModule[module.id] || '';
    if (!lessonId) {
      setError('اختر درسًا لربطه بالقسم.');
      return;
    }
    if (module.lessons.some((item) => item.lessonId === lessonId)) {
      setError('الدرس مرتبط بهذا القسم بالفعل.');
      return;
    }

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        lessonId,
        {
          expectedRevision: course.revision,
          sortOrder: module.lessons.length + 1,
          isPreview: Boolean(previewByModule[module.id]),
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      setSelectedLessonByModule((current) => ({ ...current, [module.id]: '' }));
      setPreviewByModule((current) => ({ ...current, [module.id]: false }));
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر ربط الدرس.');
    } finally {
      setMutating(false);
    }
  }

  async function removeLesson(module: CourseModule, lessonId: string) {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.removeCourseLesson(
        courseId,
        module.id,
        lessonId,
        course.revision,
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إزالة الدرس من القسم.');
    } finally {
      setMutating(false);
    }
  }

  async function toggleLessonPreview(module: CourseModule, lessonId: string, currentIsPreview: boolean) {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const placement = module.lessons.find((l) => l.lessonId === lessonId);
      const result = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        lessonId,
        {
          expectedRevision: course.revision,
          sortOrder: placement?.sortOrder || 1,
          isPreview: !currentIsPreview,
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      setNotice('تم تحديث إعداد المعاينة المجانية للدرس.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحديث إعداد المعاينة.');
    } finally {
      setMutating(false);
    }
  }

  async function moveModule(index: number, delta: -1 | 1) {
    if (!course || !canMutate) return;
    const sorted = modules.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[targetIdx];
    const aOrder = a.sortOrder === b.sortOrder ? index + 1 : a.sortOrder;
    const bOrder = a.sortOrder === b.sortOrder ? targetIdx + 1 : b.sortOrder;

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const res1 = await contentClient.updateCourseModule(
        courseId,
        a.id,
        { expectedRevision: course.revision, title: a.title, description: a.description, sortOrder: bOrder, status: a.status },
        csrf,
      );
      const res2 = await contentClient.updateCourseModule(
        courseId,
        b.id,
        { expectedRevision: res1.courseRevision, title: b.title, description: b.description, sortOrder: aOrder, status: b.status },
        csrf,
      );
      setCourse({ ...course, revision: res2.courseRevision });
      await refreshModules();
      setNotice('تم تحديث ترتيب الأقسام.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إعادة ترتيب الأقسام.');
    } finally {
      setMutating(false);
    }
  }

  async function moveLesson(module: CourseModule, index: number, delta: -1 | 1) {
    if (!course || !canMutate || module.status === 'archived') return;
    const sorted = module.lessons.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId));
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[targetIdx];
    const aOrder = a.sortOrder === b.sortOrder ? index + 1 : a.sortOrder;
    const bOrder = a.sortOrder === b.sortOrder ? targetIdx + 1 : b.sortOrder;

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const res1 = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        a.lessonId,
        { expectedRevision: course.revision, sortOrder: bOrder, isPreview: a.isPreview },
        csrf,
      );
      const res2 = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        b.lessonId,
        { expectedRevision: res1.courseRevision, sortOrder: aOrder, isPreview: b.isPreview },
        csrf,
      );
      setCourse({ ...course, revision: res2.courseRevision });
      await refreshModules();
      setNotice('تم تحديث ترتيب الدروس.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إعادة ترتيب الدروس.');
    } finally {
      setMutating(false);
    }
  }

  return {
    selectedLessonByModule,
    setSelectedLessonByModule,
    previewByModule,
    setPreviewByModule,
    addModule,
    patchModule,
    saveModule,
    attachLesson,
    removeLesson,
    toggleLessonPreview,
    moveModule,
    moveLesson,
  };
}
