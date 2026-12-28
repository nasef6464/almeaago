import { readFile } from 'node:fs/promises';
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


test('actual platform admin edits moves suspends and exports a school student', async ({ page, baseURL }) => {
  test.skip(process.env.SCHOOL_ADMIN_LIVE !== '1', 'requires disposable actual stack');
  test.setTimeout(120_000);
  for (const url of [baseURL, process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await page.locator('a[href="/admin-dashboard/schools"]').first().click();
  const unique = crypto.randomUUID();
  const creation=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
  const schoolId = await createSchool(page, 'مدرسة إدارة الطلاب '+unique, 'AUDIT-'+unique);
  const originalCsrf=(await(await creation).request().allHeaders())['x-csrf-token'];
  await page.getByRole('button', { name: /الاستيراد الجماعي/ }).click();
  const email = 'roster-'+unique+'@example.invalid';
  await page.getByLabel('رفع ملف الكشف').setInputFiles({name:'roster.csv',mimeType:'text/csv',buffer:Buffer.from('اسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\nطالب إدارة,'+email+',فصل اختبار أ,')});
  await page.getByRole('button', { name: 'بدء إنشاء حسابات الطلاب والفصول', exact: true }).click();
  await expect(page.getByText('تم استيراد 1 من 1 طلاب.', {exact:true})).toBeVisible({timeout:30000});
  await page.getByRole('button', { name: /الفصول وكشف الطلاب/ }).click();
  await page.getByRole('button',{name:/كافة الطلاب/}).click();
  await page.getByRole('searchbox',{name:'بحث عن طالب'}).fill(email);
  const row = page.getByRole('row').filter({hasText:email});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'تعديل البيانات'}).click();
  const editor = page.getByRole('dialog',{name:'تعديل بيانات الطالب'});
  await editor.getByLabel('اسم الطالب').fill('=2+2');
  const phone = '05'+String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
  const normalizedPhone = '966'+phone.slice(1);
  await editor.getByLabel('رقم الجوال').fill(phone);
  await editor.getByRole('button',{name:'حفظ'}).click();
  await expect(row).toContainText(normalizedPhone);
  await row.getByRole('button',{name:'نقل إلى فصل'}).click();
  const move = page.getByRole('dialog',{name:'نقل الطالب'});
  await move.getByLabel('الفصل المستهدف').selectOption({label:'فصل اختبار ب'});
  await move.getByRole('button',{name:'حفظ'}).click();
  await expect(row).toContainText('فصل اختبار ب');
  await row.getByRole('button',{name:'إيقاف الحساب'}).click();
  await page.getByRole('dialog',{name:'إيقاف حساب الطالب'}).getByRole('button',{name:'تأكيد'}).click();
  await expect(row).toContainText('موقوف');
  const file = page.waitForEvent('download');
  await page.getByRole('button',{name:'تصدير كشف الطلاب'}).click();
  const csv = await readFile(await (await file).path(),'utf8');
  expect(csv).toContain(email);
  expect(csv).toContain("'=2+2");
  expect(csv).toContain('موقوف');
  const api = await page.request.get('/api/v1/schools/'+schoolId+'/students?search='+email);
  expect(api.status()).toBe(200);
  const { students } = await api.json();
  expect(students).toHaveLength(1);
  expect(students[0]).toMatchObject({name:'=2+2',phone:normalizedPhone,isActive:false,className:'فصل اختبار ب'});
  await row.getByRole('button',{name:'إعادة تنشيط الحساب'}).click();
  await page.getByRole('dialog',{name:'إعادة تنشيط حساب الطالب'}).getByRole('button',{name:'تأكيد'}).click();
  await expect(row).toContainText('نشط');
  const classResult = await page.request.get('/api/v1/schools/'+schoolId+'/classes');
  const {classes} = await classResult.json();
  const classA = classes.find((item:{name:string})=>item.name==='فصل اختبار أ').id;
  const classB = classes.find((item:{name:string})=>item.name==='فصل اختبار ب').id;
  const adminCsrf=originalCsrf;
  const adminHeaders={'X-CSRF-Token':adminCsrf,'Content-Type':'application/json'};
  const directorEmail='director-add-'+unique+'@example.invalid',directorPassword='Director'+unique;
  const directorUser=await page.request.post('/api/v1/auth/admin/users',{headers:adminHeaders,data:{name:'مدير إضافة فقط',email:directorEmail,password:directorPassword,role:'school_admin'}});
  expect(directorUser.status()).toBe(201);
  const directorId=(await directorUser.json()).user.id;
  expect((await page.request.put('/api/v1/schools/'+schoolId+'/directors/'+directorId,{headers:adminHeaders,data:{status:'active',permissions:['SCHOOL_STUDENTS_ADD']}})).status()).toBe(200);
  const director=await request.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL!}});
  try{
    expect((await director.post('/api/v1/auth/login',{data:{email:directorEmail,password:directorPassword}})).status()).toBe(200);
    const dcsrf=(await(await director.get('/api/v1/auth/csrf')).json()).csrfToken;
    const dh={'X-CSRF-Token':dcsrf,'Content-Type':'application/json'};
    const durl='/api/school-access/director/schools/'+schoolId+'/students';
    const add=(classId:string)=>director.post(durl,{headers:dh,data:{name:'Existing student',email,password:'Existing'+unique,classId}});
    expect((await add(classB)).status()).toBe(200);
    expect((await add(classA)).status()).toBe(409);
    const verify=await page.request.get('/api/v1/schools/'+schoolId+'/students?search='+email);
    expect((await verify.json()).students[0].classId).toBe(classB);
    const suspend=await page.request.patch('/api/v1/schools/'+schoolId+'/students/'+students[0].studentId+'/active',{headers:adminHeaders,data:{isActive:false}});
    expect(suspend.status()).toBe(200);
    expect((await add(classB)).status()).toBe(409);
    expect((await page.request.patch('/api/v1/schools/'+schoolId+'/students/'+students[0].studentId+'/active',{headers:adminHeaders,data:{isActive:true}})).status()).toBe(200);
    console.log('ACTUAL_DIRECTOR_ADD_DOES_NOT_GRANT_MOVE_OR_REACTIVATE');
  }finally{await director.dispose();}
  const empty = await page.request.get('/api/v1/schools/'+schoolId+'/students?classId='+classA);
  expect(empty.status()).toBe(200);
  expect((await empty.json()).total).toBe(0);
  const assigned = await page.request.get('/api/v1/schools/'+schoolId+'/students?classId='+classB+'&limit=1&page=1');
  expect(assigned.status()).toBe(200);
  expect((await assigned.json()).students[0].studentId).toBe(students[0].studentId);
  await page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();
  const foreignSchool = await createSchool(page, 'مدرسة أخرى '+unique, 'SECOND-'+unique);
  const isolated = await page.request.get('/api/v1/schools/'+foreignSchool+'/students?search='+email);
  expect(isolated.status()).toBe(200);
  expect((await isolated.json()).total).toBe(0);
  await page.getByRole('button',{name:/الفصول وكشف الطلاب/}).click();
  await page.getByRole('button',{name:'إضافة طالب',exact:true}).click();
  await expect(page.getByLabel('كلمة مرور الطالب')).toBeVisible({timeout:5000});
  await page.getByLabel('اسم الطالب الرباعي').fill('طالب يدوي');
  await page.getByLabel('البريد الإلكتروني',{exact:true}).fill('manual-'+unique+'@example.invalid');
  await page.getByLabel('كلمة مرور الطالب').fill('Manual'+unique);
  await page.getByLabel('الفصل المستهدف').selectOption({label:'فصل اختبار ب'});
  const manualCreated = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools/'+foreignSchool+'/students' && r.request().method()==='POST');
  await page.getByRole('button',{name:'تسجيل الطالب'}).click();
  const manualResponse = await manualCreated;
  expect(manualResponse.status()).toBe(201);
  const csrf = (await manualResponse.request().allHeaders())['x-csrf-token'];
  expect(csrf).toBeTruthy();
  await expect(page.getByLabel('كلمة مرور الطالب')).toHaveCount(0);
  const manual = await page.request.get('/api/v1/schools/'+foreignSchool+'/students?search=manual-'+unique);
  expect(manual.status()).toBe(200);
  expect((await manual.json()).students[0].className).toBe('فصل اختبار ب');
  // Suspended historical membership must not let the former school change
  // or disable a learner who was subsequently enrolled in another school.
  const oldStudent = students[0].studentId;
  const headers = {'X-CSRF-Token':csrf,'Content-Type':'application/json'};
  const oldBase = '/api/v1/schools/'+schoolId+'/students/'+oldStudent;
  const disabled = await page.request.patch(oldBase+'/active',{headers,data:{isActive:false}});
  expect(disabled.status()).toBe(200);
  const otherClasses = await page.request.get('/api/v1/schools/'+foreignSchool+'/classes');
  const destination = (await otherClasses.json()).classes[0].id;
  const transferred = await page.request.post('/api/v1/schools/'+foreignSchool+'/students',{headers,data:{name:'Transferred',email,password:'Transfer'+unique,classId:destination}});
  expect(transferred.status()).toBe(200);
  for (const request of [
    ()=>page.request.patch(oldBase+'/active',{headers,data:{isActive:false}}),
    ()=>page.request.patch(oldBase+'/active',{headers,data:{isActive:true}}),
    ()=>page.request.patch(oldBase,{headers,data:{name:'Changed outside school'}}),
    ()=>page.request.put(oldBase+'/class',{headers,data:{classId:classA}}),
  ]) {
    const response=await request(); expect(response.status()).toBe(409);
  }
  const transferredRoster = await page.request.get('/api/v1/schools/'+foreignSchool+'/students?search='+email);
  expect((await transferredRoster.json()).students[0]).toMatchObject({studentId:oldStudent,isActive:true,name:'=2+2',classId:destination});
  console.log('ACTUAL_PLATFORM_ADMIN_STUDENT_CONTROLS');
});
