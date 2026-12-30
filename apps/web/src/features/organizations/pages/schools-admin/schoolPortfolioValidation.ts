import type {PortfolioReadiness,PortfolioSchool,SchoolPortfolioPage,SchoolPortfolioSummary} from '../../api/school-portfolio-client';

const count=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const invalid=()=>new Error('تعذّر التحقق من بيانات محفظة المدارس.');
export function portfolioScore(s:PortfolioSchool){
 const stats=s.stats;
 return [stats.classesCount>0,stats.studentsCount>0,stats.teachersCount>0||stats.supervisorsCount>0,
  s.contractEffective||stats.activePackagesCount>0,stats.activeAccessCodesCount>0].filter(Boolean).length*20;
}
export function portfolioStatus(score:number):Exclude<PortfolioReadiness,'all'>{
 return score>=80?'ready':score>=40?'near_ready':'needs_setup';
}
export function validatePortfolioPage(value:SchoolPortfolioPage,page:number,readiness:PortfolioReadiness){
 if(!value||value.page!==page||value.limit!==25||typeof value.hasMore!=='boolean'||!Array.isArray(value.schools)||value.schools.length>25||(value.hasMore&&value.schools.length!==25))throw invalid();
 const ids=new Set<string>();
 for(const row of value.schools){
  if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||row.status!=='active'||typeof row.name!=='string'||!row.name.trim()||typeof row.code!=='string'||!row.code.trim()||typeof row.contractEffective!=='boolean'||!row.stats)throw invalid();
  ids.add(row.id);
  const s=row.stats;
  if(![s.classesCount,s.studentsCount,s.teachersCount,s.supervisorsCount,s.activePackagesCount,s.activeAccessCodesCount].every(count)||!['active','inactive','expired','none'].includes(s.contractStatus)||(row.contractEffective&&s.contractStatus!=='active')||row.readinessScore!==portfolioScore(row)||(readiness!=='all'&&portfolioStatus(row.readinessScore)!==readiness))throw invalid();
 }
 return value;
}
export function validatePortfolioSummary(value:SchoolPortfolioSummary){
 if(!value||![value.totalSchools,value.ready,value.nearReady,value.needsSetup,value.totalStudents,value.totalClasses].every(count)||!Number.isSafeInteger(value.ready+value.nearReady+value.needsSetup)||value.ready+value.nearReady+value.needsSetup!==value.totalSchools||(value.totalSchools===0&&(value.totalStudents!==0||value.totalClasses!==0))||typeof value.asOf!=='string'||!Number.isFinite(Date.parse(value.asOf)))throw invalid();
 return value;
}
