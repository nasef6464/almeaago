import { normalizeQuestionDifficulty } from '../../../shared/questionDifficulty';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomQuestionSummary } from '../../classroom/api/classroom-types';
import { questionBankClient, QuestionBankRequestError, type ApprovedQuestionPreview, type ClassroomPreparedTemplate, type QuestionDetail } from '../../questionbank/api/questionbank-client';

export type QuestionPreview =
  | { kind: 'staff'; question: QuestionDetail }
  | { kind: 'published'; question: ApprovedQuestionPreview };

export function usePreparedQuestions({ schoolId, classId, subjectId }: { schoolId: string; classId: string; subjectId: string }) {
  const { getCsrfToken, user } = useAuth();
  const actorScope = JSON.stringify([user?.id, user?.role, user?.status, user?.roles, schoolId, classId, subjectId]);
  const currentScope = useRef(actorScope);
  currentScope.current = actorScope;
  const previewRequest = useRef<AbortController | null>(null);
  const [questions, setQuestions] = useState<ClassroomQuestionSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [challengeIds, setChallengeIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [questionsError, setQuestionsError] = useState('');
  const [reloadQuestionsTick, setReloadQuestionsTick] = useState(0);
  const [templates, setTemplates] = useState<ClassroomPreparedTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState('');
  const [newTemplateTitle, setNewTemplateTitle] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingTemplateId, setDeletingTemplateId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [actionError, setActionError] = useState('');
  const [previewState, setPreviewState] = useState<{ scope: string; result: QuestionPreview } | null>(null);
  const [previewPendingScope, setPreviewPendingScope] = useState<string | null>(null);
  const previewQuestion = previewState?.scope === actorScope ? previewState.result : null;
  const previewLoading = previewPendingScope === actorScope;

  const closePreview = () => {
    previewRequest.current?.abort();
    previewRequest.current = null;
    setPreviewPendingScope(null);
    setPreviewState(null);
  };

  const handleCopyQuestion = async (q: ClassroomQuestionSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    setActionError('');
    setFeedback('');
    try {
      await navigator.clipboard.writeText(q.text || q.id);
      setFeedback('تم نسخ السؤال إلى الحافظة.');
    } catch {
      setActionError('تعذر نسخ السؤال إلى الحافظة.');
    }
  };

  const handlePreview = async (q: ClassroomQuestionSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    closePreview();
    if (!user?.id || !schoolId || !classId || !subjectId || !Number.isInteger(q.version) || q.version < 1) return;
    const controller = new AbortController();
    previewRequest.current = controller;
    const stillCurrent = () => !controller.signal.aborted && previewRequest.current === controller && currentScope.current === actorScope;
    setPreviewPendingScope(actorScope);
    setActionError('');
    try {
      let staff: QuestionDetail | undefined;
      try {
        staff = (await questionBankClient.get(q.id, controller.signal)).question;
      } catch (err) {
        if (!stillCurrent()) return;
        // Only the approved projection is an authorized fallback. Other
        // errors (authentication, timeout, service failure) stay visible.
        if (!(err instanceof QuestionBankRequestError) || ![403, 404].includes(err.status)) throw err;
      }
      if (!stillCurrent()) return;
      if (staff?.id === q.id && staff.subjectId === subjectId && staff.currentVersion === q.version &&
          staff.workflowStatus === 'approved' && staff.version?.version === q.version) {
        setPreviewState({ scope: actorScope, result: { kind: 'staff', question: staff } });
      } else {
        const { question } = await questionBankClient.getApprovedQuestionPreview(q.id, controller.signal);
        if (!stillCurrent()) return;
        if (question.id !== q.id || question.subjectId !== subjectId || question.version !== q.version) {
          throw new Error('تغيّر إصدار السؤال أو مادته؛ أعد تحميل قائمة الأسئلة.');
        }
        setPreviewState({ scope: actorScope, result: { kind: 'published', question } });
      }
    } catch (err) {
      if (stillCurrent()) setActionError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل السؤال للمعاينة.');
    } finally {
      if (stillCurrent()) {
        previewRequest.current = null;
        setPreviewPendingScope(null);
      }
    }
  };

  useEffect(() => {
    closePreview();
    setSelectedIds([]);
    setChallengeIds([]);
    setActionError('');
    setFeedback('');
    return () => previewRequest.current?.abort();
  }, [actorScope]);

  useEffect(() => {
    if (!schoolId) {
      setTemplates([]);
      return;
    }
    const controller = new AbortController();
    setTemplates([]);
    setTemplatesLoading(true);
    setTemplatesError('');
    questionBankClient
      .listClassroomTemplates(schoolId, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setTemplates(res.templates);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setTemplates([]);
          setTemplatesError(err instanceof Error ? err.message : 'تعذر تحميل حزم التحضير المحفوظة.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTemplatesLoading(false);
        }
      });
    return () => controller.abort();
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId || !classId || !subjectId) {
      setQuestions([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setQuestionsError('');
    classroomClient
      .questions(
        {
          schoolId,
          classId,
          subjectId,
          search,
          limit: 40,
        },
        controller.signal,
      )
      .then((res) => {
        if (!controller.signal.aborted) {
          setQuestions(res.items || []);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setQuestions([]);
          setQuestionsError(err instanceof Error ? err.message : 'تعذر تحميل أسئلة المادة المعتمدة.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [schoolId, classId, subjectId, search, reloadQuestionsTick]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        setChallengeIds((cPrev) => cPrev.filter((cId) => cId !== id));
        return prev.filter((i) => i !== id);
      }
      return prev.length < 10 ? [...prev, id] : prev;
    });
  };

  const toggleChallenge = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!selectedIds.includes(id)) return;
    setChallengeIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleSaveTemplate = async () => {
    if (!newTemplateTitle.trim() || selectedIds.length === 0 || !schoolId || savingTemplate) return;
    setSavingTemplate(true);
    setActionError('');
    setFeedback('');
    try {
      const csrf = await getCsrfToken();
      const validChallenges = challengeIds.filter((id) => selectedIds.includes(id));
      const { template } = await questionBankClient.createClassroomTemplate(
        {
          schoolId,
          title: newTemplateTitle.trim(),
          questionIds: [...selectedIds],
          challengeIds: validChallenges,
        },
        csrf,
      );
      setTemplates((prev) => [template, ...prev]);
      setNewTemplateTitle('');
      setShowSaveModal(false);
      setFeedback(`✅ تم حفظ حزمة "${template.title}" في الخادم بنجاح!`);
      setTimeout(() => setFeedback(''), 4000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حفظ حزمة التحضير في الخادم.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (deletingTemplateId) return;
    setDeletingTemplateId(id);
    setActionError('');
    try {
      const csrf = await getCsrfToken();
      await questionBankClient.deleteClassroomTemplate(id, csrf);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      setFeedback('🗑️ تم حذف حزمة التحضير من الخادم.');
      setTimeout(() => setFeedback(''), 3000);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف حزمة التحضير.');
    } finally {
      setDeletingTemplateId('');
    }
  };

  const handleApplyTemplate = (tpl: ClassroomPreparedTemplate) => {
    setSelectedIds(tpl.questionIds);
    setChallengeIds(tpl.challengeIds);
    setActionError('');
    setFeedback(`✅ تم تطبيق حزمة "${tpl.title}" وتحديد أسئلتها (${tpl.questionIds.length} أسئلة)!`);
    setTimeout(() => setFeedback(''), 4000);
  };

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (difficultyFilter !== 'all' && normalizeQuestionDifficulty(q.difficulty) !== difficultyFilter) return false;
      return true;
    });
  }, [questions, difficultyFilter]);

  return {
    selectedIds, challengeIds, search, setSearch, difficultyFilter,
    setDifficultyFilter, loading, questionsError, setReloadQuestionsTick, templates,
    templatesLoading, templatesError, newTemplateTitle, setNewTemplateTitle, showSaveModal,
    setShowSaveModal, savingTemplate, deletingTemplateId, feedback, actionError,
    previewQuestion, closePreview, previewLoading, handleCopyQuestion, handlePreview,
    toggleSelect, toggleChallenge, handleSaveTemplate, handleDeleteTemplate, handleApplyTemplate,
    filteredQuestions,
  };
}
