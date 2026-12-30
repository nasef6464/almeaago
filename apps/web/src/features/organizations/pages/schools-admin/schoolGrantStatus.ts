import type {CommerceEntitlement} from '../../../commerce/api/commerce-types';

type GrantPeriod=Pick<CommerceEntitlement,'status'|'startsAt'|'expiresAt'>;
export function validGrantPeriod(grant:GrantPeriod){
 if(typeof grant.startsAt!=='string'||!Number.isFinite(Date.parse(grant.startsAt)))return false;
 return grant.expiresAt===null||(typeof grant.expiresAt==='string'&&Number.isFinite(Date.parse(grant.expiresAt))&&Date.parse(grant.expiresAt)>Date.parse(grant.startsAt));
}
// Display inference only. Duplicate prevention and the server's entitlement
// resolver are unchanged; a scheduled stored active grant can still be revoked.
export function describeGrantPeriod(grant:GrantPeriod,now:number){
 if(!validGrantPeriod(grant))return {label:'غير مؤكدة',canRevoke:false};
 if(grant.status==='revoked')return {label:'ملغاة',canRevoke:false};
 if(grant.status==='expired'||(grant.expiresAt!==null&&Date.parse(grant.expiresAt)<=now))return {label:'منتهية',canRevoke:false};
 if(grant.status!=='active')return {label:'غير مؤكدة',canRevoke:false};
 return {label:Date.parse(grant.startsAt)>now?'مجدولة':'سارية الآن',canRevoke:true};
}

const riyadhDate=new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',timeZone:'Asia/Riyadh',dateStyle:'short',timeStyle:'short'});
export const grantDateLabel=(value:string)=>riyadhDate.format(new Date(value));
