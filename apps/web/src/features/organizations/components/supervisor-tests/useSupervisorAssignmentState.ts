import { apiFetch } from '../../../../shared/api/http';
import { useState, useRef } from 'react';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { AssessmentItem } from './supervisorTestsTypes';
import { parseEndOfDayISO } from './supervisorTestsUtils';

export type SupervisorAssignmentState = ReturnType<typeof useSupervisorAssignmentState>;

export function useSupervisorAssignmentState(scope: SupervisorTestsScope, ui: SupervisorUiState) {
  const { schoolId } = scope;
  const { setFeedback, getCsrf } = ui;

  const [assignQuiz, setAssignQuiz] = useState<AssessmentItem | null>(null);

  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);

  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const [dueDate, setDueDate] = useState('');

  const [maxAttempts, setMaxAttempts] = useState<number>(2);

  const [message, setMessage] = useState('');

  const [savingAssign, setSavingAssign] = useState(false);

  const assigningRef = useRef(false);

  const handleOpenAssign = (quiz: AssessmentItem) => {
      setAssignQuiz(quiz);
      setFeedback('');
      setSelectedClassIds([]);
      setSelectedStudentIds([]);
      setDueDate(quiz.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]);
      setMaxAttempts(2);
      setMessage('');
    };

  const handleSaveAssign = async () => {
      if (!assignQuiz || assigningRef.current) return;
      if (!schoolId || (selectedClassIds.length === 0 && selectedStudentIds.length === 0)) {
        setFeedback('اختر مدرسة وفصلًا أو طالبًا قبل حفظ التكليف.');
        return;
      }
      assigningRef.current = true;
      setSavingAssign(true);
      setFeedback('');
      try {
        const csrf = await getCsrf();
        if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
        const response = await apiFetch(`/api/v1/assessments/${encodeURIComponent(assignQuiz.id)}/assignments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
          credentials: 'include',
          body: JSON.stringify({
            schoolId,
            classIds: selectedClassIds,
            userIds: selectedStudentIds,
            supervisorMessage: message,
            opensAt: new Date().toISOString(),
            closesAt: parseEndOfDayISO(dueDate),
            maxAttemptsOverride: maxAttempts,
          }),
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body?.message || body?.error?.message || 'تعذر حفظ التكليف.');
        }
        setFeedback(`✅ تم حفظ تكليف اختبار "${assignQuiz.title}" للطلاب المحددين.`);
        setAssignQuiz(null);
      } catch (cause) {
        setFeedback(cause instanceof Error ? cause.message : 'تعذر حفظ التكليف.');
      } finally {
        assigningRef.current = false;
        setSavingAssign(false);
      }
    };

  return {
    assignQuiz,
    setAssignQuiz,
    selectedClassIds,
    setSelectedClassIds,
    selectedStudentIds,
    setSelectedStudentIds,
    dueDate,
    setDueDate,
    maxAttempts,
    setMaxAttempts,
    message,
    setMessage,
    savingAssign,
    setSavingAssign,
    assigningRef,
    handleOpenAssign,
    handleSaveAssign,
  };
}
