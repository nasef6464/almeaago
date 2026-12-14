import type {CommercePaymentMethod,CommerceGatewayMode,CommercePage,CommerceProductType} from '../../../commerce/api/commerce-types';
import type {BillingCycle,MembershipTierId} from '../../../commerce/api/membership-types';
export interface PublicProduct{id:string;productType:CommerceProductType;name:string;description:string;priceMinor:number;currency:string;publicMembership:boolean;contentTypes?:string[];validityDays?:number|null}
export interface PublicMembershipOffer{id:string;name:string;description:string;priceMinor:number;currency:string;tierId:MembershipTierId;billingCycle:BillingCycle;validityDays?:number|null;contentTypes?:string[]}
export interface StudentAccessSummary{activeTierId:MembershipTierId;validUntil?:string;allowedPaths:string[];schoolName?:string;schoolAllowedPaths:string[]}
const BASE=(import.meta.env.VITE_API_BASE_URL??'').replace(/\/$/,'');
async function get<T>(path:string,signal?:AbortSignal):Promise<T>{const r=await fetch(BASE+path,{credentials:'include',signal,headers:{Accept:'application/json'}});if(!r.ok)throw new Error('تعذر تحميل بيانات الشراء');return r.json() as Promise<T>}
export const publicCommerceClient={
  catalog:(page=1,signal?:AbortSignal,pathId='',subjectId='',contentType='')=>{const q=new URLSearchParams({page:String(page),limit:'50'});if(pathId)q.set('pathId',pathId);if(subjectId)q.set('subjectId',subjectId);if(contentType)q.set('contentType',contentType);return get<CommercePage<PublicProduct>>(`/api/v1/commerce/catalog/products?${q}`,signal)},
  memberships:(signal?:AbortSignal)=>get<{items:PublicMembershipOffer[]}>('/api/v1/commerce/catalog/memberships',signal),
  accessSummary:(signal?:AbortSignal)=>get<{summary:StudentAccessSummary}>('/api/v1/commerce/access/summary',signal),
  paymentOptions:(signal?:AbortSignal)=>get<{methods:CommercePaymentMethod[];gatewayMode:CommerceGatewayMode}>('/api/v1/commerce/catalog/payment-options',signal),
};
