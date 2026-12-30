import { expect, test,request,type Page } from '@playwright/test';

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




test('school sponsorship opens contracted content for enrolled students and leaves personal entitlements independent',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة اشتراك '+unique,'SPON-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const {classes}=await(await page.request.get(base+'/classes')).json();const classId=classes[0].id;
 const taxonomy=await(await page.request.get('/api/v1/taxonomy/bootstrap?phase=full')).json();
 const root=taxonomy.paths.find((item:{code:string})=>item.code.toLowerCase()==='qudrat');expect(root).toBeTruthy();
 const licensedIds=new Set([root.id,...taxonomy.paths.filter((item:{parentPathId?:string})=>item.parentPathId===root.id).map((item:{id:string})=>item.id)]);
 const subject=taxonomy.subjects.find((item:{id:string;pathId:string})=>licensedIds.has(item.pathId)&&taxonomy.skills.some((skill:{subjectId:string})=>skill.subjectId===item.id));
 expect(subject).toBeTruthy();const skill=taxonomy.skills.find((item:{subjectId:string})=>item.subjectId===subject.id);
 let courseResponse=await page.request.post('/api/v1/courses',{headers,data:{pathId:subject.pathId,subjectId:subject.id,title:'دورة رخصة '+unique,description:'synthetic',instructorName:'Test',durationMinutes:10,level:'beginner',isVisible:true,dripContentEnabled:false,certificateEnabled:false,skillIds:[skill.id]}});
 expect(courseResponse.status()).toBe(201);
 let course=(await courseResponse.json()).course;
 let lessonResponse=await page.request.post('/api/v1/lessons',{headers,data:{pathId:subject.pathId,subjectId:subject.id,title:'درس تجريبي '+unique,description:'synthetic',type:'text',contentText:'Synthetic learning material',durationSeconds:60,isVisible:true,isLocked:false,skillIds:[skill.id],assetIds:[]}});
 expect(lessonResponse.status(),await lessonResponse.text()).toBe(201);let lesson=(await lessonResponse.json()).lesson;
 for(const status of ['pending_review','approved']){
  lessonResponse=await page.request.patch('/api/v1/lessons/'+lesson.id+'/workflow',{headers,data:{expectedRevision:lesson.revision,status,reviewerNotes:''}});
  expect(lessonResponse.status(),await lessonResponse.text()).toBe(200);lesson=(await lessonResponse.json()).lesson;
 }
 const module=await page.request.post('/api/v1/courses/'+course.id+'/modules',{headers,data:{expectedRevision:course.revision,title:'وحدة اختبار',description:'',sortOrder:0,status:'active'}});
 expect(module.status(),await module.text()).toBe(201);const moduleData=await module.json();
 const placement=await page.request.put('/api/v1/courses/'+course.id+'/modules/'+moduleData.module.id+'/lessons/'+lesson.id,{headers,data:{expectedRevision:moduleData.courseRevision,sortOrder:0,isPreview:false}});
 expect(placement.status(),await placement.text()).toBe(200);
 course=(await(await page.request.get('/api/v1/courses/'+course.id)).json()).course;
 const courseOffer=await page.request.put('/api/v1/commerce/admin/courses/'+course.id+'/offer',{headers,data:{accessMode:'paid',priceMinor:100,currency:'SAR',status:'active',isVisible:true,expectedOfferRevision:0,expectedCourseRevision:course.revision}});
 expect(courseOffer.status(),await courseOffer.text()).toBe(200);
 const courseProductId=(await courseOffer.json()).product.id;
 course=(await(await page.request.get('/api/v1/courses/'+course.id)).json()).course;
 for(const status of ['pending_review','approved']){
  courseResponse=await page.request.patch('/api/v1/courses/'+course.id+'/workflow',{headers,data:{expectedRevision:course.revision,status,reviewerNotes:''}});
  expect(courseResponse.status(),await courseResponse.text()).toBe(200);course=(await courseResponse.json()).course;
 }
 courseResponse=await page.request.patch('/api/v1/courses/'+course.id+'/publication',{headers,data:{expectedRevision:course.revision,isPublished:true}});
 expect(courseResponse.status(),await courseResponse.text()).toBe(200);course=(await courseResponse.json()).course;
 const pkg=await page.request.post('/api/v1/commerce/products',{headers,data:{code:'SPON-'+unique,name:'باقة اشتراك مدرسة '+unique,description:'synthetic',productType:'package',status:'active',accessMode:'paid',priceMinor:100,currency:'SAR',courseId:'',isVisible:false,package:{packageKind:'school',seatCapacity:null,validityDays:30,items:[{scopeType:'path',courseId:'',pathId:subject.pathId,subjectId:'',contentType:'all'}]}}});
 expect(pkg.status()).toBe(201);const productId=(await pkg.json()).product.id;
 const password='Sponsor'+unique;const first='spon1-'+unique+'@example.invalid';const outside='sponout-'+unique+'@example.invalid';
 const firstCreated=await page.request.post(base+'/students',{headers,data:{name:'طالب المدرسة',email:first,password,classId}});expect(firstCreated.status()).toBe(201);const firstId=(await firstCreated.json()).student.studentId;
 expect((await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'طالب فردي',email:outside,password,role:'student'}})).status()).toBe(201);
 const learner=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});const outsider=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});
 try{
  for(const [ctx,email] of [[learner,first],[outsider,outside]] as const)expect((await ctx.post('/api/v1/auth/login',{data:{email,password}})).status()).toBe(200);
  const access=async(ctx:typeof learner)=>{const r=await ctx.get('/api/v1/commerce/access/courses/'+course.id);expect(r.status()).toBe(200);return (await r.json()).access;};
  expect((await access(learner)).allowed).toBe(false);
  await page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();await page.getByPlaceholder('ابحث بالاسم أو الرمز التعريفي للمدرسة...').fill('SPON-'+unique);await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();await page.getByRole('button',{name:/باقات الوصول والأكواد/}).click();
  await page.getByRole('button',{name:'منح باقة للمدرسة',exact:true}).click({timeout:5000});
  const grant=page.getByRole('dialog',{name:'منح باقة للمدرسة'});
  const recordPath='/api/v1/commerce/admin/school-grant-record?schoolId='+schoolId+'&productId='+productId;
  const recordRead=page.waitForResponse(r=>r.url().includes(recordPath)&&r.request().method()==='GET');
  await grant.getByLabel('الباقة').selectOption(productId);await grant.getByLabel('مدة المنحة بالأيام').fill('30');
  const initialRecord=await recordRead;expect(initialRecord.status()).toBe(200);expect(initialRecord.headers()['cache-control']).toContain('no-store');
  expect(await initialRecord.json()).toEqual({schoolId,productId,hasCurrentStoredGrant:false});
  expect((await learner.get(recordPath)).status()).toBe(403);
  await grant.getByRole('button',{name:'اعتماد المنحة',exact:true}).click();
  await expect(grant).toHaveCount(0);
  expect((await(await page.request.get(recordPath)).json()).hasCurrentStoredGrant).toBe(true);
  await page.getByRole('button',{name:'منح باقة للمدرسة',exact:true}).click();
  await grant.getByLabel('الباقة').selectOption(productId);
  await expect(grant.getByText('توجد منحة نشطة محفوظة لهذه الباقة ولم تنته بعد.')).toBeVisible();
  await expect(grant.getByRole('button',{name:'اعتماد المنحة',exact:true})).toBeDisabled();
  await grant.getByRole('button',{name:'إلغاء',exact:true}).click();
  console.log('ACTUAL_SCHOOL_GRANT_RECORD_READ_ONLY');
  expect((await access(learner)).allowed).toBe(true);expect((await access(outsider)).allowed).toBe(false);
  const late='sponlate-'+unique+'@example.invalid';expect((await page.request.post(base+'/students',{headers,data:{name:'طالب جديد',email:late,password,classId}})).status()).toBe(201);
  const lateCtx=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});
  try{expect((await lateCtx.post('/api/v1/auth/login',{data:{email:late,password}})).status()).toBe(200);expect((await access(lateCtx)).allowed).toBe(true);}finally{await lateCtx.dispose();}
  const direct=await page.request.post('/api/v1/commerce/entitlements',{headers,data:{subjectType:'user',userId:firstId,schoolId:'',productId:courseProductId,expiresAt:null,idempotencyKey:'individual-'+unique}});expect(direct.status()).toBe(201);
  // A school director's suspension must cancel school access, without
  // globally disabling the learner who has separately purchased content.
  const dEmail='spon-director-'+unique+'@example.invalid';
  const directorUser=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'مدير الاشتراك',email:dEmail,password,role:'school_admin'}});
  expect(directorUser.status()).toBe(201);
  expect((await page.request.put(base+'/directors/'+(await directorUser.json()).user.id,{headers,data:{status:'active',permissions:['SCHOOL_STUDENTS_DEACTIVATE']}})).status()).toBe(200);
  const director=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});
  try{
    expect((await director.post('/api/v1/auth/login',{data:{email:dEmail,password}})).status()).toBe(200);
    const dcsrf=(await(await director.get('/api/v1/auth/csrf')).json()).csrfToken;
    const durl='/api/school-access/director/schools/'+schoolId+'/students/'+firstId+'/active';
    const dheaders={'X-CSRF-Token':dcsrf,'Content-Type':'application/json'};
    const suspended=await director.patch(durl,{headers:dheaders,data:{isActive:false}});
    expect(suspended.status()).toBe(200);
    expect((await suspended.json()).student.isActive).toBe(false);
    expect((await learner.get('/api/v1/auth/me')).status()).toBe(200);
    const independent=await access(learner);expect(independent.allowed).toBe(true);expect(independent.reason).toBe('user_entitlement');
    expect((await director.patch(durl,{headers:dheaders,data:{isActive:true}})).status()).toBe(200);
    console.log('ACTUAL_DIRECTOR_SUSPENSION_PRESERVES_PERSONAL_ACCESS');
  }finally{await director.dispose();}
  await page.getByRole('button',{name:'إلغاء منحة المدرسة',exact:true}).click();await page.getByRole('dialog',{name:'إلغاء منحة المدرسة'}).getByLabel('سبب الإلغاء').fill('اختبار محلي');await page.getByRole('dialog',{name:'إلغاء منحة المدرسة'}).getByRole('button',{name:'تأكيد',exact:true}).click();
  await expect(page.getByRole('button',{name:'إلغاء منحة المدرسة',exact:true})).toHaveCount(0);
  const own=await access(learner);expect(own.allowed).toBe(true);expect(own.reason).toBe('user_entitlement');
  const reused=await page.request.post('/api/v1/commerce/entitlements',{headers,data:{subjectType:'school',userId:'',schoolId,productId,expiresAt:null,idempotencyKey:'individual-'+unique}});
  expect(reused.status()).toBe(409);
  expect((await page.request.delete(base,{headers})).status()).toBe(200);
  const archivedGrant=await page.request.post('/api/v1/commerce/entitlements',{headers,data:{subjectType:'school',userId:'',schoolId,productId,expiresAt:null,idempotencyKey:'archive-grant-'+unique}});
  expect(archivedGrant.status()).toBe(409);
  expect((await access(learner)).allowed).toBe(true);
  console.log('ACTUAL_SCHOOL_GRANT_LIFECYCLE_IDEMPOTENCY');

 }finally{await learner.dispose();await outsider.dispose();}
 console.log('ACTUAL_SCHOOL_WIDE_PACKAGE_SPONSORSHIP');
});
