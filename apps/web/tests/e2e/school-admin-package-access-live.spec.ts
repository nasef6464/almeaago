import {readFile} from 'node:fs/promises';
import { expect, test, request, type Page } from '@playwright/test';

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




test('actual school paid package code generation, scoped redemption, pause and export',async({page,browser,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 async function login(p:Page,email:string,password:string){
  await p.goto('/login');await p.locator('#smart-login-input').fill(email);await p.locator('#smart-login-password').fill(password);
  const logged=p.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');await p.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 }
 await login(page,process.env.QF7_ADMIN_EMAIL!,process.env.QF7_PASSWORD!);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة الأكواد '+unique,'CODES-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const {classes}=await(await page.request.get(base+'/classes')).json();const classId=classes[0].id;
 const {paths}=await(await page.request.get('/api/v1/taxonomy/bootstrap?phase=core')).json();const pathId=paths[0].id;
 const pkgName='باقة اختبار مدرسية '+unique;
 const product=await page.request.post('/api/v1/commerce/products',{headers,data:{code:'SCHOOL-'+unique,name:pkgName,description:'disposable synthetic',productType:'package',status:'active',accessMode:'paid',priceMinor:100,currency:'SAR',courseId:'',isVisible:false,package:{packageKind:'school',seatCapacity:2,validityDays:10,items:[{scopeType:'path',courseId:'',pathId,subjectId:'',contentType:'all'}]}}});
 expect(product.status()).toBe(201);const productId=(await product.json()).product.id;
 const password='Codes'+unique;const member='member-'+unique+'@example.invalid',member2='member2-'+unique+'@example.invalid',outsider='outsider-'+unique+'@example.invalid';
 for(const email of [member,member2])expect((await page.request.post(base+'/students',{headers,data:{name:'طالب '+email,email,password,classId}})).status()).toBe(201);
 expect((await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'طالب خارج المدرسة',email:outsider,password,role:'student'}})).status()).toBe(201);
 await page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();
 await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill('CODES-'+unique);
 await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();
 await page.getByRole('button',{name:/باقات الوصول والأكواد/}).click();
 await page.getByLabel('الباقة المدفوعة المرتبطة').selectOption(productId);
 await page.getByLabel('عدد المقاعد لكل كود').fill('1');await page.getByLabel('مدة الصلاحية بالأيام').fill('30');
 const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/admin/access-codes')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'توليد كود وصول جديد',exact:true}).click();
 const generated=await response;expect(generated.status()).toBe(201);const {accessCode}=await generated.json();
 expect(accessCode.schoolId).toBe(schoolId);expect(accessCode.productId).toBe(productId);
 expect(accessCode.code.split('-').at(-1)!.length).toBeGreaterThanOrEqual(16);
 const row=page.getByRole('row').filter({hasText:accessCode.code});
 await expect(row).toBeVisible();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'تصدير CSV (Excel)',exact:true}).click();
 const csv=await readFile(await(await download).path(),'utf8');expect(csv).toContain(accessCode.code);expect(csv).toContain(pkgName);
 const mark=async(status:string)=>{
  const change=page.waitForResponse(r=>r.url().endsWith('/status')&&r.request().method()==='PATCH');
  await row.getByRole('button',{name:status==='paused'?'إيقاف':'تفعيل',exact:true}).click();
  expect((await change).status()).toBe(200);await expect(row).toContainText(status==='paused'?'موقوف مؤقتًا':'متاح للاستخدام');
 };
 const learnerContext=await browser.newContext({baseURL});
 const apiContexts=await Promise.all([member2,outsider].map(()=>request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}})));
 try{
  const learner=await learnerContext.newPage();
  await login(learner,member,password);
  const apiTokens=await Promise.all(apiContexts.map(async(ctx,index)=>{
   const response=await ctx.post('/api/v1/auth/login',{data:{email:[member2,outsider][index],password}});
   expect(response.status()).toBe(200);
   return (await response.json()).csrfToken as string;
  }));
  const redeemApi=(index:number)=>apiContexts[index].post('/api/v1/commerce/access-codes/redeem',{headers:{'X-CSRF-Token':apiTokens[index],'Content-Type':'application/json'},data:{code:accessCode.code}});
  const redeem=async(p:Page)=>{
   await p.goto('/redeem');await p.getByRole('textbox',{name:'كود التفعيل'}).fill(accessCode.code);
   const result=p.waitForResponse(r=>r.url().endsWith('/api/v1/commerce/access-codes/redeem')&&r.request().method()==='POST');
   await p.getByRole('button',{name:'تفعيل الكود'}).click();return await result;
  };
  await mark('paused');expect((await redeem(learner)).status()).toBe(409);
  await mark('active');expect((await redeemApi(1)).status()).toBe(409);
  const memberRedemption=await redeem(learner);expect(memberRedemption.status()).toBe(200);
  const redeemed=await memberRedemption.json();expect(redeemed.entitlement.productId).toBe(productId);expect(redeemed.accessCode.currentUses).toBe(1);
  expect((await redeemApi(0)).status()).toBe(409);
  const learnerCsrf=(await memberRedemption.request().allHeaders())['x-csrf-token'];
  const repeatRedeem=()=>learner.request.post('/api/v1/commerce/access-codes/redeem',{headers:{'X-CSRF-Token':learnerCsrf,'Content-Type':'application/json'},data:{code:accessCode.code}});
  const repeat=await repeatRedeem();expect(repeat.status()).toBe(200);expect((await repeat.json()).alreadyRedeemed).toBe(true);
  expect((await page.request.delete(base,{headers})).status()).toBe(200);
  expect((await page.request.post("/api/v1/commerce/admin/access-codes",{headers,data:{code:"ARCHIVE-"+unique,productId,schoolId,maxUses:1,expiresAt:new Date(Date.now()+86400000).toISOString()}})).status()).toBe(409);
  expect((await repeatRedeem()).status()).toBe(409);
 }finally{await learnerContext.close();await Promise.all(apiContexts.map(ctx=>ctx.dispose()));}
 console.log('ACTUAL_SCHOOL_PACKAGE_ACCESS_CODES');
});
