import {expect,test,type Page} from '@playwright/test';
async function login(page:Page,email:string){
 await page.goto('/login');await page.locator('#smart-login-input').fill(email);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
}
test('actual admin portfolio shows bounded facts, effective contract and scope, independently of search',async({page,browser,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 const directory='/api/v1/schools/admin/portfolio',summaryPath='/api/v1/schools/admin/portfolio-summary';
 await login(page,process.env.QF7_ADMIN_EMAIL!);
 const summary=async()=>{
  const res=await page.request.get(summaryPath);expect(res.status()).toBe(200);expect(res.headers()['cache-control']).toBe('private, no-store');return res.json();
 };
 const before=await summary();
 const csrf=(await(await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
 const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const id=crypto.randomUUID(),code='PORT-'+id,name='مدرسة محفظة '+id;
 const created=await page.request.post('/api/v1/schools',{headers,data:{name,code}});
 expect(created.status()).toBe(201);const school=(await created.json()).school;
 const base='/api/v1/schools/'+school.id;
 const contract=await page.request.put(base+'/contract',{headers,data:{status:'active',modules:['SCHOOL_CORE'],validFrom:'2099-01-01T00:00:00Z',validUntil:'2100-01-01T00:00:00Z',expectedRevision:0,metadata:{maxSeats:200,maxClasses:5}}});
 expect(contract.status()).toBe(200);
 const revision=(await contract.json()).contract.revision;
 const initial=page.waitForResponse(r=>new URL(r.url()).pathname===directory);
 await page.goto('/admin-dashboard/schools');
 const initialRes=await initial;expect(initialRes.status()).toBe(200);
 const initialData=await initialRes.json();expect(initialData.limit).toBe(25);expect(initialData.schools.length).toBeLessThanOrEqual(25);expect(initialRes.headers()['cache-control']).toBe('private, no-store');
 const search=page.waitForResponse(r=>new URL(r.url()).pathname===directory&&new URL(r.url()).searchParams.get('search')===code);
 await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill(code);
 const result=await(await search).json();expect(result.schools).toHaveLength(1);expect(result.schools[0]).toMatchObject({id:school.id,contractEffective:false,readinessScore:0,stats:{contractStatus:'active'}});
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
 await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();
 await expect(page.getByText('0% (0/5)',{exact:true})).toBeVisible();
 const detailResponse=await page.request.get(base);expect(detailResponse.status()).toBe(200);
 expect(detailResponse.headers()['cache-control']).toBe('private, no-store');
 expect((await detailResponse.json()).school.stats).toMatchObject({factsKnown:true,contractEffective:false,contractStatus:'active'});

 const global=await summary();expect(global).toMatchObject({totalSchools:before.totalSchools+1,needsSetup:before.needsSetup+1,totalStudents:before.totalStudents,totalClasses:before.totalClasses});
 // Changing the effective period must affect readiness while retaining the raw status.
 const updated=await page.request.put(base+'/contract',{headers,data:{status:'active',modules:['SCHOOL_CORE'],validFrom:null,validUntil:null,expectedRevision:revision,metadata:{maxSeats:200,maxClasses:5}}});
 expect(updated.status()).toBe(200);
 await page.getByRole('button',{name:'تحديث بيانات المدرسة',exact:true}).click();
 await expect(page.getByText('20% (1/5)',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'العودة لمحفظة المدارس'}).click();

 const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname===directory&&new URL(r.url()).searchParams.get('search')===code);
 await page.getByRole('button',{name:'تحديث',exact:true}).click();
 expect((await(await refreshed).json()).schools[0]).toMatchObject({id:school.id,contractEffective:true,readinessScore:20,stats:{contractStatus:'active'}});
 const studentContext=await browser.newContext({baseURL});
 try{
  const student=await studentContext.newPage();await login(student,process.env.QF7_STUDENT_EMAIL!);
  for(const route of [summaryPath,directory]){
   const denied=await student.request.get(route);expect(denied.status()).toBe(403);expect(denied.headers()['cache-control']).toBe('private, no-store');
  }
 }finally{await studentContext.close()}
 const archived=await page.request.delete(base,{headers});expect(archived.status()).toBe(200);
 expect((await summary()).totalSchools).toBe(before.totalSchools);
 await page.getByRole('button',{name:'تحديث',exact:true}).click();
 await expect(page.getByText('لا توجد مدارس مطابقة للبحث')).toBeVisible();
 console.log('ACTUAL_ADMIN_SCHOOL_PORTFOLIO_BOUNDED_AND_EFFECTIVE_CONTRACT');
 console.log('ACTUAL_ADMIN_SCHOOL_WORKSPACE_EFFECTIVE_READINESS');
});
