import { useEffect, useState, useRef } from 'react';
import { assessmentClient } from '../../../assessment/api/assessment-client';
import { questionBankClient } from '../../../questionbank/api/questionbank-client';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { AssessmentItem } from './supervisorTestsTypes';

export type SupervisorPreviewState = ReturnType<typeof useSupervisorPreviewState>;

export function useSupervisorPreviewState(scope: SupervisorTestsScope, ui: SupervisorUiState) {
  const { schoolListReadOnly } = scope;
  const { setFeedback } = ui;

  const [previewQuiz, setPreviewQuiz] = useState<AssessmentItem | null>(null);

  const [previewLoading, setPreviewLoading] = useState(false);

  const previewControllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
      previewControllerRef.current?.abort();
    }, []);

  const handleOpenPreview = async (quiz: AssessmentItem) => {
      if (schoolListReadOnly) {
        setFeedback('تفاصيل وأسئلة اختبار المدرسة من صلاحيات الإدارة.');
        return;
      }
      previewControllerRef.current?.abort();
      const controller = new AbortController();
      previewControllerRef.current = controller;
      setPreviewLoading(true);
      setFeedback('');
      try {
        const { assessment } = await assessmentClient.get(quiz.id, controller.signal);
        if (controller.signal.aborted) return;
        const qPlacements = assessment.questions.slice(0, 5);
        const sampleQuestions = await Promise.all(
          qPlacements.map(async (placement, idx) => {
            try {
              const { question } = await questionBankClient.get(placement.questionId, controller.signal);
              return {
                id: placement.questionId,
                number: idx + 1,
                skill: question.difficulty || 'معتمد',
                text: question.text || question.version?.text || 'سؤال مصور',
                options: question.options.map((opt) => opt.text || `خيار ${opt.index + 1}`),
                learnerPresentation: question.learnerPresentation,
                correctIndex: question.version?.correctOptionIndex ?? -1,
                successRate: 0,
              };
            } catch {
              if (controller.signal.aborted) {
                throw new DOMException('Aborted', 'AbortError');
              }
              try {
                const { question } = await questionBankClient.getApprovedQuestionPreview(placement.questionId, controller.signal);
                return {
                  id: placement.questionId,
                  number: idx + 1,
                  skill: question.difficulty || 'معتمد',
                  text: question.text || 'سؤال مصور',
                  options: question.options.map((opt, optIdx) => opt.text || question.embeddedOptionTexts?.[optIdx] || `خيار ${opt.index + 1}`),
                  learnerPresentation: question.learnerPresentation,
                  correctIndex: -1,
                  successRate: 0,
                };
              } catch {
                if (controller.signal.aborted) {
                  throw new DOMException('Aborted', 'AbortError');
                }
                return {
                  id: placement.questionId,
                  number: idx + 1,
                  skill: 'معتمد',
                  text: `سؤال #${placement.questionId}`,
                  options: [],
                  correctIndex: -1,
                  successRate: 0,
                };
              }
            }
          }),
        );
        if (controller.signal.aborted) return;
        setPreviewQuiz({
          ...quiz,
          durationMinutes:
            assessment.version?.timeLimitSeconds != null
              ? Math.ceil(assessment.version.timeLimitSeconds / 60)
              : quiz.durationMinutes,
          totalQuestions: assessment.questions.length,
          sampleQuestions,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setFeedback(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل الاختبار للمعاينة.');
      } finally {
        if (previewControllerRef.current === controller) {
          setPreviewLoading(false);
        }
      }
    };

  return {
    previewQuiz,
    setPreviewQuiz,
    previewLoading,
    setPreviewLoading,
    previewControllerRef,
    handleOpenPreview,
  };
}
