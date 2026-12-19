import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomAttendanceStatus,
  ClassroomLivePoll,
  ClassroomSession,
  LivePollQuestion,
} from '../api/classroom-types';
import type { ClassroomRefreshPath } from '../utils/classroomTeacherRealtime';

interface UseClassroomTeacherLiveActionsOptions {
  session: ClassroomSession | null;
  activePoll: ClassroomLivePoll | null;
  getCsrfToken: () => Promise<string>;
  refreshLive: (paths?: readonly ClassroomRefreshPath[]) => Promise<void>;
  setBusy: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
  setActivePoll: Dispatch<SetStateAction<ClassroomLivePoll | null>>;
  setRaisedHands: Dispatch<SetStateAction<string[]>>;
}

/**
 * Teacher live controls: attendance, hand lowering, challenge timer and quick
 * polls. Each command refreshes only the live path it can change (challenge
 * needs competition for the leaderboard plus presentation for its timer).
 */
export function useClassroomTeacherLiveActions(options: UseClassroomTeacherLiveActionsOptions) {
  const {
    session,
    activePoll,
    getCsrfToken,
    refreshLive,
    setBusy,
    setError,
    setNotice,
    setActivePoll,
    setRaisedHands,
  } = options;
  const [challengeDuration, setChallengeDuration] = useState(60);

  async function changeAttendance(studentId: string, status: ClassroomAttendanceStatus) {
    if (!session) return;
    setBusy('attendance:' + studentId);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.attendance(session.id, studentId, status, csrf);
      await refreshLive(['attendance']);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحديث الحضور');
    } finally {
      setBusy('');
    }
  }

  async function lowerStudentHand(studentId: string) {
    if (!session) return;
    setBusy('hand:' + studentId);
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.lowerHand(session.id, csrf, studentId);
      setRaisedHands((prev) => prev.filter((id) => id !== studentId));
      await refreshLive(['hands']);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر خفض اليد');
    } finally {
      setBusy('');
    }
  }

  async function startChallenge() {
    if (!session?.activeBatchId) return;
    setBusy('challenge');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.configureCompetition(session.id, challengeDuration, csrf);
      setNotice('بدأ التحدي. المؤقت والخادم يحددان نافذة الإجابة دون نقاط سرعة.');
      await refreshLive(['competition', 'presentation']);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر بدء التحدي');
    } finally {
      setBusy('');
    }
  }

  async function stopChallenge() {
    if (!session) return;
    setBusy('challenge');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.endCompetition(session.id, csrf);
      await refreshLive(['competition', 'presentation']);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء التحدي');
    } finally {
      setBusy('');
    }
  }

  async function launchPoll(poll: LivePollQuestion) {
    if (!session) return;
    setBusy('poll');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.createPoll(
        session.id,
        {
          type: poll.type,
          prompt: poll.prompt,
          options: poll.options,
          correctOptionIndex: poll.correctOptionIndex ?? null,
          timeLimitSeconds: poll.timeLimitSeconds,
        },
        csrf,
      );
      setActivePoll(out.poll);
      setNotice('تم إطلاق التصويت السريع: ' + out.poll.prompt);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إطلاق التصويت السريع');
    } finally {
      setBusy('');
    }
  }

  async function closeActivePoll() {
    if (!session || !activePoll) return;
    setBusy('poll-close');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.closePoll(session.id, activePoll.id, csrf);
      setActivePoll(null);
      setNotice('تم إغلاق التصويت السريع.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إغلاق التصويت السريع');
    } finally {
      setBusy('');
    }
  }

  return {
    challengeDuration,
    setChallengeDuration,
    changeAttendance,
    lowerStudentHand,
    startChallenge,
    stopChallenge,
    launchPoll,
    closeActivePoll,
  };
}
