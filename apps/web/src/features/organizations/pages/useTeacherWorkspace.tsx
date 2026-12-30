import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  const [workspaceError, setWorkspaceError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Modals
  const [schedulerOpen, setShowSchedulerModal] = useState(false);
  const [schedulerScope, setSchedulerScope] = useState('');
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [targetAssignmentForLaunch, setTargetAssignmentForLaunch] = useState('');
  const [preparedLaunch, setPreparedLaunch] = useState<PreparedClassroomLaunch>();

  // Real active session detection
  const [activeResult,setActiveResult]=useState<{key:string;session:ClassroomSession|null}>();
  const workspaceRequest=useRef<AbortController|null>(null);
  const activeRequest=useRef<AbortController|null>(null);


  const isTeacher = Boolean(
    user?.role === 'teacher' ||
    user?.roles?.includes('teacher') ||
    user?.role === 'admin' ||
    user?.roles?.includes('admin')
  );

  // Load teacher workspace
  const loadWorkspace = useCallback(async () => {
    if (authLoading || !isTeacher || !user?.id) return;
    workspaceRequest.current?.abort();
    const controller=new AbortController();
    workspaceRequest.current=controller;
    setBusy(true);
    setWorkspaceError('');
    try {
      const res = await organizationsClient.teacherWorkspace(controller.signal);
      if(controller.signal.aborted)return;
      setWorkspace(res);
      if (res.schools.length > 0) setSelectedSchoolId((current) => current || res.schools[0].schoolId);
    } catch (err: unknown) {
      if(controller.signal.aborted)return;
      setWorkspace(null);
      setWorkspaceError(err instanceof Error && err.message ? err.message : 'تعذر تحميل مساحة المعلم');
    } finally {
      if(!controller.signal.aborted)setBusy(false);
    }
  }, [authLoading, isTeacher,user?.id]);

  useEffect(() => {
    const requestedSchool = searchParams.get('schoolId');
    if (requestedSchool) setSelectedSchoolId(requestedSchool);
  }, [searchParams]);

  useEffect(() => {
    let cancelled=false;
    queueMicrotask(()=>{if(!cancelled)void loadWorkspace()});
    return()=>{cancelled=true;workspaceRequest.current?.abort();};
  }, [loadWorkspace]);

  const selectedSchool: TeacherWorkspaceSchool | undefined = useMemo(() => {
    if (!workspace || workspace.schools.length === 0) return undefined;
    return selectedSchoolId ? workspace.schools.find((s) => s.schoolId === selectedSchoolId) : workspace.schools[0];
  }, [workspace, selectedSchoolId]);

  const activeKey=JSON.stringify([user?.id,selectedSchool?.schoolId,selectedSchool?.assignments.map(a=>[a.classId,a.subjectId])]);
  const activeSession=activeResult?.key===activeKey?activeResult.session:null;
  const currentActiveKey=useRef(activeKey);
  currentActiveKey.current=activeKey;
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  const endRequests=useRef(new Set<string>());
  const [endingKeys,setEndingKeys]=useState<string[]>([]);
  const endingActiveSession=Boolean(activeSession&&endingKeys.includes(activeKey+':'+activeSession.id));

  const checkActiveSessions = useCallback(async () => {
    if(authLoading||!isTeacher||!user?.id||!selectedSchool||
      (selectedSchool.modules!==undefined&&!selectedSchool.modules.includes('SMART_CLASSROOM'))||
      document.visibilityState==='hidden'||activeRequest.current)return;
    const controller=new AbortController();
    activeRequest.current=controller;
    try {
      const res=await classroomClient.teacherSessions(selectedSchool.schoolId,controller.signal);
      if(controller.signal.aborted)return;
      const live=(res.sessions||[]).find(s=>s.status==='live'&&s.teacherId===user.id&&s.schoolId===selectedSchool.schoolId&&
        selectedSchool.assignments.some(a=>a.classId===s.classId&&a.subjectId===s.subjectId));
      setActiveResult({key:activeKey,session:live||null});
    }catch{
      if(!controller.signal.aborted)setActiveResult({key:activeKey,session:null});
    }finally{
      if(activeRequest.current===controller)activeRequest.current=null;
    }
  },[authLoading,isTeacher,user?.id,selectedSchool,activeKey]);

  // At most one in-flight read, only on the selected school and visible tab.
  useEffect(()=>{
    let cancelled=false;
    queueMicrotask(()=>{if(!cancelled)void checkActiveSessions()});
    const interval=setInterval(()=>void checkActiveSessions(),15000);
    const visible=()=>{if(document.visibilityState==='visible')void checkActiveSessions();};
    document.addEventListener('visibilitychange',visible);
    return()=>{
      cancelled=true;clearInterval(interval);document.removeEventListener('visibilitychange',visible);
      activeRequest.current?.abort();activeRequest.current=null;
    };
  },[checkActiveSessions]);

  const teacherClassesKey = useMemo(() => {
    const unique = new Map<string, { id: string; name: string }>();
    for (const assignment of selectedSchool?.assignments || []) {
      if (!unique.has(assignment.classId)) {
        unique.set(assignment.classId, { id: assignment.classId, name: assignment.className });
      }
    }
    return JSON.stringify(Array.from(unique.values()));
  }, [selectedSchool]);
  // Identical workspace refreshes should not trigger duplicate roster/evidence reads.
  const teacherClasses = useMemo(() => JSON.parse(teacherClassesKey) as Array<{id:string;name:string}>, [teacherClassesKey]);

  // Multi-Dimensional Skills Filter States (Tab 5)
  const evidence = useTeacherLearningEvidence(selectedSchool, teacherClasses, activeTab === 'skills-radar' || activeTab === 'learning-evidence');

  const assessmentsCount = useTeacherAssessments(selectedSchool?.schoolId);

  const handleTabChange = (tab: TeacherTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  const schedulerKey = JSON.stringify([user?.id, selectedSchool?.schoolId]);
  const showSchedulerModal = schedulerOpen && schedulerScope === schedulerKey;
  useEffect(()=>{
    if(schedulerOpen&&schedulerScope!==schedulerKey){
      setShowSchedulerModal(false);
      setPreparedLaunch(undefined);
      setTargetAssignmentForLaunch('');
    }
  },[schedulerKey,schedulerOpen,schedulerScope]);

  const openScheduler = (assignmentId = '', prepared?: PreparedClassroomLaunch) => {
    if (!user?.id || !selectedSchool) return;
    setSchedulerScope(schedulerKey);
    setTargetAssignmentForLaunch(assignmentId);
    setPreparedLaunch(prepared);
    setShowSchedulerModal(true);
  };

  const handleEndActiveSession = async () => {
    if (!activeSession) return;
    const sessionID=activeSession.id;
    const capturedKey=activeKey;
    const operationKey=capturedKey+':'+sessionID;
    if(endRequests.current.has(operationKey))return;
    endRequests.current.add(operationKey);
    setEndingKeys(keys=>[...keys,operationKey]);
    try {
      const csrf = await getCsrfToken();
      if(!mounted.current||currentActiveKey.current!==capturedKey)return;
      await classroomClient.end(sessionID, csrf);
      if(!mounted.current||currentActiveKey.current!==capturedKey)return;
      activeRequest.current?.abort();activeRequest.current=null;
      setActiveResult({key:capturedKey,session:null});
      setFeedback('✅ تم إنهاء الحصة الذكية بنجاح وحفظ تقريرها.');
      void checkActiveSessions();
    } catch (err: unknown) {
      if(mounted.current&&currentActiveKey.current===capturedKey)setFeedback('❌ تعذر تأكيد إنهاء الحصة: ' + (err instanceof Error ? err.message : ''));
    } finally {
      endRequests.current.delete(operationKey);
      if(mounted.current)setEndingKeys(keys=>keys.filter(key=>key!==operationKey));
    }
  };

  return {
    user, authLoading, navigate, setSearchParams, activeTab,
    workspace, selectedSchoolId, setSelectedSchoolId, busy, workspaceError,
    feedback, setFeedback, showSchedulerModal, setShowSchedulerModal, showCertificateModal,
    setShowCertificateModal, targetAssignmentForLaunch, preparedLaunch,
    activeSession, endingActiveSession, isTeacher, loadWorkspace, checkActiveSessions,
    selectedSchool, teacherClasses, evidence, assessmentsCount,
    handleTabChange, openScheduler, handleEndActiveSession,
  };
}
