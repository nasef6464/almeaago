import React, { useEffect, useState } from 'react';
import { contentClient } from '../../../content/api/content-client';
import type { TrainerScopeState } from './useTrainerScopeState';
import type { TrainerUiState } from './useTrainerUi';
import type { TrainerOverviewState } from './useTrainerOverviewState';
import { useAuth } from '../../../auth/state/AuthProvider';

export type TrainerCoursesState = ReturnType<typeof useTrainerCoursesState>;

export function useTrainerCoursesState(scope: TrainerScopeState, ui: TrainerUiState, overview: TrainerOverviewState) {
  const { getCsrfToken, user } = useAuth();
  const { selectedPathId, selectedSubjectId } = scope;
  const { setSubmitting, showToast, showError } = ui;
  const { loadOverview } = overview;

  const [coursesRefreshKey, setCoursesRefreshKey] = useState(0);

  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);

  const [courseSkillId, setCourseSkillId] = useState('');

  const [courseFormError, setCourseFormError] = useState('');

  useEffect(() => {
      setCourseSkillId('');
    }, [selectedSubjectId]);

  useEffect(() => {
      if (!showCreateCourseModal) return;
      setCourseFormError('');
      setCourseSkillId('');
    }, [showCreateCourseModal]);

  const [newCourseTitle, setNewCourseTitle] = useState('');

  const [newCourseDescription, setNewCourseDescription] = useState('');

  const [newCourseLevel, setNewCourseLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');

  const [newCourseDuration, setNewCourseDuration] = useState(120);

  const handleCreateCourse = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newCourseTitle.trim()) return;
      if (!selectedPathId || !selectedSubjectId || !courseSkillId) {
        setCourseFormError('اختر المسار والمادة والمهارة قبل حفظ الدورة.');
        return;
      }
      setCourseFormError('');
      setSubmitting(true);
      try {
        const csrf = await getCsrfToken();
        const { course } = await contentClient.createCourse(
          {
            pathId: selectedPathId,
            subjectId: selectedSubjectId,
            title: newCourseTitle.trim(),
            description: newCourseDescription.trim() || newCourseTitle.trim(),
            instructorName: user?.name || 'المدرب',
            durationMinutes: newCourseDuration,
            level: newCourseLevel,
            isVisible: true,
            dripContentEnabled: false,
            certificateEnabled: true,
            skillIds: [courseSkillId],
          },
          csrf,
        );
        setNewCourseTitle('');
        setNewCourseDescription('');
        setShowCreateCourseModal(false);
        setCoursesRefreshKey((k) => k + 1);
        loadOverview();
        showToast(`✅ تم إنشاء مسودة الدورة "${course.title}" وحفظها في الخادم.`);
      } catch (err) {
        showError(err, 'تعذر إنشاء الدورة التدريبية.');
      } finally {
        setSubmitting(false);
      }
    };

  return {
    coursesRefreshKey,
    setCoursesRefreshKey,
    showCreateCourseModal,
    setShowCreateCourseModal,
    courseSkillId,
    setCourseSkillId,
    courseFormError,
    setCourseFormError,
    newCourseTitle,
    setNewCourseTitle,
    newCourseDescription,
    setNewCourseDescription,
    newCourseLevel,
    setNewCourseLevel,
    newCourseDuration,
    setNewCourseDuration,
    handleCreateCourse,
  };
}
