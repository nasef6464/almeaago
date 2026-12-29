import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../api/classroom-client';
import { showLiveDiscoveryOnRoute, startLiveDiscovery, type StudentLiveSession } from '../utils/studentLiveDiscovery';

export function StudentLiveClassNotice() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const learnerId = !loading && user?.roles.includes('student') && showLiveDiscoveryOnRoute(pathname) ? user.id : '';
  return learnerId ? <LiveNotice key={learnerId} /> : null;
}

function LiveNotice() {
  const [sessions, setSessions] = useState<StudentLiveSession[]>([]);
  useEffect(() => {
    return startLiveDiscovery({
      read: async signal => (await classroomClient.studentLiveSessions(signal)).sessions,
      onSessions: setSessions,
      visible: () => document.visibilityState === 'visible',
      subscribeVisibility: listener => {
        document.addEventListener('visibilitychange', listener);
        return () => document.removeEventListener('visibilitychange', listener);
      },
      schedule: (callback, delay) => window.setTimeout(callback, delay),
      cancel: timer => window.clearTimeout(timer as number),
      jitter: Math.random,
    });
  }, []);
  if (!sessions.length) return null;
  return <aside aria-label="إشعارات الحصص الذكية" data-testid="student-live-class-notice" dir="rtl" className="mx-auto w-full max-w-7xl px-3 py-2 sm:px-6">
    <div className="rounded-2xl border border-cyan-400/30 bg-cyan-50 p-3 text-slate-900 dark:bg-slate-900 dark:text-white">
      <p role="status" className="flex items-center gap-2 text-sm font-black"><BellRing size={19} className="shrink-0 text-cyan-700 dark:text-cyan-300" /> {sessions.length === 1 ? 'بدأت حصتك الذكية الآن' : 'بدأت حصص ذكية يمكنك الانضمام إليها'}</p>
      <ul className="mt-2 grid gap-2">
        {sessions.map(session => <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 p-2 dark:bg-white/5">
          <div className="min-w-0 break-words text-sm"><span className="font-bold">{session.subjectName} · {session.className}</span><p className="text-xs text-slate-600 dark:text-slate-300">{session.teacherName} · {session.schoolName}</p></div>
          <Link to={`/classroom/${encodeURIComponent(session.id)}`} className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-black text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">دخول الحصة</Link>
        </li>)}
      </ul>
      <Link to="/classroom/join" className="mt-2 inline-block text-xs font-bold text-cyan-800 underline dark:text-cyan-200">انضم باستخدام رمز الحصة (PIN)</Link>
    </div>
  </aside>;
}
