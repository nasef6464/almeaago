import type {Page, Route} from '@playwright/test';
import type {SchoolSummary} from '../../../src/features/organizations/api/organizations-client';
import type {PortfolioSchool} from '../../../src/features/organizations/api/school-portfolio-client';
import {portfolioScore,portfolioStatus} from '../../../src/features/organizations/pages/schools-admin/schoolPortfolioValidation';

const json=(route:Route,body:unknown)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
const empty={classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'none'};

// Fixtures only: explicitly model a current contract for synthetic active contracts
// unless the fixture supplies a different effective value. No production fallback.
export async function mockSchoolPortfolio(page:Page,schools:()=>Array<SchoolSummary&{contractEffective?:boolean}>){
 function rows():PortfolioSchool[]{
  return schools().filter(row=>row.status==='active').map(row=>{
   const stats={...empty,...row.stats};
   const result={...row,stats,contractEffective:row.contractEffective??stats.contractStatus==='active',readinessScore:0};
   result.readinessScore=portfolioScore(result);return result;
  });
 }
 await page.route('**/api/v1/schools/admin/portfolio-summary',route=>{
  const list=rows();
  return json(route,{totalSchools:list.length,ready:list.filter(r=>r.readinessScore>=80).length,nearReady:list.filter(r=>r.readinessScore>=40&&r.readinessScore<80).length,needsSetup:list.filter(r=>r.readinessScore<40).length,totalStudents:list.reduce((n,r)=>n+r.stats.studentsCount,0),totalClasses:list.reduce((n,r)=>n+r.stats.classesCount,0),asOf:'2026-12-30T00:00:00Z'});
 });
 await page.route('**/api/v1/schools/admin/portfolio?**',route=>{
  const q=new URL(route.request().url()).searchParams;
  const p=Number(q.get('page')),limit=Number(q.get('limit')),search=(q.get('search')??'').toLowerCase(),status=q.get('readiness')??'all';
  const list=rows().filter(row=>(row.name.toLowerCase().includes(search)||row.code.toLowerCase().includes(search))&&(status==='all'||portfolioStatus(row.readinessScore)===status));
  return json(route,{schools:list.slice((p-1)*limit,p*limit),page:p,limit,hasMore:p*limit<list.length});
 });
}
