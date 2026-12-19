import { useEffect, useState } from 'react';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { ReportingOverview } from '../../reporting/api/reporting-types';

type OverviewSnapshot = {
  schoolId: string;
  report: ReportingOverview | null;
  error: string;
};

export function useSupervisorOverviewReport({
  schoolId,
  authorized,
  active,
}: {
  schoolId: string;
  authorized: boolean;
  active: boolean;
}) {
  const [snapshot, setSnapshot] = useState<OverviewSnapshot | null>(null);
  const [busySchoolId, setBusySchoolId] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!schoolId || !authorized || !active) {
      setSnapshot(null);
      setBusySchoolId('');
      return;
    }

    const controller = new AbortController();
    setSnapshot(null);
    setBusySchoolId(schoolId);

    reportingClient
      .overview({ schoolId }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setSnapshot({ schoolId, report: res, error: '' });
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setSnapshot({
          schoolId,
          report: null,
          error: cause instanceof Error ? cause.message : 'تعذر تحميل ملخص التقارير',
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setBusySchoolId((current) => (current === schoolId ? '' : current));
        }
      });

    return () => controller.abort();
  }, [schoolId, authorized, active, reloadCount]);

  const currentSnapshot = snapshot?.schoolId === schoolId ? snapshot : null;

  return {
    overviewReport: currentSnapshot?.report ?? null,
    overviewBusy: Boolean(schoolId && authorized && active && busySchoolId === schoolId),
    overviewError: currentSnapshot?.error ?? '',
    retryOverview: () => setReloadCount((previous) => previous + 1),
  };
}
