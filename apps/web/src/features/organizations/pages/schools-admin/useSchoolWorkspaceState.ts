import { useMemo, useState } from 'react';
import type { AdminUser } from '../../../auth/api/auth-types';
import { type ImportSummary, type ImportCredentialItem } from '../../components/SchoolImportPanel';
import { type ImportRow } from '../../utils/importRowParsing';
import { organizationsClient, OrganizationsApiError, type SchoolSummary, type SchoolClass, type DirectorStudent, type DirectorTeacher, type DirectorAssignment, type SchoolContractData, type SchoolDirectorRecord } from '../../api/organizations-client';
import { commerceClient } from '../../../commerce/api/commerce-client';
import type { CommerceAccessCode, CommerceProduct } from '../../../commerce/api/commerce-types';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';

export type SchoolWorkspaceState = ReturnType<typeof useSchoolWorkspaceState>;

export function useSchoolWorkspaceState({ setError }: Pick<SchoolsDirectoryState, 'setError'>) {
  const [selectedSchool, setSelectedSchool] = useState<SchoolSummary | null>(null);

  const [activeTab, setActiveTab] = useState<'overview' | 'classes' | 'packages' | 'relations' | 'import' | 'reports' | 'contract'>('overview');

  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [classes, setClasses] = useState<SchoolClass[]>([]);

  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const [students, setStudents] = useState<DirectorStudent[]>([]);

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

  const [packageProducts, setPackageProducts] = useState<CommerceProduct[]>([]);

  const [selectedProductId, setSelectedProductId] = useState<string>('');

  const [newCodeMaxUses, setNewCodeMaxUses] = useState<number>(50);

  const [newCodeDurationDays, setNewCodeDurationDays] = useState<number>(365);

  const [codeActionBusy, setCodeActionBusy] = useState<boolean>(false);

  const [accessCodes, setAccessCodes] = useState<CommerceAccessCode[]>([]);

  const [importRows, setImportRows] = useState<ImportRow[]>([]);

  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);

  const [isImporting, setIsImporting] = useState(false);

  const [importCredentials, setImportCredentials] = useState<ImportCredentialItem[]>([]);

  const [importError, setImportError] = useState<string | null>(null);

  const [importPreviewStats, setImportPreviewStats] = useState({
      classNames: [] as string[],
      rowsWithoutPassword: 0,
      duplicateEmails: [] as string[],
      existingEmails: [] as string[],
    });

  const loadSchoolWorkspace = async (school: SchoolSummary) => {
      try {
        setWorkspaceLoading(true);
        setError(null);
        setContractError(null);
        setContractNotice(null);
        setSelectedSchool(school);
        setRenameValue(school.name);

        const [
          classesRes,
          studentRosterRes,
          teacherRosterRes,
          supervisorRosterRes,
          assignmentsRes,
          contractRes,
          directorsRes,
          productsRes,
          accessCodesRes,
        ] = await Promise.allSettled([
          organizationsClient.classes(school.id),
          organizationsClient.roster(school.id, { role: 'student', limit: 100 }),
          organizationsClient.roster(school.id, { role: 'teacher', limit: 100 }),
          organizationsClient.roster(school.id, { role: 'supervisor', limit: 100 }),
          organizationsClient.assignments(school.id),
          organizationsClient.contract(school.id),
          organizationsClient.directors(school.id),
          commerceClient.products(1, 50, 'package'),
          commerceClient.accessCodes(1, 100, school.id),
        ]);

        const loadedClasses =
          classesRes.status === 'fulfilled' && Array.isArray(classesRes.value.classes)
            ? classesRes.value.classes
            : [];
        setClasses(loadedClasses);
        if (loadedClasses.length > 0) {
          setSelectedClassId((prev) => (prev && loadedClasses.some((c) => c.id === prev) ? prev : loadedClasses[0].id));
        } else {
          setSelectedClassId('');
        }
        const classNameMap = new Map(loadedClasses.map((c) => [c.id, c.name]));

        if (studentRosterRes.status === 'fulfilled' && Array.isArray(studentRosterRes.value.members)) {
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

        if (directorsRes.status === 'fulfilled' && directorsRes.value && Array.isArray(directorsRes.value.directors)) {
          setDirectorsList(directorsRes.value.directors);
        } else {
          setDirectorsList([]);
        }

        if (productsRes.status === 'fulfilled' && Array.isArray(productsRes.value.items)) {
          const pkgItems = productsRes.value.items.filter((p) => p.productType === 'package');
          setPackageProducts(pkgItems);
          const defaultPaid = pkgItems.find((p) => p.status === 'active' && p.accessMode === 'paid') || pkgItems[0];
          setSelectedProductId((prev) => (prev && pkgItems.some((p) => p.id === prev) ? prev : defaultPaid?.id || ''));
        } else {
          setPackageProducts([]);
          setSelectedProductId('');
        }

        if (accessCodesRes.status === 'fulfilled' && Array.isArray(accessCodesRes.value.items)) {
          setAccessCodes(accessCodesRes.value.items);
        } else {
          setAccessCodes([]);
        }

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
        } else if (contractRes.status === 'rejected') {
          const isNotFound = contractRes.reason instanceof OrganizationsApiError && contractRes.reason.status === 404;
          if (isNotFound) {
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
            setContractError('تعذر قراءة العقد من الخادم. لم يتم تغيير أي بيانات محليًا.');
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تحميل بيانات المدرسة';
        setError(msg);
      } finally {
        setWorkspaceLoading(false);
      }
    };

  const activeAccessCodesCount = useMemo(
      () =>
        accessCodes.filter(
          (c) => c.status === 'active' && new Date(c.expiresAt).getTime() > Date.now() && c.currentUses < c.maxUses,
        ).length,
      [accessCodes],
    );

  const workspaceReadiness = useMemo(() => {
      const hasContract = contractData?.status === 'active' || (selectedSchool?.stats?.activePackagesCount ?? 0) > 0;
      const checks = [
        classes.length > 0,
        students.length > 0,
        teachers.length > 0 || supervisorsCount > 0,
        hasContract,
        activeAccessCodesCount > 0,
      ];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, percent: done * 20 };
    }, [classes.length, students.length, teachers.length, supervisorsCount, contractData?.status, selectedSchool?.stats?.activePackagesCount, activeAccessCodesCount]);

  const paidPackageProducts = useMemo(
      () => packageProducts.filter((p) => p.status === 'active' && p.accessMode === 'paid'),
      [packageProducts],
    );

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
    setClasses,
    selectedClassId,
    setSelectedClassId,
    students,
    setStudents,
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
    packageProducts,
    setPackageProducts,
    selectedProductId,
    setSelectedProductId,
    newCodeMaxUses,
    setNewCodeMaxUses,
    newCodeDurationDays,
    setNewCodeDurationDays,
    codeActionBusy,
    setCodeActionBusy,
    accessCodes,
    setAccessCodes,
    importRows,
    setImportRows,
    importSummary,
    setImportSummary,
    isImporting,
    setIsImporting,
    importCredentials,
    setImportCredentials,
    importError,
    setImportError,
    importPreviewStats,
    setImportPreviewStats,
    loadSchoolWorkspace,
    activeAccessCodesCount,
    workspaceReadiness,
    paidPackageProducts,
    classStudents,
  };
}
