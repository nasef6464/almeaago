import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { AttemptHttpError, attemptClient } from '../api/attempt-client';
import { preparedQuizCardView } from '../preparedQuizCard';
import { preparedQuizStartFailure } from '../preparedQuizStartFailure';

type PreparedQuiz = Awaited<ReturnType<typeof attemptClient.availablePrepared>>['quizzes'][number];

export function PreparedQuizList() {
  const { user, loading, getCsrfToken } = useAuth();
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState<PreparedQuiz[]>([]);
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(true);
  const [loadedFor, setLoadedFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const startKey = useRef<{ id: string; key: string } | null>(null);
  // A reload caused by a failed start must not wipe the explanation it shows.
  const preserveError = useRef(false);

  useEffect(() => {
    if (loading) return;
    if (!user) { setQuizzes([]); setSelected(''); setLoadedFor(''); setPending(false); return; }
    const controller = new AbortController();
    setPending(true); setQuizzes([]); setSelected('');
    if (preserveError.current) preserveError.current = false; else setError('');
    attemptClient.availablePrepared(controller.signal)
      .then(data => { const cards = data.quizzes || []; setQuizzes(cards); setSelected(cards[0]?.id || ''); })
      .catch(() => { if (!controller.signal.aborted) setError('تعذر تحميل الاختبارات الجاهزة. حاول تحديث الصفحة.'); })
      .finally(() => { if (!controller.signal.aborted) { setLoadedFor(user.id); setPending(false); } });
    return () => controller.abort();
  }, [loading, user?.id, reloadToken]);

  const selectedQuiz = quizzes.find(quiz => quiz.id === selected);
  const selectedView = preparedQuizCardView(selectedQuiz || {});

  async function start() {
    if (!selected || busy || !selectedView.canStart) return;
    if (startKey.current?.id !== selected) startKey.current = { id: selected, key: crypto.randomUUID() };
    setBusy(true); setError('');
    try {
      const result = await attemptClient.start(selected, startKey.current.key, await getCsrfToken());
      navigate(`/assessment-attempts/${encodeURIComponent(result.attempt.id)}`);
    } catch (cause) {
      const failure = preparedQuizStartFailure(cause instanceof AttemptHttpError ? cause : null);
      // AttemptHttpError carries status, code and the server message, which the
      // classifier needs to recognise an older backend's stale 409.
      // The tab's start key is single-use per attempt state: drop it so a retry
      // asks the server for a fresh attempt instead of replaying a key that
      // resolved to a spent budget, an expired attempt or a submitted one.
      if (failure.clearStartKey) startKey.current = null;
      setError(failure.message);
      if (failure.refresh) { preserveError.current = true; setReloadToken(token => token + 1); }
    } finally { setBusy(false); }
  }

  if (loading || (user && (pending || loadedFor !== user.id))) return <p className="text-sm text-gray-500">جارٍ تحميل الاختبارات الجاهزة...</p>;
  if (!user) return <Link to="/login" className="block rounded-xl bg-indigo-600 px-4 py-4 text-center font-bold text-white">سجل الدخول لعرض الاختبارات المتاحة لك</Link>;
  return <div className="space-y-4">
    <p className="text-sm font-bold text-gray-600">اختبار جاهز من الإدارة</p>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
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
    })}</div> : !error && <div className="rounded-xl border border-dashed border-gray-300 py-8 text-center text-sm text-gray-500">لا توجد اختبارات جاهزة متاحة حاليًا.</div>}
    {quizzes.length > 0 && <button type="button" onClick={() => void start()} disabled={!selected || busy || !selectedView.canStart} className="w-full rounded-xl bg-indigo-600 py-4 font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-300">{busy ? 'جارٍ بدء الاختبار...' : selectedView.startLabel}</button>}
  </div>;
}
