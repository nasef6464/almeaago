import { apiFetch, csrfHeaders } from '../../../shared/api/http.ts';
import type {
  SchoolContext,
  SchoolContractData,
  SchoolClass,
  RosterMember,
  TeacherWorkspace,
  SchoolSummary,
  DirectorStudent,
  StudentCredentialState,
  AddStudentPayload,
  AddStudentResult,
  ReissueGeneratedPasswordResult,
  SupervisorPlacement,
  DirectorTeacher,
  DirectorAssignment,
  SchoolDirectorRecord,
  DirectorOverview,
  DirectorAssessmentWorkspace,
  DirectorAssessmentReport,
  DirectorAssessmentLearnerStatus,
  DirectorAssessmentLearnerPage,
  DirectorAssessmentLearnerResult,
  DirectorAssessmentQuestionPage,
  DirectorAssessmentStudentPage,
  DirectorAssessmentCreateInput,
  DirectorMockAssessmentCreateInput,
  DirectorMockAssessmentCreated,
  SchoolInquiryPayload,
  SchoolInquiryResponse,
} from './organizations-types';
export type * from './organizations-types';
export class OrganizationsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await apiFetch(path, { ...init, credentials: 'include', headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers } });
  if (!r.ok) { const b = await r.json().catch(() => ({ message: 'تعذر تنفيذ الطلب' })); throw new OrganizationsApiError(b.message || 'تعذر تنفيذ الطلب', r.status) }
  return r.json() as Promise<T>;
}
export const organizationsClient = {
  schools(signal?: AbortSignal,page=1) {
    return request<{ schools: SchoolSummary[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/v1/schools?page=${page}&limit=100&status=active`, { signal });
  },
  async allActiveSchools(signal?: AbortSignal) {
    const schools: SchoolSummary[] = [];
    const ids = new Set<string>();
    let total: number | undefined;
    for (let page = 1; page <= 50; page++) {
      const result = await this.schools(signal, page);
      total ??= result.pagination?.total ?? result.schools.length;
      if ((result.pagination && result.pagination.total !== total) || result.schools.some(item => ids.has(item.id))) throw new Error('تغيّر كشف المدارس أثناء التحميل.');
      for (const item of result.schools) { ids.add(item.id); schools.push(item); }
      if (schools.length === total) return { schools };
      if (!result.schools.length || schools.length > total) throw new Error('تعذر تحميل جميع المدارس.');
    }
    throw new Error('عدد المدارس أكبر من حد التحميل الآمن؛ استخدم البحث في دليل المدارس.');
  },
  activeSchoolDirectory(search:string,page=1,signal?:AbortSignal){
    const query=new URLSearchParams({page:String(page),limit:'20',status:'active',search:search.trim()});
    return request<{schools:SchoolSummary[];pagination:{total:number;totalPages:number;page:number;limit:number}}>(`/api/v1/schools?${query}`,{signal,cache:'no-store'});
  },
  archivedSchools(search:string,page=1,signal?:AbortSignal){
    const query=new URLSearchParams({page:String(page),limit:'50',status:'archived',search:search.trim()});
    return request<{schools:SchoolSummary[];pagination:{total:number;totalPages:number;page:number;limit:number}}>(`/api/v1/schools?${query}`,{signal});
  },
  findSchools(search: string, page: number) {
    const query = new URLSearchParams({ search, page: String(page), limit: '100' });
    return request<{ schools: SchoolSummary[]; pagination: { totalPages: number } }>(`/api/v1/schools?${query}`);
  },
  school(schoolId: string, signal?: AbortSignal) {
    return request<{ school: SchoolSummary }>(`/api/v1/schools/${encodeURIComponent(schoolId)}`, { signal,cache:'no-store' });
  },
  teacherWorkspace(signal?: AbortSignal) {
    return request<TeacherWorkspace>('/api/v1/schools/teacher-workspace', { signal });
  },
  contexts(signal?: AbortSignal) { return request<{ contexts: SchoolContext[] }>('/api/v1/schools/context', { signal }) },
  directorOverview(schoolId: string, signal?: AbortSignal) {
    return request<DirectorOverview>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/overview`, { signal });
  },
  directorAssessments(schoolId: string, signal?: AbortSignal) {
    return request<DirectorAssessmentWorkspace>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments`, { signal });
  },
  directorAssessmentReport(schoolId: string, assessmentId: string, signal?: AbortSignal) {
    return request<DirectorAssessmentReport>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments/${encodeURIComponent(assessmentId)}/report`, { signal });
  },
  directorAssessmentLearners(schoolId: string, assessmentId: string, filters: { page: number; limit: number; status: DirectorAssessmentLearnerStatus; search: string }, signal?: AbortSignal) {
    const query = new URLSearchParams({ page: String(filters.page), limit: String(filters.limit), status: filters.status, search: filters.search });
    return request<DirectorAssessmentLearnerPage>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments/${encodeURIComponent(assessmentId)}/learners?${query}`, { signal });
  },
  directorAssessmentLearnerResult(schoolId: string, assessmentId: string, attemptId: string, signal?: AbortSignal) {
    return request<DirectorAssessmentLearnerResult>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments/${encodeURIComponent(assessmentId)}/results/${encodeURIComponent(attemptId)}`, { signal });
  },
  directorAssessmentQuestions(schoolId: string, pathId: string, subjectId: string, search: string, page: number, signal?: AbortSignal) {
    const q = new URLSearchParams({ pathId, subjectId, search, page: String(page), limit: '20' });
    return request<DirectorAssessmentQuestionPage>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/available-questions?${q}`, { signal });
  },
  directorAssessmentEligibleStudents(schoolId: string, search: string, page: number, signal?: AbortSignal) {
    const q = new URLSearchParams({ search, page: String(page), limit: '20' });
    return request<DirectorAssessmentStudentPage>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/eligible-students?${q}`, { signal });
  },
  createDirectorAssessment(schoolId: string, input: DirectorAssessmentCreateInput, csrf: string, requestKey: string) {
    return request<{ assessment: { assessmentId: string; title: string; classId: string; classIds?: string[]; studentIds?: string[]; targetScope: 'school' | 'class' | 'classes' | 'selected' } }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments`, {
      method: 'POST', headers: { ...csrfHeaders(csrf), 'Idempotency-Key': requestKey }, body: JSON.stringify(input),
    });
  },
  createDirectorMockAssessment(schoolId: string, input: DirectorMockAssessmentCreateInput, csrf: string, requestKey: string) {
    return request<{ assessment: DirectorMockAssessmentCreated }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/academic/assessments`, {
      method: 'POST', headers: { ...csrfHeaders(csrf), 'Idempotency-Key': requestKey }, body: JSON.stringify(input),
    }).then((res) => res.assessment);
  },
  classes(schoolId: string, signal?: AbortSignal, page = 1) {
    return request<{ classes: SchoolClass[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/classes?page=${page}&limit=100&status=active`, { signal });
  },
  async allActiveClasses(schoolId:string,signal?:AbortSignal){
    const classes:SchoolClass[]=[];
    const ids=new Set<string>();
    let total:number|undefined;
    for(let page=1;;page++){
      const result=await this.classes(schoolId,signal,page);
      total??=result.pagination?.total??result.classes.length;
      if((result.pagination&&result.pagination.total!==total)||result.classes.some(item=>ids.has(item.id)))throw new Error('تغيّر كشف الفصول أثناء التحميل.');
      for(const item of result.classes){ids.add(item.id);classes.push(item);}
      if(classes.length===total)return {classes};
      if(!result.classes.length||classes.length>total)throw new Error('تعذر تحميل جميع الفصول.');
    }
  },
  archivedClasses(schoolId:string,page=1,signal?:AbortSignal){
    return request<{classes:SchoolClass[];pagination:{total:number;page:number;limit:number;totalPages:number}}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/classes?page=${page}&limit=50&status=archived`,{signal});
  },
  supervisorMoveStudent(schoolId: string, studentId: string, move: { fromClassId: string; classId: string }, csrf: string) {
    return request<{ classId: string; idempotent: boolean }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/supervisor/students/${encodeURIComponent(studentId)}/class`,
      { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify(move) },
    );
  },
  supervisorRoster(schoolId: string, search: string, page: number, signal?: AbortSignal) {
    // The Go roster query enforces school/class supervisor scopes in PostgreSQL.
    // Never broaden the request to an admin/director endpoint.
    const q = new URLSearchParams({ page: String(page), limit: '20', role: 'student', isActive: 'true', search: search.trim() });
    return request<{ members: RosterMember[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/roster?${q.toString()}`, { signal });
  },
  students(schoolId: string, classId: string, signal?: AbortSignal) {
    const p = new URLSearchParams({ page: '1', limit: '100', role: 'student', isActive: 'true', classId });
    return request<{ members: RosterMember[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/roster?${p.toString()}`, { signal });
  },
  addSchoolStudent(schoolId: string, payload: AddStudentPayload, csrf: string) {
    return request<AddStudentResult>(`/api/v1/schools/${encodeURIComponent(schoolId)}/students`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  roster(schoolId: string, options: { role?: 'student' | 'teacher' | 'supervisor' | 'school_admin'; isActive?: boolean; search?: string; classId?: string; page?: number; limit?: number } = {}, signal?: AbortSignal) {
    const p = new URLSearchParams({ page: String(options.page || 1), limit: String(options.limit || 100) });
    if (options.role) p.set('role', options.role);
    if (options.isActive !== undefined) p.set('isActive', String(options.isActive));
    if (options.search?.trim()) p.set('search', options.search.trim());
    if (options.classId?.trim()) p.set('classId', options.classId.trim());
    return request<{ members: RosterMember[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/roster?${p.toString()}`, { signal });
  },
  adminSchoolStudents(schoolId: string, options: {search?: string; page?: number; limit?: number; classId?: string}, signal?: AbortSignal) {
    const params = new URLSearchParams({page:String(options.page || 1),limit:String(options.limit || 50)});
    if (options.search?.trim()) params.set('search',options.search.trim());
    if (options.classId) params.set('classId',options.classId);
    return request<{students:DirectorStudent[];total:number;page:number;limit:number}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/students?${params}`,{signal});
  },
  moveSchoolStudent(schoolId:string,studentId:string,classId:string,csrf:string) {
    return request<{student:DirectorStudent;idempotent:boolean}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}/class`,{method:'PUT',headers:csrfHeaders(csrf),body:JSON.stringify({classId})});
  },
  updateSchoolStudent(schoolId:string,studentId:string,payload:{name?:string;phone?:string},csrf:string) {
    return request<{student:DirectorStudent}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`,{method:'PATCH',headers:csrfHeaders(csrf),body:JSON.stringify(payload)});
  },
  setSchoolStudentActive(schoolId:string,studentId:string,isActive:boolean,csrf:string) {
    return request<{student:DirectorStudent}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}/active`,{method:'PATCH',headers:csrfHeaders(csrf),body:JSON.stringify({isActive})});
  },
  directorStudents(
    schoolId: string,
    queryOrOptions?: string | { search?: string; page?: number; limit?: number; classId?: string } | AbortSignal,
    signal?: AbortSignal,
  ) {
    let effectiveOptions: { search?: string; page?: number; limit?: number; classId?: string } = {};
    let effectiveSignal = signal;
    if (queryOrOptions instanceof AbortSignal) {
      effectiveSignal = queryOrOptions;
    } else if (typeof queryOrOptions === 'string') {
      if (queryOrOptions.trim()) {
        effectiveOptions.search = queryOrOptions.trim();
      }
    } else if (queryOrOptions) {
      effectiveOptions = queryOrOptions;
    }
    const params = new URLSearchParams();
    if (effectiveOptions.search?.trim()) {
      params.set('search', effectiveOptions.search.trim());
    }
    if (effectiveOptions.classId) params.set('classId', effectiveOptions.classId);
    if (effectiveOptions.page && effectiveOptions.page > 0) {
      params.set('page', String(effectiveOptions.page));
    }
    if (effectiveOptions.limit && effectiveOptions.limit > 0) {
      params.set('limit', String(effectiveOptions.limit));
    }
    const q = params.toString() ? `?${params.toString()}` : '';
    return request<{ students: DirectorStudent[]; total: number; page?: number; limit?: number }>(
      `/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students${q}`,
      { signal: effectiveSignal },
    );
  },
  async allDirectorStudents(schoolId:string,signal?:AbortSignal) {
    const students:DirectorStudent[]=[];const ids=new Set<string>();let expected:number|undefined;
    for(let page=1;;page++){
      const result=await this.directorStudents(schoolId,{page,limit:500},signal);
      expected??=result.total;
      if(result.total!==expected||result.students.some(student=>ids.has(student.studentId)))throw new Error('تغيّر كشف الطلاب أثناء التحميل.');
      for(const student of result.students){ids.add(student.studentId);students.push(student);}
      if(students.length===expected)return {students,total:expected};
      if(!result.students.length||students.length>expected)throw new Error('تعذر تحميل كشف الطلاب كاملاً.');
    }
  },
  addDirectorStudent(schoolId: string, payload: AddStudentPayload, csrf: string) {
    return request<AddStudentResult>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  reissueGeneratedStudentPassword(schoolId: string, studentId: string, operationId: string, csrf: string, mode: 'director' | 'admin' = 'director') {
    const base = mode === 'admin'
      ? `/api/v1/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`
      : `/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`;
    return request<ReissueGeneratedPasswordResult>(`${base}/generated-password/reissue`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify({ operationId }) });
  },
  ackGeneratedStudentPassword(schoolId: string, studentId: string, operationId: string, csrf: string, mode: 'director' | 'admin' = 'director') {
    const base = mode === 'admin'
      ? `/api/v1/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`
      : `/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`;
    // Only called after the director downloaded the credentials file and
    // explicitly confirmed saving it; the server rejects ack without it.
    return request<{ credentialState: StudentCredentialState }>(`${base}/generated-password/ack`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify({ operationId, credentialFileConfirmed: true }) });
  },
  moveDirectorStudent(schoolId: string, studentId: string, classId: string, csrf: string) {
    return request<{ student: DirectorStudent; idempotent: boolean }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}/class`, { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify({ classId }) });
  },
  updateDirectorStudent(schoolId: string, studentId: string, payload: { name?: string; phone?: string }, csrf: string) {
    return request<{ student: DirectorStudent }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}`, { method: 'PATCH', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  setDirectorStudentActive(schoolId: string, studentId: string, isActive: boolean, csrf: string) {
    return request<{ student: DirectorStudent }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/students/${encodeURIComponent(studentId)}/active`, { method: 'PATCH', headers: csrfHeaders(csrf), body: JSON.stringify({ isActive }) });
  },
  createDirectorClass(schoolId: string, name: string, csrf: string) {
    return request<{ classroom: { classId: string; className: string } }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/classes`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify({ name }) });
  },
  renameDirectorClass(schoolId: string, classId: string, name: string, csrf: string) {
    return request<{ classroom: { classId: string; className: string } }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/classes/${encodeURIComponent(classId)}`, { method: 'PATCH', headers: csrfHeaders(csrf), body: JSON.stringify({ name }) });
  },
  createSchool(payload: { name: string; code: string; metadata?: Record<string, unknown> }, csrf: string) {
    return request<{ school: SchoolSummary }>('/api/v1/schools', { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  updateSchool(schoolId: string, payload: { name?: string; status?: string; metadata?: Record<string, unknown> }, csrf: string) {
    return request<{ school: SchoolSummary }>(`/api/v1/schools/${encodeURIComponent(schoolId)}`, { method: 'PATCH', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  archiveSchool(schoolId: string, csrf: string) {
    return request<{ school: SchoolSummary }>(`/api/v1/schools/${encodeURIComponent(schoolId)}`, { method: 'DELETE', headers: csrfHeaders(csrf) });
  },
  createClass(schoolId: string, payload: { name: string; code?: string }, csrf: string) {
    return request<{ class: SchoolClass }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/classes`, { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  updateClass(schoolId: string, classId: string, payload: { name?: string; status?: string }, csrf: string) {
    return request<{ class: SchoolClass }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/classes/${encodeURIComponent(classId)}`, { method: 'PATCH', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  archiveClass(schoolId: string, classId: string, csrf: string) {
    return request<{ class: SchoolClass }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/classes/${encodeURIComponent(classId)}`, { method: 'DELETE', headers: csrfHeaders(csrf) });
  },
  contract(schoolId: string, signal?: AbortSignal) {
    return request<{ contract: SchoolContractData }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/contract`, { signal })
      .catch((err: unknown) => {
        if (err instanceof OrganizationsApiError && err.status === 404) {
          return request<{ contract: SchoolContractData }>(`/api/v1/school-contracts/${encodeURIComponent(schoolId)}`, { signal });
        }
        throw err;
      });
  },
  updateContract(schoolId: string, payload: unknown, csrf: string) {
    return request<{ contract: SchoolContractData }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/contract`, { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify(payload) })
      .catch((err: unknown) => {
        if (err instanceof OrganizationsApiError && err.status === 404) {
          return request<{ contract: SchoolContractData }>(`/api/v1/school-contracts/${encodeURIComponent(schoolId)}`, { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
        }
        throw err;
      });
  },
  schoolContract(schoolId: string, signal?: AbortSignal) {
    return this.contract(schoolId, signal);
  },
  updateSchoolContract(schoolId: string, payload: unknown, csrf: string) {
    return this.updateContract(schoolId, payload, csrf);
  },
  supervisorEnrollmentQuota(schoolId:string,signal?:AbortSignal){
    return request<{allowed:boolean;limit:number;used:number;remaining:number}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/supervisor/enrollment-quota`,{signal,cache:'no-store'});
  },
  supervisorAddStudent(schoolId:string,input:{name:string;email:string;password:string;classId:string},csrf:string){
    return request<{student:{studentId:string};created:boolean}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/supervisor/students`,{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify(input)});
  },
  supervisorPlacements(schoolId:string,page=1,signal?:AbortSignal){
    return request<{supervisors:SupervisorPlacement[];total:number;page:number;limit:number}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/supervisors?page=${page}&limit=50`,{signal});
  },
  setSupervisorPlacement(schoolId:string,userId:string,payload:{scope:SupervisorPlacement['scope'];classIds:string[];enrollmentLimit?:number},csrf:string){
    return request<{supervisor:SupervisorPlacement}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/supervisors/${encodeURIComponent(userId)}`,{method:'PUT',headers:csrfHeaders(csrf),body:JSON.stringify(payload)});
  },
  upsertSchoolMembership(schoolId:string,payload:{userId:string;role:'teacher'|'supervisor';status:'active'|'revoked'},csrf:string) {
    return request<{membership:{id:string;schoolId:string;userId:string;role:string;status:string}}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/memberships`,{method:'PUT',headers:csrfHeaders(csrf),body:JSON.stringify(payload)});
  },
  assignments(schoolId: string, signal?: AbortSignal) {
    return request<{ assignments: unknown[] }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/assignments`, { signal });
  },
  schoolAssignmentPage(schoolId:string,page:number,signal?:AbortSignal){
    return request<{assignments:Array<{id:string;schoolId:string;teacherId:string;classId:string;subjectId:string;status:string}>;pagination:{total:number;page:number;limit:number;totalPages:number}}>(`/api/v1/schools/${encodeURIComponent(schoolId)}/assignments?page=${page}&limit=25`,{signal});
  },
  upsertAssignment(schoolId: string, payload: unknown, csrf: string) {
    return request<{ assignment: unknown }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/assignments`, { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  directors(schoolId: string, signal?: AbortSignal) {
    return request<{ directors: SchoolDirectorRecord[]; permissions?: string[]; defaults?: string[]; pagination?: unknown }>(`/api/v1/schools/${encodeURIComponent(schoolId)}/directors`, { signal });
  },
  upsertDirector(
    schoolId: string,
    userId: string,
    payload?: { status?: 'active' | 'revoked'; permissions?: string[] } | unknown,
    csrf?: string,
  ) {
    const body = JSON.stringify(payload ?? { status: 'active' });
    const headers = csrf ? csrfHeaders(csrf) : {};
    return request<{ director: SchoolDirectorRecord }>(
      `/api/v1/schools/${encodeURIComponent(schoolId)}/directors/${encodeURIComponent(userId)}`,
      { method: 'PUT', headers, body },
    );
  },
  directorTeachers(
    schoolId: string,
    options?: { page?: number; limit?: number; assignmentLimit?: number } | AbortSignal,
  ) {
    const isSignal = options instanceof AbortSignal;
    const signal = isSignal ? options : undefined;
    const opts = !isSignal && options ? options : {};
    const params = new URLSearchParams();
    if (opts.page && opts.page > 0) params.set('page', String(opts.page));
    if (opts.limit && opts.limit > 0) params.set('limit', String(opts.limit));
    if (opts.assignmentLimit && opts.assignmentLimit > 0) params.set('assignmentLimit', String(opts.assignmentLimit));
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<{
      teachers: DirectorTeacher[];
      assignments: DirectorAssignment[];
      totalTeachers?: number;
      totalAssignments?: number;
    }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/teachers${query}`, { signal });
  },
  upsertDirectorAssignment(schoolId: string, payload: { teacherId: string; classId: string; subjectId?: string; status: 'active' | 'inactive' }, csrf: string) {
    return request<{ assignment: DirectorAssignment }>(`/api/school-access/director/schools/${encodeURIComponent(schoolId)}/assignments`, { method: 'PUT', headers: csrfHeaders(csrf), body: JSON.stringify(payload) });
  },
  submitSchoolInquiry(payload: SchoolInquiryPayload, signal?: AbortSignal): Promise<SchoolInquiryResponse> {
    return request<SchoolInquiryResponse>('/api/v1/schools/inquiries', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },
};
