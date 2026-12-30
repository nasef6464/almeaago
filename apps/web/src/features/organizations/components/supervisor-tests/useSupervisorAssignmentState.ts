import { apiFetch, localizedApiMessage, userFacingError } from '../../../../shared/api/http';
import { useEffect, useState, useRef } from 'react';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import type { AssessmentItem } from './supervisorTestsTypes';
import { organizationsClient } from '../../api/organizations-client';
import { confirmSupportGroupRoster, matchesSupportAssessment, type TeacherSupportGroup } from '../../utils/teacherSupportGroup';
import { parseEndOfDayISO } from './supervisorTestsUtils';

export type SupervisorAssignmentState = ReturnType<typeof useSupervisorAssignmentState>;

export function useSupervisorAssignmentState(scope: SupervisorTestsScope, ui: SupervisorUiState) {
  const { schoolId, roleMode, teacherAssignments,onClearSupportGroup } = scope;
  const { setFeedback, getCsrf, user } = ui;

  const [assignGroup,setAssignGroup]=useState<TeacherSupportGroup>();
  const [confirmedGroupSkill,setConfirmedGroupSkill]=useState(false);
  const latestScope=useRef(scope); latestScope.current=scope;
  const groupCheck=useRef<AbortController | undefined>(undefined);
  const mounted=useRef(false);
  const latestActor=useRef(user?.id);latestActor.current=user?.id;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;groupCheck.current?.abort()}},[]);
  const [assignQuiz, setAssignQuiz] = useState<AssessmentItem | null>(null);
  const latestQuiz=useRef(assignQuiz);latestQuiz.current=assignQuiz;

  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);

  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  const [dueDate, setDueDate] = useState('');

  const [maxAttempts, setMaxAttempts] = useState<number>(2);

  const [message, setMessage] = useState('');

  const [savingAssign, setSavingAssign] = useState(false);

  const assigningRef = useRef(false);

  const handleOpenAssign = (quiz: AssessmentItem, group?:TeacherSupportGroup) => {
      if(assigningRef.current)return;
      if(group && (roleMode!=='teacher' || !quiz.isPublished || !matchesSupportAssessment(group,quiz.subjectId,teacherAssignments))) return;
      setAssignGroup(group);
      setConfirmedGroupSkill(false);
      setAssignQuiz(quiz);
      setFeedback('');
      setSelectedClassIds([]);
      setSelectedStudentIds(group?.students.map(s=>s.id)??[]);
      setDueDate(quiz.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]);
      setMaxAttempts(2);
      setMessage('');
    };

  const handleSaveAssign = async () => {
      if (!assignQuiz || !user?.id || assigningRef.current) return;
      if (!schoolId || (selectedClassIds.length === 0 && selectedStudentIds.length === 0)) {
        setFeedback('اختر مدرسة وفصلًا أو طالبًا قبل حفظ التكليف.');
        return;
      }
      if(roleMode==='teacher'){
        const eligible=teacherAssignments.filter(a=>a.subjectId===assignQuiz.subjectId).map(a=>a.classId);
        if(!assignQuiz.subjectId||!eligible.length||selectedClassIds.some(id=>!eligible.includes(id))){
          setFeedback('الفصل أو مادة الاختبار لم تعد ضمن إسنادك الحالي. راجع التكليف.');
          return;
        }
      }
      if(assignGroup && (!confirmedGroupSkill || scope.supportGroup!==assignGroup || !matchesSupportAssessment(assignGroup, assignQuiz.subjectId, teacherAssignments)
          || selectedClassIds.length > 0 || selectedStudentIds.length === 0
          || selectedStudentIds.some(id=>!assignGroup.students.some(s=>s.id===id)))) {
        setFeedback('راجع اختيار مجموعة الدعم ونطاق التكليف الحالي.');
        return;
      }
      const actorId=user.id;
      const stillCurrent=()=>mounted.current&&latestActor.current===actorId&&latestScope.current.schoolId===schoolId&&latestScope.current.roleMode===roleMode&&latestQuiz.current?.id===assignQuiz.id;
      assigningRef.current = true;
      setSavingAssign(true);
      setFeedback('');
      let dispatched = false;
      let definitiveRejection = false;
      try {
        if(assignGroup) {
          const controller=new AbortController();
          groupCheck.current=controller;
          const valid=await confirmSupportGroupRoster(selectedStudentIds,assignGroup.classId,page=>organizationsClient.roster(schoolId,{role:'student',isActive:true,classId:assignGroup.classId,page,limit:100},controller.signal));
          if(controller.signal.aborted||!stillCurrent())return;
          if(!valid || latestScope.current.supportGroup!==assignGroup || latestScope.current.schoolId!==schoolId
            || !matchesSupportAssessment(assignGroup,assignQuiz.subjectId,latestScope.current.teacherAssignments)) {
            setFeedback('تعذر تأكيد عضوية جميع الطلاب المحددين في الفصل الحالي. أعد فتح الرادار للتحقق قبل التكليف.');
            return;
          }
        }
        const csrf = await getCsrf();
        if(!stillCurrent())return;
        if(roleMode==='teacher'){
          const eligible=latestScope.current.teacherAssignments.filter(a=>a.subjectId===assignQuiz.subjectId).map(a=>a.classId);
          if(!assignQuiz.subjectId||!eligible.length||selectedClassIds.some(id=>!eligible.includes(id))){
            setFeedback('تغيّر إسناد الاختبار قبل الحفظ. راجع الفصل أو المادة.');return;
          }
        }
        if(assignGroup && (groupCheck.current?.signal.aborted || latestScope.current.supportGroup!==assignGroup
           || latestScope.current.schoolId!==schoolId || !matchesSupportAssessment(assignGroup,assignQuiz.subjectId,latestScope.current.teacherAssignments))) {
          if(!groupCheck.current?.signal.aborted)setFeedback('تغيّر نطاق المجموعة. أعد فتح الرادار.');
          return;
        }
        if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
        dispatched = true;
        const response = await apiFetch(`/api/v1/assessments/${encodeURIComponent(assignQuiz.id)}/assignments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
          credentials: 'include',
          body: JSON.stringify({
            schoolId,
            classIds: selectedClassIds,
            userIds: selectedStudentIds,
            ...(assignGroup ? { expectedClassId: assignGroup.classId } : {}),
            supervisorMessage: message,
            opensAt: new Date().toISOString(),
            closesAt: parseEndOfDayISO(dueDate),
            maxAttemptsOverride: maxAttempts,
          }),
        });
        if(!stillCurrent())return;
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          definitiveRejection = response.status >= 400 && response.status < 500 && response.status !== 408;
          throw new Error(localizedApiMessage(response.status, body?.message || body?.error?.message, 'تعذر حفظ التكليف.'));
        }
        setFeedback(`✅ تم حفظ تكليف اختبار "${assignQuiz.title}" للطلاب المحددين.`);
        setAssignQuiz(null);
        if(assignGroup) onClearSupportGroup?.();
        setAssignGroup(undefined);
      } catch (cause) {
        if(!stillCurrent())return;
        if(dispatched && !definitiveRejection) {
          setFeedback('تعذر التأكد من حفظ التكليف؛ راجع التكليفات المحفوظة قبل إعادة المحاولة حتى لا يتكرر الإرسال.');
          setAssignQuiz(null);
          if(assignGroup) onClearSupportGroup?.();
          setAssignGroup(undefined);
        } else {
          setFeedback(userFacingError(cause, 'تعذر حفظ التكليف.'));
        }
      } finally {
        assigningRef.current = false;
        if(mounted.current)setSavingAssign(false);
      }
    };

  return {
    assignGroup, confirmedGroupSkill,setConfirmedGroupSkill,
    assignQuiz,
    setAssignQuiz,
    selectedClassIds,
    setSelectedClassIds,
    selectedStudentIds,
    setSelectedStudentIds,
    dueDate,
    setDueDate,
    maxAttempts,
    setMaxAttempts,
    message,
    setMessage,
    savingAssign,
    setSavingAssign,
    assigningRef,
    handleOpenAssign,
    handleSaveAssign,
  };
}
