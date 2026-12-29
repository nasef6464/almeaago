import { normalizeQuestionDifficulty } from '../../../shared/questionDifficulty';
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomQuestionSummary } from '../../classroom/api/classroom-types';
import { questionBankClient, type ClassroomPreparedTemplate, type QuestionDetail } from '../../questionbank/api/questionbank-client';

type QuestionPreview = Pick<QuestionDetail, 'id' | 'questionCode' | 'currentVersion' | 'workflowStatus' | 'text' | 'imageUrl' | 'difficulty' | 'options' | 'learnerPresentation'> &
  Partial<Pick<QuestionDetail, 'version'>>;

export function usePreparedQuestions({ schoolId, classId, subjectId }: { schoolId: string; classId: string; subjectId: string }) {
  const { getCsrfToken } = useAuth();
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
  const [previewQuestion, setPreviewQuestion] = useState<QuestionPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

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
    setPreviewLoading(true);
    setActionError('');
    try {
      try {
        const res = await questionBankClient.get(q.id);
        setPreviewQuestion(res.question);
      } catch {
        const { question } = await questionBankClient.getApprovedQuestionPreview(q.id);
        setPreviewQuestion({
          ...question,
          currentVersion: question.version ?? q.version,
          workflowStatus: 'approved',
          version: undefined,
          options: (question.options ?? []).map(option => ({
            ...option, text: option.text || question.embeddedOptionTexts?.[option.index] || '',
          })),
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل السؤال للمعاينة.');
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    setSelectedIds([]);
    setChallengeIds([]);
    setActionError('');
    setFeedback('');
  }, [schoolId, classId, subjectId]);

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
    previewQuestion, setPreviewQuestion, previewLoading, handleCopyQuestion, handlePreview,
    toggleSelect, toggleChallenge, handleSaveTemplate, handleDeleteTemplate, handleApplyTemplate,
    filteredQuestions,
  };
}
