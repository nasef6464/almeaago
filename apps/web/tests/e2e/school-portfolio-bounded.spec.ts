import {expect,test,type Route} from '@playwright/test';
import {installBaselineMocks} from './fixtures/mockBaseline';

const json=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
const stats={classesCount:1,studentsCount:2,teachersCount:1,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'active'};
const rows=Array.from({length:123},(_,i)=>({id:'school-'+(i+1),name:i===122?'مدرسة النسبة %_':'مدرسة '+(i+1),code:'SCH-'+(i+1),status:'active',stats,contractEffective:i===0,readinessScore:i===0?80:60}));
test('admin portfolio reads one bounded page and independent real summary, rejects stale and failed reads',async({page})=>{
 await installBaselineMocks(page);
 await page.route('**/api/v1/auth/me*',r=>json(r,{user:{id:'admin-1',email:'admin@example.invalid',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']}}));
 const queries:Array<{page:number,search:string,readiness:string,limit:number}>=[];
 let summaryReads=0,oldReads=0,failSummary=true,failPage2=true;
 await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>{oldReads++;return json(r,{schools:[],pagination:{page:1,limit:100,total:0,totalPages:0}})});
 await page.route('**/api/v1/schools/admin/portfolio-summary',r=>{
   summaryReads++;
   if(failSummary){failSummary=false;return json(r,{message:'temporary'},503)}
   return json(r,{totalSchools:123,ready:1,nearReady:122,needsSetup:0,totalStudents:246,totalClasses:123,asOf:'2026-12-30T00:00:00Z'});
 });
 await page.route('**/api/v1/schools/admin/portfolio?**',r=>{
    const q=new URL(r.request().url()).searchParams,n=Number(q.get('page')),limit=Number(q.get('limit')),search=q.get('search')||'',readiness=q.get('readiness')||'all';
    queries.push({page:n,search,readiness,limit});
    if(n===2&&failPage2){failPage2=false;return json(r,{message:'temporary'},503)}
    const data=rows.filter(row=>(row.name.includes(search)||row.code.toLowerCase().includes(search.toLowerCase()))&&(readiness==='all'||readiness==='ready'&&row.readinessScore>=80||readiness==='near_ready'&&row.readinessScore>=40&&row.readinessScore<80));
    return json(r,{schools:data.slice((n-1)*limit,n*limit),page:n,limit,hasMore:n*limit<data.length})
 });
 await page.goto('/admin-dashboard/schools');
 const summary=page.getByRole('region',{name:'ملخص محفظة المدارس النشطة'});
 await expect(page.getByRole('heading',{name:'مدرسة 25',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'مدرسة 26',exact:true})).toHaveCount(0);
 await expect(summary.getByText('تعذر تحميل ملخص المحفظة')).toBeVisible();
 await expect(summary.getByText('123',{exact:true})).toHaveCount(0);
 await summary.getByRole('button',{name:'إعادة تحميل الملخص'}).click();
 await expect(summary.getByText('123',{exact:true}).first()).toBeVisible();
 expect(queries).toEqual([{page:1,search:'',readiness:'all',limit:25}]);
 expect(oldReads).toBe(0);expect(summaryReads).toBe(2);
 await page.getByRole('button',{name:'الصفحة التالية',exact:true}).click();
 await expect(page.getByText('تعذر تحميل صفحة المدارس')).toBeVisible();
 await expect(page.getByRole('heading',{name:'مدرسة 25',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'إعادة تحميل الصفحة'}).click();
 await expect(page.getByRole('heading',{name:'مدرسة 26',exact:true})).toBeVisible();
 await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill('%_');
 await expect(page.getByRole('heading',{name:'مدرسة النسبة %_',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'مدرسة 26',exact:true})).toHaveCount(0);
 await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill('');
 await page.getByRole('button',{name:'جاهز',exact:true}).click();
 await expect(page.getByRole('heading',{name:'مدرسة 1',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'مدرسة 2',exact:true})).toHaveCount(0);
 expect(queries.at(-1)).toEqual({page:1,search:'',readiness:'ready',limit:25});
 expect(summaryReads).toBe(2);
});

test('a stale school search cannot replace a later request for the same query and long input is not sent',async({page})=>{
 await installBaselineMocks(page);
 await page.route('**/api/v1/auth/me*',r=>json(r,{user:{id:'admin-1',email:'admin@example.invalid',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']}}));
 await page.route('**/api/v1/schools/admin/portfolio-summary',r=>json(r,{totalSchools:3,ready:0,nearReady:3,needsSetup:0,totalStudents:6,totalClasses:3,asOf:'2026-12-30T00:00:00Z'}));
 let started!:()=>void,release!:()=>void;
 const firstStarted=new Promise<void>(r=>started=r),gate=new Promise<void>(r=>release=r);
 let aReads=0,totalReads=0;
 await page.route('**/api/v1/schools/admin/portfolio?**',async r=>{
  const search=new URL(r.request().url()).searchParams.get('search')||'';
  totalReads++;
  let label=search==='B'?'مدرسة B حديثة':'مدرسة ابتدائية';
  if(search==='A'){
   aReads++;label=aReads===1?'مدرسة A قديمة':'مدرسة A حديثة';
   if(aReads===1){started();await gate;}
  }
  const row={...rows[1],id:'s-'+label,name:label,code:search||'INIT'};
  try{await json(r,{schools:[row],page:1,limit:25,hasMore:false})}catch{/* browser canceled the older request */}
 });
 await page.goto('/admin-dashboard/schools');
 await expect(page.getByRole('heading',{name:'مدرسة ابتدائية'})).toBeVisible();
 const input=page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...');
 await input.fill('A');await firstStarted;
 await input.fill('B');await expect(page.getByRole('heading',{name:'مدرسة B حديثة'})).toBeVisible();
 await input.fill('A');await expect(page.getByRole('heading',{name:'مدرسة A حديثة'})).toBeVisible();
 release();await expect(page.getByRole('heading',{name:'مدرسة A قديمة'})).toHaveCount(0);expect(aReads).toBe(2);
 const count=totalReads;
 await input.fill('م'.repeat(70));await expect(page.getByText('عبارة البحث طويلة؛ اختصرها.')).toBeVisible();
 await page.waitForTimeout(400);expect(totalReads).toBe(count);
});
