import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { AttemptHttpError, attemptClient } from '../api/attempt-client';
import { preparedQuizCardView } from '../preparedQuizCard';
import { PREPARED_QUIZ_STALE_MESSAGE, preparedQuizStartFailure } from '../preparedQuizStartFailure';

import { attemptStorageKey, forgetAttemptStorageKey } from '../pages/attemptHelpers';

type PreparedQuiz = Awaited<ReturnType<typeof attemptClient.availablePrepared>>['quizzes'][number];
type StartNotice = { title: string; message: string; terminalAttempt?: string };

export function PreparedQuizList() {
  const { user, loading, getCsrfToken } = useAuth();
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState<PreparedQuiz[]>([]);
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(true);
  const [loadedFor, setLoadedFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [listError, setListError] = useState('');
  const [notices, setNotices] = useState<Record<string, StartNotice>>({});
  const [reloadToken, setReloadToken] = useState(0);
  const actor = useRef(user?.id || '');
  actor.current = user?.id || '';
  const pendingStart = useRef<symbol | null>(null);
  useEffect(() => () => { pendingStart.current = null; }, [user?.id]);

  useEffect(() => {
    if (loading) return;
    if (!user) { setQuizzes([]); setSelected(''); setNotices({}); setLoadedFor(''); setPending(false); return; }
    const controller = new AbortController();
    setPending(true); setQuizzes([]);
    if (loadedFor !== user.id) { setSelected(''); setNotices({}); setBusy(false); }
    setListError('');
    attemptClient.availablePrepared(controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        const cards = data.quizzes || [];
        setQuizzes(cards);
        setSelected(previous => cards.some(card => card.id === previous) ? previous : cards[0]?.id || '');
      })
      .catch(() => { if (!controller.signal.aborted) setListError('تعذر تحميل الاختبارات الجاهزة. حاول تحديث الصفحة.'); })
      .finally(() => { if (!controller.signal.aborted) { setLoadedFor(user.id); setPending(false); } });
    return () => controller.abort();
  }, [loading, user?.id, reloadToken]);

  const selectedQuiz = quizzes.find(quiz => quiz.id === selected);
  const selectedView = preparedQuizCardView(selectedQuiz || {});
  const selectedNotice = selectedQuiz ? notices[selected] : undefined;
  const removedTerminals = Object.entries(notices).filter(([id, notice]) =>
    notice.terminalAttempt && !quizzes.some(quiz => quiz.id === id));

  async function start() {
    if (!user || !selected || pendingStart.current || busy || !selectedView.canStart) return;
    const actorId = user.id;
    const assessmentId = selected;
    const scope = `${actorId}:${assessmentId}`;
    const operation = Symbol();
    pendingStart.current = operation;
    const active = () => actor.current === actorId && pendingStart.current === operation;
    setBusy(true);
    const title = selectedQuiz?.title || 'الاختبار السابق';
    const setNotice = (message: string, terminalAttempt?: string) =>
      setNotices(previous => ({ ...previous, [assessmentId]: { title, message, terminalAttempt: terminalAttempt || previous[assessmentId]?.terminalAttempt } }));
    setNotices(previous => {
      const notice = previous[assessmentId];
      if (!notice) return previous;
      if (notice.terminalAttempt) return { ...previous, [assessmentId]: { ...notice, message: '' } };
      const next = { ...previous }; delete next[assessmentId]; return next;
    });
    try {
      // The same actor/assessment key survives selection changes, reload and
      // ambiguous post-commit failures. The direct attempt page uses this scope too.
      const key = attemptStorageKey('assessment-start', scope);
      const retire = () => {
        if (sessionStorage.getItem(`assessment-start:${scope}`) === key)
          forgetAttemptStorageKey('assessment-start', scope);
      };
      try {
        const csrf = await getCsrfToken();
        if (!active()) return;
        const { attempt } = await attemptClient.start(assessmentId, key, csrf);
        if (!active()) return;
        if (attempt?.id && attempt.status === 'in_progress') {
          navigate(`/assessment-attempts/${encodeURIComponent(attempt.id)}`);
          return;
        }
        // A successful idempotent replay can return an already closed attempt.
        // Never silently spend another slot or auto-enter the stale attempt.
        if (attempt?.id && ['submitted', 'expired', 'abandoned'].includes(attempt.status)) {
          retire();
          setNotice(PREPARED_QUIZ_STALE_MESSAGE, attempt.id);
          setReloadToken(token => token + 1);
          return;
        }
        throw new Error('Unknown attempt state');
      } catch (cause) {
        if (!active()) return;
        const failure = preparedQuizStartFailure(cause instanceof AttemptHttpError ? cause : null);
        if (failure.clearStartKey) retire();
        setNotice(failure.message);
        if (failure.refresh) setReloadToken(token => token + 1);
      }
    } catch {
      if (active()) setNotice(preparedQuizStartFailure(null).message);
    } finally {
      if (active()) { pendingStart.current = null; setBusy(false); }
    }
  }

  if (loading || (user && (pending || loadedFor !== user.id))) return <p className="text-sm text-gray-500">جارٍ تحميل الاختبارات الجاهزة...</p>;
  if (!user) return <Link to="/login" className="block rounded-xl bg-indigo-600 px-4 py-4 text-center font-bold text-white">سجل الدخول لعرض الاختبارات المتاحة لك</Link>;
  return <div className="space-y-4">
    <p className="text-sm font-bold text-gray-600">اختبار جاهز من الإدارة</p>
    {listError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{listError}</div>}
    {selectedNotice && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{selectedNotice.message}{selectedNotice.terminalAttempt && <Link to={`/assessment-attempts/${encodeURIComponent(selectedNotice.terminalAttempt)}`} className="mt-2 block font-bold underline">عرض المحاولة السابقة: {selectedNotice.title}</Link>}</div>}
    {removedTerminals.map(([id, notice]) => <div key={id} role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      الاختبار غير ظاهر في القائمة الحالية؛ يمكنك الرجوع إلى محاولتك السابقة.
      <Link to={`/assessment-attempts/${encodeURIComponent(notice.terminalAttempt!)}`} className="mt-2 block font-bold underline">عرض المحاولة السابقة: {notice.title}</Link>
    </div>)}
    {selectedView.resumeAttemptId && <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div><p className="font-bold text-amber-900">لديك محاولة قيد الحل</p><p className="mt-1 text-xs text-amber-700">استكمل المحاولة الجارية بدل بدء محاولة جديدة.</p></div>
      <Link to={`/assessment-attempts/${encodeURIComponent(selectedView.resumeAttemptId)}`} className="rounded-lg bg-amber-600 px-4 py-2 text-center font-bold text-white">استكمال المحاولة</Link>
    </div>}
    {quizzes.length ? <div className="max-h-80 space-y-3 overflow-y-auto pr-1">{quizzes.map(quiz => {
      const view = preparedQuizCardView(quiz);
      return <button
        key={quiz.id} type="button" disabled={busy} aria-pressed={selected === quiz.id} onClick={() => setSelected(quiz.id)}
        className={`w-full rounded-xl border p-4 text-right ${selected === quiz.id ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-white hover:border-indigo-200'}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="font-bold text-gray-800">{quiz.title}</h3><p className="mt-1 text-xs text-gray-500">{quiz.subjectName || 'بدون مادة'} • {quiz.questionCount} سؤال</p>{view.attemptsLabel && <p className="mt-1 text-xs font-bold text-gray-600">{view.attemptsLabel}</p>}{quiz.dueExclusive && !Number.isNaN(Date.parse(quiz.dueExclusive)) && <p className="mt-1 text-xs text-amber-700">متاح حتى: {new Date(Date.parse(quiz.dueExclusive) - 1).toLocaleDateString('ar-SA')}</p>}</div>
          <div className="flex shrink-0 flex-wrap gap-2"><span className={`rounded-full px-2 py-1 text-xs font-bold ${quiz.mode === 'saher' ? 'bg-purple-100 text-purple-700' : 'bg-amber-100 text-amber-700'}`}>{quiz.mode === 'saher' ? 'ساهر' : 'مركزي'}</span>{view.exhausted && <span className="rounded-full bg-gray-200 px-2 py-1 text-xs font-bold text-gray-700">استُنفدت المحاولات</span>}</div>
        </div>
      </button>;
    })}</div> : !listError && <div className="rounded-xl border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">لا توجد اختبارات جاهزة متاحة حاليًا.</div>}
    {quizzes.length > 0 && <button type="button" onClick={() => void start()} disabled={!selected || busy || !selectedView.canStart} className="w-full rounded-xl bg-indigo-600 py-4 font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-300">{busy ? 'جارٍ بدء الاختبار...' : selectedView.startLabel}</button>}
  </div>;
}
