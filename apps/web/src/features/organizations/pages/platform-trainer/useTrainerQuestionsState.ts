import React, { useEffect, useState } from 'react';
import { questionBankClient, type QuestionDetail, type QuestionSummary } from '../../../questionbank/api/questionbank-client';
import type { TrainerScopeState } from './useTrainerScopeState';
import type { TrainerUiState } from './useTrainerUi';
import { useAuth } from '../../../auth/state/AuthProvider';

export type TrainerQuestionsState = ReturnType<typeof useTrainerQuestionsState>;

export function useTrainerQuestionsState(scope: TrainerScopeState, ui: TrainerUiState) {
  const { getCsrfToken, user } = useAuth();
  const { taxonomy, selectedPathId, selectedSubjectId, subjectSkills } = scope;
  const { setSubmitting, setPreviewLoading, showToast, showError } = ui;

  const [questions, setQuestions] = useState<QuestionSummary[]>([]);

  const [questionsLoading, setQuestionsLoading] = useState(false);

  const [reviewNotesById, setReviewNotesById] = useState<Record<string, string>>({});

  const [previewQuestion, setPreviewQuestion] = useState<QuestionDetail | null>(null);

  const [showCreateQuestionModal, setShowCreateQuestionModal] = useState(false);

  const [newQuestionText, setNewQuestionText] = useState('');

  const [newQuestionDifficulty, setNewQuestionDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');

  const [newQuestionSkillId, setNewQuestionSkillId] = useState('');

  const [newQuestionOptions, setNewQuestionOptions] = useState(['', '', '', '']);

  const [newQuestionCorrectIdx, setNewQuestionCorrectIdx] = useState(0);

  const [newQuestionExplanation, setNewQuestionExplanation] = useState('');

  useEffect(() => {
      if (subjectSkills.length > 0 && !subjectSkills.some((sk) => sk.id === newQuestionSkillId)) {
        setNewQuestionSkillId(subjectSkills[0].id);
      }
    }, [subjectSkills, newQuestionSkillId]);

  const loadQuestions = (signal?: AbortSignal) => {
      setQuestionsLoading(true);
      questionBankClient
        .list({ page: 1, limit: 50 }, signal)
        .then((res) => {
          if (!signal?.aborted) setQuestions(res.items || []);
        })
        .catch((err) => {
          if (!signal?.aborted) showError(err, 'تعذر تحميل أسئلة المدرب.');
        })
        .finally(() => {
          if (!signal?.aborted) setQuestionsLoading(false);
        });
    };

  const handleCreateQuestion = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newQuestionText.trim() || !selectedPathId || !selectedSubjectId || !newQuestionSkillId || !user?.id) {
        return;
      }
      const filledOptions = newQuestionOptions.map((text) => ({ text: text.trim(), assetId: '' }));
      if (filledOptions.some((opt) => !opt.text)) {
        showError(null, 'يرجى تعبئة جميع الخيارات الأربعة.');
        return;
      }
      const subSkill = (taxonomy?.skills ?? []).find(
        (sk) => sk.kind === 'sub' && sk.parentSkillId === newQuestionSkillId,
      );
      const skillLinks: Array<{ skillId: string; relationType: 'main' | 'sub' }> = [
        { skillId: newQuestionSkillId, relationType: 'main' },
      ];
      if (subSkill) {
        skillLinks.push({ skillId: subSkill.id, relationType: 'sub' });
      }
      setSubmitting(true);
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.create(
          {
            questionCode: `TRN-Q-${Date.now().toString(36).toUpperCase()}`,
            ownerType: 'teacher',
            ownerId: user.id,
            assignedTeacherId: user.id,
            version: {
              pathId: selectedPathId,
              subjectId: selectedSubjectId,
              type: 'mcq',
              text: newQuestionText.trim(),
              imageAssetId: '',
              imageAlt: '',
              optionsEmbeddedInImage: false,
              correctOptionIndex: newQuestionCorrectIdx,
              explanation: newQuestionExplanation.trim(),
              hint: '',
              solvingStrategy: '',
              videoUrl: '',
              sourceMeta: {},
              aiContext: {},
              voiceExplanation: {},
              difficulty: newQuestionDifficulty,
              examType: '',
              source: 'trainer_dashboard',
              year: null,
              revisionNote: 'إنشاء من لوحة المدرب',
              options: filledOptions,
              skillLinks,
            },
          },
          csrf,
        );
        setNewQuestionText('');
        setNewQuestionOptions(['', '', '', '']);
        setNewQuestionExplanation('');
        setShowCreateQuestionModal(false);
        loadQuestions();
        showToast('✅ تم إضافة السؤال الجديد وحفظه في الخادم كمسودة.');
      } catch (err) {
        showError(err, 'تعذر حفظ السؤال.');
      } finally {
        setSubmitting(false);
      }
    };

  const handleReviewerDecision = async (q: QuestionSummary, decision: 'approved' | 'rejected') => {
      const notes = (reviewNotesById[q.id] || '').trim();
      if (decision === 'rejected' && !notes) {
        showError(null, 'أدخل سبب الإرجاع للتعديل قبل رفض السؤال.');
        return;
      }
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.workflow(q.id, q.currentVersion, decision, notes, csrf);
        showToast(decision === 'approved' ? '✅ تم اعتماد السؤال أكاديميًا' : '↩️ تم إرجاع السؤال للمؤلف للتعديل');
        loadQuestions();
      } catch (err) {
        showError(err, 'تعذر تحديث قرار المراجعة العلمية.');
      }
    };

  const toggleQuestionStatus = async (q: QuestionSummary) => {
      if (q.workflowStatus === 'approved') {
        showToast('ℹ️ السؤال معتمد ولا يمكن للمدرب تغيير حالة الاعتماد ذاتياً.');
        return;
      }
      const nextStatus: 'pending_review' | 'draft' =
        q.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.workflow(
          q.id,
          q.currentVersion || 1,
          nextStatus,
          'مراجعة المدرب',
          csrf,
        );
        loadQuestions();
        showToast(
          nextStatus === 'pending_review'
            ? '✅ تم إرسال السؤال للمراجعة والاعتماد'
            : '⚠️ تم سحب السؤال إلى المسودة',
        );
      } catch (err) {
        showError(err, 'تعذر تحديث حالة السؤال.');
      }
    };

  const handleOpenQuestionPreview = async (q: QuestionSummary) => {
      setPreviewLoading(true);
      try {
        const { question } = await questionBankClient.get(q.id);
        setPreviewQuestion(question);
      } catch {
        try {
          const { question: preview } = await questionBankClient.getApprovedQuestionPreview(q.id);
          const options = (preview.options || []).map((opt, idx) => ({
            index: opt.index ?? idx,
            text: opt.text || preview.embeddedOptionTexts?.[idx] || '',
            assetId: opt.assetId || '',
          }));
          setPreviewQuestion({
            ...q,
            currentVersion: preview.version ?? q.currentVersion,
            questionCode: preview.questionCode || q.questionCode,
            text: preview.text || q.text,
            imageUrl: preview.imageUrl || q.imageUrl,
            difficulty: preview.difficulty || q.difficulty,
            options,
            approvedBy: '',
            approvedAt: null,
            reviewerNotes: '',
            revenueSharePercentage: null,
            version: {
              version: preview.version ?? q.currentVersion,
              type: q.type,
              text: preview.text || q.text || '',
              imageAssetId: q.imageAssetId || '',
              imageUrl: preview.imageUrl || q.imageUrl || '',
              imageAlt: '',
              optionsEmbeddedInImage: Boolean(q.optionsEmbeddedInImage),
              correctOptionIndex: null,
              explanation: '',
              hint: '',
              solvingStrategy: '',
              videoUrl: '',
              sourceMeta: {},
              aiContext: {},
              voiceExplanation: {},
              difficulty: preview.difficulty || q.difficulty,
              examType: q.examType,
              source: q.source,
              year: q.year,
              revisionNote: '',
            },
            skillLinks: [],
          });
        } catch (err) {
          showError(err, 'تعذر تحميل تفاصيل السؤال للمعاينة.');
        }
      } finally {
        setPreviewLoading(false);
      }
    };

  const handleDeleteQuestion = async (q: QuestionSummary) => {
      try {
        const csrf = await getCsrfToken();
        await questionBankClient.deleteQuestion(q.id, csrf);
        setQuestions((prev) => prev.filter((item) => item.id !== q.id));
        showToast('🗑️ تم حذف السؤال من بنك المدرب.');
      } catch (err) {
        showError(err, 'تعذر حذف السؤال.');
      }
    };

  return {
    questions,
    setQuestions,
    questionsLoading,
    setQuestionsLoading,
    reviewNotesById,
    setReviewNotesById,
    previewQuestion,
    setPreviewQuestion,
    showCreateQuestionModal,
    setShowCreateQuestionModal,
    newQuestionText,
    setNewQuestionText,
    newQuestionDifficulty,
    setNewQuestionDifficulty,
    newQuestionSkillId,
    setNewQuestionSkillId,
    newQuestionOptions,
    setNewQuestionOptions,
    newQuestionCorrectIdx,
    setNewQuestionCorrectIdx,
    newQuestionExplanation,
    setNewQuestionExplanation,
    loadQuestions,
    handleCreateQuestion,
    handleReviewerDecision,
    toggleQuestionStatus,
    handleOpenQuestionPreview,
    handleDeleteQuestion,
  };
}
