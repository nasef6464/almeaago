import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Award, BarChart3, BookOpenCheck, LayoutDashboard, Presentation, Target, Trophy } from 'lucide-react';

import { useAuth } from '../../auth/state/AuthProvider';
import { organizationsClient, type TeacherWorkspace, type TeacherWorkspaceSchool } from '../api/organizations-client';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomSession } from '../../classroom/api/classroom-types';
import { type PreparedClassroomLaunch } from '../components/TeacherSmartClassroomSchedulerModal';
import { useTeacherAssessments } from '../hooks/useTeacherAssessments';
import { useTeacherLearningEvidence } from '../hooks/useTeacherLearningEvidence';

export type TeacherTab =
  | 'overview'
  | 'smart-classroom'
  | 'prepared-questions'
  | 'reports'
  | 'skills-radar'
  | 'learning-evidence'
  | 'assessments'
  | 'certificates';

export const TEACHER_NAV_ITEMS: Array<{ id: TeacherTab; label: string; icon: React.ReactNode; badge?: string | number }> = [
  { id: 'overview', label: 'نظرة عامة', icon: <LayoutDashboard size={19} /> },
  { id: 'smart-classroom', label: 'إدارة الحصص والجدول', icon: <Presentation size={19} />, badge: 'بث حي' },
  { id: 'prepared-questions', label: 'بنك التحضير المسبق', icon: <Target size={19} /> },
  { id: 'reports', label: 'تقارير الحصص والمهارات', icon: <BarChart3 size={19} /> },
  { id: 'skills-radar', label: 'رادار فجوات الفصول', icon: <Award size={19} /> },
  { id: 'learning-evidence', label: 'التعلم والجاهزية', icon: <Target size={19} /> },
  { id: 'assessments', label: 'اختباراتي وتكليفاتي', icon: <BookOpenCheck size={19} /> },
  { id: 'certificates', label: 'شهادات التقدير والتحفيز', icon: <Trophy size={19} /> },
];

export function useTeacherWorkspace() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const requestedTab = (searchParams.get('tab') as TeacherTab) || 'overview';
  const [activeTab, setActiveTab] = useState<TeacherTab>(
    TEACHER_NAV_ITEMS.some((i) => i.id === requestedTab) ? requestedTab : 'overview'
  );

  const [workspace, setWorkspace] = useState<TeacherWorkspace | null>(null);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(() => searchParams.get('schoolId') || '');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Modals
  const [showSchedulerModal, setShowSchedulerModal] = useState(false);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showCreateAssessmentModal, setShowCreateAssessmentModal] = useState(false);
  const [targetClassForLaunch, setTargetClassForLaunch] = useState('');
  const [preparedLaunch, setPreparedLaunch] = useState<PreparedClassroomLaunch>();

  // Real active session detection
  const [activeSession, setActiveSession] = useState<ClassroomSession | null>(null);

  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizKind, setNewQuizKind] = useState<'test' | 'drill'>('test');
  const [newQuizClass, setNewQuizClass] = useState('');

  const isTeacher = Boolean(
    user?.role === 'teacher' ||
    user?.roles?.includes('teacher') ||
    user?.role === 'admin' ||
    user?.roles?.includes('admin')
  );

  // Load teacher workspace
  const loadWorkspace = useCallback(async () => {
    if (authLoading || !isTeacher) return;
    setBusy(true);
    setError('');
    setWorkspaceError('');
    try {
      const res = await organizationsClient.teacherWorkspace();
      setWorkspace(res);
      if (res.schools.length > 0) setSelectedSchoolId((current) => current || res.schools[0].schoolId);
    } catch (err: unknown) {
      setWorkspace(null);
      setWorkspaceError(err instanceof Error && err.message ? err.message : 'تعذر تحميل مساحة المعلم');
    } finally {
      setBusy(false);
    }
  }, [authLoading, isTeacher]);

  useEffect(() => {
    const requestedSchool = searchParams.get('schoolId');
    if (requestedSchool) setSelectedSchoolId(requestedSchool);
  }, [searchParams]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Check for active sessions on interval
  const checkActiveSessions = useCallback(async () => {
    try {
      const res = await classroomClient.teacherSessions();
      const live = (res.sessions || []).find((s) => s.status === 'live');
      setActiveSession(live || null);
    } catch {
      setActiveSession(null);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !isTeacher) return;
    void checkActiveSessions();
    const interval = setInterval(() => void checkActiveSessions(), 6000);
    return () => clearInterval(interval);
  }, [authLoading, isTeacher, checkActiveSessions]);

  const selectedSchool: TeacherWorkspaceSchool | undefined = useMemo(() => {
    if (!workspace || workspace.schools.length === 0) return undefined;
    return selectedSchoolId ? workspace.schools.find((s) => s.schoolId === selectedSchoolId) : workspace.schools[0];
  }, [workspace, selectedSchoolId]);

  const teacherClasses = useMemo(() => {
    const unique = new Map<string, { id: string; name: string }>();
    for (const assignment of selectedSchool?.assignments || []) {
      if (!unique.has(assignment.classId)) {
        unique.set(assignment.classId, { id: assignment.classId, name: assignment.className });
      }
    }
    return Array.from(unique.values());
  }, [selectedSchool]);

  const [teacherStudents, setTeacherStudents] = useState<Array<{ id: string; name: string; className: string }>>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);

  useEffect(() => {
    if (!selectedSchool || !selectedSchool.assignments || selectedSchool.assignments.length === 0) {
      setTeacherStudents([]);
      return;
    }
    const ctrl = new AbortController();
    setTeacherStudents([]);
    setStudentsLoading(true);

    const loadStudents = async () => {
      try {
        const studentPromises = selectedSchool.assignments.map(async (a) => {
          try {
            const res = await organizationsClient.students(selectedSchool.schoolId, a.classId, ctrl.signal);
            return (res.members || []).map((m) => ({
              id: m.userId,
              name: m.name,
              className: a.className,
            }));
          } catch {
            return [];
          }
        });
        const allByClass = await Promise.all(studentPromises);
        if (ctrl.signal.aborted) return;
        const flattened = allByClass.flat();
        const seen = new Set<string>();
        const unique = flattened.filter((s) => {
          if (seen.has(s.id)) return false;
          seen.add(s.id);
          return true;
        });
        setTeacherStudents(unique);
      } finally {
        if (!ctrl.signal.aborted) setStudentsLoading(false);
      }
    };

    void loadStudents();
    return () => ctrl.abort();
  }, [selectedSchool]);

  // Multi-Dimensional Skills Filter States (Tab 5)
  const evidence = useTeacherLearningEvidence(selectedSchool, teacherClasses);

  const showTransientFeedback = useCallback((msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 5500);
  }, []);

  const { teacherAssessments, creatingAssessment, createAssessment } = useTeacherAssessments({
    selectedSchool,
    teacherStudentsCount: teacherStudents.length,
    userId: user?.id || '',
    getCsrfToken,
    onFeedback: showTransientFeedback,
  });

  const handleTabChange = (tab: TeacherTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  const openScheduler = (classId = '', prepared?: PreparedClassroomLaunch) => {
    setTargetClassForLaunch(classId);
    setPreparedLaunch(prepared);
    setShowSchedulerModal(true);
  };

  const handleEndActiveSession = async () => {
    if (!activeSession) return;
    try {
      const csrf = await getCsrfToken().catch(() => '');
      await classroomClient.end(activeSession.id, csrf);
      setActiveSession(null);
      setFeedback('✅ تم إنهاء الحصة الذكية بنجاح وحفظ تقريرها.');
      setTimeout(() => setFeedback(''), 4000);
      void checkActiveSessions();
    } catch (err: unknown) {
      setFeedback('❌ حدث خطأ أثناء إنهاء الحصة: ' + (err instanceof Error ? err.message : ''));
    }
  };

  const handleCreateAssessment = async () => {
    const ok = await createAssessment(newQuizTitle, newQuizKind, newQuizClass);
    if (ok) {
      setNewQuizTitle('');
      setShowCreateAssessmentModal(false);
    }
  };

  return {
    user, authLoading, navigate, setSearchParams, activeTab,
    workspace, selectedSchoolId, setSelectedSchoolId, busy, workspaceError,
    feedback, setFeedback, showSchedulerModal, setShowSchedulerModal, showCertificateModal,
    setShowCertificateModal, showCreateAssessmentModal, setShowCreateAssessmentModal, targetClassForLaunch, preparedLaunch,
    activeSession, newQuizTitle, setNewQuizTitle, newQuizKind, setNewQuizKind,
    newQuizClass, setNewQuizClass, isTeacher, loadWorkspace, checkActiveSessions,
    selectedSchool, teacherClasses, teacherStudents, evidence, teacherAssessments,
    creatingAssessment, handleTabChange, openScheduler, handleEndActiveSession, handleCreateAssessment,
  };
}
