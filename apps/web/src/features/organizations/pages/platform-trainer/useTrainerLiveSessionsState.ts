import React, { useEffect, useMemo, useState } from 'react';
import { contentClient } from '../../../content/api/content-client';
import type { LessonSummary, LessonType } from '../../../content/api/content-types';
import type { TrainerScopeState } from './useTrainerScopeState';
import type { TrainerUiState } from './useTrainerUi';
import { LIVE_LESSON_TYPES } from './trainerDashboardUtils';
import { useTrainerDirectory } from './useTrainerDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

async function fetchLiveLessons(filters: Parameters<typeof contentClient.lessons>[0], signal: AbortSignal) {
  const result = await contentClient.lessons({ ...filters, lessonType: 'live' }, signal);
  // An older API may ignore lessonType. Do not present a mixed page as a live directory.
  if (result.lessonType !== 'live' || !Array.isArray(result.items) || result.items.some(item => !LIVE_LESSON_TYPES.has(item.type as LessonType))) {
    throw new Error('Unexpected lesson type');
  }
  return result;
}

export type TrainerLiveSessionsState = ReturnType<typeof useTrainerLiveSessionsState>;

export function useTrainerLiveSessionsState(scope: TrainerScopeState, ui: TrainerUiState) {
  const { getCsrfToken, user } = useAuth();
  const { trainerScope, taxonomy, selectedPathId, selectedSubjectId, scopedPaths } = scope;
  const { setSubmitting, showToast, showError } = ui;

  const directory = useTrainerDirectory(!!user?.id && ui.activeTab === 'live-sessions', fetchLiveLessons);
  const { items: liveLessons, controls: liveDirectory } = directory;
  const loadLiveLessons = liveDirectory.refresh;

  const [showScheduleLiveModal, setShowScheduleLiveModal] = useState(false);

  const [sessionPathId, setSessionPathId] = useState('');

  const [sessionSubjectId, setSessionSubjectId] = useState('');

  const [sessionSkillId, setSessionSkillId] = useState('');

  const [sessionFormError, setSessionFormError] = useState('');

  const sessionSubjects = useMemo(() => {
      const all = (taxonomy?.subjects ?? []).filter((s) => !sessionPathId || s.pathId === sessionPathId);
      if (!trainerScope || trainerScope.subjectIds.length === 0) return all;
      const allowed = new Set(trainerScope.subjectIds);
      const filtered = all.filter((s) => allowed.has(s.id));
      return filtered.length > 0 ? filtered : all;
    }, [taxonomy?.subjects, sessionPathId, trainerScope]);

  useEffect(() => {
      if (!showScheduleLiveModal) return;
      setSessionFormError('');
      setSessionSkillId('');
      setSessionPathId((prev) =>
        scopedPaths.some((p) => p.id === prev)
          ? prev
          : selectedPathId && scopedPaths.some((p) => p.id === selectedPathId)
            ? selectedPathId
            : scopedPaths[0]?.id || '',
      );
    }, [showScheduleLiveModal, scopedPaths, selectedPathId]);

  useEffect(() => {
      if (!showScheduleLiveModal) return;
      setSessionSubjectId((prev) =>
        sessionSubjects.some((s) => s.id === prev)
          ? prev
          : selectedSubjectId && sessionSubjects.some((s) => s.id === selectedSubjectId)
            ? selectedSubjectId
            : sessionSubjects[0]?.id || '',
      );
    }, [showScheduleLiveModal, sessionSubjects, selectedSubjectId]);

  const sessionSkills = useMemo(
      () => (taxonomy?.skills ?? []).filter((sk) => (!sessionSubjectId || sk.subjectId === sessionSubjectId) && sk.kind === 'main'),
      [taxonomy?.skills, sessionSubjectId],
    );

  const [newSessionTitle, setNewSessionTitle] = useState('');

  const [newSessionType, setNewSessionType] = useState<'zoom' | 'google_meet' | 'teams' | 'live_youtube'>('zoom');

  const [newSessionMeetingUrl, setNewSessionMeetingUrl] = useState('');

  const [newSessionMeetingAt, setNewSessionMeetingAt] = useState('');

  const [newSessionDuration, setNewSessionDuration] = useState(60);

  const handleScheduleLiveSession = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newSessionTitle.trim()) return;
      if (!sessionPathId || !sessionSubjectId || !sessionSkillId) {
        setSessionFormError('اختر المسار والمادة والمهارة قبل تأكيد الجدولة.');
        return;
      }
      setSessionFormError('');
      setSubmitting(true);
      try {
        const csrf = await getCsrfToken();
        const { lesson } = await contentClient.createLesson(
          {
            pathId: sessionPathId,
            subjectId: sessionSubjectId,
            title: newSessionTitle.trim(),
            description: newSessionTitle.trim(),
            type: newSessionType,
            contentText: '',
            durationSeconds: Math.max(60, newSessionDuration * 60),
            videoUrl: '',
            videoSource: '',
            meetingUrl: newSessionMeetingUrl.trim(),
            meetingAt: newSessionMeetingAt ? new Date(newSessionMeetingAt).toISOString() : null,
            recordingUrl: '',
            joinInstructions: '',
            showRecording: false,
            isVisible: true,
            isLocked: false,
            skillIds: [sessionSkillId],
            assetIds: [],
          },
          csrf,
        );
        setNewSessionTitle('');
        setNewSessionMeetingUrl('');
        setNewSessionMeetingAt('');
        setShowScheduleLiveModal(false);
        directory.reset();
        showToast(`✅ تم جدولة اللقاء "${lesson.title}" وحفظه كمسودة.`);
      } catch (err) {
        showError(err, 'تعذر جدولة اللقاء المباشر.');
      } finally {
        setSubmitting(false);
      }
    };

  const handleLessonWorkflow = async (lesson: LessonSummary) => {
      if (lesson.workflowStatus === 'approved') {
        showToast('ℹ️ اللقاء معتمد من الإدارة ولا يمكن للمدرب تغيير اعتماده ذاتياً.');
        return;
      }
      const nextStatus: 'pending_review' | 'draft' =
        lesson.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
      try {
        const csrf = await getCsrfToken();
        await contentClient.lessonWorkflow(
          lesson.id,
          lesson.revision,
          nextStatus,
          'تحديث من لوحة المدرب',
          csrf,
        );
        loadLiveLessons();
        showToast(
          nextStatus === 'pending_review'
            ? `✅ تم إرسال اللقاء "${lesson.title}" للمراجعة والاعتماد`
            : `⚠️ تم سحب اللقاء "${lesson.title}" إلى المسودة`,
        );
      } catch (err) {
        showError(err, 'تعذر تحديث حالة اللقاء.');
      }
    };

  const handleDeleteLesson = async (lesson: LessonSummary) => {
      try {
        const csrf = await getCsrfToken();
        await contentClient.deleteRecord('lesson', lesson.id, csrf);
        loadLiveLessons();
        showToast(`🗑️ تم حذف اللقاء "${lesson.title}".`);
      } catch (err) {
        showError(err, 'تعذر حذف اللقاء المباشر.');
      }
    };

  return {
    liveLessons,
    liveDirectory,
    showScheduleLiveModal,
    setShowScheduleLiveModal,
    sessionPathId,
    setSessionPathId,
    sessionSubjectId,
    setSessionSubjectId,
    sessionSkillId,
    setSessionSkillId,
    sessionFormError,
    setSessionFormError,
    sessionSubjects,
    sessionSkills,
    newSessionTitle,
    setNewSessionTitle,
    newSessionType,
    setNewSessionType,
    newSessionMeetingUrl,
    setNewSessionMeetingUrl,
    newSessionMeetingAt,
    setNewSessionMeetingAt,
    newSessionDuration,
    setNewSessionDuration,
    loadLiveLessons,
    handleScheduleLiveSession,
    handleLessonWorkflow,
    handleDeleteLesson,
  };
}
