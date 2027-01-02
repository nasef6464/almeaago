import React, { useEffect, useMemo, useState } from 'react';
import { assessmentClient } from '../../../assessment/api/assessment-client';
import type { AssessmentDetail, AssessmentSummary, AssessmentWorkflowStatus } from '../../../assessment/api/assessment-types';
import type { TrainerUiState } from './useTrainerUi';
import type { TrainerScopeState } from './useTrainerScopeState';
import { resolveTrainerAssessmentScope } from './trainerAssessmentScope';
import { useAuth } from '../../../auth/state/AuthProvider';
import { fetchAllPages } from '../../../../shared/fetchAllPages';

export type TrainerQuizzesState = ReturnType<typeof useTrainerQuizzesState>;

export function useTrainerQuizzesState(scope: TrainerScopeState, ui: TrainerUiState) {
  const { getCsrfToken, user } = useAuth();
  const { setSubmitting, setPreviewLoading, showToast, showError } = ui;
  const { selectedPathId, selectedSubjectId, trainerScope, taxonomy } = scope;

  const [quizzes, setQuizzes] = useState<AssessmentSummary[]>([]);

  const [quizzesLoading, setQuizzesLoading] = useState(false);
  const [quizzesTruncated, setQuizzesTruncated] = useState(false);

  const [previewQuiz, setPreviewQuiz] = useState<AssessmentDetail | null>(null);
  const [editingQuiz, setEditingQuiz] = useState<AssessmentSummary | null>(null);

  const [quizFormError, setQuizFormError] = useState('');

  const [showCreateQuizModal, setShowCreateQuizModal] = useState(false);

  useEffect(() => {
      if (!showCreateQuizModal) return;
      setQuizFormError('');
    }, [showCreateQuizModal]);

  const [newQuizTitle, setNewQuizTitle] = useState('');

  const [newQuizKind, setNewQuizKind] = useState<'practice' | 'exam' | 'mock'>('exam');

  const [newQuizPassingScore, setNewQuizPassingScore] = useState(60);

  const [newQuizTimeMinutes, setNewQuizTimeMinutes] = useState(30);

  const [quizPathChoice, setQuizPathChoice] = useState('');
  const [quizSubjectChoice, setQuizSubjectChoice] = useState('');
  const normalScope = useMemo(() => resolveTrainerAssessmentScope(taxonomy, trainerScope), [taxonomy, trainerScope]);
  const mockScope = useMemo(() => resolveTrainerAssessmentScope(taxonomy, trainerScope, true), [taxonomy, trainerScope]);
  const canCreateMock = mockScope.paths.length > 0;
  const quizScope = newQuizKind === 'mock' ? mockScope : normalScope;
  const quizPathId = quizScope.paths.some(p => p.id === quizPathChoice) ? quizPathChoice
    : quizScope.paths.some(p => p.id === selectedPathId) ? selectedPathId : quizScope.paths[0]?.id || '';
  const quizSubjects = quizScope.subjects.filter(subject => subject.pathId === quizPathId);
  const quizSubjectId = quizSubjects.some(s => s.id === quizSubjectChoice) ? quizSubjectChoice
    : quizSubjects.some(s => s.id === selectedSubjectId) ? selectedSubjectId : quizSubjects[0]?.id || '';
  const canCreateQuiz = !!quizPathId && !!quizSubjectId && (newQuizKind !== 'mock' || canCreateMock);
  function setQuizPathId(id: string) {
    setQuizPathChoice(id);
    setQuizSubjectChoice('');
    setQuizFormError('');
  }
  useEffect(() => {
    if (!showCreateQuizModal) { setQuizPathChoice(''); setQuizSubjectChoice(''); }
    if (newQuizKind === 'mock' && !canCreateMock) setNewQuizKind('exam');
  }, [showCreateQuizModal, canCreateMock, newQuizKind]);


  const loadQuizzes = (signal?: AbortSignal) => {
      setQuizzesLoading(true);
      fetchAllPages((page) => assessmentClient.list({ page, limit: 50 }, signal), { limit: 50 })
        .then((res) => {
          if (!signal?.aborted) { setQuizzes(res.items); setQuizzesTruncated(res.truncated); }
        })
        .catch((err) => {
          if (!signal?.aborted) showError(err, 'تعذر تحميل قائمة الاختبارات.');
        })
        .finally(() => {
          if (!signal?.aborted) setQuizzesLoading(false);
        });
    };

  const handleCreateQuiz = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newQuizTitle.trim() || !user?.id) return;
      if (!canCreateQuiz) {
        setQuizFormError('اختر مسارًا ومادة مسندين إليك. المحاكي يحتاج صلاحية المسار بالكامل.');
        return;
      }
      setQuizFormError('');
      setSubmitting(true);
      try {
        const csrf = await getCsrfToken();
        const isMock = newQuizKind === 'mock';
        const path = quizScope.paths.find(p => p.id === quizPathId);
        const category = path?.code.toUpperCase().includes('TAHSILI') || path?.name.includes('تحصيلي') ? 'tahsili'
          : path?.code.toUpperCase().includes('QUDRAT') || path?.name.includes('قدرات') ? 'qudrat' : 'specialized';
        const code = `TRN-${Date.now().toString(36).toUpperCase()}`;
        const createUuid = () => {
          if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
          const bytes = new Uint8Array(16);
          if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
          else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
          bytes[6] = (bytes[6] & 0x0f) | 0x40;
          bytes[8] = (bytes[8] & 0x3f) | 0x80;
          const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
          return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        };
        const sectionId = isMock ? createUuid() : '';
        const { assessment } = await assessmentClient.create(
          {
            code,
            ownerType: 'teacher',
            ownerUserId: user.id,
            ownerSchoolId: '',
            assignedTeacherId: user.id,
            isVisible: true,
            version: {
              version: 1,
              accessType: 'private',
              title: newQuizTitle.trim(),
              description: '',
              pathId: quizPathId,
              subjectId: isMock ? '' : quizSubjectId,
              kind: isMock ? 'mock' : 'normal',
              normalMode: isMock ? '' : newQuizKind,
              showExplanations: true,
              showAnswers: true,
              showResultsReport: true,
              returnToSourceOnFinish: true,
              maxAttempts: 3,
              passingScore: newQuizPassingScore,
              timeLimitSeconds: newQuizTimeMinutes > 0 ? newQuizTimeMinutes * 60 : null,
              randomizeQuestions: true,
              randomizeOptions: false,
              showProgressBar: true,
              requireAnswerBeforeNext: false,
              allowQuestionReview: true,
              optionLayout: 'auto',
              mockCategory: isMock ? category : '',
              mockTargetScore: isMock ? newQuizPassingScore : null,
              mockStrictSectionLock: isMock ? false : null,
              mockPresentationMode: isMock ? 'flexible' : '',
              presentation: {},
              revisionNote: 'إنشاء من لوحة المدرب',
            },
            sections: isMock
              ? [
                  {
                    id: sectionId,
                    title: newQuizTitle.trim(),
                    subjectId: quizSubjectId,
                    sortOrder: 0,
                    timeLimitSeconds: newQuizTimeMinutes > 0 ? newQuizTimeMinutes * 60 : null,
                    domain: 'general',
                    strictLock: false,
                  },
                ]
              : [],
            questions: [],
          },
          csrf,
        );
        setNewQuizTitle('');
        setShowCreateQuizModal(false);
        setEditingQuiz(assessment);
        loadQuizzes();
        showToast(`✅ تم إنشاء الاختبار "${newQuizTitle.trim()}" كمسودة في الخادم.`);
      } catch (err) {
        showError(err, 'تعذر إنشاء الاختبار.');
      } finally {
        setSubmitting(false);
      }
    };

  const toggleQuizStatus = async (quiz: AssessmentSummary) => {
      if (quiz.workflowStatus === 'approved') {
        showToast('ℹ️ الاختبار معتمد من الإدارة ولا يمكن للمدرب تعديل اعتماده ذاتياً.');
        return;
      }
      const nextStatus: AssessmentWorkflowStatus =
        quiz.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
      try {
        const csrf = await getCsrfToken();
        await assessmentClient.workflow(
          quiz.id,
          quiz.revision || 1,
          nextStatus,
          'تحديث الحالة من لوحة المدرب',
          csrf,
        );
        loadQuizzes();
        showToast(
          nextStatus === 'pending_review'
            ? `✅ تم إرسال الاختبار "${quiz.title}" للمراجعة والاعتماد`
            : `⚠️ تم سحب الاختبار "${quiz.title}" إلى المسودة`,
        );
      } catch (err) {
        showError(err, 'تعذر تحديث حالة الاختبار.');
      }
    };

  const handleOpenQuizPreview = async (quizId: string) => {
      setPreviewLoading(true);
      try {
        const { assessment } = await assessmentClient.get(quizId);
        setPreviewQuiz(assessment);
      } catch (err) {
        showError(err, 'تعذر تحميل تفاصيل الاختبار.');
      } finally {
        setPreviewLoading(false);
      }
    };

  const handleDeleteQuiz = async (quiz: AssessmentSummary) => {
      try {
        const csrf = await getCsrfToken();
        await assessmentClient.deleteAssessment(quiz.id, csrf);
        setQuizzes((prev) => prev.filter((item) => item.id !== quiz.id));
        showToast(`🗑️ تم حذف الاختبار "${quiz.title}".`);
      } catch (err) {
        showError(err, 'تعذر حذف الاختبار.');
      }
    };

  return {
    quizzes,
    setQuizzes,
    quizzesLoading,
    quizzesTruncated,
    setQuizzesLoading,
    previewQuiz,
    setPreviewQuiz,
    editingQuiz,
    setEditingQuiz,
    quizFormError,
    setQuizFormError,
    showCreateQuizModal,
    setShowCreateQuizModal,
    newQuizTitle,
    setNewQuizTitle,
    newQuizKind,
    setNewQuizKind,
    canCreateMock,
    canCreateQuiz,
    quizScope,
    quizPathId,
    setQuizPathId,
    quizSubjects,
    quizSubjectId,
    setQuizSubjectChoice,
    newQuizPassingScore,
    setNewQuizPassingScore,
    newQuizTimeMinutes,
    setNewQuizTimeMinutes,
    loadQuizzes,
    handleCreateQuiz,
    toggleQuizStatus,
    handleOpenQuizPreview,
    handleDeleteQuiz,
  };
}
