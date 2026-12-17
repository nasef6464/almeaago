import { useState } from 'react';
import { reportingClient } from '../../../reporting/api/reporting-client';
import type { TrainerOverview } from '../../../reporting/api/reporting-types';

export type TrainerOverviewState = ReturnType<typeof useTrainerOverviewState>;

export function useTrainerOverviewState() {
  const [overview, setOverview] = useState<TrainerOverview | null>(null);

  const [overviewLoading, setOverviewLoading] = useState(false);

  const loadOverview = (signal?: AbortSignal) => {
      setOverviewLoading(true);
      reportingClient
        .trainerOverview(signal)
        .then((res) => {
          if (!signal?.aborted) setOverview(res);
        })
        .catch(() => {
          if (!signal?.aborted) setOverview(null);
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
    loadOverview,
  };
}
