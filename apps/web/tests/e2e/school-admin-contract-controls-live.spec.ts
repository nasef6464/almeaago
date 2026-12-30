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




test('actual contract settings toggle once and recover after invalid dates, preserving custom paths',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');
 test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();
 const schoolCreated=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة العقد '+unique,'CONT-'+unique);
 const csrf=(await(await schoolCreated).request().allHeaders())['x-csrf-token'];
 const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const pathName='لغة إضافية '+unique;
 const newPath=await page.request.post('/api/v1/taxonomy/admin/paths',{headers,data:{code:'AUDIT-'+unique,name:pathName}});
 expect(newPath.status()).toBe(201);
 const pathId=(await newPath.json()).path.id;
 await page.reload();
 await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill('CONT-'+unique);
 await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();
 const successCenter=page.getByRole('region',{name:'مركز نجاح المدرسة'});
 await expect(successCenter).toBeVisible();
 await expect(successCenter).toContainText('0 من 200');
 await expect(successCenter).toContainText('2 من 5');
 await successCenter.getByRole('button',{name:'فتح العقد ومراجعة السريان'}).click();
 const science=page.getByRole('checkbox').nth(1);
 await expect(science).not.toBeChecked();
 await science.click();await expect(science).toBeChecked({timeout:5000});
 const custom=page.getByRole('checkbox',{name:new RegExp(pathName)});
 await custom.check();await expect(custom).toBeChecked();
 const dates=page.locator('input[type=date]');
 await dates.nth(0).fill('2027-01-10');await dates.nth(1).fill('2027-01-09');
 const save=page.getByRole('button',{name:'حفظ واعتماد بنود العقد'});
 await save.click();
 await expect(page.getByText('تاريخ انتهاء العقد يجب ألا يسبق تاريخ البداية.')).toBeVisible();
 await expect(save).toBeEnabled();
 await dates.nth(0).fill('');await dates.nth(1).fill('');
 const contractURL='**/api/v1/schools/'+schoolId+'/contract';
 let releaseSave!:()=>void;
 let putStarted=false;
 const gate=new Promise<void>(resolve=>{releaseSave=resolve});
 await page.route(contractURL,async route=>{
   if(route.request().method()==='PUT'){putStarted=true;await gate;}
   await route.continue();
 });
 const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools/'+schoolId+'/contract'&&r.request().method()==='PUT');
 await expect(page.getByText('تغييرات غير محفوظة',{exact:true})).toBeVisible();
 try{
   await save.click();
   await expect.poll(()=>putStarted).toBe(true);
   await expect(custom).toBeDisabled();
   await expect(dates.nth(1)).toBeDisabled();
   await expect(page.getByRole('button',{name:/نظرة عامة والعمليات/})).toBeDisabled();
 }finally{releaseSave()}
 expect((await saved).status()).toBe(200);
 await page.unroute(contractURL);
 await expect(page.getByText('تغييرات غير محفوظة',{exact:true})).toHaveCount(0);
 await expect(custom).toBeEnabled();
 console.log('ACTUAL_T6_SCHOOL_CONTRACT_DRAFT_LOCK');
 const verified=await page.request.get('/api/v1/schools/'+schoolId+'/contract');
 expect((await verified.json()).contract.metadata).toMatchObject({packageTier:'custom',allowedPaths:expect.arrayContaining(['qudurat_general','tahsili_science',pathId]),maxSeats:200,maxClasses:5});
 const expiration=new Date(Date.now()+10*86400000).toISOString().slice(0,10);
 await dates.nth(1).fill(expiration);
 const renewalSaved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools/'+schoolId+'/contract'&&r.request().method()==='PUT');
 await save.click();expect((await renewalSaved).status()).toBe(200);
 await page.getByRole('button',{name:/نظرة عامة والعمليات/}).click();
 await expect(successCenter).toContainText('ينتهي العقد خلال 30 يومًا');
 if(process.env.WORLD_UI_CAPTURE==='1')for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await expect(successCenter).toBeVisible();await successCenter.screenshot({path:`test-results/world-school-success-${width}.png`});}
 await expect(successCenter).toContainText('0 من 200');
 await expect(successCenter).toContainText('2 من 5');
 console.log('ACTUAL_SCHOOL_SUCCESS_CENTER_RENEWAL_CAPACITY');
 console.log('ACTUAL_SCHOOL_CONTRACT_CONTROLS');
});
