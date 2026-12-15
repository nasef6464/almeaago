import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  Loader2,
  Radio,
  RefreshCcw,
  Trophy,
  Wifi,
  WifiOff,
  Hand,
  PenTool,
  Sparkles,
  HelpCircle,
} from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomLivePoll,
  ClassroomStudentState,
  WhiteboardElement,
  WhiteboardTheme,
} from '../api/classroom-types';
import { SmartWhiteboardCanvas } from '../components/whiteboard/SmartWhiteboardCanvas';
import { StepSolutionPlayer } from '../components/whiteboard/StepSolutionPlayer';
import { xapi } from '../api/classroom-xapi';
import { useClassroomLiveRefresh } from '../utils/useClassroomLiveRefresh';

type StudentTab = 'questions' | 'whiteboard' | 'step_solver';

export function ClassroomStudentPage() {
  const { sessionId = '' } = useParams();
  const { user, loading, getCsrfToken } = useAuth();
  const [state, setState] = useState<ClassroomStudentState | null>(null);
  const [busy, setBusy] = useState(true);
  const [action, setAction] = useState('');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [tick, setTick] = useState(0);
  const [handRaised, setHandRaised] = useState(false);
  const [handBusy, setHandBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<StudentTab>('questions');
  const [whiteboardElements, setWhiteboardElements] = useState<WhiteboardElement[]>([]);
  const [whiteboardTheme, setWhiteboardTheme] = useState<WhiteboardTheme>('math_grid');
  const [activePoll, setActivePoll] = useState<ClassroomLivePoll | null>(null);
  const [pollBusy, setPollBusy] = useState(false);

  const socketRef = useRef<WebSocket | null>(null);
  const activeSessionRef = useRef(sessionId);
  activeSessionRef.current = sessionId;
  const readVersionRef = useRef(0);
  const joinVersionRef = useRef(0);
  const [joinedSessionId, setJoinedSessionId] = useState('');
  const [loadedSessionId, setLoadedSessionId] = useState('');
  const visibleState =
    joinedSessionId === sessionId && state?.sessionId === sessionId ? state : null;

  // Load latest student state + live classroom tools
  const refresh = useCallback(async () => {
    if (!sessionId || activeSessionRef.current !== sessionId) return;
    const version = ++readVersionRef.current;
    const readSessionWhiteboard = () => {
      try {
        const wbRaw = sessionStorage.getItem(`almeaa:whiteboard:${sessionId}`);
        if (wbRaw) {
          const parsed = JSON.parse(wbRaw);
          if (parsed.elements) setWhiteboardElements(parsed.elements);
          if (parsed.theme) setWhiteboardTheme(parsed.theme);
        }
      } catch {}
    };
    try {
      const out = await classroomClient.current(sessionId);
      if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
      if (out.state.sessionId !== sessionId) throw new Error('تعذر التحقق من جلسة الحصة');
      setState(out.state);
      setError('');

      void classroomClient
        .getWhiteboard(sessionId)
        .then((wbRes) => {
          if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
          if (wbRes?.whiteboard) {
            setWhiteboardElements((wbRes.whiteboard.elements || []) as WhiteboardElement[]);
            setWhiteboardTheme(wbRes.whiteboard.theme || 'math_grid');
          } else {
            readSessionWhiteboard();
          }
        })
        .catch(() => {
          if (activeSessionRef.current === sessionId && version === readVersionRef.current) {
            readSessionWhiteboard();
          }
        });

      void classroomClient
        .activePoll(sessionId)
        .then((pollRes) => {
          if (
            activeSessionRef.current === sessionId &&
            version === readVersionRef.current &&
            pollRes
          ) {
            setActivePoll(pollRes.poll);
          }
        })
        .catch(() => {});

      void classroomClient
        .handRaises(sessionId)
        .then((handRes) => {
          if (
            activeSessionRef.current === sessionId &&
            version === readVersionRef.current &&
            handRes
          ) {
            setHandRaised(Boolean(handRes.myHandRaised));
          }
        })
        .catch(() => {});
    } catch (e) {
      if (activeSessionRef.current !== sessionId || version !== readVersionRef.current) return;
      setState(null);
      setError(e instanceof Error ? e.message : 'تعذر تحميل حالة الحصة');
    } finally {
      if (activeSessionRef.current === sessionId && version === readVersionRef.current)
        setBusy(false);
    }
  }, [sessionId]);

  const enter = useCallback(async () => {
    if (!sessionId || !user?.roles.includes('student')) return;
    const version = ++joinVersionRef.current;
    setBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      await classroomClient.join(sessionId, csrf);
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      setJoinedSessionId(sessionId);
      await refresh();

      xapi.recordJoin(sessionId, user.id, user.name || 'طالب', 'dashboard');
    } catch (e) {
      if (activeSessionRef.current !== sessionId || version !== joinVersionRef.current) return;
      setJoinedSessionId('');
      setState(null);
      setError(e instanceof Error ? e.message : 'تعذر الانضمام للحصة');
    } finally {
      if (activeSessionRef.current === sessionId && version === joinVersionRef.current) {
        setLoadedSessionId(sessionId);
        setBusy(false);
      }
    }
  }, [sessionId, user, getCsrfToken, refresh]);

  useEffect(() => {
    readVersionRef.current++;
    joinVersionRef.current++;
    setState(null);
    setJoinedSessionId('');
    setLoadedSessionId('');
    setAction('');
    setError('');
    setConnected(false);
    setHandRaised(false);
    setHandBusy(false);
    setActivePoll(null);
    setPollBusy(false);
    setWhiteboardElements([]);
    setWhiteboardTheme('math_grid');
    if (loading || !user?.roles.includes('student') || !sessionId) return;
    void enter();
    return () => {
      readVersionRef.current++;
      joinVersionRef.current++;
    };
  }, [loading, user, sessionId, enter]);

  const retry = () => {
    if (joinedSessionId === sessionId) {
      setBusy(true);
      void refresh();
    } else {
      void enter();
    }
  };

  const { requestRefresh, setSocketOpen } = useClassroomLiveRefresh(
    refresh,
    visibleState?.status === 'live'
  );

  useEffect(() => {
    socketRef.current?.close();
    socketRef.current = null;
    if (!sessionId || !user || !visibleState || visibleState.status !== 'live') return;
    let stopped = false;
    let retryTimer: number | undefined;

    const connect = () => {
      if (stopped) return;
      try {
        const ws = classroomClient.websocket(sessionId);
        socketRef.current = ws;
        ws.onopen = () => {
          setConnected(true);
          setSocketOpen(true);
        };
        ws.onmessage = () => requestRefresh();
        ws.onclose = () => {
          setConnected(false);
          setSocketOpen(false);
          if (!stopped) retryTimer = window.setTimeout(connect, 1500);
        };
        ws.onerror = () => ws.close();
      } catch {
        setConnected(false);
        retryTimer = window.setTimeout(connect, 2000);
      }
    };
    connect();
    return () => {
      stopped = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      socketRef.current?.close();
      setConnected(false);
      setSocketOpen(false);
    };
  }, [sessionId, user, visibleState?.status, requestRefresh, setSocketOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((x) => x + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const challengeRemaining = useMemo(() => {
    void tick;
    if (!visibleState?.challenge?.timerEndsAt || visibleState.challenge.expired) return 0;
    return Math.max(
      0,
      Math.ceil((Date.parse(visibleState.challenge.timerEndsAt) - Date.now()) / 1000)
    );
  }, [visibleState?.challenge?.timerEndsAt, visibleState?.challenge?.expired, tick]);

  const challengeClosed = Boolean(
    visibleState?.challenge?.competitionEnabled &&
      (visibleState.challenge.expired || challengeRemaining <= 0)
  );

  const serverClock = useMemo(
    () => ({
      now: Date.parse(visibleState?.serverNow ?? ''),
      sampledAt: performance.now(),
    }),
    [visibleState?.serverNow]
  );
  const questionChallengeRemaining = (end?: string | null) => {
    const endsAt = Date.parse(end ?? '');
    if (!Number.isFinite(endsAt)) return null;
    const now = Number.isFinite(serverClock.now)
      ? serverClock.now + (performance.now() - serverClock.sampledAt)
      : Date.now();
    return Math.max(0, Math.ceil((endsAt - now) / 1000));
  };

  const activeQuestion = useMemo(
    () =>
      visibleState?.questions.find((q) => q.ordinal === visibleState.activeQuestionOrdinal) ||
      visibleState?.questions[0] ||
      null,
    [visibleState]
  );

  async function answer(ordinal: number, index: number) {
    if (!sessionId || challengeClosed || joinedSessionId !== sessionId || !visibleState) return;
    const question = visibleState.questions.find(item => item.ordinal === ordinal);
    if (!question || questionChallengeRemaining(question.challengeEndsAt) === 0) return;
    const scope = sessionId;
    setAction(`${ordinal}:${index}`);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      await classroomClient.answer(scope, ordinal, index, csrf);
      if (activeSessionRef.current === scope) await refresh();

      xapi.recordAnswer(scope, user?.id || 'student', user?.name || 'طالب', ordinal, index);
    } catch (e) {
      if (activeSessionRef.current === scope)
        setError(e instanceof Error ? e.message : 'تعذر حفظ الإجابة');
    } finally {
      if (activeSessionRef.current === scope) setAction('');
    }
  }

  async function toggleHandRaise() {
    if (!sessionId || handBusy || joinedSessionId !== sessionId) return;
    const scope = sessionId;
    setHandBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      if (handRaised) {
        await classroomClient.lowerHand(scope, csrf);
        if (activeSessionRef.current === scope) setHandRaised(false);
      } else {
        await classroomClient.raiseHand(scope, csrf);
        if (activeSessionRef.current === scope) setHandRaised(true);
      }
    } catch (e) {
      if (activeSessionRef.current === scope) {
        setError(e instanceof Error ? e.message : 'تعذر تحديث حالة رفع اليد');
      }
    } finally {
      if (activeSessionRef.current === scope) setHandBusy(false);
    }
  }

  async function voteLivePoll(optionIndex: number) {
    if (!sessionId || !activePoll || activePoll.status !== 'active' || pollBusy) return;
    const scope = sessionId;
    setPollBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (activeSessionRef.current !== scope) return;
      const out = await classroomClient.votePoll(scope, activePoll.id, optionIndex, csrf);
      if (activeSessionRef.current === scope) setActivePoll(out.poll);
    } catch (e) {
      if (activeSessionRef.current === scope) {
        setError(e instanceof Error ? e.message : 'تعذر تسجيل صوتك');
      }
    } finally {
      if (activeSessionRef.current === scope) setPollBusy(false);
    }
  }

  if (loading) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin text-indigo-600" />
        جاري دخول الحصة الذكية...
      </main>
    );
  }
  if (!user || !user.roles.includes('student')) {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-rose-700">
        هذه الوجهة مخصصة للطلاب المسجلين فقط.
      </main>
    );
  }
  if (busy || loadedSessionId !== sessionId) {
    return (
      <main dir="rtl" className="p-10 text-center font-black">
        <Loader2 className="mx-auto mb-2 animate-spin text-indigo-600" />
        جاري التحقق من قاعة الفصل والانضمام...
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-[calc(100vh-5rem)] bg-slate-50 px-3 py-5 sm:px-6 dark:bg-slate-950 transition-colors"
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Student Classroom Header */}
        <header className="rounded-3xl border border-slate-200 bg-slate-950 p-5 text-white shadow-xl dark:border-slate-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-cyan-300">
                <Radio size={16} className={connected ? 'animate-pulse' : ''} />
                <span className="text-xs font-black uppercase tracking-wider">
                  الفصل الذكي التفاعلي · طالب
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl font-black">الحصة التفاعلية</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={handBusy || visibleState?.status !== 'live'}
                onClick={() => void toggleHandRaise()}
                className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-black transition disabled:opacity-50 ${
                  handRaised
                    ? 'bg-amber-400 text-slate-950 shadow-md ring-2 ring-amber-300'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <Hand size={15} className={handRaised ? 'animate-bounce' : ''} />
                {handRaised ? 'يدك مرفوعة ✋' : 'طلب المشاركة'}
              </button>

              <div
                className={`inline-flex items-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-black ${
                  connected
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'bg-amber-500/20 text-amber-200'
                }`}
              >
                {connected ? <Wifi size={14} /> : <WifiOff size={14} />}
                {connected ? 'متصل لحظياً' : 'إعادة اتصال…'}
              </div>
            </div>
          </div>

          {visibleState?.challenge?.competitionEnabled && (
            <div
              data-testid="student-challenge-timer"
              className="mt-4 flex items-center justify-between rounded-2xl bg-violet-500/20 border border-violet-400/30 p-3.5 text-violet-100"
            >
              <div className="flex items-center gap-2 font-black text-xs sm:text-sm">
                <Trophy size={18} className="text-violet-300" />
                <span>تحدي الدفعة التنافسي · 100 نقطة لكل إجابة صحيحة</span>
              </div>
              <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 font-mono text-base font-black text-violet-200">
                <Clock3 size={15} />
                {challengeRemaining}s
              </div>
            </div>
          )}
        </header>

        {/* Live Poll Banner when teacher launches an ad-hoc poll */}
        {activePoll && activePoll.status === 'active' && visibleState?.status === 'live' && (
          <section
            data-testid="student-live-poll"
            className="rounded-3xl border border-amber-300 bg-amber-50 p-5 shadow-sm dark:border-amber-800 dark:bg-amber-950/30"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-amber-800 dark:text-amber-300">
                تصويت سريع مباشر من المعلم
              </span>
              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                الأصوات: {activePoll.totalVotes || 0}
              </span>
            </div>
            <h2 className="mt-2 text-base font-black text-slate-900 dark:text-white">
              {activePoll.prompt}
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {activePoll.options.map((opt, idx) => {
                const isVoted = activePoll.myVote === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={pollBusy}
                    aria-pressed={isVoted}
                    onClick={() => void voteLivePoll(idx)}
                    className={`rounded-2xl border-2 px-4 py-3 text-right text-xs font-black transition ${
                      isVoted
                        ? 'border-amber-600 bg-amber-100 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100'
                        : 'border-amber-200 bg-white text-slate-800 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('questions')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'questions'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <HelpCircle size={15} />
            الأسئلة والإجابة
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('whiteboard')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'whiteboard'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <PenTool size={15} />
            سبورة المعلم
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('step_solver')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition ${
              activeTab === 'step_solver'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Sparkles size={15} />
            شرح الحل (خطوة بخطوة)
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-2xl bg-rose-50 p-4 font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
          >
            {error}
            <button
              type="button"
              onClick={retry}
              aria-label="إعادة المحاولة (تحديث)"
              className="mr-2 inline-flex items-center gap-1 font-black underline"
            >
              <RefreshCcw size={14} />
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        {challengeClosed && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-xs font-black text-violet-800 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-300">
            انتهت نافذة التحدي الزمني. أغلق الخادم استقبال الإجابات؛ بانتظار خطوة المعلم القادمة.
          </div>
        )}

        {/* Tab Content: Whiteboard */}
        {activeTab === 'whiteboard' && (
          <section className="space-y-4">
            <SmartWhiteboardCanvas
              sessionId={sessionId}
              isReadOnly={true}
              initialElements={whiteboardElements}
              initialTheme={whiteboardTheme}
            />
          </section>
        )}

        {/* Tab Content: Step Solver (only unlocked once teacher reveals solution) */}
        {activeTab === 'step_solver' && (
          <section className="space-y-4">
            {activeQuestion?.revealed ? (
              <StepSolutionPlayer
                questionText={activeQuestion.text || 'شرح وحل السؤال:'}
                explanation={activeQuestion.explanation || undefined}
                steps={
                  activeQuestion.explanation
                    ? undefined
                    : [
                        {
                          stepNumber: 1,
                          title: 'الإجابة المعتمدة',
                          explanation: 'تم كشف الإجابة الصحيحة لهذا السؤال من قبل المعلم.',
                        },
                      ]
                }
              />
            ) : (
              <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                سيظهر شرح الحل خطوة بخطوة فور كشف المعلم للإجابة المعتمدة للسؤال الحالي.
              </div>
            )}
          </section>
        )}

        {/* Tab Content: Questions */}
        {activeTab === 'questions' && (
          <>
            {visibleState?.status === 'ended' || visibleState?.status === 'archived' ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <CheckCircle2 className="mx-auto text-emerald-600" size={48} />
                <h2 className="mt-3 text-2xl font-black text-slate-900 dark:text-white">
                  انتهت الحصة بنجاح
                </h2>
                <p className="mt-2 text-xs font-bold text-slate-500">
                  حُفظت كافة مشاركاتك وإجاباتك في السجل التراكمي المعتمد للمدرسة.
                </p>
              </section>
            ) : visibleState?.questions && visibleState.questions.length > 0 ? (
              <div className="space-y-4">
                {visibleState.questions.map((q) => {
                  const remaining = questionChallengeRemaining(q.challengeEndsAt);
                  const isPreviousBatch =
                    visibleState.publishedMode === 'batch' && q.active === false;
                  return (
                  <section
                    key={q.ordinal}
                    className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between text-xs font-black text-indigo-600 dark:text-indigo-400">
                      <span>السؤال #{q.ordinal + 1}</span>
                      {visibleState.publishedMode === 'batch' && (
                        <span
                          className={
                            isPreviousBatch
                              ? 'rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                              : 'rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                          }
                        >
                          {isPreviousBatch ? 'دفعة سابقة' : 'الدفعة الحالية'}
                        </span>
                      )}
                      {remaining !== null && !q.revealed && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-900"
                        data-testid={`question-challenge-${q.ordinal}`}>
                        {remaining > 0 ? `تحدي · ${remaining} ثانية` : 'انتهى وقت تحدي السؤال'}
                      </span>}
                      {q.revealed && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          تم كشف الحل من المعلم
                        </span>
                      )}
                    </div>

                    <h2 className="mt-3 text-lg font-black leading-8 text-slate-900 dark:text-white sm:text-xl">
                      {q.text || 'سؤال بصري'}
                    </h2>

                    <div className="mt-6 grid gap-3">
                      {q.options.map((o) => {
                        const isSelected = q.selectedOptionIndex === o.index;
                        const isCorrect = q.revealed && q.correctOptionIndex === o.index;
                        const isWrong = q.revealed && isSelected && !isCorrect;

                        return (
                          <button
                            key={o.index}
                            type="button"
                            aria-pressed={isSelected}
                            data-testid={`classroom-answer-${q.ordinal}-${o.index}`}
                            disabled={q.revealed || isPreviousBatch || challengeClosed || remaining === 0 || action !== ''}
                            onClick={() => void answer(q.ordinal, o.index)}
                            className={`flex items-center justify-between rounded-2xl border-2 p-4 text-right font-black transition disabled:cursor-default ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                                : isWrong
                                ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                                : isSelected
                                ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-sm dark:bg-indigo-950/50 dark:text-indigo-200'
                                : 'border-slate-100 bg-white hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-black ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {['أ', 'ب', 'ج', 'د', 'هـ'][o.index] || o.index + 1}
                              </span>
                              <span className="text-sm">{o.text || `الخيار ${o.index + 1}`}</span>
                            </div>

                            {action === `${q.ordinal}:${o.index}` && (
                              <Loader2 className="animate-spin text-indigo-600" size={18} />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {q.revealed ? (
                      <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                        <div className="font-black text-xs text-emerald-800 dark:text-emerald-300 mb-1">
                          طريقة الحل والشرح المعتمد:
                        </div>
                        {q.explanation ? (
                          <p className="text-xs font-bold leading-6 text-emerald-900 dark:text-emerald-200">
                            {q.explanation}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <p className="mt-4 text-[11px] font-bold text-slate-400">
                        {isPreviousBatch
                          ? 'سؤال من دفعة سابقة للمراجعة؛ الإجابة الآن على الدفعة الحالية.'
                          : challengeClosed || remaining === 0
                            ? 'انتهى وقت التحدي.'
                            : 'يمكنك تعديل إجابتك بحرية قبل إغلاق السؤال أو كشف الحل.'}
                      </p>
                    )}
                  </section>
                  );
                })}
              </div>
            ) : (
              <section className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <Radio className="mx-auto text-slate-400 animate-pulse" size={44} />
                <h3 className="mt-4 text-xl font-black text-slate-900 dark:text-white">
                  بانتظار طرح السؤال من المعلم
                </h3>
                <p className="mt-2 text-xs font-bold text-slate-500">
                  أنت متصل بالقاعة بنجاح. ستظهر الأسئلة أو السبورة الذكية فور نشرها.
                </p>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
