import {useEffect, useId, useRef, useState} from 'react';
import {learningClient, type GoalCoverage, type GoalParticipationPage} from '../api/learning-client';
import {GoalCoverageCard} from './GoalCoverageCard';

interface Props {
  pathId: string;
  learnerId: string;
  getCsrfToken: () => Promise<string>;
}

export function SmartPathGoalParticipation({pathId, learnerId, getCsrfToken}: Props) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const requestKey = `${page}:${revision}`;
  const [read, setRead] = useState<{key: string; value: GoalParticipationPage | null | 'error'}>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const heading = useId();
  const mutation = useRef<AbortController | null>(null);
  useEffect(() => () => mutation.current?.abort(), []);
  const data = read?.key === requestKey ? read.value : undefined;

  useEffect(() => {
    const controller = new AbortController();
    learningClient.goalParticipations(page, controller.signal)
      .then(value => {
        if (!controller.signal.aborted) setRead({key: requestKey, value});
      })
      .catch(() => {
        if (!controller.signal.aborted) setRead({key: requestKey, value: 'error'});
      });
    return () => controller.abort();
  }, [page, requestKey]);

  async function change(action: (token: string, signal: AbortSignal) => Promise<void>, success: string, failure: string) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setMessage('');
    setBusy(true);
    try {
      const token = await getCsrfToken();
      if (controller.signal.aborted) return;
      await action(token, controller.signal);
      if (controller.signal.aborted) return;
      setMessage(success);
      setPage(1);
      setRevision(value => value + 1);
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof Error && 'status' in error && error.status === 412) {
          setMessage('تغيّرت المشاركة. راجع حالتها الحالية قبل المحاولة مرة أخرى.');
          setPage(1);
          setRevision(value => value + 1);
        } else {
          setMessage(failure);
        }
      }
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function participationAction(coverage: GoalCoverage) {
    if (!data || data === 'error' || !data.accepting || !data.noticeVersion) return null;
    const {goalId, goalVersion} = coverage;
    const noticeVersion = data.noticeVersion;
    if (data.items.some(item => item.goalId === goalId && item.goalVersion === goalVersion)) return null;
    return (
      <GoalJoinAction key={JSON.stringify([goalId, goalVersion, data.revision, page])}
        goalId={goalId} version={goalVersion} revision={data.revision}
        needsExact={page > 1 || data.hasMore} busy={busy}
        join={expected => void change(
          (token, signal) => learningClient.joinGoalParticipation({pathId, goalId, goalVersion, noticeVersion}, expected, token, signal),
          'تم تسجيل مشاركتك في هذا الهدف.',
          'تعذر تسجيل المشاركة. حدّث الصفحة وحاول مرة أخرى.',
        )} />
    );
  }

  return (
    <div className="space-y-3">
      <GoalCoverageCard pathId={pathId} learnerId={learnerId} actions={participationAction} />
      {message && <p role="status" className="text-sm text-slate-700 dark:text-slate-200">{message}</p>}
      {data === 'error' && (
        <p role="status" className="text-sm text-slate-700 dark:text-slate-200">
          تعذر تحميل مشاركات الأهداف.{' '}
          <button type="button" className="font-semibold underline" onClick={() => setRevision(value => value + 1)}>إعادة المحاولة</button>
        </p>
      )}
      {data && data !== 'error' && (data.items.length > 0 || page > 1) && (
        <section aria-labelledby={heading} className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
          <h2 id={heading} className="text-sm font-black text-slate-900 dark:text-slate-100">مشاركاتي في قياس الأهداف</h2>
          <ul className="space-y-2">
            {data.items.map(item => (
              <li key={JSON.stringify([item.goalId,item.goalVersion])} className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700 dark:text-slate-200">
                <span>{item.pathName} · الإصدار <bdi>{item.goalVersion}</bdi></span>
                <button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                  aria-label={`سحب المشاركة في ${item.pathName} الإصدار ${item.goalVersion}`}
                  onClick={() => {
                    void change((token, signal) => learningClient.withdrawGoalParticipation(item.goalId, item.goalVersion, data.revision, token, signal),
                      'تم سحب مشاركتك في قياس الهدف.', 'تعذر سحب المشاركة. حاول مرة أخرى.');
                  }}>
                  سحب المشاركة
                </button>
              </li>
            ))}
          </ul>
          {(page > 1 || data.hasMore) && (
            <nav aria-label="صفحات المشاركات" className="flex gap-2 text-sm">
              <button type="button" disabled={busy || page === 1} className="rounded-lg border px-3 py-2 disabled:opacity-50" onClick={() => setPage(value => value - 1)}>السابق</button>
              <button type="button" disabled={busy || !data.hasMore} className="rounded-lg border px-3 py-2 disabled:opacity-50" onClick={() => setPage(value => value + 1)}>التالي</button>
            </nav>
          )}
        </section>
      )}
    </div>
  );
}

function GoalJoinAction({goalId, version, revision, needsExact, busy, join}: {
  goalId: string; version: string; revision: string; needsExact: boolean; busy: boolean; join: (revision: string) => void;
}) {
  const [exact, setExact] = useState<GoalParticipationPage | null>();
  useEffect(() => {
    if (!needsExact) return;
    const controller = new AbortController();
    learningClient.goalParticipations(1, controller.signal, {goalId, version})
      .then(state => { if (!controller.signal.aborted) setExact(state); })
      .catch(() => { if (!controller.signal.aborted) setExact(null); });
    return () => controller.abort();
  }, [goalId, version, needsExact]);
  if (needsExact && (!exact?.accepting || exact.items.length > 0)) return null;
  return (
    <div className="mt-3 space-y-2 border-t border-indigo-100 pt-3 dark:border-indigo-900/60">
      <p className="text-sm leading-6 text-slate-700 dark:text-slate-200">
        المشاركة اختيارية. نسجّل اختيارك ووقت المشاركة لهذا الإصدار بهدف إعداد تقارير قياس مجمّعة عن التقدم بعد الانضمام. تقدر تسحب مشاركتك من المسار الذكي.
      </p>
      <button type="button" disabled={busy} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
        onClick={() => join(exact?.revision ?? revision)}>
        أشارك في قياس هذا الهدف
      </button>
    </div>
  );
}
