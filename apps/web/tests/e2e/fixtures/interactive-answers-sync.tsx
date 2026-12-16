import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/app/styles.css';
import { useInteractiveAnswers } from '../../../src/features/learning/useInteractiveAnswers';

const questionIds = ['q1', 'q2'];

function Harness() {
  const { answeredIds, loadingAnswers, localOnly, recordAnswer } = useInteractiveAnswers({
    accountId: 'student-1',
    canSync: true,
    courseId: 'course-1',
    lessonId: 'lesson-1',
    questionIds,
    getCsrfToken: async () => 'csrf-interactive',
  });
  return (
    <main dir="rtl" className="p-6">
      <p data-testid="loading">{String(loadingAnswers)}</p>
      <p data-testid="local-only">{String(localOnly)}</p>
      <p data-testid="answered">{answeredIds.join(',')}</p>
      <button type="button" onClick={() => recordAnswer('q1')}>تسجيل سؤال 1</button>
      <button type="button" onClick={() => recordAnswer('q2')}>تسجيل سؤال 2</button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Harness />);
