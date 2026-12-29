import { useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomCompetition,
  ClassroomLivePoll,
  ClassroomPresentation,
  ClassroomPublishedMode,
  ClassroomReport,
  ClassroomSession,
} from '../api/classroom-types';
import type { ClassroomRefreshPath } from '../utils/classroomTeacherRealtime';
import type { ClassroomTeacherScope } from './classroomTeacherTypes';

interface UseClassroomTeacherSessionActionsOptions {
  scope: ClassroomTeacherScope | null;
  selected: string[];
  session: ClassroomSession | null;
  getCsrfToken: () => Promise<string>;
  refreshLive: (paths?: readonly ClassroomRefreshPath[]) => Promise<void>;
  resetWhiteboardSync: () => void;
  loadedReportSessionIdRef: MutableRefObject<string>;
  setSession: Dispatch<SetStateAction<ClassroomSession | null>>;
  setPin: Dispatch<SetStateAction<string>>;
  setSelected: Dispatch<SetStateAction<string[]>>;
  setShowPushDrawer: Dispatch<SetStateAction<boolean>>;
  setShowWhiteboard: Dispatch<SetStateAction<boolean>>;
  setBusy: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
  setReport: Dispatch<SetStateAction<ClassroomReport | null>>;
  setPresentation: Dispatch<SetStateAction<ClassroomPresentation | null>>;
  setCompetition: Dispatch<SetStateAction<ClassroomCompetition | null>>;
  setActivePoll: Dispatch<SetStateAction<ClassroomLivePoll | null>>;
}

/**
 * Session lifecycle commands: create, start, publish/reveal questions, manage
 * batches and end the session. The publish mode state lives here because only
 * these commands read it. Post-mutation refreshes name the single path that the
 * command can change instead of re-fetching every live resource.
 */
export function useClassroomTeacherSessionActions(options: UseClassroomTeacherSessionActionsOptions) {
  const {
    scope,
    selected,
    session,
    getCsrfToken,
    refreshLive,
    resetWhiteboardSync,
    loadedReportSessionIdRef,
    setSession,
    setPin,
    setSelected,
    setShowPushDrawer,
    setShowWhiteboard,
    setBusy,
    setError,
    setNotice,
    setReport,
    setPresentation,
    setCompetition,
    setActivePoll,
  } = options;
  const [mode, setMode] = useState<ClassroomPublishedMode>('single');

  async function create() {
    if (!scope) return;
    setBusy('create');
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.create(
        {
          schoolId: scope.school.schoolId,
          classId: scope.assignment.classId,
          subjectId: scope.assignment.subjectId,
          questionIds: selected,
          day: '',
          period: null,
          publishedMode: mode,
        },
        csrf,
      );
      setSession(out.session);
      setPin(out.pin);
      sessionStorage.setItem('almeaa:classroom:pin:' + out.session.id, out.pin);
      setNotice('تم إنشاء الحصة. PIN وQR جاهزان؛ الخادم وحده يتحقق من عضوية الطالب.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنشاء الحصة');
    } finally {
      setBusy('');
    }
  }

  async function start() {
    if (!session) return;
    setBusy('start');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.start(session.id, session.revision, csrf);
      setSession(out.session);
      setNotice('الحصة مباشرة الآن. يمكن للطلاب الانضمام بالرمز أو QR.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر بدء الحصة');
    } finally {
      setBusy('');
    }
  }

  async function publish(ordinal = 0) {
    if (!session) return false;
    setBusy('publish');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.publish(session.id, ordinal, csrf);
      setSession(out.session);
      setNotice(out.session.publishedMode === 'batch' ? 'تم تأكيد نشر الدفعة للطلاب.' : 'تم تأكيد نشر السؤال للطلاب.');
      await refreshLive(['presentation']);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر نشر السؤال');
      return false;
    } finally {
      setBusy('');
    }
  }

  async function reveal() {
    if (!session || session.activeQuestionOrdinal === null) return;
    setBusy('reveal');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.reveal(session.id, session.activeQuestionOrdinal, csrf);
      await refreshLive(['presentation']);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إظهار الحل');
    } finally {
      setBusy('');
    }
  }

  async function endBatch() {
    if (!session?.activeBatchId) return;
    setBusy('batch');
    setError('');
    try {
      const csrf = await getCsrfToken();
      await classroomClient.endBatch(session.id, session.activeBatchId, csrf);
      setSession((x) => (x ? { ...x, activeBatchId: '', activeQuestionOrdinal: null } : x));
      setPresentation(null);
      setCompetition(null);
      setNotice('تم إنهاء الدفعة. يمكنك اختيار أسئلة وإضافة الدفعة التالية.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء الدفعة');
    } finally {
      setBusy('');
    }
  }

  async function appendBatch(batchLabel = 'دفعة جديدة') {
    if (!session || selected.length === 0) return;
    const ids = selected.slice(0, 20);
    setBusy('append');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.appendBatch(
        session.id,
        batchLabel.trim() || 'دفعة جديدة',
        ids,
        csrf,
      );
      setSelected([]);
      setShowPushDrawer(false);
      setNotice('تمت إضافة الدفعة؛ جارٍ انتظار تأكيد النشر.');
      if (!out.batch.questions[0] || !await publish(out.batch.questions[0].ordinal)) {
        setNotice('تمت إضافة الدفعة فقط؛ لم يصل تأكيد النشر. راجع حالة الحصة قبل إعادة النشر.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إضافة الدفعة');
    } finally {
      setBusy('');
    }
  }

  async function endSession() {
    if (!session) return;
    setBusy('end');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const out = await classroomClient.end(session.id, csrf);
      resetWhiteboardSync();
      loadedReportSessionIdRef.current = out.report.sessionId || session.id;
      setReport(out.report);
      setSession((x) =>
        x ? { ...x, status: 'ended', activeBatchId: '', activeQuestionOrdinal: null } : x,
      );
      setPresentation(null);
      setCompetition(null);
      setActivePoll(null);
      setShowWhiteboard(false);
      setNotice('انتهت الحصة وحُفظ التقرير النهائي غير القابل للتعديل.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إنهاء الحصة');
    } finally {
      setBusy('');
    }
  }

  return { mode, setMode, create, start, publish, reveal, endBatch, appendBatch, endSession };
}
