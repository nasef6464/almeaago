import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Power,
  RotateCcw,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../../auth/state/AuthProvider';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomSession } from '../../classroom/api/classroom-types';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyPath, TaxonomySubject } from '../../content/api/content-types';
import { interventionClient, type SchoolIntervention } from '../../learning/api/learning-client';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { ReportingOverview } from '../../reporting/api/reporting-types';
import { DirectorSmartClassrooms } from '../components/DirectorSmartClassrooms';
import { DirectorAssessmentReportPanel } from '../components/DirectorAssessmentReportPanel';
import { DirectorAssessmentsSection } from '../components/DirectorAssessmentsSection';
import { DirectorInterventionsSection } from '../components/DirectorInterventionsSection';
import { DirectorNoorImportModal } from '../components/DirectorNoorImportModal';
import { DirectorOverviewSection } from '../components/DirectorOverviewSection';
import { DirectorTeacherAssignments } from '../components/DirectorTeacherAssignments';
import { DirectorSkillsRadar } from '../components/DirectorSkillsRadar';
import { SchoolDirectorBreadcrumb, SchoolDirectorSectionNav, directorNavItems, type DirectorSectionID } from '../components/SchoolDirectorSectionNav';
import { useDirectorNoorImport } from '../hooks/useDirectorNoorImport';
import { SchoolDirectorDashboardSkeleton } from '../../../components/ui/Skeleton';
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

export function SchoolDirectorDashboardPage(){
  const {user,loading:authLoading,getCsrfToken}=useAuth();
  const [schools,setSchools]=useState<SchoolContext[]>([]);
  const [schoolId,setSchoolId]=useState('');
  const [classes,setClasses]=useState<SchoolClass[]>([]);
  const [students,setStudents]=useState<DirectorStudent[]>([]);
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
  const [reportingOverview, setReportingOverview] = useState<ReportingOverview | null>(null);
  const [classOverviews, setClassOverviews] = useState<Record<string, ReportingOverview>>({});
  const [interventions, setInterventions] = useState<SchoolIntervention[]>([]);
  const [interventionsLoading, setInterventionsLoading] = useState(false);
  const [interventionsError, setInterventionsError] = useState('');
  const [interventionsReload, setInterventionsReload] = useState(0);

  const loadEpoch=useRef(0);
  const activeSchoolId=useRef('');
  const teacherReadVersion=useRef(0);
  const schoolVisitEpoch=useRef(0);
  const overviewReadEpoch=useRef(0);
  const assessmentReadEpoch=useRef(0);
  const smartReadEpoch=useRef(0);
  const overviewReportReadEpoch=useRef(0);
  const classOverviewReadEpoch=useRef(0);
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

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++overviewReportReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setReportingOverview(null);
    if(section!=='overview'||!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_REPORTS_AGGREGATE_VIEW'))return ()=>controller.abort();
    reportingClient.overview({schoolId:requestedSchool},controller.signal).then(res=>{
      if(controller.signal.aborted||epoch!==overviewReportReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setReportingOverview(res);
    }).catch(()=>{
      // Overview benchmark row degrades gracefully to غير مقاس بعد if aggregate overview read fails.
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.permissions,section]);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++classOverviewReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setClassOverviews({});
    if(section!=='overview'||!requestedSchool||!selectedSchool?.permissions.includes('SCHOOL_REPORTS_AGGREGATE_VIEW')||classes.length===0){
      return ()=>controller.abort();
    }
    Promise.all(
      classes.map(async cls=>{
        try{
          const res=await reportingClient.overview({schoolId:requestedSchool,classId:cls.id},controller.signal);
          return [cls.id,res] as const;
        }catch{
          return null;
        }
      }),
    ).then(entries=>{
      if(controller.signal.aborted||epoch!==classOverviewReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      const next:Record<string,ReportingOverview>={};
      for(const entry of entries){
        if(entry)next[entry[0]]=entry[1];
      }
      setClassOverviews(next);
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.permissions,section,classes]);

  useEffect(()=>{
    const controller=new AbortController();
    const epoch=++interventionsReadEpoch.current;
    const visit=schoolVisitEpoch.current;
    const requestedSchool=selectedSchool?.schoolId;
    setInterventions([]);setInterventionsError('');setInterventionsLoading(false);
    if(section!=='interventions'||!requestedSchool||
      !selectedSchool?.permissions.includes('SCHOOL_INTERVENTIONS_VIEW')||
      !selectedSchool?.modules.includes('INTERVENTION_CENTER'))return ()=>controller.abort();
    setInterventionsLoading(true);
    interventionClient.staff(requestedSchool,'','active',1,50,controller.signal).then(res=>{
      if(controller.signal.aborted||epoch!==interventionsReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setInterventions(res.items||[]);
    }).catch(e=>{
      if(controller.signal.aborted||epoch!==interventionsReadEpoch.current||activeSchoolId.current!==requestedSchool||schoolVisitEpoch.current!==visit)return;
      setInterventionsError(e instanceof Error?e.message:'تعذر تحميل خطط التدخل العلاجي');
    }).finally(()=>{
      if(!controller.signal.aborted&&epoch===interventionsReadEpoch.current&&activeSchoolId.current===requestedSchool&&schoolVisitEpoch.current===visit)setInterventionsLoading(false);
    });
    return ()=>controller.abort();
  },[selectedSchool?.schoolId,selectedSchool?.modules,selectedSchool?.permissions,section,interventionsReload]);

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
    ++overviewReportReadEpoch.current;
    ++interventionsReadEpoch.current;
    clearDirectorImport();
    setShowImportModal(false);
    setSchools([]);setClasses([]);setStudents([]);setStudentTotal(0);
    setTeachers([]);setAssignments([]);setOverview(null);setAssessmentWorkspace(null);
    setSmartSessions([]);setReportingOverview(null);setClassOverviews({});setInterventions([]);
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
  },[authLoading,user]);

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
        needsClasses?organizationsClient.classes(selectedSchool.schoolId):Promise.resolve({classes:[] as SchoolClass[]}),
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
      const result=await organizationsClient.addDirectorStudent(selectedSchool.schoolId,draft,csrf);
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
    ++overviewReportReadEpoch.current;
    ++interventionsReadEpoch.current;
    setAssessmentWorkspace(null);
    setAssessmentLoading(false);
    setAssessmentError('');
    setSmartSessions([]);
    setReportingOverview(null);
    setClassOverviews({});
    setInterventions([]);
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

  // Executive CSV Export
  const exportStudentsCSV = () => {
    const headers = ['رقم الطالب', 'اسم الطالب', 'البريد الإلكتروني', 'رقم الجوال', 'الفصل الدراسي', 'حالة الحساب'];
    const rows = students.map((s) => [
      s.studentId,
      s.name,
      s.email,
      s.phone || 'غير مسجل',
      s.className || 'بدون فصل',
      s.isActive ? 'نشط' : 'موقوف',
    ]);
    const csvContent = '\uFEFF' + [
      `تقرير طلاب المدرسة - ${selectedSchool?.schoolName || 'مدارس المئة'}`,
      `تاريخ الاستخراج: ${new Date().toLocaleDateString('ar-SA')} | إجمالي الطلاب: ${students.length}`,
      '',
      headers.join(','),
      ...rows.map((row) => row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `تقرير_طلاب_${(selectedSchool?.schoolName || 'المدرسة').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setNotice('✅ تم تصدير كشف الطلاب بصيغة CSV العربية بنجاح.');
    setTimeout(() => setNotice(''), 4000);
  };

  if(authLoading||busy&&schools.length===0)return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-6 text-slate-900 sm:px-8"><div className="mx-auto max-w-7xl"><SchoolDirectorDashboardSkeleton/></div></main>;
  if(!user?.roles.includes('school_admin'))return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه المساحة مخصصة لمدير المدرسة.</main>;
  if(!selectedSchool)return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 p-6"><div className="mx-auto mt-20 max-w-xl rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center"><ShieldCheck className="mx-auto text-slate-400" size={40}/><h1 className="mt-4 text-xl font-black">{error?'تعذر تحميل مساحة مدير المدرسة':'لا توجد مدرسة مفوضة'}</h1><p className="mt-2 text-sm text-slate-500">{error?'تعذر قراءة نطاق المدارس المصرح به. أعد فتح الصفحة للمحاولة مجددًا.':'اطلب من مدير المنصة ربط حسابك بمدرسة وتفعيل الصلاحيات المطلوبة.'}</p></div></main>;

  return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-6 text-slate-900 sm:px-8" data-testid="school-director-dashboard"><div className="mx-auto max-w-7xl">
    <header className="rounded-3xl bg-gradient-to-l from-indigo-700 via-indigo-800 to-slate-900 p-6 text-white shadow-xl sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {selectedSchool.logoUrl && selectedSchool.logoUrl.trim() !== '' ? (
            <img
              src={selectedSchool.logoUrl}
              alt={selectedSchool.schoolName}
              loading="lazy"
              className="h-16 w-16 rounded-2xl bg-white/10 p-1.5 object-contain backdrop-blur-xs border border-white/20 shadow-md"
            />
          ) : null}
          <div>
            <p className="flex items-center gap-2 text-sm font-bold text-indigo-200"><ShieldCheck size={17}/> نطاق مفوض من مدير المنصة</p>
            <h1 className="mt-2 text-3xl font-black">لوحة مدير المدرسة</h1>
            <h2 className="mt-1 text-base text-indigo-200 font-bold">{selectedSchool.schoolName}</h2>
            <p className="text-xs text-indigo-300">لوحة إدارة المدرسة والعمليات التشغيلية والأكاديمية المتقدمة</p>
          </div>
        </div>
        <label className="text-sm font-bold">المدرسة<select aria-label="المدرسة" value={selectedSchool.schoolId} onChange={e=>changeSchool(e.target.value)} className="mt-2 block w-full min-w-56 rounded-xl border-0 bg-white px-4 py-3 text-slate-900">{schools.map(s=><option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>)}</select></label>
      </div>
    </header>

    <div className="mt-6 grid min-w-0 gap-5 xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="min-w-0 xl:sticky xl:top-6 xl:self-start">
        <SchoolDirectorSectionNav items={navItems} active={section} onSelect={setActiveSection}/>
      </aside>
      <div className="min-w-0">
    <SchoolDirectorBreadcrumb items={navItems} active={section} onHome={()=>setActiveSection('overview')}/>
    {error?<div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</div>:null}
    {notice?<div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">{notice}</div>:null}

    {/* SECTION: OVERVIEW */}
    {section==='overview'&&has('SCHOOL_OVERVIEW_VIEW')?<DirectorOverviewSection
      selectedSchool={selectedSchool}
      overview={overview}
      overviewLoading={overviewLoading}
      overviewError={overviewError}
      navItems={navItems}
      classes={classes}
      students={students}
      studentTotal={studentTotal}
      search={search}
      smartSessions={smartSessions}
      classOverviews={classOverviews}
      has={has}
      onNavigate={setActiveSection}
    />:null}

    {/* SECTION: ASSESSMENTS (CLASERA PARITY WITH SUPERVISOR TESTS MANAGER) */}
    {section==='assessments'?<DirectorAssessmentsSection
      selectedSchool={selectedSchool}
      assessmentWorkspace={assessmentWorkspace}
      assessmentLoading={assessmentLoading}
      assessmentError={assessmentError}
      showAssessmentCreator={showAssessmentCreator}
      schoolVisitEpochRef={schoolVisitEpoch}
      activeSchoolIdRef={activeSchoolId}
      paths={paths}
      subjects={subjects}
      classes={classes}
      students={students}
      has={has}
      getCsrfToken={getCsrfToken}
      onToggleCreator={() => setShowAssessmentCreator(x => !x)}
      onCloseCreator={() => setShowAssessmentCreator(false)}
      onCreated={() => {
        setShowAssessmentCreator(false);
        setAssessmentReload(x => x + 1);
        setOverviewReload(x => x + 1);
        setNotice('تم إنشاء اختبار المدرسة ونشره للطلاب المستهدفين.');
      }}
      onSelectAssessment={(item) => setSelectedAssessment({ schoolId: selectedSchool.schoolId, assessment: item })}
    />:null}

    {selectedAssessment?.schoolId === selectedSchool?.schoolId && section === 'assessments' && has('SCHOOL_ASSESSMENTS_MANAGE') && selectedSchool?.modules.includes('SCHOOL_ASSESSMENTS') ? (
      <DirectorAssessmentReportPanel
        key={`${selectedAssessment.schoolId}-${selectedAssessment.assessment.id}`}
        schoolId={selectedAssessment.schoolId}
        assessmentId={selectedAssessment.assessment.id}
        title={selectedAssessment.assessment.title}
        canViewLearners={has('SCHOOL_REPORTS_DETAILED_VIEW') && selectedSchool.modules.includes('SCHOOL_INTELLIGENCE')}
        onClose={() => setSelectedAssessment(null)}
      />
    ) : null}

    {section==='smart-classrooms' ? <DirectorSmartClassrooms
      key={selectedSchool.schoolId}
      schoolId={selectedSchool.schoolId}
      classes={classes.length ? classes : (overview?.classes ?? []).map(item => ({ id: item.classId, name: item.className }))}
      subjects={subjects}
      teachers={teachers}
    /> : null}

    {/* SECTION: SCHOOL SKILLS RADAR */}
    {section==='school-skills'?<DirectorSkillsRadar key={selectedSchool.schoolId} school={selectedSchool}/>:null}

    {/* SECTION: INTERVENTIONS */}
    {section==='interventions'&&has('SCHOOL_INTERVENTIONS_VIEW')&&selectedSchool.modules.includes('INTERVENTION_CENTER')?<DirectorInterventionsSection
      interventions={interventions}
      interventionsLoading={interventionsLoading}
      interventionsError={interventionsError}
      students={students}
      classes={classes}
      subjects={subjects}
      canMoveClass={has('SCHOOL_STUDENTS_MOVE_CLASS')}
      onReload={() => setInterventionsReload((x) => x + 1)}
      onMoveStudent={moveStudent}
    />:null}

    {/* SECTION: REPORTS & EXPORTS */}
    {section==='reports-export'?<section aria-label="التقارير والتصدير التنفيذي" className="mt-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-3xl border shadow-sm">
        <div>
          <span className="text-xs font-black text-indigo-600 flex items-center gap-1.5"><FileText size={14} /> التصدير والتقارير التنفيذية</span>
          <h2 className="text-xl font-black text-slate-900 mt-1">مركز تصدير تقارير المدرسة</h2>
          <p className="text-xs text-slate-500 mt-0.5">استخراج وتصدير الكشوف الأكاديمية والبيانات المعتمدة للمدرسة بصيغة Excel و PDF</p>
        </div>
        <button
          onClick={exportStudentsCSV}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white hover:bg-emerald-800 shadow-2xs"
        >
          <Download size={15} /> تصدير كشف الطلاب (Excel / CSV)
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Download size={20} /></span>
            <div>
              <h3 className="font-black text-slate-900 text-sm">كشف بيانات الطلاب المسجلين</h3>
              <p className="text-xs text-slate-500">يتضمن الأسماء، البريد، الفصول، وأرقام التواصل بترميز UTF-8 مع BOM العربي.</p>
            </div>
          </div>
          <button
            onClick={exportStudentsCSV}
            className="mt-4 w-full rounded-xl border border-emerald-300 bg-emerald-50/50 py-2 text-xs font-black text-emerald-800 hover:bg-emerald-100"
          >
            تحميل ملف الـ CSV المعتمد
          </button>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><FileText size={20} /></span>
            <div>
              <h3 className="font-black text-slate-900 text-sm">التقرير الأكاديمي التنفيذي (طباعة)</h3>
              <p className="text-xs text-slate-500">ملخص إحصائي شامل لنسب إتقان الفصول، مخرجات التعلم، ومؤشرات الأداء.</p>
            </div>
          </div>
          <button
            onClick={() => window.print()}
            className="mt-4 w-full rounded-xl border border-indigo-300 bg-indigo-50/50 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100"
          >
            طباعة التقرير الشامل (PDF)
          </button>
        </article>
      </div>
    </section>:null}

    {/* SECTION: STUDENTS */}
    {section==='students'&&has('SCHOOL_STUDENTS_VIEW')?<section className="mt-7 rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div><p className="text-xs font-black text-indigo-600">تشغيل الطلاب</p><h2 className="mt-1 text-xl font-black">طلاب {selectedSchool.schoolName}</h2></div><div className="flex flex-col gap-2 sm:flex-row"><div className="relative"><Search className="absolute right-3 top-2.5 text-slate-400" size={17}/><input aria-label="بحث الطلاب" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){setStudentPage(1);void refresh(search,1);}}} placeholder="ابحث بالاسم أو البريد" className="w-full rounded-xl border py-2 pr-9 pl-3 text-sm"/></div>{has('SCHOOL_STUDENTS_ADD')?<button type="button" onClick={()=>setShowImportModal(true)} className="flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-black text-indigo-700 hover:bg-indigo-50"><Upload size={17}/> استيراد كشف نور</button>:null}{has('SCHOOL_STUDENTS_ADD')?<button type="button" onClick={()=>setShowAdd(x=>!x)} className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white"><Plus size={17}/> إضافة طالب</button>:null}</div></div>

      <p className="mt-2 text-xs font-bold text-slate-500">عدد الطلاب في القائمة: {studentTotal}</p>
      {showAdd&&has('SCHOOL_STUDENTS_ADD')?<div className="mt-5 grid gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 sm:grid-cols-2 xl:grid-cols-5"><input aria-label="اسم الطالب الجديد" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder="اسم الطالب" className="rounded-xl border px-3 py-2 text-sm"/><input aria-label="بريد الطالب الجديد" value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})} placeholder="البريد الإلكتروني" className="rounded-xl border px-3 py-2 text-sm"/><input aria-label="كلمة مرور الطالب الجديد" type="password" value={draft.password} onChange={e=>setDraft({...draft,password:e.target.value})} placeholder="كلمة مرور مؤقتة" className="rounded-xl border px-3 py-2 text-sm"/><select aria-label="فصل الطالب الجديد" value={draft.classId} onChange={e=>setDraft({...draft,classId:e.target.value})} className="rounded-xl border px-3 py-2 text-sm"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" disabled={pending==='add'} onClick={()=>void addStudent()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white disabled:opacity-50">إنشاء وربط</button></div>:null}

      {!has('SCHOOL_STUDENTS_VIEW')?<div className="mt-6 rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">صلاحية عرض الطلاب غير مفعلة لهذا الربط.</div>:students.length===0&&!busy?<div className="mt-6 rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">لا يوجد طلاب مطابقون حاليًا.</div>:<div className="mt-5 overflow-hidden rounded-2xl border"><div className="hidden bg-slate-50 px-4 py-3 text-xs font-black text-slate-500 lg:grid lg:grid-cols-[1.4fr_.55fr_1fr_auto] lg:items-center lg:gap-3"><span>الطالب</span><span>الحالة</span><span>الفصل</span><span>عمليات مفوضة</span></div><div className="divide-y">{students.map(student=>editing.studentId===student.studentId?<article key={student.studentId} className="grid gap-3 p-4 lg:grid-cols-[1fr_auto] lg:items-center"><div className="grid gap-2 sm:grid-cols-2"><input aria-label="تعديل اسم الطالب" value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} className="rounded-xl border px-3 py-2"/><input aria-label="تعديل جوال الطالب" value={editing.phone} onChange={e=>setEditing({...editing,phone:e.target.value})} className="rounded-xl border px-3 py-2" placeholder="رقم الجوال"/><p className="text-xs font-bold text-slate-500 sm:col-span-2">تعديل بيانات أساسية فقط؛ لا تغيير للبريد أو الدور.</p></div><div className="flex gap-2"><button type="button" onClick={()=>void saveStudent()} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white">حفظ</button><button type="button" onClick={()=>setEditing({studentId:'',name:'',phone:''})} className="rounded-xl border bg-white px-4 py-2 text-xs font-black text-slate-600">إلغاء</button></div></article>:<article key={student.studentId} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_.55fr_1fr_auto] lg:items-center"><div className="min-w-0"><b className="block truncate">{student.name}</b><span className="mt-1 block break-all text-xs font-bold text-slate-500">{student.email}{student.phone?` · ${student.phone}`:''}</span></div><span className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-black ${student.isActive?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700'}`}>{student.isActive?'نشط':'موقوف'}</span><div>{has('SCHOOL_STUDENTS_MOVE_CLASS')?<select aria-label={`فصل ${student.name}`} value={student.classId||''} disabled={pending===student.studentId} onChange={e=>void moveStudent(student.studentId,e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm"><option value="">بدون فصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>:<span className="text-sm font-bold">{student.className||'بدون فصل'}</span>}</div><div className="flex gap-2 sm:justify-end">{canOptional('SCHOOL_STUDENTS_UPDATE_BASIC')?<button aria-label={`تعديل ${student.name}`} type="button" onClick={()=>setEditing({studentId:student.studentId,name:student.name,phone:student.phone||''})} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border bg-white text-indigo-700"><Pencil size={15}/></button>:null}{canOptional('SCHOOL_STUDENTS_DEACTIVATE')?<button aria-label={student.isActive?`تعطيل ${student.name}`:`تفعيل ${student.name}`} type="button" onClick={()=>void toggleStudent(student)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border bg-white"><Power size={15}/></button>:null}</div></article>)}</div></div>}

      {studentTotal > STUDENT_PAGE_SIZE ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-slate-50/70 px-4 py-3 text-xs font-bold text-slate-600" aria-label="شريط تصفح صفحات الطلاب">
          <div>
            صفحة {studentPage} من {Math.max(1, Math.ceil(studentTotal / STUDENT_PAGE_SIZE))} (إجمالي {studentTotal} طالب)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={studentPage <= 1 || busy}
              onClick={() => {
                const prev = Math.max(1, studentPage - 1);
                setStudentPage(prev);
                void refresh(search, prev);
              }}
              className="rounded-xl border bg-white px-3 py-1.5 font-black text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40"
              aria-label="الصفحة السابقة"
            >
              السابق
            </button>
            <span className="px-2 font-black text-indigo-700">{studentPage} / {Math.max(1, Math.ceil(studentTotal / STUDENT_PAGE_SIZE))}</span>
            <button
              type="button"
              disabled={studentPage >= Math.ceil(studentTotal / STUDENT_PAGE_SIZE) || busy}
              onClick={() => {
                const next = studentPage + 1;
                setStudentPage(next);
                void refresh(search, next);
              }}
              className="rounded-xl border bg-white px-3 py-1.5 font-black text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40"
              aria-label="الصفحة التالية"
            >
              التالي
            </button>
          </div>
        </div>
      ) : null}

      <DirectorNoorImportModal
        open={showImportModal}
        importRows={importRows}
        importSummary={importSummary}
        isImporting={isImporting}
        importCredentials={importCredentials}
        importFailures={importFailures}
        importError={importError}
        importPreviewStats={importPreviewStats}
        onClose={() => {
          clearDirectorImport();
          setShowImportModal(false);
        }}
        onImportFile={handleDirectorImportFile}
        onStartImport={handleDirectorStartImport}
        onDownloadTemplate={downloadDirectorTemplate}
        onDownloadCredentials={downloadDirectorCredentials}
        onReset={clearDirectorImport}
      />
    </section>:null}

    {/* SECTION: CLASSES & TEACHERS */}
    {(section==='classes'&&canOptional('SCHOOL_CLASSES_MANAGE')||section==='teachers'&&canOptional('SCHOOL_TEACHERS_ASSIGN'))?<section className="mt-7 grid min-w-0 gap-4">
      {section==='classes'?<>
      {canOptional('SCHOOL_CLASSES_MANAGE')?<article className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="font-black">إدارة الفصول</h2><div className="mt-3 flex gap-2"><input aria-label="اسم فصل جديد" value={newClassName} onChange={e=>setNewClassName(e.target.value)} placeholder="اسم فصل جديد" className="min-w-0 flex-1 rounded-xl border px-3 py-2"/><button aria-label="إنشاء الفصل" type="button" onClick={()=>void createClass()} className="rounded-xl bg-sky-700 px-3 text-white"><Plus size={17}/></button></div><div className="mt-3 space-y-2">{classes.map(c=>rename.classId===c.id?<div key={c.id} className="flex gap-2"><input aria-label="اسم الفصل المعدل" value={rename.name} onChange={e=>setRename({...rename,name:e.target.value})} className="flex-1 rounded-lg border px-2"/><button type="button" onClick={()=>void renameClass()} className="font-black text-sky-700">حفظ</button></div>:<div key={c.id} className="flex items-center rounded-xl bg-slate-50 px-3 py-2"><span className="flex-1 font-bold">{c.name}</span><button type="button" aria-label={`تعديل ${c.name}`} onClick={()=>setRename({classId:c.id,name:c.name})}><Pencil size={15}/></button></div>)}</div></article>:null}
      </>:null}
      {section==='teachers'?<>
      {canOptional('SCHOOL_TEACHERS_ASSIGN')?<article className="rounded-3xl border bg-white p-5 shadow-sm">
        <h2 className="font-black">تكليف المعلمين</h2>
        <div className="mt-3 grid gap-2">
          <select aria-label="المعلم" value={assignment.teacherId} onChange={e=>setAssignment({...assignment,teacherId:e.target.value,subjectId:''})} className="rounded-xl border px-3 py-2"><option value="">اختر المعلم</option>{teachers.map(t=><option key={t.teacherId} value={t.teacherId}>{t.name}</option>)}</select>
          <select aria-label="فصل التكليف" value={assignment.classId} onChange={e=>setAssignment({...assignment,classId:e.target.value})} className="rounded-xl border px-3 py-2"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="مادة التكليف" value={assignment.subjectId} onChange={e=>setAssignment({...assignment,subjectId:e.target.value})} className="rounded-xl border px-3 py-2"><option value="">اختر المادة</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
          {subjectsError?<p className="text-xs font-bold text-rose-700">تعذر تحميل قائمة المواد؛ أعد فتح الصفحة قبل حفظ التكليف.</p>:null}
          <button type="button" disabled={!assignment.teacherId||!assignment.classId||!subjects.some(subject=>subject.id===assignment.subjectId)||Boolean(pending)} onClick={()=>void saveAssignment()} className="rounded-xl bg-emerald-700 py-2 font-black text-white disabled:opacity-40">حفظ التكليف</button>
        </div>
        <p className="mt-3 text-xs text-slate-500">التكليفات الفعالة: {assignments.filter(a=>a.status==='active').length}</p>
        <DirectorTeacherAssignments teacherId={assignment.teacherId} assignments={assignments} classes={classes} subjects={subjects} busy={Boolean(pending)} onDeactivate={row=>void stopAssignment(row)}/>
      </article>:null}
      </>:null}
    </section>:null}

    {navItems.length===0?<p className="mt-6 rounded-2xl border bg-white p-6 text-sm font-bold text-slate-600">ليس لديك أقسام مفعّلة في لوحة هذه المدرسة حاليًا.</p>:null}
      </div>
    </div>
  </div></main>;
}
