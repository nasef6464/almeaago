import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {commerceClient} from '../../../commerce/api/commerce-client';
import type {CommerceAccessCode} from '../../../commerce/api/commerce-types';
import type {SchoolWorkspaceState} from './useSchoolWorkspaceState';
import type {SchoolsDirectoryState} from './useSchoolsDirectory';
import {useAuth} from '../../../auth/state/AuthProvider';
import {loadAllSchoolAccessCodes} from './schoolCommerceDirectory';

type CreateInput=Parameters<typeof commerceClient.createAccessCode>[0];
type Ticket=NonNullable<SchoolWorkspaceState['codeOperationRef']['current']>;
export type SchoolAccessCodeActions=ReturnType<typeof useSchoolAccessCodeActions>;

export function useSchoolAccessCodeActions(workspace:SchoolWorkspaceState,directory:Pick<SchoolsDirectoryState,'setError'|'setNotice'|'loadSchools'>){
 const {selectedSchool,activeSchoolIdRef,activeTabRef,tabVersionRef,workspaceGenerationRef,codeOperationRef,packageProducts,
  selectedProductId,newCodeMaxUses,newCodeDurationDays,setCodeActionBusy,accessCodes,accessCodesPage,accessCodesLoading,accessCodesError,packageProductsLoading,packageProductsError,activeTab,codeActionBusy,
  codeSummary,refreshAccessCodesAfterWrite,loadSchoolWorkspace}=workspace;
 const {setError,setNotice,loadSchools}=directory;
 const {getCsrfToken}=useAuth();
 const mounted=useRef(false);
 const exportController=useRef<AbortController|null>(null);
 const frozenCreates=useRef(new Map<string,CreateInput>());
 const [,setFrozenRevision]=useState(0);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;exportController.current?.abort()}},[]);
 const createUncertain=selectedSchool?frozenCreates.current.get(selectedSchool.id)??null:null;
 const canClearUncertain=Boolean(createUncertain&&activeTab==='packages'&&accessCodesPage===1&&!accessCodesLoading&&!accessCodesError&&!codeActionBusy);
 useEffect(()=>{
  if(!canClearUncertain||!createUncertain||activeSchoolIdRef.current!==createUncertain.schoolId)return;
  const recorded=accessCodes.find(row=>row.schoolId===createUncertain.schoolId&&row.productId===createUncertain.productId&&row.code===createUncertain.code&&
    row.maxUses===createUncertain.maxUses&&Date.parse(row.expiresAt)===Date.parse(createUncertain.expiresAt));
  if(recorded&&frozenCreates.current.get(createUncertain.schoolId)===createUncertain){
   frozenCreates.current.delete(createUncertain.schoolId);setFrozenRevision(n=>n+1);setError(null);
   setNotice('تأكد وجود كود الوصول المحفوظ: '+recorded.code);
  }
 },[canClearUncertain,createUncertain,accessCodes,activeSchoolIdRef,setError,setNotice]);
 function saveFrozen(input:CreateInput|null,schoolId:string){
  if(input)frozenCreates.current.set(schoolId,input);
  else frozenCreates.current.delete(schoolId);
  if(mounted.current)setFrozenRevision(n=>n+1);
 }
 function begin():Ticket|null {
  if(!selectedSchool||!mounted.current||activeTabRef.current!=='packages'||activeSchoolIdRef.current!==selectedSchool.id)return null;
  const ticket:Ticket={workspace:workspaceGenerationRef.current,tab:tabVersionRef.current,schoolId:selectedSchool.id};
  const pending=codeOperationRef.current;
  if(pending?.workspace===ticket.workspace&&pending.tab===ticket.tab)return null;
  codeOperationRef.current=ticket;setCodeActionBusy(true);setError(null);setNotice(null);
  return ticket;
 }
 const current=(t:Ticket)=>mounted.current&&activeSchoolIdRef.current===t.schoolId&&activeTabRef.current==='packages'&&workspaceGenerationRef.current===t.workspace&&tabVersionRef.current===t.tab;
 function finish(t:Ticket,refresh:boolean,confirmed:boolean,drainDeferred=confirmed){
  if(codeOperationRef.current!==t)return;
  codeOperationRef.current=null;
  if(!current(t))return;
  setCodeActionBusy(false);
  if(t.deferredRefresh&&drainDeferred){void loadSchoolWorkspace(t.deferredRefresh);}
  else if(refresh)refreshAccessCodesAfterWrite();
  if(confirmed)void loadSchools();
 }
 function clearUncertainCode(){
  if(canClearUncertain&&selectedSchool&&!codeOperationRef.current&&activeSchoolIdRef.current===selectedSchool.id&&activeTabRef.current==='packages'){
   saveFrozen(null,selectedSchool.id);setError(null);
  }
 }
 async function handleGenerateAccessCode(){
  if(!selectedSchool)return;
  if(packageProductsLoading||packageProductsError||accessCodesLoading||accessCodesError)return;
  const schoolId=selectedSchool.id;
  let input=frozenCreates.current.get(schoolId);
  if(!input){
   const product=packageProducts.find(item=>item.id===selectedProductId&&item.status==='active'&&item.accessMode==='paid');
   if(!product){setError('يلزم اختيار باقة مدفوعة نشطة قبل توليد كود وصول جديد.');return;}
   const maxUses=Number(newCodeMaxUses),days=Number(newCodeDurationDays);
   if(!Number.isInteger(maxUses)||maxUses<1||maxUses>10000||!Number.isInteger(days)||days<1||days>3650){setError('أدخل عدداً صحيحاً للاستخدامات ومدة الصلاحية.');return;}
   const rawPrefix=(selectedSchool.code||'SCH').replace(/[^A-Za-z0-9]/g,'').slice(0,8).toUpperCase()||'SCH';
   const suffix=Array.from(crypto.getRandomValues(new Uint8Array(12)),byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
   input={code:rawPrefix+'-'+suffix,productId:product.id,schoolId,maxUses,expiresAt:new Date(Date.now()+days*86400000).toISOString()};
  }
  const t=begin();if(!t)return;
  let dispatched=false,confirmed=false;
  try{
   const csrf=await getCsrfToken();if(!current(t))return;
   saveFrozen(input,schoolId);dispatched=true;
   const response=await commerceClient.createAccessCode(input,csrf);
   const created=response.accessCode;
   if(!created||created.schoolId!==schoolId||created.productId!==input.productId||created.code!==input.code||created.maxUses!==input.maxUses||
    Date.parse(created.expiresAt)!==Date.parse(input.expiresAt)||created.status!=='active')throw new Error('تعذّر تأكيد إنشاء رمز الوصول.');
   saveFrozen(null,schoolId);
   if(!current(t))return;
   confirmed=true;setNotice('تم توليد كود وصول جديد: '+created.code);
  }catch(cause){
   if(current(t))setError(dispatched?'لم يتأكد إنشاء الكود '+input.code+'؛ راجع أحدث الكشف أو أعد المحاولة بالكود نفسه. '+(cause instanceof Error?cause.message:''):cause instanceof Error?cause.message:'تعذّر توليد كود الوصول.');
  }finally{finish(t,dispatched,confirmed)}
 }
 async function handleToggleAccessCodeStatus(row:CommerceAccessCode){
  if(!selectedSchool||accessCodesLoading||accessCodesError||row.schoolId!==selectedSchool.id||row.status==='archived'||
    !accessCodes.some(v=>v.id===row.id&&v.revision===row.revision&&v.status===row.status))return;
  const nextStatus=row.status==='active'?'paused':'active';
  if(nextStatus==='active'&&(row.currentUses>=row.maxUses||Date.parse(row.expiresAt)<=Date.now()))return;
  const t=begin();if(!t)return;
  let dispatched=false,confirmed=false;
  try{
   const csrf=await getCsrfToken();if(!current(t))return;
   dispatched=true;const res=await commerceClient.setAccessCodeStatus(row,nextStatus,csrf);
   if(!current(t))return;
   const updated=res.accessCode;
   if(!updated||updated.id!==row.id||updated.schoolId!==t.schoolId||updated.status!==nextStatus||updated.revision!==row.revision+1)throw new Error('تعذّر تأكيد تحديث حالة الكود.');
   confirmed=true;setNotice(nextStatus==='active'?'تم تفعيل الكود '+row.code:'تم إيقاف الكود '+row.code+' مؤقتاً');
  }catch(cause){if(current(t))setError(cause instanceof Error?cause.message:'تعذّر تحديث حالة الكود.')}
  finally{finish(t,dispatched,confirmed)}
 }
 async function handleExportAccessCodesCsv(){
  if(!selectedSchool||!codeSummary||codeSummary.totalCodes===0)return;
  const schoolCode=selectedSchool.code;
  const t=begin();if(!t)return;
  const controller=new AbortController();exportController.current=controller;
  let exported=false;
  try{
   const result=await loadAllSchoolAccessCodes(t.schoolId,controller.signal);
   if(!current(t))return;
   if(!result.items.length){setError('لا توجد أكواد وصول مسجلة لتصديرها.');return;}
   const productNameById=new Map(packageProducts.map(item=>[item.id,item.name]));
   const esc=(value:string|number)=>{
    const text=String(value??'');
    const safe=/^[\s\uFEFF]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text;
    return '"'+safe.replace(/"/g,'""')+'"';
   };
   const header=['الكود','الباقة','الاستخدامات','الحد الأقصى','تاريخ الانتهاء','الحالة'].map(esc).join(',');
   const rows=result.items.map(item=>[item.code,productNameById.get(item.productId)||item.productId,item.currentUses,item.maxUses,item.expiresAt.slice(0,10),item.status].map(esc).join(','));
   const blob=new Blob(['\uFEFF'+[header,...rows].join('\r\n')],{type:'text/csv;charset=utf-8;'});
   const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;
   link.download='access-codes-'+(schoolCode||'school')+'.csv';link.click();URL.revokeObjectURL(url);
   exported=true;setNotice('تم تنزيل كشف أكواد الوصول كاملاً بصيغة CSV.');
  }catch(cause){if(current(t))setError(cause instanceof Error?cause.message:'تعذّر تصدير الكشف كاملاً.')}
  finally{if(exportController.current===controller)exportController.current=null;finish(t,false,false,exported)}
 }
 return {handleGenerateAccessCode,handleToggleAccessCodeStatus,handleExportAccessCodesCsv,createUncertain,canClearUncertain,clearUncertainCode};
}
