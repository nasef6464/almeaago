import type {RedemptionReview,RedemptionReviewCursor,RedemptionReviewStatus} from './rewards-client';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const invalid=()=>new Error('تعذر التحقق من سجل الاستبدال.');
// PostgreSQL timestamps may retain microseconds. Do not round a keyset cursor
// through JavaScript Date (millisecond precision). UTC strings from Go are
// compared after padding only the fraction, preserving chronological ordering.
function cursorKey(cursor:RedemptionReviewCursor){
 if(!cursor||typeof cursor.createdAt!=='string'||typeof cursor.id!=='string'||!uuid.test(cursor.id))throw invalid();
 const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?Z$/.exec(cursor.createdAt);
 if(!match||!Number.isFinite(Date.parse(cursor.createdAt)))throw invalid();
 return match[1]+'.'+(match[2]||'').padEnd(9,'0')+'Z|'+cursor.id;
}
const same=(a:RedemptionReviewCursor|null|undefined,b:RedemptionReviewCursor|null|undefined)=>
 a==null&&b==null||Boolean(a&&b&&a.id===b.id&&a.createdAt===b.createdAt);

export function validateRedemptionReview(review:RedemptionReview,accountId:string,status:RedemptionReviewStatus,before:RedemptionReviewCursor|null){
 if(!review||review.accountId!==accountId||review.status!==status||review.limit!==20||typeof review.hasMore!=='boolean'||
   !same(review.before,before)||!Array.isArray(review.items)||review.items.length>20||(review.hasMore&&review.items.length!==20)||
   new Set(review.items.map(item=>item?.id)).size!==review.items.length)throw invalid();
 let prior=before?cursorKey(before):null;
 for(const item of review.items){
  if(!item||item.status!==status||typeof item.apAmount!=='string'||!/^[1-9]\d{0,18}$/.test(item.apAmount)||
   BigInt(item.apAmount)>9223372036854775807n||typeof item.updatedAt!=='string'||!Number.isFinite(Date.parse(item.updatedAt)))throw invalid();
  const key=cursorKey(item);
  if(prior!==null&&key>=prior)throw invalid();
  prior=key;
 }
 const last=review.items.at(-1);
 if(review.hasMore){
  if(!last||!review.nextCursor||!same(last,review.nextCursor))throw invalid();
  cursorKey(review.nextCursor);
 }else if(review.nextCursor!=null){throw invalid()}
 return review;
}
