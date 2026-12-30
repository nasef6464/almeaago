import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar, CheckCircle2, Clock3, ExternalLink,
  Presentation, School, Sparkles, Trophy, Users, X, Zap, Loader2
} from 'lucide-react';
import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../../classroom/api/classroom-client';
import type {ClassroomSession} from '../../classroom/api/classroom-types';
import {classroomLaunchCheckpointKey,readClassroomLaunchCheckpoint,writeClassroomLaunchCheckpoint,clearClassroomLaunchCheckpoint} from '../utils/classroomLaunchCheckpoint';
import type { TeacherWorkspace } from '../api/organizations-client';

export interface PreparedClassroomLaunch {
  schoolId: string;
  assignmentId: string;
  questionIds: string[];
  challengeQuestionIds: string[];
}

interface TeacherSmartClassroomSchedulerModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspace: TeacherWorkspace;
  initialSchoolId?: string;
  initialAssignmentId?: string;
  activeSession?: ClassroomSession | null;
  prepared?: PreparedClassroomLaunch;
  onSuccess?: (sessionId: string, pin: string) => void;
}

const SCHOOL_DAYS = [
  { id: 'sun', label: 'الأحد' },
  { id: 'mon', label: 'الإثنين' },
  { id: 'tue', label: 'الثلاثاء' },
  { id: 'wed', label: 'الأربعاء' },
  { id: 'thu', label: 'الخميس' },
  { id: 'fri', label: 'الجمعة' },
  { id: 'sat', label: 'السبت' },
];

const PERIODS = Array.from({ length: 7 }, (_, index) => ({
  id: String(index + 1),
  label: `الحصة ${index + 1}`,
}));

export const TeacherSmartClassroomSchedulerModal: React.FC<TeacherSmartClassroomSchedulerModalProps> = ({
  isOpen,
  onClose,
  workspace,
  initialSchoolId,
  initialAssignmentId,
  activeSession,
  prepared,
  onSuccess,
}) => {
  const navigate = useNavigate();
  const { getCsrfToken,user } = useAuth();

  const schoolId = initialSchoolId || '';
  const selectedSchool = workspace.schools.find(s=>s.schoolId===schoolId);
  const [assignmentId,setAssignmentId]=useState(prepared?.assignmentId||initialAssignmentId||
    (selectedSchool?.assignments.length===1?selectedSchool.assignments[0].assignmentId:''));
  const currentAssignment = selectedSchool?.assignments.find(a=>a.assignmentId===assignmentId);
  const weekday = new Intl.DateTimeFormat('en-US',{weekday:'short',timeZone:'Asia/Riyadh'}).format(new Date()).toLowerCase();
  const [selectedDay,setSelectedDay]=useState(SCHOOL_DAYS.find(d=>d.id===weekday)?.label||'');
  const [selectedPeriod,setSelectedPeriod]=useState('2');
  const [mode,setMode]=useState<'quick_start'|'speed_challenge'|'batch'>('speed_challenge');
  const [challengeTimerSeconds,setChallengeTimerSeconds]=useState(60);
  const [isSubmitting,setIsSubmitting]=useState(false);
  const [errorMessage,setErrorMessage]=useState('');
  const [launchSession,setLaunchSession]=useState<{id:string;revision:number;pin:string;schoolId:string;assignmentId:string}>();
  const [createUncertain,setCreateUncertain]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const mounted=useRef(true);
  const inFlight=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  useEffect(()=>{
    const node=dialog.current;
    if(isOpen&&!node?.open)node?.showModal();
    return()=>{if(node?.open)node.close()};
  },[isOpen]);

  if (!isOpen) return null;
  const scopeValid=Boolean(user?.id&&selectedSchool&&currentAssignment?.subjectId&&
    (selectedSchool.modules===undefined||selectedSchool.modules.includes('SMART_CLASSROOM'))&&
    (!prepared||(prepared.schoolId===schoolId&&prepared.assignmentId===assignmentId)));
  const activeForClass=scopeValid&&activeSession?.status==='live'&&activeSession.schoolId===schoolId&&
    activeSession.classId===currentAssignment?.classId?activeSession:null;
  const activeForAssignment=activeForClass?.subjectId===currentAssignment?.subjectId?activeForClass:null;
  const checkpointKey=scopeValid?classroomLaunchCheckpointKey(user!.id,schoolId,assignmentId):'';
  let recovery:ReturnType<typeof readClassroomLaunchCheckpoint>=null;
  if(checkpointKey&&!launchSession&&!isSubmitting){
    try{recovery=readClassroomLaunchCheckpoint(window.sessionStorage,checkpointKey)}catch{recovery={kind:'uncertain'};}
  }
  const recoverySessionId=recovery?.kind==='created'?recovery.sessionId:undefined;
  const needsVerification=createUncertain||Boolean(recovery);
  const controlsLocked=isSubmitting||Boolean(launchSession)||needsVerification;
  const closeDisabled=controlsLocked;

  function enterSession(id?:string) {
    const query=new URLSearchParams({schoolId:launchSession?.schoolId||schoolId,assignmentId:launchSession?.assignmentId||assignmentId});
    if(id)query.set('sessionId',id);
    // Only an explicit handoff to the exact existing session/scope, or a
    // confirmed successful start, clears an unresolved create checkpoint.
    if(checkpointKey){try{clearClassroomLaunchCheckpoint(window.sessionStorage,checkpointKey)}catch{/* storage may be disabled */}}
    onClose();
    navigate(`/school-teacher-dashboard/classroom?${query}`);
  }

  const handleLaunch=async()=>{
    if(inFlight.current||needsVerification||(!launchSession&&activeForClass))return;
    if(!scopeValid||!currentAssignment?.subjectId||!selectedDay||
      (prepared&&(!prepared.questionIds.length||prepared.questionIds.length>30))){
      setErrorMessage('لم يعد هذا التكليف متاحًا. اختر المدرسة والفصل والمادة ضمن صلاحياتك.');
      return;
    }
    inFlight.current=true;setIsSubmitting(true);setErrorMessage('');
    let session=launchSession;
    let attemptedCreate=false;
    try{
      const csrf=await getCsrfToken();
      if(!mounted.current)return;
      if(!session){
        let questionIds:string[]=[];
        if(prepared)questionIds=[...prepared.questionIds];
        else if(mode!=='quick_start'){
          const max=mode==='speed_challenge'?1:5;
          const qRes=await classroomClient.questions({schoolId,classId:currentAssignment.classId,subjectId:currentAssignment.subjectId,limit:max});
          if(!mounted.current)return;
          if(!Array.isArray(qRes.items)||qRes.items.length>max||qRes.items.some(q=>typeof q.id!=='string'||!q.id.trim()))throw new Error('تعذر التحقق من أسئلة بنك الفصل.');
          questionIds=qRes.items.map(q=>q.id);
          if(!questionIds.length)throw new Error('لا توجد أسئلة معتمدة متاحة لهذا التكليف. اختر حزمة تحضير أو أعد المحاولة.');
        }
        if(new Set(questionIds).size!==questionIds.length||questionIds.some(id=>!id.trim()))throw new Error('حزمة الأسئلة غير صالحة.');
        const challengeIds=prepared?[...prepared.challengeQuestionIds]:mode==='speed_challenge'?questionIds:[];
        if(new Set(challengeIds).size!==challengeIds.length||challengeIds.some(id=>!questionIds.includes(id)))throw new Error('أسئلة التحدي غير صالحة.');
        // The existing Create contract supports a knowingly empty free session.
        // A timed question is pinned at creation; its clock starts on publish.
        writeClassroomLaunchCheckpoint(window.sessionStorage,checkpointKey,{kind:'uncertain'});
        attemptedCreate=true;
        const res=await classroomClient.create({schoolId,classId:currentAssignment.classId,subjectId:currentAssignment.subjectId,
          questionIds,day:selectedDay,period:Number(selectedPeriod)||null,publishedMode:!prepared&&mode==='speed_challenge'?'single':'batch',
          ...(challengeIds.length?{challengeQuestionIds:challengeIds,challengeDurationSeconds:challengeTimerSeconds}:{})},csrf);
        if(!res.session?.id||!Number.isSafeInteger(res.session.revision)||res.session.revision<1||
          (res.session.schoolId!==undefined&&res.session.schoolId!==schoolId)||
          (res.session.classId!==undefined&&res.session.classId!==currentAssignment.classId)||
          (res.session.subjectId!==undefined&&res.session.subjectId!==currentAssignment.subjectId))throw new Error('تعذر التحقق من الحصة المنشأة.');
        session={id:res.session.id,revision:res.session.revision,pin:res.pin,schoolId,assignmentId};
        writeClassroomLaunchCheckpoint(window.sessionStorage,checkpointKey,{kind:'created',sessionId:session.id});
        sessionStorage.setItem(`almeaa:classroom:pin:${session.id}`,session.pin);
        if(!mounted.current)return;
        setLaunchSession(session);
      }
      // Never create again after a known session; Start is idempotent on a live session.
      if(session.schoolId!==schoolId||session.assignmentId!==assignmentId)throw new Error('تغير نطاق الحصة.');
      sessionStorage.setItem(`almeaa:classroom:pin:${session.id}`,session.pin);
      const started=await classroomClient.start(session.id,session.revision,csrf);
      if(!mounted.current)return;
      if(started.session?.id!==session.id||started.session.status!=='live')throw new Error('لم يؤكد الخادم بدء الحصة.');
      onSuccess?.(session.id,session.pin);
      enterSession(session.id);
    }catch(error){
      if(!mounted.current)return;
      const detail=error instanceof Error?error.message:'تعذر بدء الحصة الذكية الآن.';
      if(session){setLaunchSession(session);setErrorMessage(`تم إنشاء الحصة. تعذر تأكيد بدئها. ${detail}`);}
      else if(attemptedCreate){setCreateUncertain(true);setErrorMessage(`تعذر تأكيد إنشاء الحصة. تحقق من مساحة التكليف قبل محاولة جديدة. ${detail}`);}
      else setErrorMessage(detail);
    }finally{inFlight.current=false;if(mounted.current)setIsSubmitting(false);}
  };

  return (
    <dialog ref={dialog} aria-modal="true" aria-labelledby="classroom-scheduler-title" onCancel={e=>{e.preventDefault();if(!closeDisabled)onClose();}} className="fixed inset-0 z-[60] m-0 flex h-full w-full max-h-none max-w-none items-center justify-center border-0 bg-slate-950/70 p-3 sm:p-5 backdrop:bg-slate-950/70" dir="rtl">
      <div className="relative flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-l from-indigo-900 via-indigo-800 to-slate-900 p-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300">
              <Presentation size={24} />
            </div>
            <div>
              <h2 id="classroom-scheduler-title" className="text-xl font-black text-white">إعداد وإطلاق الحصة الذكية</h2>
              <p className="mt-0.5 text-xs text-indigo-200">
                الحصة تبدأ الآن وتبث مباشرة لطلاب الفصل عبر الرمز وQR وشاشة البروجكتور
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="إغلاق مجدول الحصة"
            className="rounded-xl p-2 text-indigo-200 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 max-h-[75vh] space-y-5 overflow-y-auto p-6">
          {activeForClass && !activeForAssignment && !launchSession&&<p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">توجد حصة جارية لهذا الفصل في مادة أخرى. أنهِ الحصة القائمة قبل بدء حصة جديدة.</p>}
          {activeForAssignment && !prepared && (
            <div className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-black text-amber-900">
                  <Zap size={16} className="text-amber-600 animate-pulse" />
                  <span>توجد حصة ذكية جارية بالفعل مسجلة على هذا النطاق</span>
                </div>
                <button
                  type="button"
                  disabled={controlsLocked}
                  onClick={() => {
                    enterSession(activeForAssignment.id);
                  }}
                  className="rounded-xl bg-amber-500 hover:bg-amber-600 px-3 py-1.5 text-xs font-black text-slate-950 shadow-xs transition-colors flex items-center gap-1"
                >
                  <ExternalLink size={13} /> دخول الحصة الحالية
                </button>
              </div>
            </div>
          )}

          {recovery&&!errorMessage&&<p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold">توجد محاولة إنشاء سابقة لم تُغلق بعد التحقق. افتح الحصة أو مساحة التكليف قبل أي محاولة جديدة.</p>}
          {errorMessage && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
              {errorMessage}
            </div>
          )}

          {/* School & Class Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">المدرسة المسندة</label>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800">
                <School size={16} className="text-indigo-600 shrink-0" />
                <span className="truncate">{selectedSchool?.schoolName || 'المدرسة المسندة'}</span>
              </div>
            </div>

            <div>
              <label htmlFor="classroom-scheduler-assignment" className="block text-xs font-black text-slate-700 mb-1.5">الفصل والمادة المستهدفان</label>
              <select
                id="classroom-scheduler-assignment"
                value={assignmentId}
                disabled={Boolean(prepared)||controlsLocked}
                onChange={(e) => setAssignmentId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                <option value="">اختر الفصل والمادة</option>
                {(prepared ? (currentAssignment ? [currentAssignment] : []) : selectedSchool?.assignments)?.map((a) => (
                  <option key={a.assignmentId} value={a.assignmentId}>
                    {a.className} · {a.subjectName||'المادة غير مسماة'} ({a.studentCount} طلاب)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Day & Period */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">اليوم الدراسي</label>
              <select
                value={selectedDay}
                disabled={controlsLocked}
                onChange={(e) => setSelectedDay(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                {SCHOOL_DAYS.map((d) => (
                  <option key={d.id} value={d.label}>{d.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-1.5">الحصة الدراسية</label>
              <select
                value={selectedPeriod}
                disabled={controlsLocked}
                onChange={(e) => setSelectedPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
              >
                {PERIODS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
          </div>

          {prepared ? <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
            <p className="font-bold">أسئلة الحزمة بالترتيب المحفوظ ({prepared.questionIds.length})</p>
            {prepared.challengeQuestionIds.length > 0 ? <label className="mt-2 flex flex-wrap items-center gap-2">
              مدة تحدي السؤال
              <select aria-label="مدة تحدي السؤال" value={challengeTimerSeconds} onChange={event => setChallengeTimerSeconds(Number(event.target.value))}
                disabled={controlsLocked} className="rounded-lg border bg-white px-2 py-1">
                {[30, 60, 90, 120].map(seconds => <option key={seconds} value={seconds}>{seconds} ثانية</option>)}
              </select>
              <span className="basis-full">المؤقت يبدأ عند نشر السؤال، ويخص الأسئلة المعلّمة كتحدٍ.</span>
            </label> : null}
          </div> : <>
          {/* Session Mode Selector */}
          <div>
            <label className="block text-xs font-black text-slate-700 mb-2">نمط الحصة والأسئلة</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={controlsLocked}
                onClick={() => setMode('speed_challenge')}
                className={`rounded-2xl border-2 p-3 text-right transition-all ${
                  mode === 'speed_challenge'
                    ? 'border-amber-500 bg-amber-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-amber-700 mb-1">
                  <Zap size={15} /> سؤال تحدي سريع ⚡
                </div>
                <p className="text-[11px] text-slate-500 leading-4">
                  سؤال تفاعلي واحد مع مؤقت تنازلي ورادار استجابات لحظي
                </p>
              </button>

              <button
                type="button"
                disabled={controlsLocked}
                onClick={() => setMode('batch')}
                className={`rounded-2xl border-2 p-3 text-right transition-all ${
                  mode === 'batch'
                    ? 'border-indigo-500 bg-indigo-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-indigo-700 mb-1">
                  <Presentation size={15} /> حزمة أسئلة صفية 📚
                </div>
                <p className="text-[11px] text-slate-500 leading-4">
                  مجموعة من الأسئلة المتتابعة مع إظهار الحل سؤالاً بسؤال
                </p>
              </button>

              <button
                type="button"
                disabled={controlsLocked}
                onClick={() => setMode('quick_start')}
                className={`rounded-2xl border-2 p-3 text-right transition-all ${
                  mode === 'quick_start'
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-emerald-700 mb-1">
                  <Sparkles size={15} /> حصة حرة فورية 🚀
                </div>
                <p className="text-[11px] text-slate-500 leading-4">
                  بدء الحصة فوراً واختيار ونشر الأسئلة من بنك الأسئلة أثناء الشرح
                </p>
              </button>
            </div>
          </div>

          {/* Mode Configuration Settings */}
          {mode === 'speed_challenge' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-2">
              <label className="block text-xs font-black text-amber-900">
                مهلة مؤقت التحدي السريع
              </label>
              <div className="flex gap-2">
                {[30, 45, 60, 90].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={controlsLocked}
                    onClick={() => setChallengeTimerSeconds(sec)}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-black border transition-all ${
                      challengeTimerSeconds === sec
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {sec} ثانية
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-amber-800">
                يبدأ مؤقت السؤال عند نشره للطلاب، لا عند إنشاء الحصة.
              </p>
            </div>
          )}

          {/* Quick Notice */}
          </>}
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3.5 text-xs text-indigo-900 flex items-start gap-2.5">
            <CheckCircle2 size={16} className="text-indigo-600 shrink-0 mt-0.5" />
            <p className="leading-5">
              عند بدء الحصة، سيتم توليد رمز PIN ورمز استجابة سريعة QR فورياً. يمكن عرض شاشة العرض (Projector) على البروجكتور أو السبورة الذكية لربط جميع الطلاب مباشرة.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 p-5">
          {launchSession ? <button
            type="button" disabled={isSubmitting} onClick={() => enterSession(launchSession.id)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
          >فتح الحصة الموجودة</button> : recoverySessionId ? <button type="button" onClick={()=>enterSession(recoverySessionId)} className="rounded-xl border px-4 py-2 text-xs font-bold">فتح الحصة الموجودة</button> : needsVerification ? <button type="button" onClick={()=>enterSession()} className="rounded-xl border px-4 py-2 text-xs font-bold">فتح مساحة التكليف للتحقق</button> : <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
          >
            إلغاء
          </button>}

          <button
            type="button"
            onClick={handleLaunch}
            disabled={isSubmitting||needsVerification||!scopeValid||(!launchSession&&Boolean(activeForClass))}
            className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-6 py-2.5 text-xs font-black text-white shadow-md active:scale-95 disabled:opacity-50 transition-all"
          >
            {isSubmitting ? (
              <>
                <Loader2 size={15} className="animate-spin" />
                <span>جارٍ إطلاق الحصة...</span>
              </>
            ) : (
              <>
                <Zap size={15} />
                <span>{launchSession ? 'إعادة محاولة بدء الحصة' : 'إطلاق الحصة الذكية الآن 🚀'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
};
