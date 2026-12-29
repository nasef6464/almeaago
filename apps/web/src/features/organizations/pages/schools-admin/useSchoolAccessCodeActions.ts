import { useRef } from 'react';
import { commerceClient } from '../../../commerce/api/commerce-client';
import type { CommerceAccessCode } from '../../../commerce/api/commerce-types';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';
import { loadAllSchoolAccessCodes } from './schoolCommerceDirectory';

export type SchoolAccessCodeActions = ReturnType<typeof useSchoolAccessCodeActions>;

export function useSchoolAccessCodeActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setError' | 'setNotice' | 'loadSchools'>) {
  const { selectedSchool, activeSchoolIdRef, packageProducts, selectedProductId, newCodeMaxUses, newCodeDurationDays, setCodeActionBusy, setAccessCodes } = workspace;
  const { setError, setNotice, loadSchools } = directory;
  const { getCsrfToken } = useAuth();
  const pending=useRef(false);

  async function handleGenerateAccessCode(){
    if(!selectedSchool||pending.current)return;
    const schoolId=selectedSchool.id;
    const product=packageProducts.find(item=>item.id===selectedProductId&&item.status==='active'&&item.accessMode==='paid');
    if(!product){setError('يلزم اختيار باقة مدفوعة نشطة قبل توليد كود وصول جديد.');return;}
    const maxUses=Number(newCodeMaxUses),days=Number(newCodeDurationDays);
    if(!Number.isInteger(maxUses)||maxUses<1||maxUses>10000||!Number.isInteger(days)||days<1||days>3650){setError('أدخل عدداً صحيحاً للاستخدامات ومدة الصلاحية.');return;}
    pending.current=true;setCodeActionBusy(true);setError(null);setNotice(null);
    try{
      const csrf=await getCsrfToken();
      const rawPrefix=(selectedSchool.code||'SCH').replace(/[^A-Za-z0-9]/g,'').slice(0,8).toUpperCase()||'SCH';
      const suffix=Array.from(crypto.getRandomValues(new Uint8Array(12)),byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
      const code=`${rawPrefix}-${suffix}`;
      const expiresAt=new Date(Date.now()+days*24*60*60*1000).toISOString();
      const res=await commerceClient.createAccessCode({code,productId:product.id,schoolId,maxUses,expiresAt},csrf);
      if(activeSchoolIdRef.current!==schoolId)return;
      const created=res.accessCode;
      if(!created||created.schoolId!==schoolId||created.productId!==product.id||created.code!==code||created.maxUses!==maxUses)throw new Error('تعذّر تأكيد إنشاء رمز الوصول. حدّث الكشف قبل إعادة المحاولة.');
      setAccessCodes(prev=>[created,...prev.filter(item=>item.id!==created.id)]);
      setNotice(`تم توليد كود وصول جديد: ${created.code}`);
      try{
        const all=await loadAllSchoolAccessCodes(schoolId);
        if(activeSchoolIdRef.current===schoolId)setAccessCodes(all.items);
      }catch{
        if(activeSchoolIdRef.current===schoolId)setError('تم إنشاء الكود، لكن تعذّر تحديث القائمة كاملة. أعد تحميلها.');
      }
      void loadSchools();
    }catch(cause){if(activeSchoolIdRef.current===schoolId)setError(cause instanceof Error?cause.message:'تعذّر توليد كود الوصول.');}
    finally{pending.current=false;if(activeSchoolIdRef.current===schoolId)setCodeActionBusy(false);}
  }

  async function handleToggleAccessCodeStatus(row:CommerceAccessCode){
    if(!selectedSchool||pending.current||row.schoolId!==selectedSchool.id||row.status==='archived')return;
    const schoolId=selectedSchool.id;
    const nextStatus=row.status==='active'?'paused':'active';
    if(nextStatus==='active'&&(row.currentUses>=row.maxUses||Date.parse(row.expiresAt)<=Date.now()))return;
    pending.current=true;setCodeActionBusy(true);setError(null);
    try{
      const csrf=await getCsrfToken();
      const res=await commerceClient.setAccessCodeStatus(row,nextStatus,csrf);
      if(activeSchoolIdRef.current!==schoolId)return;
      const updated=res.accessCode;
      if(!updated||updated.id!==row.id||updated.schoolId!==schoolId||updated.status!==nextStatus)throw new Error('تعذّر تأكيد تحديث حالة الكود.');
      setAccessCodes(prev=>prev.map(item=>item.id===row.id?updated:item));
      setNotice(nextStatus==='active'?`تم تفعيل الكود ${row.code}`:`تم إيقاف الكود ${row.code} مؤقتاً`);
      void loadSchools();
    }catch(cause){if(activeSchoolIdRef.current===schoolId)setError(cause instanceof Error?cause.message:'تعذّر تحديث حالة الكود.');}
    finally{pending.current=false;if(activeSchoolIdRef.current===schoolId)setCodeActionBusy(false);}
  }

  async function handleExportAccessCodesCsv(){
    if(!selectedSchool||pending.current)return;
    const schoolId=selectedSchool.id;
    pending.current=true;setCodeActionBusy(true);setError(null);
    try{
      const result=await loadAllSchoolAccessCodes(schoolId);
      if(activeSchoolIdRef.current!==schoolId)return;
      if(!result.items.length){setError('لا توجد أكواد وصول مسجلة لتصديرها.');return;}
      const productNameById=new Map(packageProducts.map(item=>[item.id,item.name]));
      const esc=(value:string|number)=>{
        const text=String(value??'');
        const safe=/^[\s\uFEFF]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text;
        return `"${safe.replace(/"/g,'""')}"`;
      };
      const header=['الكود','الباقة','الاستخدامات','الحد الأقصى','تاريخ الانتهاء','الحالة'].map(esc).join(',');
      const rows=result.items.map(item=>[item.code,productNameById.get(item.productId)||item.productId,item.currentUses,item.maxUses,item.expiresAt.slice(0,10),item.status].map(esc).join(','));
      const blob=new Blob(['\uFEFF'+[header,...rows].join('\r\n')],{type:'text/csv;charset=utf-8;'});
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');link.href=url;link.download=`access-codes-${selectedSchool.code||'school'}.csv`;link.click();URL.revokeObjectURL(url);
      setAccessCodes(result.items);
      setNotice('تم تنزيل كشف أكواد الوصول كاملاً بصيغة CSV.');
    }catch(cause){if(activeSchoolIdRef.current===schoolId)setError(cause instanceof Error?cause.message:'تعذّر تصدير الكشف كاملاً.');}
    finally{pending.current=false;if(activeSchoolIdRef.current===schoolId)setCodeActionBusy(false);}
  }

  return {handleGenerateAccessCode,handleToggleAccessCodeStatus,handleExportAccessCodesCsv};
}
