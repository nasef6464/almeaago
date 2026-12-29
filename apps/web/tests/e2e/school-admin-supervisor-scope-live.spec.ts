import { expect, test, type Page } from '@playwright/test';

async function createSchool(page: Page, name: string, code: string, customise = false) {
  await page.getByRole('button', { name: 'إضافة مدرسة جديدة', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'إضافة مدرسة جديدة للشراكات' });
  await dialog.getByLabel('اسم المدرسة').fill(name);
  await dialog.getByLabel('الرمز التعريفي').fill(code);
  await dialog.getByRole('button', { name: 'التالي', exact: true }).click();
  await dialog.getByRole('button', { name: /باقة التأسيس/ }).click();
  if (customise) await dialog.getByRole('checkbox',{name:/وحدة الفصول الذكية/}).check();
  await expect(dialog.getByLabel('ملخص السعة التعاقدية')).toContainText('200 مقعد');
  await dialog.getByRole('button', { name: 'التالي', exact: true }).click();
  await dialog.getByRole('button', { name: 'التالي', exact: true }).click();
  await dialog.getByLabel('الفصول المبدئية').fill('فصل اختبار أ\nفصل اختبار ب');
  const created = page.waitForResponse(r => new URL(r.url()).pathname === '/api/v1/schools' && r.request().method() === 'POST');
  await dialog.getByTestId('submit-create-school-btn').click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { school } = await response.json();
  await expect(dialog).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  const verifiedContract = await page.request.get(`/api/v1/schools/${school.id}/contract`);
  expect(verifiedContract.status()).toBe(200);
  const { contract } = await verifiedContract.json();
  expect(contract.metadata).toMatchObject({ packageTier: customise ? 'custom' : 'tier_foundation', maxSeats: 200, maxClasses: 5, allowedPaths: ['qudurat_general'] });
  return school.id as string;
}




test('actual school supervisor grants are class-scoped and independent across schools',async({page,browser,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');
 test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 async function login(target:Page,email:string,password:string){
   await target.goto('/login');
   await target.locator('#smart-login-input').fill(email);
   await target.locator('#smart-login-password').fill(password);
   const logged=target.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
   await target.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 }
 await login(page,process.env.QF7_ADMIN_EMAIL!,process.env.QF7_PASSWORD!);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();
 const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolA=await createSchool(page,'مدرسة إشراف أ '+unique,'SUPA-'+unique);
 const csrf=(await (await created).request().allHeaders())['x-csrf-token'];
 const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const email='supervisor-'+unique+'@example.invalid',password='Supervisor'+unique;
 const user=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'مشرف تدقيق '+unique,email,password,role:'supervisor'}});
 expect(user.status()).toBe(201);const uid=(await user.json()).user.id;
 const classesResponse=await page.request.get('/api/v1/schools/'+schoolA+'/classes');
 const {classes}=await classesResponse.json();
 const classA=classes.find((item:{name:string})=>item.name==='فصل اختبار أ').id;
 const classB=classes.find((item:{name:string})=>item.name==='فصل اختبار ب').id;
 await page.getByRole('button',{name:/المجتمع المدرسي والعلاقات/}).click();
 await page.getByRole('button',{name:'تسكين مشرف',exact:true}).click({timeout:5000});
 const dialog=page.getByRole('dialog',{name:'تسكين مشرف'});
 await dialog.getByRole('searchbox',{name:'بحث عن مشرف'}).fill(email);
 await dialog.getByRole('button',{name:new RegExp(email)}).click();
 await dialog.getByLabel('فصول محددة').check();
 await dialog.getByRole('checkbox',{name:'فصل اختبار أ',exact:true}).check();
 await dialog.getByRole('button',{name:'حفظ التسكين'}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByText(email,{exact:true})).toBeVisible();
 const scopeA='/api/v1/schools/'+schoolA+'/supervisors';
 const list=await page.request.get(scopeA);
 expect(list.status()).toBe(200);
 expect((await list.json()).supervisors).toEqual(expect.arrayContaining([expect.objectContaining({userId:uid,scope:'classes',classIds:[classA]})]));
 await page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();
 const schoolB=await createSchool(page,'مدرسة إشراف ب '+unique,'SUPB-'+unique);
 const scopeB='/api/v1/schools/'+schoolB+'/supervisors/'+uid;
 expect((await page.request.put(scopeB,{headers,data:{scope:'classes',classIds:[classA]}})).status()).toBe(404);
 expect((await page.request.put(scopeB,{headers,data:{scope:'school',classIds:[]}})).status()).toBe(200);
 const context=await browser.newContext({baseURL});
 try{
   const supervisor=await context.newPage();supervisor.setDefaultTimeout(15000);await login(supervisor,email,password);
   const before=await supervisor.request.get('/api/v1/schools/'+schoolA+'/classes');
   expect(before.status()).toBe(200);
   expect((await before.json()).classes.map((item:{id:string})=>item.id)).toEqual([classA]);
   expect((await supervisor.request.get('/api/v1/schools/'+schoolB+'/classes')).status()).toBe(200);
   expect((await supervisor.request.get(scopeA)).status()).toBe(403);
   const supervisorCsrf=(await(await supervisor.request.get('/api/v1/auth/csrf')).json()).csrfToken;
   const supervisorHeaders={'X-CSRF-Token':supervisorCsrf,'Content-Type':'application/json'};
   const schoolBase='/api/v1/schools/'+schoolB;
   for(const denied of [
    ()=>supervisor.request.patch(schoolBase,{headers:supervisorHeaders,data:{name:'Unauthorized change'}}),
    ()=>supervisor.request.delete(schoolBase,{headers:supervisorHeaders}),
    ()=>supervisor.request.post(schoolBase+'/classes',{headers:supervisorHeaders,data:{name:'Unauthorized class'}}),
   ]) expect((await denied()).status()).toBe(403);
   console.log('ACTUAL_SUPERVISOR_SCOPE_IS_NOT_SCHOOL_ADMIN');

   const own='/api/v1/schools/'+schoolA+'/supervisor';
   const grant=scopeA+'/'+uid;
   const payload=(suffix:string,classId=classA)=>({name:'طالب تفويض '+suffix,email:'quota-'+suffix+'-'+unique+'@example.invalid',password:'QuotaPassword'+unique,classId});
   const add=(data:ReturnType<typeof payload>)=>supervisor.request.post(own+'/students',{headers:supervisorHeaders,data});
   expect((await add(payload('before'))).status()).toBe(403);
   expect((await supervisor.request.put(grant,{headers:supervisorHeaders,data:{scope:'classes',classIds:[classA],enrollmentLimit:999}})).status()).toBe(403);
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:1}})).status()).toBe(200);
   expect((await add(payload('foreign',classB))).status()).toBe(403);
   const race=await Promise.all([add(payload('one')),add(payload('two'))]);
   expect(race.map(r=>r.status()).sort()).toEqual([201,409]);
   const winner=race[0].status()===201?'one':'two';
   expect((await add(payload(winner))).status()).toBe(200);
   expect(await (await supervisor.request.get(own+'/enrollment-quota')).json()).toMatchObject({allowed:true,limit:1,used:1,remaining:0});
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:0}})).status()).toBe(200);
   expect((await add(payload('disabled'))).status()).toBe(403);
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:2}})).status()).toBe(200);
   expect((await add(payload('extra'))).status()).toBe(201);
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:1}})).status()).toBe(409);
   console.log('ACTUAL_SUPERVISOR_ENROLLMENT_QUOTA_ATOMIC_AND_IDEMPOTENT');
   expect((await page.request.put(scopeA+'/'+uid,{headers,data:{scope:'none',classIds:[]}})).status()).toBe(200);
   expect((await supervisor.request.get('/api/v1/schools/'+schoolA+'/classes')).status()).toBe(403);
   expect((await add(payload('revoked'))).status()).toBe(403);
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA]}})).status()).toBe(200);
   expect((await add(payload('restored'))).status()).toBe(403);
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:2}})).status()).toBe(200);
   expect(await (await supervisor.request.get(own+'/enrollment-quota')).json()).toMatchObject({allowed:true,limit:2,used:2,remaining:0});
   expect((await supervisor.request.get('/api/v1/schools/'+schoolB+'/supervisor/enrollment-quota')).status()).toBe(200);
   expect(await (await supervisor.request.get('/api/v1/schools/'+schoolB+'/supervisor/enrollment-quota')).json()).toMatchObject({allowed:false,limit:0});
   expect((await page.request.put(grant,{headers,data:{scope:'classes',classIds:[classA],enrollmentLimit:3}})).status()).toBe(200);
   await supervisor.setViewportSize({width:390,height:844});
   await supervisor.goto('/supervisor-dashboard?tab=students');
   await supervisor.getByLabel('المدرسة',{exact:true}).selectOption(schoolA);
   const addPanel=supervisor.getByRole('region',{name:'تفويض إضافة الطلاب'});
   await expect(addPanel).toContainText('المتبقي 1');
   await addPanel.getByRole('button',{name:'إضافة طالب'}).click();
   const addDialog=supervisor.getByRole('dialog',{name:'إضافة طالب بإشرافك'});
   await expect(addDialog).toBeVisible();
   expect((await addDialog.boundingBox())!.width).toBeLessThanOrEqual(390);
   const extra=payload('ui');
   await addDialog.getByLabel('اسم الطالب').fill(extra.name);
   await addDialog.getByLabel('البريد الإلكتروني').fill(extra.email);
   await addDialog.getByLabel('كلمة المرور الأولية').fill(extra.password);
   await addDialog.getByLabel('الفصل',{exact:true}).selectOption(classA);
   await addDialog.getByRole('button',{name:'حفظ الطالب'}).click();
   await expect(addDialog).toHaveCount(0);
   await expect(addPanel).toContainText('المتبقي 0');
   await expect(supervisor.getByText(extra.name,{exact:true})).toBeVisible();
   console.log('ACTUAL_SUPERVISOR_ENROLLMENT_UI');
   console.log('ACTUAL_SUPERVISOR_QUOTA_REVOCATION_AND_SCHOOL_ISOLATION');
   const remain=await supervisor.request.get('/api/v1/schools/'+schoolB+'/classes');
   expect(remain.status()).toBe(200);expect((await remain.json()).classes.length).toBe(2);
 }finally{await context.close();}
 console.log('ACTUAL_SCHOOL_ADMIN_SUPERVISOR_SCOPE');
});
