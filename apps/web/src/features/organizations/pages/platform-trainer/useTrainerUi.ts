import { useState } from 'react';

export type TrainerUiState = ReturnType<typeof useTrainerUi>;

export function useTrainerUi() {
  const [activeTab, setActiveTab] = useState<
      'overview' | 'courses' | 'live-sessions' | 'quizzes' | 'questions' | 'skills' | 'qa'
    >('overview');

  const [feedback, setFeedback] = useState('');

  const [errorBanner, setErrorBanner] = useState('');

  const [previewLoading, setPreviewLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const showToast = (msg: string) => {
      setErrorBanner('');
      setFeedback(msg);
    };

  const showError = (err: unknown, fallback: string) => {
      setFeedback('');
      setErrorBanner(err instanceof Error && err.message ? err.message : fallback);
    };

  return {
    activeTab,
    setActiveTab,
    feedback,
    setFeedback,
    errorBanner,
    setErrorBanner,
    previewLoading,
    setPreviewLoading,
    submitting,
    setSubmitting,
    showToast,
    showError,
  };
}
