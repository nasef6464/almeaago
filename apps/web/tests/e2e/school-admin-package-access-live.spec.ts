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
 const summaryPath='/api/v1/commerce/admin/school-access-codes-summary?schoolId='+schoolId;
 const rowReads: Array<{page:number;limit:number}>=[];
 let productReads=0;
 let aggregateReads=0;
 page.on('request',r=>{
  const u=new URL(r.url());
  if(r.method()!=='GET')return;
  if(u.pathname==='/api/v1/commerce/admin/access-codes'&&u.searchParams.get('schoolId')===schoolId)rowReads.push({page:Number(u.searchParams.get('page')),limit:Number(u.searchParams.get('limit'))});
  if(u.pathname==='/api/v1/commerce/products')productReads++;
  if(u.pathname==='/api/v1/commerce/admin/school-access-codes-summary'&&u.searchParams.get('schoolId')===schoolId)aggregateReads++;
 });
 const summaryRead=page.waitForResponse(r=>r.url().includes(summaryPath)&&r.request().method()==='GET');
 await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();
 const summaryResponse=await summaryRead;expect(summaryResponse.status()).toBe(200);expect(summaryResponse.headers()['cache-control']).toContain('no-store');
 expect(await summaryResponse.json()).toMatchObject({schoolId,totalCodes:0,availableCodes:0,totalRegisteredUses:0});
 await expect(page.getByText('لم يتم إصدار أكواد تفعيل لهذه المدرسة بعد.')).toBeVisible();
 expect(rowReads).toHaveLength(0);expect(productReads).toBe(0);expect(aggregateReads).toBe(1);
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
 await expect(page.getByText('إجمالي الأكواد 1 · المتاحة 1 · الاستخدامات المسجلة 0',{exact:true})).toBeVisible();
 expect(rowReads).toEqual([{page:1,limit:25},{page:1,limit:25}]);expect(aggregateReads).toBe(2);expect(productReads).toBeGreaterThan(0);
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'تصدير CSV (Excel)',exact:true}).click();
 const csv=await readFile(await(await download).path(),'utf8');expect(csv).toContain(accessCode.code);expect(csv).toContain(pkgName);
 expect(rowReads.at(-1)).toEqual({page:1,limit:100});
 await expect(page.getByText('صفحة الأكواد 1',{exact:true})).toBeVisible();
 console.log('ACTUAL_SCHOOL_ACCESS_CODES_BOUNDED_WORKSPACE');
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
  expect((await learner.request.get(summaryPath)).status()).toBe(403);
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

test('actual named school seats assign and revoke through bounded admin directory',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة المقاعد '+unique,'SEATS-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const {classes}=await(await page.request.get(base+'/classes')).json();const classId=classes[0].id;
 const {paths}=await(await page.request.get('/api/v1/taxonomy/bootstrap?phase=core')).json();const pathId=paths.find((p:{code:string})=>p.code==='qudurat_general')?.id||paths[0].id;
 const studentName='طالب مقعد '+unique;
 expect((await page.request.post(base+'/students',{headers,data:{name:studentName,email:'seat-'+unique+'@example.invalid',password:'Seat'+unique,classId}})).status()).toBe(201);
 const q=new URLSearchParams({role:'student',classId,search:studentName,page:'1',limit:'20',isActive:'true'});
 const roster=await page.request.get(base+'/roster?'+q);expect(roster.status()).toBe(200);const {members}=await roster.json();expect(members).toHaveLength(1);const userId=members[0].userId;
 const createdProduct=await page.request.post('/api/v1/commerce/products',{headers,data:{code:'SEAT-'+unique,name:'باقة مقاعد '+unique,description:'synthetic',productType:'package',status:'active',accessMode:'paid',priceMinor:100,currency:'SAR',courseId:'',isVisible:false,package:{packageKind:'school',seatCapacity:2,validityDays:10,items:[{scopeType:'path',courseId:'',pathId,subjectId:'',contentType:'all'}]}}});
 expect(createdProduct.status(),await createdProduct.text()).toBe(201);const productId=(await createdProduct.json()).product.id;
 const grant=await page.request.post('/api/v1/commerce/entitlements',{headers,data:{subjectType:'school',userId:'',schoolId,productId,expiresAt:null,idempotencyKey:'seat-'+unique}});
 expect(grant.status(),await grant.text()).toBe(201);const entitlementId=(await grant.json()).entitlement.id;
 const rosterReads:URL[]=[];page.on('request',r=>{const u=new URL(r.url());if(u.pathname===base+'/roster')rosterReads.push(u)});
 await page.goto('/admin-dashboard/commerce');
 await page.getByRole('button',{name:'البحث في منح مدرسة محددة'}).click();
 await page.getByLabel('بحث المدرسة الممنوحة').fill('SEATS-'+unique);
 const schoolRead=page.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/v1/schools'&&u.searchParams.get('search')==='SEATS-'+unique&&u.searchParams.get('limit')==='20'});
 await page.getByRole('button',{name:'بحث المدارس الممنوحة'}).click();
 const directoryResponse=await schoolRead;expect(directoryResponse.status()).toBe(200);expect(directoryResponse.headers()['cache-control']).toContain('no-store');
 const grantRead=page.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==='/api/v1/commerce/entitlements'&&u.searchParams.get('subjectType')==='school'&&u.searchParams.get('subjectId')===schoolId&&u.searchParams.get('limit')==='20'});
 await page.getByRole('button',{name:'مدرسة المقاعد '+unique+' (SEATS-'+unique+')'}).click();
 const grantResponse=await grantRead;expect(grantResponse.status()).toBe(200);expect(grantResponse.headers()['cache-control']).toContain('no-store');
 const grantRows=(await grantResponse.json()).items;expect(grantRows).toHaveLength(1);expect(grantRows[0].schoolId).toBe(schoolId);expect(grantRows[0].id).toBe(entitlementId);
 const learnerApi=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});
 try{
  expect((await learnerApi.post('/api/v1/auth/login',{data:{email:'seat-'+unique+'@example.invalid',password:'Seat'+unique}})).status()).toBe(200);
  expect((await learnerApi.get('/api/v1/commerce/entitlements?subjectType=school&subjectId='+schoolId+'&page=1&limit=20')).status()).toBe(403);
 }finally{await learnerApi.dispose();}
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption(entitlementId);
 console.log('ACTUAL_SCHOOL_SCOPED_GRANT_DIRECTORY');
 await page.getByLabel('فصل المقعد').selectOption(classId);
 await page.getByLabel('بحث عن طالب للمقعد').fill(studentName);
 await page.getByLabel('طالب المقعد').selectOption({label:studentName});
 expect(rosterReads.every(u=>u.searchParams.get('limit')==='20'&&u.searchParams.get('classId')===classId)).toBe(true);
 expect(rosterReads.some(u=>u.searchParams.get('search')===studentName)).toBe(true);
 const assign=page.waitForResponse(r=>r.url().endsWith('/school-entitlements/'+entitlementId+'/seats')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'تخصيص مقعد'}).click();const assigned=await assign;expect(assigned.status(),await assigned.text()).toBe(201);const {seat}=await assigned.json();expect(seat.userId).toBe(userId);expect(seat.userName).toBeUndefined();
 const directory=page.getByRole('region',{name:'المقاعد المخصصة'});
 await expect(directory.getByText(studentName,{exact:true})).toBeVisible();
 const seats=await page.request.get('/api/v1/commerce/admin/school-entitlements/'+entitlementId+'/seats?page=1&limit=50');
 expect(seats.status()).toBe(200);expect(seats.headers()['cache-control']).toContain('no-store');const listed=(await seats.json()).items;expect(listed).toHaveLength(1);expect(listed[0].userName).toBe(studentName);expect(listed[0].email).toBeUndefined();
 const revoke=page.waitForResponse(r=>r.url().endsWith('/school-seats/'+seat.id+'/revoke')&&r.request().method()==='PATCH');
 await directory.getByRole('button',{name:'إلغاء مقعد '+studentName,exact:true}).click();expect((await revoke).status()).toBe(200);
 await expect(directory.getByText('ملغى',{exact:false})).toBeVisible();
 const unchanged=await page.request.get(base+'/roster?'+q);expect(unchanged.status()).toBe(200);expect((await unchanged.json()).members[0].userId).toBe(userId);
 console.log('ACTUAL_SCHOOL_SEAT_DIRECTORY_AND_SCOPE');
});
