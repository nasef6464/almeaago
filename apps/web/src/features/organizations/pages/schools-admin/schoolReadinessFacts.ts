import type {SchoolPortfolioStats,SchoolSummary} from '../../api/organizations-client';

export type ConfirmedSchoolFacts=SchoolPortfolioStats&{contractEffective:boolean;factsKnown:true};
export function parseSchoolFacts(schoolId:string,value:{school:SchoolSummary}):ConfirmedSchoolFacts{
 const s=value?.school?.stats;
 if(value?.school?.id!==schoolId||value.school.status!=='active'||!s||s.factsKnown!==true||typeof s.contractEffective!=='boolean'||
 !['active','inactive','expired','none'].includes(s.contractStatus)||(s.contractEffective&&s.contractStatus!=='active')||
 ![s.classesCount,s.studentsCount,s.teachersCount,s.supervisorsCount,s.activePackagesCount,s.activeAccessCodesCount].every(v=>Number.isSafeInteger(v)&&v>=0))throw new Error('تعذر التحقق من حقائق المدرسة.');
 return s as ConfirmedSchoolFacts;
}
