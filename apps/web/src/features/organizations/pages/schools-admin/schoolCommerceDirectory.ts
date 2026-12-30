import {commerceClient} from '../../../commerce/api/commerce-client';
import type {CommerceAccessCode,CommerceProduct} from '../../../commerce/api/commerce-types';
import {nonempty,validateSchoolAccessCodePage} from './schoolCommerceValidation';

const MAX_SERVER_PAGES=10000;
/** Explicit full export only; never used to populate the workspace page. */
export async function loadAllSchoolAccessCodes(schoolId:string,signal?:AbortSignal){
 if(!schoolId)throw new Error('حدد المدرسة.');
 const items:CommerceAccessCode[]=[];const ids=new Set<string>();
 for(let page=1;page<=MAX_SERVER_PAGES;page++){
  if(signal?.aborted)throw new Error('تم إلغاء تحميل الكشف.');
  const result=validateSchoolAccessCodePage(await commerceClient.accessCodes(page,100,schoolId,signal),schoolId,page,100);
  if(result.items.some(item=>ids.has(item.id)))throw new Error('تغير كشف الأكواد أثناء التحميل.');
  for(const item of result.items){ids.add(item.id);items.push(item);}
  if(!result.hasMore)return {items};
 }
 throw new Error('تعذّر تحميل الكشف كاملاً ضمن حد الصفحات.');
}

/** Product catalog currently remains complete; reached only on opening the packages tab. */
export async function loadAllSchoolPackageProducts(signal?:AbortSignal){
 const items:CommerceProduct[]=[];const ids=new Set<string>();
 for(let page=1;page<=MAX_SERVER_PAGES;page++){
  if(signal?.aborted)throw new Error('تم إلغاء تحميل الباقات.');
  const result=await commerceClient.products(page,50,'package','',signal);
  if(!result||result.page!==page||result.limit!==50||typeof result.hasMore!=='boolean'||!Array.isArray(result.items)||
    result.items.length>50||(result.hasMore&&result.items.length!==50)||result.items.some(item=>!item||!nonempty(item.id)||!nonempty(item.name)||ids.has(item.id)||item.productType!=='package')||
    new Set(result.items.map(item=>item.id)).size!==result.items.length)throw new Error('تغير دليل الباقات أثناء التحميل.');
  for(const item of result.items){ids.add(item.id);items.push(item);}
  if(!result.hasMore)return {items};
 }
 throw new Error('تعذّر تحميل جميع الباقات ضمن حد الصفحات.');
}
