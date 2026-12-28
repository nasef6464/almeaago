import {commerceClient} from '../../../commerce/api/commerce-client';
import type {CommerceAccessCode,CommerceProduct} from '../../../commerce/api/commerce-types';

export async function loadAllSchoolAccessCodes(schoolId:string,signal?:AbortSignal){
 if(!schoolId)throw new Error('حدد المدرسة.');
 const items:CommerceAccessCode[]=[];const ids=new Set<string>();
 for(let page=1;;page++){
  const result=await commerceClient.accessCodes(page,100,schoolId,signal);
  if(result.items.some(item=>item.schoolId!==schoolId||ids.has(item.id)))throw new Error('تغير كشف الأكواد أثناء التحميل.');
  for(const item of result.items){ids.add(item.id);items.push(item);}
  if(!result.hasMore)return {items};
  if(!result.items.length)throw new Error('تعذر تحميل جميع الأكواد.');
 }
}
export async function loadAllSchoolPackageProducts(signal?:AbortSignal){
 const items:CommerceProduct[]=[];const ids=new Set<string>();
 for(let page=1;;page++){
  const result=await commerceClient.products(page,50,'package','',signal);
  if(result.items.some(item=>ids.has(item.id)))throw new Error('تغير دليل الباقات أثناء التحميل.');
  for(const item of result.items){ids.add(item.id);if(item.productType==='package')items.push(item);}
  if(!result.hasMore)return {items};
  if(!result.items.length)throw new Error('تعذر تحميل جميع الباقات.');
 }
}
