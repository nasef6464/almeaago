import { useState } from 'react';
import { reportingClient } from '../../../reporting/api/reporting-client';
import type { TrainerOverview } from '../../../reporting/api/reporting-types';

export type TrainerOverviewState = ReturnType<typeof useTrainerOverviewState>;

export function useTrainerOverviewState() {
  const [overview, setOverview] = useState<TrainerOverview | null>(null);

  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');

  const loadOverview = (signal?: AbortSignal) => {
      setOverviewLoading(true);
      setOverviewError('');
      reportingClient
        .trainerOverview(signal)
        .then((res) => {
          if (!signal?.aborted) setOverview(res);
        })
        .catch((err: unknown) => {
          if (signal?.aborted) return;
          setOverview(null);
          setOverviewError(
            err instanceof Error && err.message
              ? err.message
              : 'تعذر تحميل نظرة المدرب العامة.',
          );
        })
        .finally(() => {
          if (!signal?.aborted) setOverviewLoading(false);
        });
    };

  return {
    overview,
    setOverview,
    overviewLoading,
    setOverviewLoading,
    overviewError,
    loadOverview,
  };
}
