import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { apiFetch, externalFetch } from '../../../shared/api/http';
export type QuestionWorkflowStatus='draft'|'pending_review'|'approved'|'rejected'|'archived';
export type QuestionType='mcq'|'true_false'|'essay';

export interface QuestionSummary{
  id:string;
  questionCode:string;
  currentVersion:number;
  workflowStatus:QuestionWorkflowStatus;
  ownerType:'platform'|'teacher'|'school';
  ownerId:string;
  pathId:string;
  pathCode?:string;
  subjectId:string;
  assignedTeacherId:string;
  assignedReviewerId?:string;
  type:QuestionType;
  difficulty:string;
  examType:string;
  source:string;
  year:number|null;
  hasImage:boolean;
  hasVideo:boolean;
  hasExplanation:boolean;
  text?:string;
  imageUrl?:string;
  imageAssetId?:string;
  optionsEmbeddedInImage?:boolean;
  learnerPresentation?:LearnerQuestionPresentation;
  options?:QuestionOption[];
  mainSkillId:string;
  skillIds:string[];
  updatedAt:string;
}
export interface QuestionPage{items:QuestionSummary[];page:number;limit:number;hasMore:boolean}
export interface SkillCoverage{skillId:string;relationType:'main'|'sub'|'secondary';questionCount:number}
export interface QuestionCoverage{
  questionsTotal:number;
  approved:number;
  pendingReview:number;
  pendingReviewInScope?:number;
  unlinked:number;
  mainSkillCoverage:number;
  subSkillCoverage:number;
  skills:SkillCoverage[];
  skillPage:number;
  skillLimit:number;
  skillsHasMore:boolean;
}
export interface QuestionOption{index:number;text:string;assetId:string}
export interface ClassroomPreparedTemplate {
  id: string;
  schoolId: string;
  teacherId: string;
  title: string;
  questionIds: string[];
  challengeIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type ApprovedQuestionPreview = Pick<QuestionDetail, 'id' | 'questionCode' | 'text' | 'imageUrl' | 'difficulty' | 'options' | 'learnerPresentation'> & Partial<Pick<QuestionSummary,'pathId'|'pathCode'|'subjectId'|'imageAssetId'|'optionsEmbeddedInImage'|'type'>> & {
  version: number;
  imageAlt?:string;
  passage?:string;
  embeddedOptionTexts?: string[];
};
export interface QuestionSkillLink{skillId:string;relationType:'main'|'sub'|'secondary'}
export interface QuestionDetail extends QuestionSummary{
  approvedBy:string;
  approvedAt:string|null;
  reviewerNotes:string;
  revenueSharePercentage:number|null;
  version:{
    version:number;
    type:QuestionType;
    text:string;
    imageAssetId:string;
    imageUrl?:string;
    imageAlt:string;
    optionsEmbeddedInImage:boolean;
    correctOptionIndex:number|null;
    explanation:string;
    hint:string;
    solvingStrategy:string;
    videoUrl:string;
    sourceMeta:unknown;
    aiContext:unknown;
    voiceExplanation:unknown;
    difficulty:string;
    examType:string;
    source:string;
    year:number|null;
    revisionNote:string;
  };
  options:QuestionOption[];
  skillLinks:QuestionSkillLink[];
}
export interface QuestionVersionWrite<Metadata = Record<string, unknown>>{
  pathId:string;
  subjectId:string;
  type:QuestionType;
  text:string;
  imageAssetId:string;
  imageAlt:string;
  optionsEmbeddedInImage:boolean;
  correctOptionIndex:number|null;
  explanation:string;
  hint:string;
  solvingStrategy:string;
  videoUrl:string;
  sourceMeta:Metadata;
  aiContext:Metadata;
  voiceExplanation:Metadata;
  difficulty:string;
  examType:string;
  source:string;
  year:number|null;
  revisionNote:string;
  options:Array<{text:string;assetId:string}>;
  skillLinks:QuestionSkillLink[];
}
export interface CollectionLabel { id:string; name:string; color:string; subjectId:string }
export interface QuestionCollection {
  rule?: { source: string; year: number | null };
  id: string;
  pathId: string;
  subjectId: string;
  name: string;
  description?: string;
  color: 'blue' | 'red' | 'green' | 'gray' | 'violet';
  sortOrder?: number;
  isArchived?: boolean;
  questionCount?: number;
  showPractice: boolean;
  showSkills: boolean;
  showExams: boolean;
  showMocks: boolean;
  showLibrary?: boolean;
}
export interface QuestionCreateWrite{
  creationReservationId?: string;
  collectionIds?: string[];
  questionCode:string;
  sectionId?:string;
  ownerType:'platform'|'teacher'|'school';
  ownerId:string;
  assignedTeacherId:string;
  assignedReviewerId?:string;
  version:QuestionVersionWrite;
}
export interface QuestionFilters{
  picker?:boolean;
  collectionId?:string;
  page?:number;
  limit?:number;
  search?:string;
  pathId?:string;
  subjectId?:string;
  schoolId?:string;
  mainSkillId?:string;
  skillIds?:string[];
  linked?:boolean|'';
  difficulty?:string;
  type?:QuestionType|'';
  workflowStatus?:QuestionWorkflowStatus|'';
  withImage?:boolean|'';
  withVideo?:boolean|'';
  withExplanation?:boolean|'';
}
export interface ImportBatchDetails{
  batchId:string;
  status:'preflight'|'imported'|'rolled_back';
  requestedCount:number;
  insertedCount:number;
  createdAt:string;
  committedAt?:string|null;
  rolledBackAt?:string|null;
  questions?:Array<{ID:string;QuestionCode:string;WorkflowStatus:string;AssignedTeacherID?:string;AssignedReviewerID?:string}>;
}
export interface ImportResult{
  status:'PASS'|'INVALID'|'CONFLICT'|'IMPORTED';
  mode:'DRY_RUN'|'WRITE';
  batchId:string;
  requested:number;
  prepared:number;
  inserted:number;
  questionCodes:string[];
  issues:Array<{index:number;questionCode:string;code:string;message:string}>;
  warnings?:Array<{index:number;existing:boolean;withinBatch:boolean}>;
  warningsUnavailable?:boolean;
  conflicts:Array<{ID:string;QuestionCode:string;ImportBatchID:string;SourceItemID:string}>;
  batch?:ImportBatchDetails;
}
export interface MediaAsset{
  id:string;
  publicUrl:string;
  mimeType:string;
  sizeBytes:number;
  sha256:string;
  version:number;
  status:'pending_upload'|'active'|'orphan_candidate'|'archived';
  verifiedAt:string|null;
}
interface PresignResponse{
  asset:MediaAsset;
  uploadRequired:boolean;
  upload?:{url:string;method?:'PUT'|'POST';headers?:Record<string,string>;formFields?:Record<string,string>;expiresAt:string};
}

async function convertQuestionImageToWebP(file:File,failClosed=false):Promise<File>{
  if(file.type==='image/webp')return file;
  if(!file.type.startsWith('image/')){
    if(failClosed)throw new Error('صيغة الملف غير مدعومة؛ يجب اختيار صورة صالحة للتحويل إلى WebP.');
    return file;
  }
  if(typeof document==='undefined'){
    if(failClosed)throw new Error('تعذر تحويل الصورة إلى WebP خارج بيئة المتصفح.');
    return file;
  }
  const objectUrl=URL.createObjectURL(file);
  try{
    const img=await new Promise<HTMLImageElement>((resolve,reject)=>{
      const el=new Image();
      el.onload=()=>resolve(el);
      el.onerror=()=>reject(new Error('تعذر قراءة الصورة لتحويلها إلى WebP.'));
      el.src=objectUrl;
    });
    const canvas=document.createElement('canvas');
    canvas.width=img.naturalWidth||img.width;
    canvas.height=img.naturalHeight||img.height;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('تعذر تهيئة أداة تحويل الصورة إلى WebP.');
    ctx.drawImage(img,0,0);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',1.0));
    if(!blob||blob.type!=='image/webp')throw new Error('المتصفح لا يدعم الترميز بصيغة WebP. استخدم ملف WebP مباشرًا.');
    const webpName=file.name.replace(/\.[^.]+$/,'')+'.webp';
    return new File([blob],webpName,{type:'image/webp',lastModified:file.lastModified});
  }catch(error){
    if(failClosed)throw error instanceof Error?error:new Error('تعذر تحويل الصورة إلى WebP.');
    return file;
  }finally{
    URL.revokeObjectURL(objectUrl);
  }
}
export class QuestionBankRequestError extends Error {
  readonly status:number;
  readonly body:unknown;
  constructor(message:string, status:number, body:unknown) {
    super(message);
    this.status=status;
    this.body=body;
  }
}

// Presign/complete are metadata calls, but storage verification can outlast the 15s default.
const UPLOAD_REQUEST_TIMEOUT_MS=60_000;
async function request<T>(path:string,init:RequestInit={},timeoutMs?:number,baseUrl?:string):Promise<T>{
  const response=await apiFetch(path,{
    ...init,
    credentials:'include',
    headers:{Accept:'application/json',...init.headers},
  },{timeoutMs,baseUrl});
  if(!response.ok){
    const body=await response.json().catch(()=>null);
    throw new QuestionBankRequestError(body?.message||body?.error?.message||'تعذر تنفيذ طلب بنك الأسئلة',response.status,body);
  }
  return response.json() as Promise<T>;
}

function rejectedImportReport(error:QuestionBankRequestError):ImportResult|undefined {
  if ((error.status!==400 && error.status!==409) || !error.body || typeof error.body!=='object') return;
  const report=error.body as Partial<ImportResult>;
  if (report.status===(error.status===400?'INVALID':'CONFLICT') &&
      typeof report.requested==='number' && typeof report.prepared==='number' &&
      Array.isArray(report.issues) && Array.isArray(report.conflicts)) return report as ImportResult;
}
function qs(filters:QuestionFilters){
  const p=new URLSearchParams();
  p.set('page',String(filters.page||1));
  p.set('limit',String(filters.limit||50));
  if(filters.search)p.set('search',filters.search);
  if(filters.picker)p.set('picker','true');
  if(filters.pathId)p.set('pathId',filters.pathId);
  if(filters.subjectId)p.set('subjectId',filters.subjectId);
  if(filters.schoolId)p.set('schoolId',filters.schoolId);
  if(filters.collectionId)p.set('collectionId',filters.collectionId);
  if(filters.mainSkillId)p.set('mainSkillId',filters.mainSkillId);
  for(const skillId of filters.skillIds || [])if(skillId)p.append('skillId',skillId);
  if(filters.linked!==''&&filters.linked!==undefined)p.set('linked',String(filters.linked));
  if(filters.difficulty)p.set('difficulty',filters.difficulty);
  if(filters.type)p.set('type',filters.type);
  if(filters.workflowStatus)p.set('workflowStatus',filters.workflowStatus);
  if(filters.withImage!==''&&filters.withImage!==undefined)p.set('withImage',String(filters.withImage));
  if(filters.withVideo!==''&&filters.withVideo!==undefined)p.set('withVideo',String(filters.withVideo));
  if(filters.withExplanation!==''&&filters.withExplanation!==undefined)p.set('withExplanation',String(filters.withExplanation));
  return p.toString();
}
function csrfHeaders(csrf:string){return {'Content-Type':'application/json','X-CSRF-Token':csrf}}
async function sha256Hex(file:File){
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join('');
}

export const questionBankClient={
  changeCollectionMembers(id:string,questionIds:string[],operation:'add'|'remove',csrf:string){
    return request<{changed:number}>(`/api/v1/questions/collections/${encodeURIComponent(id)}/members`,{
      method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify({questionIds,operation}),
    });
  },
  collectionCatalog(pathId:string,subjectId:string,surface:string,signal?:AbortSignal){
    const params=new URLSearchParams({pathId,subjectId,surface});
    return request<{items:CollectionLabel[]}>(`/api/v1/questions/collection-catalog?${params}`,{signal,cache:'no-store'});
  },
  collections(pathId:string,subjectId:string,signal?:AbortSignal){
    const params=new URLSearchParams({pathId,subjectId});
    return request<{items:QuestionCollection[]}>(`/api/v1/questions/collections?${params}`,{signal,cache:'no-store'});
  },
  saveCollection(input:QuestionCollection,csrf:string){
    const base='/api/v1/questions/collections';
    return request<{item:QuestionCollection}>(input.id?`${base}/${encodeURIComponent(input.id)}`:base,{
      method:input.id?'PUT':'POST',headers:csrfHeaders(csrf),body:JSON.stringify(input),
    });
  },
  questionCollections(id:string,signal?:AbortSignal){
    return request<{collectionIds:string[]}>(`/api/v1/questions/${encodeURIComponent(id)}/collections`,{signal,cache:'no-store'});
  },
  setQuestionCollections(id:string,collectionIds:string[],csrf:string){
    return request<{collectionIds:string[]}>(`/api/v1/questions/${encodeURIComponent(id)}/collections`,{
      method:'PUT',headers:csrfHeaders(csrf),body:JSON.stringify({collectionIds}),
    });
  },
  section:(id:string,signal?:AbortSignal)=>request<{sectionId:string}>(`/api/v1/questions/${encodeURIComponent(id)}/section`,{signal,cache:'no-store'}),
  setSection:(id:string,sectionId:string,csrf:string,signal?:AbortSignal)=>request<{sectionId:string}>(`/api/v1/questions/${encodeURIComponent(id)}/section`,{method:'PUT',signal,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({sectionId})}),
  matchingCollectionMembers(id:string,filters:QuestionFilters,operation:'add'|'remove',commit?:{token:string;csrf:string},signal?:AbortSignal){
    const query=qs({...filters,page:1,limit:1});
    return request<{matched:number;changed:number;limit:number;token?:string}>(
      `/api/v1/questions/collections/${encodeURIComponent(id)}/members/filter?${query}&operation=${operation}`,
      {signal,cache:'no-store',...(commit?{method:'POST',headers:csrfHeaders(commit.csrf),body:JSON.stringify({token:commit.token})}:{})},
    );
  },
  list(filters:QuestionFilters,signal?:AbortSignal,includeOptions=false){
    return request<QuestionPage>(`/api/v1/questions?${qs(filters)}${includeOptions?"&includeOptions=true":""}`,{signal,cache:"no-store"});
  },
  coverage(filters:QuestionFilters,signal?:AbortSignal){
    const query=qs(filters);
    return request<QuestionCoverage>(`/api/v1/questions/coverage?${query}&skillPage=1&skillLimit=50`,{signal});
  },
  get(id:string,signal?:AbortSignal){
    return request<{question:QuestionDetail}>(`/api/v1/questions/${encodeURIComponent(id)}/staff`,{signal});
  },
  getApprovedQuestionPreview(id: string, signal?: AbortSignal) {
    return request<{ question: ApprovedQuestionPreview }>(`/api/v1/questions/${encodeURIComponent(id)}`, { signal });
  },
  listClassroomTemplates(schoolId: string, signal?: AbortSignal) {
    return request<{ templates: ClassroomPreparedTemplate[] }>(
      `/api/v1/questions/classroom-templates?schoolId=${encodeURIComponent(schoolId)}`, { signal },
    );
  },
  createClassroomTemplate(input: Pick<ClassroomPreparedTemplate, 'schoolId' | 'title' | 'questionIds' | 'challengeIds'>, csrf: string) {
    return request<{ template: ClassroomPreparedTemplate }>('/api/v1/questions/classroom-templates', {
      method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify(input),
    });
  },
  deleteClassroomTemplate(id: string, csrf: string) {
    return request<{ deleted: boolean }>(`/api/v1/questions/classroom-templates/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: csrfHeaders(csrf),
    });
  },
  create(input:QuestionCreateWrite,csrf:string){
    return request<{question:QuestionDetail}>('/api/v1/questions',{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify(input)});
  },
  async reserveQuestionCreation(questionCode: string, csrf: string) {
    const { reservation } = await request<{ reservation: { id: string; questionCode: string; expiresAt: string } }>('/api/v1/questions/create-reservations', { method: 'POST', headers: csrfHeaders(csrf), body: JSON.stringify({questionCode}) });
    if (!reservation?.id || reservation.questionCode !== questionCode || !Number.isFinite(Date.parse(reservation.expiresAt)) || Date.parse(reservation.expiresAt) <= Date.now()) {
      throw new Error('تعذر تأكيد حجز السؤال الجديد. أعد الفحص قبل المحاولة.');
    }
    return reservation;
  },
  async uploadPrivateDraftFigure(id: string, revision: number, figure: Blob, csrf: string, assertCurrent?:()=>void) {
    const digest = await crypto.subtle.digest('SHA-256', await figure.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    assertCurrent?.(); // Hashing above is asynchronous; never dispatch after the authoring workspace changes.
    const { asset } = await request<{ asset: MediaAsset }>(
      `/api/v1/media/question-figures/${encodeURIComponent(id)}/${revision}`,
      {
        method: 'PUT', body: figure,
        headers: { ...csrfHeaders(csrf), 'Content-Type': 'image/webp', 'X-Content-SHA256': sha256 },
      },
      UPLOAD_REQUEST_TIMEOUT_MS,
      '', // Private figures use the application's authenticated same-origin path.
    );
    if (!asset?.id || asset.status !== 'active' || !asset.verifiedAt || asset.sha256 !== sha256 ||
        asset.mimeType !== 'image/webp' || asset.sizeBytes !== figure.size ||
        asset.publicUrl !== `/api/v1/media/question-figures/${asset.id}`) {
      throw new Error('تعذر التحقق من ملف الصورة المرفوع. لم يُحفظ إصدار جديد.');
    }
    return asset;
  },
  async uploadDraftStemFigure(id: string, expectedCurrentVersion: number, figure: Blob, csrf: string) {
    return (await questionBankClient.uploadPrivateDraftFigure(id, expectedCurrentVersion + 1, figure, csrf)).id;
  },
  appendVersion(id:string,expectedCurrentVersion:number,version:QuestionVersionWrite<unknown>,csrf:string){
    return request<{question:QuestionDetail}>(`/api/v1/questions/${encodeURIComponent(id)}/versions`,{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify({expectedCurrentVersion,version})});
  },
  async workflow(id:string,expectedCurrentVersion:number,status:QuestionWorkflowStatus,reviewerNotes:string,csrf:string,isCurrent:()=>boolean=()=>true){
    if (!isCurrent()) throw Error('تغير نطاق المراجعة؛ أعد المحاولة.');
    if (status === 'approved') {
      const [{question}, {assertQuestionMathApprovalReady}] = await Promise.all([
        questionBankClient.get(id, AbortSignal.timeout(10000)),
        import('../utils/questionAuthoringMathWarnings'),
      ]);
      assertQuestionMathApprovalReady(question,id,expectedCurrentVersion);
    }
    if (!isCurrent()) throw Error('تغير نطاق المراجعة؛ أعد المحاولة.');
    return request<{question:QuestionDetail;authorNotified?:boolean}>(`/api/v1/questions/${encodeURIComponent(id)}/workflow`,{method:'PATCH',headers:csrfHeaders(csrf),body:JSON.stringify({expectedCurrentVersion,status,reviewerNotes})});
  },
  assignQuestion(id:string,input:{assignedTeacherId:string;assignedReviewerId:string},csrf:string){
    return request<{question:QuestionDetail}>(`/api/v1/questions/${encodeURIComponent(id)}/assignment`,{method:'PATCH',headers:csrfHeaders(csrf),body:JSON.stringify(input)});
  },
  deleteQuestion(id:string,csrf:string){
    return request<{deleted:boolean}>(`/api/v1/questions/${encodeURIComponent(id)}`,{method:'DELETE',headers:{'X-CSRF-Token':csrf}});
  },
  bulkDelete(ids:string[],csrf:string){
    return request<{deletedIds:string[];blocked:Array<{id:string;reason:string}>}>('/api/v1/questions/bulk-delete',{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify({ids})});
  },
  duplicateStemPreflight(items:Array<{pathId:string;subjectId:string;text:string;excludeQuestionId?:string}>,csrf:string,signal?:AbortSignal){
    return request<{warnings:Array<{index:number;existing:boolean;withinBatch:boolean}>;warningsUnavailable?:boolean}>('/api/v1/questions/duplicate-stem-preflight',{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify({items}),signal});
  },
  async importBatch(batchId:string,dryRun:boolean,items:unknown[],csrf:string,settings?:{allowRepeatedImages?:boolean;collectionIds?:string[];assignedTeacherId?:string;assignedReviewerId?:string;taxonomySnapshot?:string}){
    try {
      return await request<ImportResult>('/api/v1/questions/import-batches',{method:'POST',headers:csrfHeaders(csrf),body:JSON.stringify({batchId,dryRun,items,...settings})});
    } catch (error) {
      if (error instanceof QuestionBankRequestError) {
        const report=rejectedImportReport(error);
        if (report) return report;
        if (error.status===400) throw new Error('تحقق من معرف الدفعة وبيانات الأسئلة، ثم أعد الفحص.');
        if (error.status===401) throw new Error('انتهت جلسة الدخول. سجّل الدخول مجددًا ثم أعد الفحص.');
        if (error.status===403) throw new Error('تعذر تأكيد صلاحية الاستيراد. حدّث الصفحة ثم أعد المحاولة.');
        if (error.status===409) throw new Error(dryRun
          ? 'تعذر تسجيل الفحص لهذا المعرف. تحقق من الدفعة أو جرّب معرفًا جديدًا.'
          : 'تعذر الاستيراد بنتيجة الفحص الحالية. أعد فحص الدفعة أولًا.');
      }
      throw new Error(dryRun ? 'تعذر فحص الدفعة. حاول مرة أخرى.' : 'تعذر تأكيد حفظ الدفعة. أعد فحصها قبل محاولة الاستيراد مجددًا.');
    }
  },
  getImportBatch(batchId:string,signal?:AbortSignal){
    return request<{batch:ImportBatchDetails}>(`/api/v1/questions/import-batches/${encodeURIComponent(batchId)}`,{signal,cache:'no-store'});
  },
  rollbackImportBatch(batchId:string,csrf:string){
    return request<{batch:ImportBatchDetails}>(`/api/v1/questions/import-batches/${encodeURIComponent(batchId)}/rollback`,{
      method:'POST',headers:csrfHeaders(csrf),
    });
  },
  getImportSimilarityCandidates(pathId:string,subjectId:string,limit=100,offset=0,signal?:AbortSignal){
    return request<{
      items:Array<{questionId:string;questionCode:string;dhash?:string;imageHash?:string;sourceItemId?:string}>;
      totalQuestions?:number;
      withDHashCount?:number;
      missingDHashCount?:number;
      scannedCount?:number;
      hasMore?:boolean;
      nextOffset?:number;
    }>(
      `/api/v1/questions/import-similarity-candidates?pathId=${encodeURIComponent(pathId)}&subjectId=${encodeURIComponent(subjectId)}&limit=${limit}&offset=${offset}`,
      {signal,cache:'no-store'},
    );
  },
  async uploadAsset(file:File,questionCode:string,kind:'question_image'|'question_import_image'|'question_source_page'|'explanation_audio',csrf:string){
    const uploadFile=kind==='explanation_audio'||kind==='question_source_page'
      ?file
      :await convertQuestionImageToWebP(file,kind==='question_import_image');
    const sha256=await sha256Hex(uploadFile);
    const presign=await request<PresignResponse>('/api/v1/media/uploads/presign',{
      method:'POST',
      headers:csrfHeaders(csrf),
      body:JSON.stringify({kind,questionCode,sha256,mimeType:uploadFile.type,sizeBytes:uploadFile.size}),
    },UPLOAD_REQUEST_TIMEOUT_MS);
    if(presign.uploadRequired){
      if(!presign.upload)throw new Error('لم يرجع مزود الوسائط رابط رفع صالحًا.');
      let upload:Response;
      if(presign.upload.method==='POST'){
        if(!presign.upload.formFields)throw new Error('بيانات توقيع رفع الوسائط غير مكتملة.');
        const form=new FormData();
        for(const [key,value] of Object.entries(presign.upload.formFields))form.append(key,value);
        form.append('file',uploadFile);
        upload=await externalFetch(presign.upload.url,{method:'POST',body:form});
      }else{
        upload=await externalFetch(presign.upload.url,{method:'PUT',headers:presign.upload.headers,body:uploadFile});
      }
      if(!upload.ok)throw new Error('فشل الرفع المباشر إلى مخزن الوسائط.');
      return request<{asset:MediaAsset}>(`/api/v1/media/uploads/${encodeURIComponent(presign.asset.id)}/complete`,{
        method:'POST',
        headers:{'X-CSRF-Token':csrf},
      },UPLOAD_REQUEST_TIMEOUT_MS).then(x=>x.asset);
    }
    return presign.asset;
  },
};
