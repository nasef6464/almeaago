import { exportDirectorStudents } from './exportDirectorStudents';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomSession } from '../../classroom/api/classroom-types';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyPath, TaxonomySubject } from '../../content/api/content-types';
import { interventionClient, type SchoolIntervention, type InterventionStatus } from '../../learning/api/learning-client';
import { useDirectorReports } from './useDirectorReports';
import { directorNavItems, type DirectorSectionID } from '../components/SchoolDirectorSectionNav';
import { useDirectorNoorImport } from '../hooks/useDirectorNoorImport';
import {
    organizationsClient,
    type DirectorAssignment,
    type DirectorAssessment,
    type DirectorOverview,
    type DirectorAssessmentWorkspace,
    type DirectorStudent,
    type DirectorTeacher,
    type SchoolClass,
    type SchoolContext,
} from '../api/organizations-client';

const CORE='SCHOOL_CORE';

export function useSchoolDirectorDashboard() {
  const {user,loading:authLoading,getCsrfToken}=useAuth();
  const [schools,setSchools]=useState<SchoolContext[]>([]);
  const [schoolId,setSchoolId]=useState('');
  const [classes,setClasses]=useState<SchoolClass[]>([]);
  const [students,setStudents]=useState<DirectorStudent[]>([]);
  const [exportingStudents,setExportingStudents]=useState(false);
  const exportingRef=useRef(false);
  const addOperationIds=useRef(new Map<string,string>());
  const [studentTotal,setStudentTotal]=useState(0);
  const [studentPage,setStudentPage]=useState(1);
  const STUDENT_PAGE_SIZE=50;
  const [teachers,setTeachers]=useState<DirectorTeacher[]>([]);
  const [assignments,setAssignments]=useState<DirectorAssignment[]>([]);
  const [overview,setOverview]=useState<DirectorOverview|null>(null);
  const [overviewLoading,setOverviewLoading]=useState(false);
  const [overviewError,setOverviewError]=useState('');
  const [overviewReload,setOverviewReload]=useState(0);
  const [assessmentWorkspace,setAssessmentWorkspace]=useState<DirectorAssessmentWorkspace|null>(null);
  const [assessmentLoading,setAssessmentLoading]=useState(false);
  const [assessmentError,setAssessmentError]=useState('');
  const [assessmentReload,setAssessmentReload]=useState(0);
  const [showAssessmentCreator,setShowAssessmentCreator]=useState(false);
  const [selectedAssessment,setSelectedAssessment]=useState<{schoolId:string;assessment:DirectorAssessment}|null>(null);
  const [activeSection,setActiveSection]=useState<DirectorSectionID>('overview');
  const [subjects,setSubjects]=useState<TaxonomySubject[]>([]);
  const [paths,setPaths]=useState<TaxonomyPath[]>([]);
  const [subjectsError,setSubjectsError]=useState(false);
  const [search,setSearch]=useState('');
  const [busy,setBusy]=useState(true);
  const [pending,setPending]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showAdd,setShowAdd]=useState(false);
  const [draft,setDraft]=useState({name:'',email:'',password:'',classId:''});
  const [editing,setEditing]=useState({studentId:'',name:'',phone:''});
  const [newClassName,setNewClassName]=useState('');
  const [rename,setRename]=useState({classId:'',name:''});
  const [assignment,setAssignment]=useState({teacherId:'',classId:'',subjectId:'',status:'active' as 'active'|'inactive'});

  const [smartSessions, setSmartSessions] = useState<ClassroomSession[]>([]);
  const [interventions, setInterventions] = useState<SchoolIntervention[]>([]);
  const [interventionsLoading, setInterventionsLoading] = useState(false);
  const [interventionsError, setInterventionsError] = useState('');
  const [interventionsReload, setInterventionsReload] = useState(0);
  const [interventionStatus,setInterventionStatus]=useState<InterventionStatus>('active');
  const [interventionPage,setInterventionPage]=useState(1);
  const [interventionHasMore,setInterventionHasMore]=useState(false);

  const loadEpoch=useRef(0);
  const activeSchoolId=useRef('');
  const teacherReadVersion=useRef(0);
  const schoolVisitEpoch=useRef(0);
  const overviewReadEpoch=useRef(0);
  const assessmentReadEpoch=useRef(0);
  const smartReadEpoch=useRef(0);
  const interventionsReadEpoch=useRef(0);

  const selectedSchool=useMemo(()=>schools.find(x=>x.schoolId===schoolId), [schoolId,schools]);
  const has=(p:string)=>Boolean(selectedSchool?.permissions.includes(p));
  const hasCore=Boolean(selectedSchool?.modules.includes(CORE));
  const canOptional=(p:string)=>has(p)&&hasCore;
  const navItems=useMemo(()=>selectedSchool?directorNavItems(selectedSchool):[],[selectedSchool]);
  const section=navItems.some(item=>item.id===activeSection)?activeSection:(navItems[0]?.id||'overview');
  const {
    showImportModal,
    setShowImportModal,
    importRows,
    importSummary,
    isImporting,
    importCredentials,
    importFailures,
    importError,
    importPreviewStats,
    clearDirectorImport,
    handleDirectorImportFile,
    handleDirectorStartImport,
    downloadDirectorTemplate,
    downloadDirectorCredentials,
    credentialAckStatus,
    pendingCredentialCount,
    confirmCredentialsSaved,
  } = useDirectorNoorImport({
    schoolId: selectedSchool?.schoolId,
    schoolName: selectedSchool?.schoolName,
    canAddStudents: has('SCHOOL_STUDENTS_ADD'),
    activeSchoolIdRef: activeSchoolId,
    getCsrfToken,
    onImported: () => {
      void refresh();
      setOverviewReload((value) => value + 1);
    },
  });

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++assessmentReadEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    const visit=schoolVisitEpoch.current;
    setAssessmentWorkspace(null);setAssessmentError('');setAssessmentLoading(false);
    if(section!=='assessments'||!requestedSchool||
      !selectedSchool?.permissions.includes('SCHOOL_ASSESSMENTS_MANAGE')||
      !selectedSchool?.modules.includes('SCHOOL_ASSESSMENTS'))return ()=>controller.abort();
    setAssessmentLoading(true);
    organizationsClient.directorAssessments(requestedSchool,controller.signal).then(result=>{
      if(controller.signal.aborted||epoch!==assessmentReadEpoch.current||
        activeSchoolId.current!==requestedSchool||visit!==schoolVisitEpoch.current)return;
      setAssessmentWorkspace(result);
    }).catch(e=>{
      if(controller.signal.aborted||epoch!==assessmentReadEpoch.current||
        activeSchoolId.current!==requestedSchool||visit!==schoolVisitEpoch.current)return;
      setAssessmentError(e instanceof Error?e.message:'تعذر تحميل اختبارات المدرسة');
    }).finally(()=>{
      if(!controller.signal.aborted&&epoch===assessmentReadEpoch.current&&
        activeSchoolId.current===requestedSchool&&visit===schoolVisitEpoch.current)setAssessmentLoading(false);
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.modules,selectedSchool?.permissions,section,assessmentReload]);

  useEffect(()=>{
    const controller=new AbortController();
    const readEpoch=++overviewReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setOverview(null);setOverviewError('');setOverviewLoading(false);
    if(!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_OVERVIEW_VIEW'))return ()=>controller.abort();
    setOverviewLoading(true);
    organizationsClient.directorOverview(requestedSchool,controller.signal).then(result=>{
      if(controller.signal.aborted||readEpoch!==overviewReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setOverview(result);
    }).catch(e=>{
      if(controller.signal.aborted||readEpoch!==overviewReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setOverviewError(e instanceof Error?e.message:'تعذر تحميل مؤشرات المدرسة');
    }).finally(()=>{
      if(!controller.signal.aborted&&readEpoch===overviewReadEpoch.current&&activeSchoolId.current===requestedSchool&&schoolVisitEpoch.current===visit)setOverviewLoading(false);
    });
    return()=>controller.abort();
  },[selectedSchool?.schoolId,overviewReload]);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++smartReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setSmartSessions([]);
    if(section!=='overview'||!requestedSchool||
      !selectedSchool?.permissions.includes('SCHOOL_SMART_CLASSROOM_VIEW')||
      !selectedSchool?.modules.includes('SMART_CLASSROOM'))return ()=>controller.abort();
    classroomClient.teacherSessions(requestedSchool,controller.signal).then(res=>{
      if(controller.signal.aborted||epoch!==smartReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setSmartSessions((res.sessions||[]).filter(s=>s.schoolId===requestedSchool));
    }).catch(()=>{
      // Overview benchmark row degrades gracefully to 0/غير متاح if smart sessions read fails.
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.modules,selectedSchool?.permissions,section]);

  const { classOverviews, resetReports } = useDirectorReports(selectedSchool, section, classes, activeSchoolId, schoolVisitEpoch);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++interventionsReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setInterventions([]);setInterventionsError('');setInterventionsLoading(false);setInterventionHasMore(false);
    if(section!=='interventions'||!requestedSchool||
      !selectedSchool?.permissions.includes('SCHOOL_INTERVENTIONS_VIEW')||
      !selectedSchool?.modules.includes('INTERVENTION_CENTER'))return ()=>controller.abort();
    setInterventionsLoading(true);
    interventionClient.staff(requestedSchool,'',interventionStatus,interventionPage,50,controller.signal).then(res=>{
      if(controller.signal.aborted||epoch!==interventionsReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setInterventions((res.items||[]).filter(item=>item.schoolId===requestedSchool&&item.status===interventionStatus));setInterventionHasMore(Boolean(res.hasMore));
    }).catch(e=>{
      if(controller.signal.aborted||epoch!==interventionsReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setInterventionsError(e instanceof Error?e.message:'تعذر تحميل خطط التدخل العلاجي');
    }).finally(()=>{
      if(!controller.signal.aborted&&epoch===interventionsReadEpoch.current&&activeSchoolId.current===requestedSchool&&schoolVisitEpoch.current===visit)setInterventionsLoading(false);
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.modules,selectedSchool?.permissions,section,interventionsReload,interventionStatus,interventionPage]);

  useEffect(()=>{
    if(authLoading)return;
    const c=new AbortController();
    activeSchoolId.current='';
    ++schoolVisitEpoch.current;
    ++loadEpoch.current;
    ++teacherReadVersion.current;
    ++overviewReadEpoch.current;
    ++assessmentReadEpoch.current;
    ++smartReadEpoch.current;
    resetReports();
    ++interventionsReadEpoch.current;
    clearDirectorImport();
    setShowImportModal(false);
    setSchools([]);setClasses([]);setStudents([]);setStudentTotal(0);
    setTeachers([]);setAssignments([]);setOverview(null);setAssessmentWorkspace(null);
    setSmartSessions([]);setInterventions([]);setInterventionStatus("active");setInterventionPage(1);setInterventionHasMore(false);
    setOverviewLoading(false);setAssessmentLoading(false);setInterventionsLoading(false);setInterventionsError('');
    setSelectedAssessment(null);setShowAssessmentCreator(false);
    setShowAdd(false);setEditing({studentId:'',name:'',phone:''});
    setDraft({name:'',email:'',password:'',classId:''});
    setAssignment({teacherId:'',classId:'',subjectId:'',status:'active'});
    setPending('');setNotice('');setError('');
    if(!user?.roles.includes('school_admin')){
      setSchoolId('');setBusy(false);
      return()=>c.abort();
    }
    setBusy(true);
    organizationsClient.contexts(c.signal).then(r=>{
      if(c.signal.aborted)return;
      const director=r.contexts.filter(x=>x.role==='school_admin');
      setSchools(director);
      setSchoolId(x=>director.some(s=>s.schoolId===x)?x:(director[0]?.schoolId||''));
    }).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل مساحة مدير المدرسة')})
      .finally(()=>{if(!c.signal.aborted)setBusy(false)});
    return()=>c.abort();
  },[authLoading,user,resetReports]);

  useEffect(()=>{
    if(authLoading||!user?.roles.includes('school_admin')||!schools.some(s=>
      (s.permissions.includes('SCHOOL_TEACHERS_ASSIGN')&&s.modules.includes(CORE))||
      (s.permissions.includes('SCHOOL_ASSESSMENTS_MANAGE')&&s.modules.includes('SCHOOL_ASSESSMENTS'))||
      (s.permissions.includes('SCHOOL_INTERVENTIONS_VIEW')&&s.modules.includes('INTERVENTION_CENTER'))))return;
    const controller=new AbortController();
    contentClient.taxonomyCore(controller.signal).then(result=>{
      setSubjects(result.subjects);
      setPaths(result.paths);
      setSubjectsError(false);
    }).catch(()=>{if(!controller.signal.aborted)setSubjectsError(true)});
    return()=>controller.abort();
  },[authLoading,user,schools]);

  async function refresh(query=search, page=studentPage){
    if(!selectedSchool||activeSchoolId.current!==selectedSchool.schoolId)return;
    const epoch=++loadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchoolId=selectedSchool.schoolId;
    const teacherVersion=teacherReadVersion.current;
    setStudents([]);setStudentTotal(0);
    const needsClasses=has('SCHOOL_STUDENTS_ADD')||has('SCHOOL_STUDENTS_MOVE_CLASS')||canOptional('SCHOOL_CLASSES_MANAGE')||canOptional('SCHOOL_TEACHERS_ASSIGN');
    setBusy(true);setError('');
    try{
      const [classResult,studentResult,teacherResult]=await Promise.all([
        needsClasses?organizationsClient.allActiveClasses(selectedSchool.schoolId):Promise.resolve({classes:[] as SchoolClass[]}),
        has('SCHOOL_STUDENTS_VIEW')?organizationsClient.directorStudents(selectedSchool.schoolId,{search:query,page,limit:STUDENT_PAGE_SIZE}):Promise.resolve({students:[],total:0}),
        canOptional('SCHOOL_TEACHERS_ASSIGN')?organizationsClient.directorTeachers(selectedSchool.schoolId):Promise.resolve({teachers:[],assignments:[]}),
      ]);
      if(epoch!==loadEpoch.current||visit!==schoolVisitEpoch.current||activeSchoolId.current!==requestedSchoolId)return;
      setClasses(classResult.classes);
      setStudents(studentResult.students);
      setStudentTotal(studentResult.total);
      if(teacherVersion===teacherReadVersion.current){
        setTeachers(teacherResult.teachers);
        setAssignments(teacherResult.assignments);
      }
      setDraft(x=>({...x,classId:classResult.classes.some(v=>v.id===x.classId)?x.classId:(classResult.classes[0]?.id||'')}));
      setAssignment(x=>({...x,classId:classResult.classes.some(v=>v.id===x.classId)?x.classId:(classResult.classes[0]?.id||'')}));
    }catch(e){if(epoch===loadEpoch.current&&visit===schoolVisitEpoch.current&&activeSchoolId.current===requestedSchoolId)setError(e instanceof Error?e.message:'تعذر تحديث المدرسة')}
    finally{if(epoch===loadEpoch.current&&visit===schoolVisitEpoch.current&&activeSchoolId.current===requestedSchoolId)setBusy(false)}
  }

  useEffect(()=>{
    if(!selectedSchool)return;
    activeSchoolId.current=selectedSchool.schoolId;
    ++loadEpoch.current;
    ++teacherReadVersion.current;
    setSearch('');setNotice('');setError('');setPending('');
    setStudentPage(1);
    setClasses([]);setStudents([]);setStudentTotal(0);setTeachers([]);setAssignments([]);
    setAssignment({teacherId:'',classId:'',subjectId:'',status:'active'});
    setShowAdd(false);
    setShowAssessmentCreator(false);
    setSelectedAssessment(null);
    setDraft({name:'',email:'',password:'',classId:''});
    setEditing({studentId:'',name:'',phone:''});
    setNewClassName('');
    setRename({classId:'',name:''});
    void refresh('');
  },[selectedSchool?.schoolId]);

  async function run(key:string, action:(csrf:string)=>Promise<void>, success:string){
    const startedFor=selectedSchool?.schoolId;
    const startedVisit=schoolVisitEpoch.current;
    setPending(key);setError('');setNotice('');
    try{const csrf=await getCsrfToken();await action(csrf);if(activeSchoolId.current===startedFor&&schoolVisitEpoch.current===startedVisit){if(success)setNotice(success);setOverviewReload(x=>x+1)}}
    catch(e){if(activeSchoolId.current===startedFor&&schoolVisitEpoch.current===startedVisit)setError(e instanceof Error?e.message:'تعذر تنفيذ العملية')}
    finally{if(activeSchoolId.current===startedFor&&schoolVisitEpoch.current===startedVisit)setPending('')}
  }

  async function addStudent(){
    if(!selectedSchool||!draft.classId)return;
    const visit=schoolVisitEpoch.current;
    await run('add',async csrf=>{
      const operationKey=`${selectedSchool.schoolId}:${draft.email.trim().toLowerCase()}`;
      if(!addOperationIds.current.has(operationKey))addOperationIds.current.set(operationKey,crypto.randomUUID());
      const result=await organizationsClient.addDirectorStudent(selectedSchool.schoolId,{...draft,operationId:addOperationIds.current.get(operationKey)!,passwordMode:'provided'},csrf);
      addOperationIds.current.delete(operationKey);
      if(activeSchoolId.current!==selectedSchool.schoolId||schoolVisitEpoch.current!==visit)return;
      setShowAdd(false);setDraft({name:'',email:'',password:'',classId:classes[0]?.id||''});
      await refresh(search);
      if(activeSchoolId.current!==selectedSchool.schoolId||schoolVisitEpoch.current!==visit)return;
      setNotice(result.created?'تم إنشاء الطالب وربطه بالمدرسة والفصل.':'الطالب موجود وتم تأكيد ربطه بالفصل المحدد.');
    },'');
  }

  async function moveStudent(studentId:string,classId:string){
    if(!selectedSchool||!classId)return;
    const requestedSchoolId=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    await run(studentId,async csrf=>{
      const result=await organizationsClient.moveDirectorStudent(selectedSchool.schoolId,studentId,classId,csrf);
      if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;
      setStudents(x=>x.map(s=>s.studentId===studentId?result.student:s));
      setNotice(result.idempotent?'الطالب موجود بالفعل في هذا الفصل؛ لم تتكرر أي عضوية.':'تم نقل الطالب داخل المدرسة وحفظ الفصل الجديد.');
    },'');
  }

  async function saveStudent(){
    if(!selectedSchool||!editing.studentId)return;
    const requestedSchoolId=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    await run('edit-'+editing.studentId,async csrf=>{
      const r=await organizationsClient.updateDirectorStudent(selectedSchool.schoolId,editing.studentId,{name:editing.name,phone:editing.phone},csrf);
      if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;
      setStudents(x=>x.map(s=>s.studentId===editing.studentId?r.student:s));
      setEditing({studentId:'',name:'',phone:''});
    },'تم تحديث بيانات الطالب الأساسية.');
  }

  async function toggleStudent(student:DirectorStudent){
    if(!selectedSchool)return;
    const requestedSchoolId=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    await run('active-'+student.studentId,async csrf=>{
      const r=await organizationsClient.setDirectorStudentActive(selectedSchool.schoolId,student.studentId,!student.isActive,csrf);
      if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;
      setStudents(x=>x.map(s=>s.studentId===student.studentId?r.student:s));
    },student.isActive?'تم تعطيل الطالب بصورة قابلة للاسترجاع.':'تمت إعادة تفعيل الطالب.');
  }

  async function createClass(){
    if(!selectedSchool||!newClassName.trim())return;
    const requestedSchoolId=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    await run('class',async csrf=>{await organizationsClient.createDirectorClass(requestedSchoolId,newClassName.trim(),csrf);if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;setNewClassName('');await refresh(search)},'تم إنشاء الفصل داخل المدرسة.');
  }

  async function renameClass(){
    if(!selectedSchool||!rename.classId||!rename.name.trim())return;
    const requestedSchoolId=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    await run('rename-'+rename.classId,async csrf=>{await organizationsClient.renameDirectorClass(requestedSchoolId,rename.classId,rename.name.trim(),csrf);if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;setRename({classId:'',name:''});await refresh(search)},'تم تحديث اسم الفصل.');
  }

  async function saveAssignment(){
    if(!selectedSchool||!assignment.teacherId||!assignment.classId||!subjects.some(subject=>subject.id===assignment.subjectId))return;
    const visit=schoolVisitEpoch.current;
    await run('assignment',async csrf=>{await organizationsClient.upsertDirectorAssignment(selectedSchool.schoolId,assignment,csrf);await reloadTeachersForSchool(selectedSchool.schoolId,visit)},'تم حفظ تكليف المعلم.');
  }

  async function reloadTeachersForSchool(requestedSchoolId:string,visit:number){
    if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit)return;
    const version=++teacherReadVersion.current;
    const result=await organizationsClient.directorTeachers(requestedSchoolId);
    if(activeSchoolId.current!==requestedSchoolId||schoolVisitEpoch.current!==visit||version!==teacherReadVersion.current)return;
    setTeachers(result.teachers);
    setAssignments(result.assignments);
  }

  async function stopAssignment(row:Pick<DirectorAssignment,'teacherId'|'classId'|'subjectId'> & {status:'inactive'}){
    if(!selectedSchool)return;
    const visit=schoolVisitEpoch.current;
    await run('assignment',async csrf=>{
      await organizationsClient.upsertDirectorAssignment(selectedSchool.schoolId,row,csrf);
      await reloadTeachersForSchool(selectedSchool.schoolId,visit);
    },'تم إيقاف التكليف دون تغيير التقارير السابقة.');
  }

  function changeSchool(nextSchoolId:string){
    clearDirectorImport();
    setShowImportModal(false);
    activeSchoolId.current=nextSchoolId;
    setSelectedAssessment(null);
    ++schoolVisitEpoch.current;
    ++loadEpoch.current;
    ++teacherReadVersion.current;
    ++overviewReadEpoch.current;
    ++assessmentReadEpoch.current;
    ++smartReadEpoch.current;
    resetReports();
    ++interventionsReadEpoch.current;
    setAssessmentWorkspace(null);
    setAssessmentLoading(false);
    setAssessmentError('');
    setSmartSessions([]);
    setInterventions([]);setInterventionStatus("active");setInterventionPage(1);setInterventionHasMore(false);
    setInterventionsLoading(false);
    setInterventionsError('');
    setClasses([]);
    setStudents([]);
    setStudentTotal(0);
    setTeachers([]);
    setAssignments([]);
    setBusy(true);
    setSearch('');
    setNotice('');
    setError('');
    setPending('');
    setShowAdd(false);
    setDraft({name:'',email:'',password:'',classId:''});
    setEditing({studentId:'',name:'',phone:''});
    setAssignment({teacherId:'',classId:'',subjectId:'',status:'active'});
    setNewClassName('');
    setRename({classId:'',name:''});
    setOverview(null);
    setOverviewError('');
    setOverviewLoading(true);
    setActiveSection('overview');
    setSchoolId(nextSchoolId);
  }

  // Full explicitly requested roster, never silently export only the visible page.
  const exportStudentsCSV = async () => {
    if(!selectedSchool||exportingRef.current||!has('SCHOOL_STUDENTS_VIEW')||!has('SCHOOL_REPORTS_EXPORT')||!selectedSchool.modules.includes('EXECUTIVE_ANALYTICS'))return;
    const requestedSchool=selectedSchool.schoolId;
    const visit=schoolVisitEpoch.current;
    exportingRef.current=true;setExportingStudents(true);setError('');
    try{
      const result=await organizationsClient.allDirectorStudents(requestedSchool);
      if(activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      exportDirectorStudents(result.students,selectedSchool.schoolName);
      setNotice(`✅ تم تصدير كشف المدرسة كاملاً (${result.total} طالبًا) بصيغة CSV.`);
    }catch(e){if(activeSchoolId.current===requestedSchool&&schoolVisitEpoch.current===visit)setError(e instanceof Error?e.message:'تعذر تصدير الكشف كاملاً.');}
    finally{exportingRef.current=false;setExportingStudents(false);}
  };

  return {
    user, authLoading, getCsrfToken, schools, schoolId,
    classes, students, studentTotal, studentPage, setStudentPage,
    STUDENT_PAGE_SIZE, teachers, assignments, overview, overviewLoading,
    overviewError, setOverviewReload, assessmentWorkspace, assessmentLoading, assessmentError,
    setAssessmentReload, showAssessmentCreator, setShowAssessmentCreator, selectedAssessment, setSelectedAssessment,
    setActiveSection, subjects, paths, subjectsError, search,
    setSearch, busy, pending, error, notice,
    setNotice, showAdd, setShowAdd, draft, setDraft,
    editing, setEditing, newClassName, setNewClassName, rename,
    setRename, assignment, setAssignment, smartSessions, classOverviews,
    interventions, interventionsLoading, interventionsError, setInterventionsReload, activeSchoolId,
    interventionStatus,interventionPage,interventionHasMore,
    changeInterventionStatus:(next:InterventionStatus)=>{++interventionsReadEpoch.current;setInterventions([]);setInterventionsLoading(true);setInterventionPage(1);setInterventionStatus(next)},
    changeInterventionPage:(next:number)=>{++interventionsReadEpoch.current;setInterventions([]);setInterventionsLoading(true);setInterventionPage(next)},
    schoolVisitEpoch, selectedSchool, has, canOptional, navItems,
    section, showImportModal, setShowImportModal, importRows, importSummary,
    isImporting, importCredentials, importFailures, importError, importPreviewStats,
    clearDirectorImport, handleDirectorImportFile, handleDirectorStartImport, downloadDirectorTemplate, downloadDirectorCredentials,
    credentialAckStatus, pendingCredentialCount, confirmCredentialsSaved,
    refresh, addStudent, moveStudent, saveStudent, toggleStudent,
    createClass, renameClass, saveAssignment, stopAssignment, changeSchool,
    exportStudentsCSV, exportingStudents,
  };
}
