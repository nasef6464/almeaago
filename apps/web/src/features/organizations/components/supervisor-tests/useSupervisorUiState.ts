import { useEffect, useState, useRef } from 'react';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SupervisorUiState = ReturnType<typeof useSupervisorUiState>;

export function useSupervisorUiState() {
  const { user, getCsrfToken } = useAuth();

  const [reloadTick, setReloadTick] = useState(0);

  const [feedback, setFeedback] = useState('');

  const [publicationWarning, setPublicationWarning] = useState('');

  const publicationWarningRef = useRef<HTMLDivElement>(null);

  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [composeModalOpen, setComposeModalOpen] = useState(false);

  useEffect(() => {
      if (publicationWarning) publicationWarningRef.current?.focus();
    }, [publicationWarning]);

  const getCsrf = async () => {
      try {
        return (await getCsrfToken()) || '';
      } catch {
        return '';
      }
    };

  return {
    reloadTick,
    setReloadTick,
    feedback,
    setFeedback,
    publicationWarning,
    setPublicationWarning,
    publicationWarningRef,
    createModalOpen,
    setCreateModalOpen,
    composeModalOpen,
    setComposeModalOpen,
    getCsrf,
    user,
  };
}
