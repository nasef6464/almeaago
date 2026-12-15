import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Coins, History, Lock, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import {
  rewardsClient,
  type RewardAccountSummary,
  type RewardAchievementItem,
  type RewardLevelCode,
} from '../api/rewards-client';

const LEVEL_LABELS: Record<RewardLevelCode, string> = {
  bronze: 'المستوى البرونزي',
  silver: 'المستوى الفضي',
  gold: 'المستوى الذهبي',
  platinum: 'المستوى البلاتيني',
  diamond: 'المستوى الماسي',
  elite: 'نخبة المئة',
};

const ENTRY_TYPE_LABELS: Record<string, string> = {
  grant: 'منح معتمد',
  reserve: 'حجز للاستبدال',
  release: 'إعادة رصيد محجوز',
  spend: 'استبدال مكتمل',
  expire: 'انتهاء صلاحية',
  reversal: 'عكس حركة',
  adjustment: 'تسوية إدارية',
};

export const RewardsLedgerCard: React.FC<{ userId: string }> = ({ userId }) => {
  const [summary, setSummary] = useState<RewardAccountSummary | null>(null);
  const [badges, setBadges] = useState<RewardAchievementItem[]>([]);
  const [loading, setLoading] = useState(Boolean(userId));
  const [error, setError] = useState('');
  const [partialError, setPartialError] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    setSummary(null);
    setBadges([]);
    setError('');
    setPartialError('');

    if (!userId) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    // allSettled: a failed achievements call must not hide a real balance,
    // and a failed summary must not hide real badges. Each part reports
    // its own failure honestly instead of blanking the whole card.
    Promise.allSettled([
      rewardsClient.mySummary(10, controller.signal),
      rewardsClient.myAchievements(controller.signal),
    ])
      .then(([sumRes, achRes]) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        if (sumRes.status === 'fulfilled') setSummary(sumRes.value);
        if (achRes.status === 'fulfilled') setBadges(achRes.value.achievements ?? []);
        if (sumRes.status === 'rejected' && achRes.status === 'rejected') {
          setError('تعذر تحميل سجل التميز والمكافآت.');
        } else if (sumRes.status === 'rejected') {
          const detail = sumRes.reason instanceof Error ? sumRes.reason.message : '';
          setPartialError(`${detail} تعذر تحميل رصيد النقاط وسجل الحركات، والأوسمة المعروضة حقيقية من الخادم.`.trim());
        } else if (achRes.status === 'rejected') {
          const detail = achRes.reason instanceof Error ? achRes.reason.message : '';
          setPartialError(`${detail} تعذر تحميل أوسمة التميز، والرصيد والحركات المعروضة حقيقية من الخادم.`.trim());
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [userId, retryNonce]);

  if (!userId) return null;

  return (
    <section
      data-testid="rewards-ledger-card"
      className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Sparkles size={22} />
          </div>
          <div>
            <h2 className="text-lg font-black text-slate-900">سجل التميز ونقاط المكافآت (XP / AP)</h2>
            <p className="text-xs font-medium text-slate-500">
              نقاط الخبرة (XP) للجهد التعليمي مستقلة تمامًا عن الدرجات الأكاديمية، ونقاط AP مخصصة للمزايا داخل المنصة فقط دون صرف نقدي.
            </p>
          </div>
        </div>
        {summary && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-black text-indigo-700 self-start sm:self-center">
            <ShieldCheck size={14} />
            {LEVEL_LABELS[summary.account.levelCode] || summary.account.levelCode}
          </span>
        )}
      </div>

      {loading ? (
        <div role="status" className="py-6 text-center text-xs font-bold text-slate-500">جاري تحميل السجل الموثق...</div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-800 flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-white font-black transition-colors"
          >
            <RefreshCw size={13} />
            إعادة المحاولة
          </button>
        </div>
      ) : summary || badges.length > 0 || partialError ? (
        <>
          {partialError && (
            <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800 flex flex-wrap items-center justify-between gap-3">
              <span>{partialError}</span>
              <button type="button" onClick={() => setRetryNonce((n) => n + 1)} className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-3 py-1.5 text-white font-black transition-colors">
                <RefreshCw size={13} /> إعادة المحاولة
              </button>
            </div>
          )}
          {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3.5">
              <div className="text-[11px] font-bold text-indigo-600">نقاط الخبرة (XP)</div>
              <div className="mt-1 text-xl font-black text-slate-900">{summary.account.xpBalance}</div>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5">
              <div className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                <Coins size={12} /> AP المتاح
              </div>
              <div className="mt-1 text-xl font-black text-slate-900">{summary.account.apAvailable}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold text-slate-500">AP المعلق</div>
              <div className="mt-1 text-xl font-black text-slate-800">{summary.account.apPending}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold text-slate-500">AP المحجوز</div>
              <div className="mt-1 text-xl font-black text-slate-800">{summary.account.apReserved}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-bold text-slate-500">AP المستبدل</div>
              <div className="mt-1 text-xl font-black text-slate-800">{summary.account.apSpent}</div>
            </div>
          </div>
          )}

          {badges.length > 0 ? (
            <div className="space-y-2.5">
              <h3 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                <Award size={16} className="text-amber-500" />
                أوسمة التميز المعتمدة من الخادم
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {badges.map((b) => (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
                      b.unlocked ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50/60 opacity-80'
                    }`}
                  >
                    <span className="text-2xl leading-none">{b.badgeIcon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-900 truncate">{b.title}</span>
                        {b.unlocked ? (
                          <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                        ) : (
                          <Lock size={13} className="text-slate-400 shrink-0" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500 line-clamp-2">{b.description}</p>
                      {!b.unlocked && b.minXp > 0 && (
                        <p className="mt-1 text-[11px] font-black text-indigo-600">يُفتح عند {b.minXp} XP</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : !partialError ? (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs font-bold text-slate-500 text-center">
              لا توجد أوسمة تميز معرّفة بعد على المنصة.
            </p>
          ) : null}

          {summary && (
          <div className="space-y-2">
            <h3 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
              <History size={16} className="text-indigo-500" />
              سجل الحركات الموثق (آخر 10 حركات)
            </h3>
            {summary.entries.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs font-bold text-slate-500 text-center">
                لا توجد حركات مسجلة بعد في سجل المكافآت. تُحتسب النقاط تلقائيًا عند إتمام الأنشطة التعليمية المعتمدة.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden">
                {summary.entries.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white text-xs">
                    <div className="min-w-0">
                      <div className="font-black text-slate-900">
                        {ENTRY_TYPE_LABELS[entry.entryType] || entry.entryType} · {entry.currency.toUpperCase()}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 truncate">
                        {entry.reason || entry.sourceEventType}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <span
                        dir="ltr"
                        className={`font-mono font-black ${
                          entry.signedDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {entry.signedDelta >= 0 ? `+${entry.signedDelta}` : entry.signedDelta} {entry.currency.toUpperCase()}
                      </span>
                      <div className="text-[10px] text-slate-400">
                        {new Date(entry.createdAt).toLocaleDateString('ar-SA')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </>
      ) : null}
    </section>
  );
};
