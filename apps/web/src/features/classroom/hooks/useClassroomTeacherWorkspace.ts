import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { contentClient } from '../../content/api/content-client';
import {
  organizationsClient,
  type RosterMember,
  type TeacherWorkspace,
  type TeacherWorkspaceAssignment,
  type TeacherWorkspaceSchool,
} from '../../organizations/api/organizations-client';
import { classroomClient } from '../api/classroom-client';
import type {
  ClassroomQuestionSummary,
  ClassroomReport,
  ClassroomSession,
} from '../api/classroom-types';
import type { ClassroomTeacherScope } from './classroomTeacherTypes';

interface UseClassroomTeacherWorkspaceOptions {
  requestedSchoolId: string;
  requestedAssignmentId: string;
  requestedSessionId: string;
  scopeEpoch: MutableRefObject<number>;
  loadedReportSessionIdRef: MutableRefObject<string>;
  resetWhiteboardSync: () => void;
  resetWhiteboardState: () => void;
  resetLiveState: () => void;
  setSession: Dispatch<SetStateAction<ClassroomSession | null>>;
  setPin: Dispatch<SetStateAction<string>>;
  setReport: Dispatch<SetStateAction<ClassroomReport | null>>;
  setBusy: Dispatch<SetStateAction<string>>;
  setError: Dispatch<SetStateAction<string>>;
  setShowWhiteboard: Dispatch<SetStateAction<boolean>>;
  setShowPollModal: Dispatch<SetStateAction<boolean>>;
  setShowRosterDrawer: Dispatch<SetStateAction<boolean>>;
  setShowPushDrawer: Dispatch<SetStateAction<boolean>>;
  setSearchParams: (next: URLSearchParams) => void;
}

/**
 * Teacher workspace/scope/question-picker state: loads the workspace, scoped
 * sessions, question page and roster. Every load is abortable and epoch-guarded
 * so switching scope or unmounting cannot write stale data.
 */
export function useClassroomTeacherWorkspace(options: UseClassroomTeacherWorkspaceOptions) {
  const {
    requestedSchoolId,
    requestedAssignmentId,
    requestedSessionId,
    scopeEpoch,
    loadedReportSessionIdRef,
    resetWhiteboardSync,
    resetWhiteboardState,
    resetLiveState,
    setSession,
    setPin,
    setReport,
    setBusy,
    setError,
    setShowWhiteboard,
    setShowPollModal,
    setShowRosterDrawer,
    setShowPushDrawer,
    setSearchParams,
  } = options;

  const [workspace, setWorkspace] = useState<TeacherWorkspace | null>(null);
  const [subjectNames, setSubjectNames] = useState<Record<string, string>>({});
  const [skillNames, setSkillNames] = useState<Record<string, string>>({});
  const [scope, setScope] = useState<ClassroomTeacherScope | null>(null);
  const [questions, setQuestions] = useState<ClassroomQuestionSummary[]>([]);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  const loadControllerRef = useRef<AbortController | null>(null);
  useEffect(() => () => loadControllerRef.current?.abort(), []);

  const loadWorkspace = useCallback(async () => {
    const epoch = ++scopeEpoch.current;
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    const { signal } = controller;
    resetWhiteboardSync();
    loadedReportSessionIdRef.current = '';
    setBusy('load');
    setError('');
    setScope(null);
    setSession(null);
    setQuestions([]);
    setRoster([]);
    resetLiveState();
    setReport(null);
    setPin('');
    resetWhiteboardState();
    try {
      const [w, t, sessions] = await Promise.all([
        organizationsClient.teacherWorkspace(signal),
        contentClient.taxonomyCore(signal),
        classroomClient.teacherSessions(signal),
      ]);
      if (epoch !== scopeEpoch.current || signal.aborted) return;
      setWorkspace(w);
      setSubjectNames(Object.fromEntries(t.subjects.map((x) => [x.id, x.name])));
      void contentClient
        .taxonomyFull(signal)
        .then((full) => {
          if (epoch === scopeEpoch.current && !signal.aborted) {
            setSkillNames(Object.fromEntries((full.skills || []).map((s) => [s.id, s.name])));
          }
        })
        .catch(() => {});

      const school = requestedSchoolId
        ? w.schools.find((x) => x.schoolId === requestedSchoolId)
        : w.schools[0];
      const assignment = requestedAssignmentId
        ? school?.assignments.find((x) => x.assignmentId === requestedAssignmentId)
        : school?.assignments[0];
      if ((requestedSchoolId && !school) || (requestedAssignmentId && !assignment)) {
        setError('النطاق المحدد لم يعد ضمن تكليفاتك');
        return;
      }
      if (school && assignment) {
        setScope({ school, assignment });
        const scoped = sessions.sessions.filter(
          (x) =>
            x.schoolId === school.schoolId &&
            x.classId === assignment.classId &&
            x.subjectId === assignment.subjectId,
        );
        const active = requestedSessionId
          ? scoped.find((x) => x.id === requestedSessionId)
          : scoped.find((x) => x.status === 'live') ||
            scoped.find((x) => x.status === 'draft' || x.status === 'scheduled');
        if (requestedSessionId && !active) {
          setScope(null);
          setError('الحصة المحددة غير متاحة ضمن هذا التكليف');
          return;
        }
        setSession(active || null);
      }
    } catch (e) {
      if (epoch === scopeEpoch.current && !signal.aborted) {
        setError(e instanceof Error ? e.message : 'تعذر تحميل مساحة الفصل الذكي');
      }
    } finally {
      if (epoch === scopeEpoch.current && !signal.aborted) setBusy('');
      // Keep the controller until the next load/scope switch/unmount so the
      // fire-and-forget taxonomyFull read is aborted with everything else.
    }
  }, [
    requestedSchoolId,
    requestedAssignmentId,
    requestedSessionId,
    scopeEpoch,
    loadedReportSessionIdRef,
    resetWhiteboardSync,
    resetWhiteboardState,
    resetLiveState,
    setSession,
    setPin,
    setReport,
    setBusy,
    setError,
  ]);

  const chooseScope = useCallback(
    (school: TeacherWorkspaceSchool, assignment: TeacherWorkspaceAssignment) => {
      ++scopeEpoch.current;
      loadControllerRef.current?.abort();
      loadControllerRef.current = null;
      resetWhiteboardSync();
      loadedReportSessionIdRef.current = '';
      setScope({ school, assignment });
      setSelected([]);
      setSession(null);
      setPin('');
      resetLiveState();
      setReport(null);
      resetWhiteboardState();
      setShowWhiteboard(false);
      setShowPollModal(false);
      setShowRosterDrawer(false);
      setShowPushDrawer(false);
      setSearchParams(
        new URLSearchParams({ schoolId: school.schoolId, assignmentId: assignment.assignmentId }),
      );
    },
    [
      scopeEpoch,
      loadedReportSessionIdRef,
      resetWhiteboardSync,
      resetWhiteboardState,
      resetLiveState,
      setSession,
      setPin,
      setReport,
      setShowWhiteboard,
      setShowPollModal,
      setShowRosterDrawer,
      setShowPushDrawer,
      setSearchParams,
    ],
  );

  const loadQuestions = useCallback(
    async (signal: AbortSignal) => {
      if (!scope) return;
      try {
        const result = await classroomClient.questions(
          {
            schoolId: scope.school.schoolId,
            classId: scope.assignment.classId,
            subjectId: scope.assignment.subjectId,
            search,
            limit: 30,
          },
          signal,
        );
        if (!signal.aborted) setQuestions(result.items);
      } catch (e) {
        if (!signal.aborted) {
          setQuestions([]);
          setError(e instanceof Error ? e.message : 'تعذر تحميل أسئلة الحصة');
        }
      }
    },
    [scope, search, setError],
  );

  useEffect(() => {
    setQuestions([]);
    if (!scope) return;
    const controller = new AbortController();
    void loadQuestions(controller.signal);
    return () => controller.abort();
  }, [scope, loadQuestions]);

  const rosterSchoolId = scope?.school.schoolId;
  const rosterClassId = scope?.assignment.classId;
  useEffect(() => {
    if (!rosterSchoolId || !rosterClassId) {
      setRoster([]);
      return;
    }
    const controller = new AbortController();
    organizationsClient
      .students(rosterSchoolId, rosterClassId, controller.signal)
      .then((x) => {
        if (!controller.signal.aborted) setRoster(x.members);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRoster([]);
      });
    return () => controller.abort();
  }, [rosterSchoolId, rosterClassId]);

  const toggle = useCallback((id: string) => {
    setSelected((rows) =>
      rows.includes(id) ? rows.filter((x) => x !== id) : rows.length >= 30 ? rows : [...rows, id],
    );
  }, []);

  return {
    workspace,
    subjectNames,
    skillNames,
    scope,
    questions,
    selected,
    setSelected,
    search,
    setSearch,
    roster,
    loadWorkspace,
    chooseScope,
    toggle,
  };
}
