import { useMemo, useRef, useState } from 'react';
import type { AdminUser } from '../../../auth/api/auth-types';
import { organizationsClient, OrganizationsApiError, type SchoolSummary, type SchoolClass, type DirectorStudent, type DirectorTeacher, type DirectorAssignment, type SchoolContractData, type SchoolDirectorRecord } from '../../api/organizations-client';
import { useSchoolCommerceWorkspace } from './useSchoolCommerceWorkspace';
import {useSchoolReadinessFacts} from './useSchoolReadinessFacts';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';

export type SchoolWorkspaceState = ReturnType<typeof useSchoolWorkspaceState>;

export function useSchoolWorkspaceState({ setError }: Pick<SchoolsDirectoryState, 'setError'>) {
  const [selectedSchool, setSelectedSchoolState] = useState<SchoolSummary | null>(null);
  const activeSchoolIdRef = useRef('');
  const loadVersion = useRef(0);
  const contractMutationRef=useRef<{workspace:number;actor:number;deferredRefresh?:SchoolSummary}|null>(null);
  const codeOperationRef=useRef<{workspace:number;tab:number;schoolId:string;deferredRefresh?:SchoolSummary}|null>(null);

  type WorkspaceTab='overview'|'classes'|'packages'|'relations'|'import'|'reports'|'contract';
  const [activeTab, setActiveTabState] = useState<WorkspaceTab>('overview');
  const activeTabRef=useRef<WorkspaceTab>('overview');
  const tabVersionRef=useRef(0);
  function setActiveTab(tab:WorkspaceTab){
    if(activeTabRef.current!==tab){activeTabRef.current=tab;tabVersionRef.current++;}
    setActiveTabState(tab);
  }

  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [classesLoaded, setClassesLoaded] = useState(false);
  const [directorsLoaded, setDirectorsLoaded] = useState(false);
  const [contractKnown, setContractKnown] = useState(false);

  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const [students, setStudents] = useState<DirectorStudent[]>([]);
  const [studentActiveCount,setStudentActiveCount] = useState<number|null>(null);

  const [teachers, setTeachers] = useState<DirectorTeacher[]>([]);

  const [supervisorsCount, setSupervisorsCount] = useState<number>(0);

  const [assignments, setAssignments] = useState<DirectorAssignment[]>([]);

  const [contractData, setContractData] = useState<SchoolContractData | null>(null);

  const [contractModules, setContractModules] = useState<string[]>([]);

  const [contractStatus, setContractStatus] = useState<'active' | 'inactive' | 'expired'>('active');

  const [contractValidFrom, setContractValidFrom] = useState<string>('');

  const [contractValidUntil, setContractValidUntil] = useState<string>('');

  const [contractAllowedPaths, setContractAllowedPaths] = useState<string[]>([]);

  const [contractLogoUrl, setContractLogoUrl] = useState<string>('');

  const [contractMaxSeats, setContractMaxSeats] = useState<number>(500);

  const [contractMaxClasses, setContractMaxClasses] = useState<number>(15);

  const [contractTier, setContractTier] = useState<string>('tier_excellence');

  const [contractSaving, setContractSaving] = useState(false);

  const [contractNotice, setContractNotice] = useState<string | null>(null);

  const [contractError, setContractError] = useState<string | null>(null);
  const [contractLoadFailed,setContractLoadFailed]=useState(false);

  const [directorsList, setDirectorsList] = useState<SchoolDirectorRecord[]>([]);

  const [isAssignDirectorOpen, setIsAssignDirectorOpen] = useState(false);

  const [candidateDirectors, setCandidateDirectors] = useState<AdminUser[]>([]);

  const [selectedDirectorUserId, setSelectedDirectorUserId] = useState<string>('');

  const [directorAssigning, setDirectorAssigning] = useState<boolean>(false);

  const [directorAssignNotice, setDirectorAssignNotice] = useState<string | null>(null);

  const [directorAssignError, setDirectorAssignError] = useState<string | null>(null);

  const [isWizardOpen, setIsWizardOpen] = useState(false);

  const [isRenameOpen, setIsRenameOpen] = useState(false);

  const [renameValue, setRenameValue] = useState('');

  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const [deletePending, setDeletePending] = useState(false);

  const [isAddClassOpen, setIsAddClassOpen] = useState(false);

  const [newClassName, setNewClassName] = useState('');

  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false);

  const [newStudentForm, setNewStudentForm] = useState({ name: '', email: '', password: '', classId: '' });

  const [newCodeMaxUses, setNewCodeMaxUses] = useState<number>(50);

  const [newCodeDurationDays, setNewCodeDurationDays] = useState<number>(365);

  const [codeActionBusy, setCodeActionBusy] = useState<boolean>(false);

  const commerceWorkspace=useSchoolCommerceWorkspace({schoolId:selectedSchool?.id||'',workspaceVersion:loadVersion.current,
    packageTab:activeTab==='packages'&&!workspaceLoading,tabVersion:tabVersionRef.current});
  const activeAccessCodesCount=commerceWorkspace.activeAccessCodesCount;
  const readinessFacts=useSchoolReadinessFacts(selectedSchool?.id||'',loadVersion.current);

  function setSelectedSchool(school: SchoolSummary | null) {
    const nextId = school?.id ?? '';
    if (activeSchoolIdRef.current !== nextId) {
      activeSchoolIdRef.current = nextId;
      ++loadVersion.current;
      setClasses([]); setClassesLoaded(false); setDirectorsLoaded(false); setContractKnown(false); setStudents([]); setStudentActiveCount(null); setTeachers([]); setSupervisorsCount(0);
      setAssignments([]); setDirectorsList([]); setCodeActionBusy(false);
      setSelectedClassId(''); setContractData(null);
      setNewStudentForm({name:'',email:'',password:'',classId:''}); setIsAddStudentOpen(false);
      setContractModules([]); setContractAllowedPaths([]); setContractError(null); setContractLoadFailed(false); setContractSaving(false);
      setContractNotice(null); setWorkspaceLoading(Boolean(school));
    }
    setSelectedSchoolState(school);
  }

  const loadSchoolWorkspace = async (school: SchoolSummary) => {
      const pending=contractMutationRef.current;
      if(pending&&pending.workspace===loadVersion.current&&activeSchoolIdRef.current===school.id){
        pending.deferredRefresh=school;
        return;
      }
      const codePending=codeOperationRef.current;
      if(codePending&&codePending.workspace===loadVersion.current&&codePending.schoolId===school.id&&activeSchoolIdRef.current===school.id){
        codePending.deferredRefresh=school;
        return;
      }
      setSelectedSchool(school);
      const version = ++loadVersion.current;
      const isCurrent = () => loadVersion.current === version && activeSchoolIdRef.current === school.id;
      try {
        setWorkspaceLoading(true);
        setContractSaving(false);
        setError(null);
        setContractError(null);
        setContractLoadFailed(false);
        setContractNotice(null);
        setRenameValue(school.name);

        const [
          classesRes,
          studentRosterRes,
          teacherRosterRes,
          supervisorRosterRes,
          assignmentsRes,
          contractRes,
          directorsRes,
        ] = await Promise.allSettled([
          organizationsClient.allActiveClasses(school.id),
          organizationsClient.roster(school.id, { role: 'student', isActive:true, limit: 1 }),
          organizationsClient.roster(school.id, { role: 'teacher', limit: 100 }),
          organizationsClient.roster(school.id, { role: 'supervisor', limit: 100 }),
          organizationsClient.assignments(school.id),
          organizationsClient.contract(school.id),
          organizationsClient.directors(school.id),
        ]);
        if (!isCurrent()) return;

        const loadedClasses =
          classesRes.status === 'fulfilled' && Array.isArray(classesRes.value.classes)
            ? classesRes.value.classes
            : [];
        setClasses(loadedClasses);
        setClassesLoaded(classesRes.status === 'fulfilled' && Array.isArray(classesRes.value.classes));
        if (loadedClasses.length > 0) {
          setSelectedClassId((prev) => (prev && loadedClasses.some((c) => c.id === prev) ? prev : loadedClasses[0].id));
        } else {
          setSelectedClassId('');
        }
        const classNameMap = new Map(loadedClasses.map((c) => [c.id, c.name]));

        if (studentRosterRes.status === 'fulfilled' && Array.isArray(studentRosterRes.value.members)) {
          setStudentActiveCount(studentRosterRes.value.pagination?.total ?? null);
          setStudents(
            studentRosterRes.value.members.map((m) => {
              const firstClassId = m.classIds?.[0] || null;
              return {
                studentId: m.userId,
                name: m.name,
                email: m.email,
                phone: '',
                isActive: m.status === 'active',
                classId: firstClassId,
                className: firstClassId ? classNameMap.get(firstClassId) || null : null,
              };
            }),
          );
        } else {
          setStudentActiveCount(null);
          setStudents([]);
        }

        if (teacherRosterRes.status === 'fulfilled' && Array.isArray(teacherRosterRes.value.members)) {
          setTeachers(
            teacherRosterRes.value.members.map((m) => ({
              teacherId: m.userId,
              name: m.name,
              email: m.email,
              isActive: m.status === 'active',
            })),
          );
        } else {
          setTeachers([]);
        }

        if (supervisorRosterRes.status === 'fulfilled') {
          setSupervisorsCount(
            supervisorRosterRes.value.pagination?.total ?? supervisorRosterRes.value.members?.length ?? 0,
          );
        } else {
          setSupervisorsCount(school.stats?.supervisorsCount ?? 0);
        }

        if (assignmentsRes.status === 'fulfilled' && Array.isArray(assignmentsRes.value.assignments)) {
          setAssignments(
            assignmentsRes.value.assignments.map((raw) => {
              const a = raw as Record<string, unknown>;
              return {
                assignmentId: String(a.assignmentId || a.id || ''),
                teacherId: String(a.teacherId || ''),
                classId: String(a.classId || ''),
                subjectId: String(a.subjectId || ''),
                status: String(a.status || 'active'),
              };
            }),
          );
        } else {
          setAssignments([]);
        }

        setDirectorsLoaded(directorsRes.status === 'fulfilled' && Array.isArray(directorsRes.value?.directors));
        if (directorsRes.status === 'fulfilled' && directorsRes.value && Array.isArray(directorsRes.value.directors)) {
          setDirectorsList(directorsRes.value.directors);
        } else {
          setDirectorsList([]);
        }

        setContractKnown(contractRes.status === 'fulfilled' && Boolean(contractRes.value.contract));
        if (contractRes.status === 'fulfilled' && contractRes.value.contract) {
          const c = contractRes.value.contract;
          setContractData(c);
          setContractModules(c.modules || []);
          setContractStatus(c.status || 'active');
          setContractValidFrom(c.validFrom ? c.validFrom.split('T')[0] : '');
          setContractValidUntil(c.validUntil ? c.validUntil.split('T')[0] : '');
          const meta = c.metadata || {};
          setContractAllowedPaths(meta.allowedPaths || ['qudurat_general', 'tahsili_science']);
          setContractLogoUrl(meta.logoUrl || '');
          setContractMaxSeats(typeof meta.maxSeats === 'number' ? meta.maxSeats : 500);
          setContractMaxClasses(typeof meta.maxClasses === 'number' ? meta.maxClasses : 15);
          setContractTier(meta.packageTier || 'tier_excellence');
        } else {
          const isNotFound = contractRes.status === 'rejected' && contractRes.reason instanceof OrganizationsApiError && contractRes.reason.status === 404;
          if (isNotFound) {
            setContractKnown(true);
            setContractData(null);
            setContractModules(['SCHOOL_CORE']);
            setContractStatus('active');
            setContractValidFrom('');
            setContractValidUntil('');
            setContractAllowedPaths(['qudurat_general']);
            setContractLogoUrl('');
            setContractMaxSeats(200);
            setContractMaxClasses(5);
            setContractTier('tier_foundation');
            setContractNotice('لا يوجد عقد محفوظ بعد. سيُنشأ عند الحفظ الأول.');
          } else {
            setContractData(null);
            setContractModules([]);
            setContractAllowedPaths([]);
            setContractValidFrom('');
            setContractValidUntil('');
            setContractLogoUrl('');
            setContractMaxSeats(0);
            setContractMaxClasses(0);
            setContractStatus('inactive');
            setContractTier('custom');
            setContractLoadFailed(true);
            setContractError('تعذر قراءة العقد من الخادم. لم يتم تغيير أي بيانات محليًا.');
          }
        }
      } catch (err: unknown) {
        if (isCurrent()) setError(err instanceof Error ? err.message : 'تعذر تحميل بيانات المدرسة');
      } finally {
        if (isCurrent()) setWorkspaceLoading(false);
      }
    };

  const facts=readinessFacts.facts;
  const workspaceReadiness=useMemo(()=>{
    if(!facts||activeAccessCodesCount===null||workspaceLoading||contractSaving)return {done:0,total:5,percent:null};
    const checks=[facts.classesCount>0,facts.studentsCount>0,facts.teachersCount>0||facts.supervisorsCount>0,
      facts.contractEffective||facts.activePackagesCount>0,activeAccessCodesCount>0];
    const done=checks.filter(Boolean).length;
    return {done,total:checks.length,percent:done*20};
  },[facts,activeAccessCodesCount,workspaceLoading,contractSaving]);

  const classStudents = useMemo(() => {
      if (!selectedClassId) return students;
      return students.filter((s) => s.classId === selectedClassId);
    }, [students, selectedClassId]);

  return {
    selectedSchool,
    setSelectedSchool,
    activeTab,
    setActiveTab,
    workspaceLoading,
    setWorkspaceLoading,
    classes,
    classesLoaded,
    directorsLoaded,
    contractKnown,
    setClasses,
    selectedClassId,
    setSelectedClassId,
    students,
    setStudents,
    studentActiveCount,
    setStudentActiveCount,
    teachers,
    setTeachers,
    supervisorsCount,
    setSupervisorsCount,
    assignments,
    setAssignments,
    contractData,
    setContractData,
    contractModules,
    setContractModules,
    contractStatus,
    setContractStatus,
    contractValidFrom,
    setContractValidFrom,
    contractValidUntil,
    setContractValidUntil,
    contractAllowedPaths,
    setContractAllowedPaths,
    contractLogoUrl,
    setContractLogoUrl,
    contractMaxSeats,
    setContractMaxSeats,
    contractMaxClasses,
    setContractMaxClasses,
    contractTier,
    setContractTier,
    contractSaving,
    setContractSaving,
    contractNotice,
    setContractNotice,
    contractError,
    contractLoadFailed,
    setContractError,
    directorsList,
    setDirectorsList,
    isAssignDirectorOpen,
    setIsAssignDirectorOpen,
    candidateDirectors,
    setCandidateDirectors,
    selectedDirectorUserId,
    setSelectedDirectorUserId,
    directorAssigning,
    setDirectorAssigning,
    directorAssignNotice,
    setDirectorAssignNotice,
    directorAssignError,
    setDirectorAssignError,
    isWizardOpen,
    setIsWizardOpen,
    isRenameOpen,
    setIsRenameOpen,
    renameValue,
    setRenameValue,
    isDeleteConfirmOpen,
    setIsDeleteConfirmOpen,
    deletePending,
    setDeletePending,
    isAddClassOpen,
    setIsAddClassOpen,
    newClassName,
    setNewClassName,
    isAddStudentOpen,
    setIsAddStudentOpen,
    newStudentForm,
    setNewStudentForm,
    ...commerceWorkspace,
    newCodeMaxUses,
    setNewCodeMaxUses,
    newCodeDurationDays,
    setNewCodeDurationDays,
    codeActionBusy,
    setCodeActionBusy,
    activeSchoolIdRef,
    workspaceGenerationRef: loadVersion,
    contractMutationRef,
    codeOperationRef,
    activeTabRef,
    tabVersionRef,
    loadSchoolWorkspace,
    workspaceReadiness,
    ...readinessFacts,
    classStudents,
  };
}
