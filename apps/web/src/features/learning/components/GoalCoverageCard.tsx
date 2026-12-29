import { useEffect, useId, useState } from 'react';
import { learningClient, type GoalCoverage, type GoalCoverageGapReason } from '../api/learning-client';

const pathUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const numbers = new Intl.NumberFormat('ar-SA-u-nu-arab');
const messages: Record<GoalCoverageGapReason, string> = {
  NOT_MEASURED: 'نحتاج قياسًا لبعض المهارات.',
  INSUFFICIENT_EVIDENCE: 'نحتاج أدلة إضافية لبعض المهارات.',
  STALE_EVIDENCE: 'نحتاج أدلة أحدث لبعض المهارات.',
};

type CoverageRead =
  | { status: 'pending' | 'unavailable' | 'failed' }
  | { status: 'loaded'; coverage: GoalCoverage };

function useGoalCoverage(pathId: string, requestNumber: number): CoverageRead {
  const [read, setRead] = useState<CoverageRead>({ status: 'pending' });
  useEffect(() => {
    const controller = new AbortController();
    learningClient.goalCoverage(pathId, controller.signal).then((coverage) => {
      if (!controller.signal.aborted) {
        setRead(coverage ? { status: 'loaded', coverage } : { status: 'unavailable' });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setRead({ status: 'failed' });
    });
    return () => controller.abort();
  }, [pathId, requestNumber]);
  return read;
}

function GoalCoverageForScope({ pathId, showUnavailable }: { pathId: string; showUnavailable?: boolean }) {
  const [requestNumber, setRequestNumber] = useState(0);
  const read = useGoalCoverage(pathId, requestNumber);
  const headingId = useId();

  if (read.status === 'failed') {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-600 dark:text-slate-300 print:hidden">
        <span role="status">تعذر تحميل تغطية مهارات الهدف.</span>
        <button
          type="button"
          className="text-indigo-700 underline underline-offset-2 dark:text-indigo-300"
          onClick={() => setRequestNumber(number => number + 1)}
        >
          إعادة تحميل تغطية الهدف
        </button>
      </div>
    );
  }
  if (read.status === 'unavailable' && showUnavailable) return <p role="status" className="rounded-xl border p-3 text-sm">لا تتوفر حاليًا نتيجة تغطية هدف معتمد لهذا المسار. لا يعني ذلك عدم الجاهزية أو الجاهزية للاختبار.</p>;
  if (read.status !== 'loaded') return null;

  const { coveredSkills, totalSkills, missingSkills } = read.coverage;
  const reasons = new Set(missingSkills.map(skill => skill.reason));
  const guidance = [...reasons].map(reason => messages[reason]).filter(Boolean);
  const coverageNote = guidance.length > 0
    ? guidance.join(' ')
    : coveredSkills === totalSkills
      ? 'اكتملت تغطية مهارات الهدف.'
      : 'تغطية مهارات الهدف لم تكتمل بعد.';
  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/40 print:hidden">
      <h2 id={headingId} className="text-sm font-black text-indigo-950 dark:text-indigo-100">تغطية مهارات الهدف</h2>
      <p className="mt-1 text-sm font-bold text-indigo-800 dark:text-indigo-200">
        <bdi>{numbers.format(coveredSkills)}</bdi> من أصل <bdi>{numbers.format(totalSkills)}</bdi> مهارة ضمن هدف المسار
      </p>
      <p className="mt-1 text-xs leading-6 text-slate-700 dark:text-slate-300">
        {coverageNote}
      </p>
      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">هذا قياس للتغطية فقط، وليس حكمًا على إتقان الطالب أو استعداده للاختبار.</p>
    </section>
  );
}

export function GoalCoverageCard({ pathId, learnerId, refresh = 0, showUnavailable }: { pathId?: string; learnerId?: string; refresh?: number; showUnavailable?: boolean }) {
  if (!learnerId || !pathId || !pathUUID.test(pathId)) return null;
  // Scope changes discard the prior render immediately, even if a previous
  // network response completes during the redirect or account switch.
  return <GoalCoverageForScope key={`${learnerId}:${pathId}:${refresh}`} pathId={pathId} showUnavailable={showUnavailable} />;
}
