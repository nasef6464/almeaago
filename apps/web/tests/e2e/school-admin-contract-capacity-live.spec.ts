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




test('actual contract capacity rejects over-enrollment and over-capacity classes atomically',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();
 const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة السعة '+unique,'CAP-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];
 const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const initial=await page.request.get(base+'/contract');
 const {contract}=await initial.json();
 const payload={status:contract.status,modules:contract.modules,validFrom:contract.validFrom,validUntil:contract.validUntil,expectedRevision:contract.revision,metadata:{...contract.metadata,packageTier:'custom',maxSeats:1,maxClasses:2}};
 expect((await page.request.put(base+'/contract',{headers,data:payload})).status()).toBe(200);
 const classes=await page.request.get(base+'/classes');const {classes:list}=await classes.json();expect(list).toHaveLength(2);
 const classID=list[0].id;
 expect((await page.request.post(base+'/classes',{headers,data:{name:'Over capacity',code:'OVER-'+unique}})).status()).toBe(409);
 const enroll=(index:number)=>page.request.post(base+'/students',{headers,data:{name:'Learner '+index,email:'capacity-'+index+'-'+unique+'@example.invalid',password:'Capacity'+unique,classId:classID}});
 const concurrent=await Promise.all([enroll(1),enroll(2)]);
 expect(concurrent.map(r=>r.status()).sort()).toEqual([201,409]);
 const successIndex=concurrent[0].status()===201?1:2;
 expect((await enroll(successIndex)).status()).toBe(200);
 const account=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'Standalone learner',email:'standalone-'+unique+'@example.invalid',password:'Capacity'+unique,role:'student'}});
 expect(account.status()).toBe(201);
 const uid=(await account.json()).user.id;
 expect((await page.request.put(base+'/memberships',{headers,data:{userId:uid,role:'student',status:'active'}})).status()).toBe(409);
 expect((await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'Capacity learner',email:'direct-'+unique+'@example.invalid',password:'Capacity'+unique,role:'student',schoolId,groupIds:[classID]}})).status()).toBe(409);
 const roster=await page.request.get(base+'/students');expect((await roster.json()).total).toBe(1);
 expect((await page.request.delete(base+'/classes/'+list[1].id,{headers})).status()).toBe(200);
 expect((await page.request.post(base+'/classes',{headers,data:{name:'Replacement',code:'REPLACE-'+unique}})).status()).toBe(201);
 expect((await page.request.patch(base+'/classes/'+list[1].id,{headers,data:{status:'active'}})).status()).toBe(409);
 const revision=(await (await page.request.get(base+'/contract')).json()).contract.revision;
 expect((await page.request.put(base+'/contract',{headers,data:{...payload,expectedRevision:revision,metadata:{...payload.metadata,maxSeats:2}}})).status()).toBe(200);
 expect((await enroll(successIndex===1?2:1)).status()).toBe(201);
 const higher=(await (await page.request.get(base+'/contract')).json()).contract;
 expect((await page.request.put(base+'/contract',{headers,data:{...payload,expectedRevision:higher.revision}})).status()).toBe(409);
 const afterDowngrade=(await (await page.request.get(base+'/contract')).json()).contract;
 expect(afterDowngrade.revision).toBe(higher.revision);expect(afterDowngrade.metadata.maxSeats).toBe(2);
 const old=(await concurrent[successIndex-1].json()).student.studentId;
 expect((await page.request.patch(base+'/students/'+old+'/active',{headers,data:{isActive:false}})).status()).toBe(200);
 expect((await enroll(3)).status()).toBe(201);
 expect((await page.request.patch(base+'/students/'+old+'/active',{headers,data:{isActive:true}})).status()).toBe(409);
 const oldAccount=(await(await page.request.get(base+'/students?search=capacity-'+successIndex+'-'+unique)).json()).students[0];
 expect(oldAccount.isActive).toBe(false);
 console.log('ACTUAL_SCHOOL_CONTRACT_CAPACITY');
});
