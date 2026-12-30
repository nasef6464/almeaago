import type {CommerceAccessCode,CommercePage,SchoolAccessCodesSummary} from '../../../commerce/api/commerce-types';

const integer=(n:unknown,min=0):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min;
const validDate=(s:unknown):s is string=>typeof s==='string'&&Number.isFinite(Date.parse(s));
export const nonempty=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0;

export function validateSchoolAccessCodeSummary(summary:SchoolAccessCodesSummary,schoolId:string) {
 if(!summary||summary.schoolId!==schoolId||!integer(summary.totalCodes)||!integer(summary.availableCodes)||summary.availableCodes>summary.totalCodes||
  !integer(summary.totalRegisteredUses)||!validDate(summary.asOf))throw new Error('تعذّر التحقق من ملخص أكواد المدرسة.');
 return summary;
}
export function validateSchoolAccessCodePage(result:CommercePage<CommerceAccessCode>,schoolId:string,page:number,limit:number) {
 if(!result||result.page!==page||result.limit!==limit||typeof result.hasMore!=='boolean'||!Array.isArray(result.items)||
    result.items.length>limit||(result.hasMore&&result.items.length!==limit)||
    result.items.some(item=>!item||item.schoolId!==schoolId||!nonempty(item.id)||!nonempty(item.code)||!nonempty(item.productId)||
      !['active','paused','archived'].includes(item.status)||!integer(item.maxUses,1)||!integer(item.currentUses)||!integer(item.revision,1)||
      !validDate(item.startsAt)||!validDate(item.expiresAt)||!validDate(item.updatedAt))||
    new Set(result.items.map(item=>item.id)).size!==result.items.length)throw new Error('تعذّر التحقق من صفحة أكواد المدرسة.');
 return result;
}
