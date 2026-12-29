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




test('actual school class rename archive and restore retains learner account without regranting links',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();
 const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,'مدرسة الفصول '+unique,'CLS-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const {classes}=await(await page.request.get(base+'/classes')).json();const cls=classes.find((c:{name:string})=>c.name==='فصل اختبار أ');
 const email='class-'+unique+'@example.invalid';
 expect((await page.request.post(base+'/students',{headers,data:{name:'طالب الفصل',email,password:'Class'+unique,classId:cls.id}})).status()).toBe(201);
 await page.getByRole('button',{name:/الفصول وكشف الطلاب/}).click();
 await page.getByRole('button',{name:'فصل اختبار أ',exact:true}).click();
 await page.getByRole('button',{name:'تعديل الفصل',exact:true}).click({timeout:5000});
 const edit=page.getByRole('dialog',{name:'تعديل الفصل'});
 await edit.getByLabel('اسم الفصل').fill('فصل جديد الاسم');await edit.getByRole('button',{name:'حفظ',exact:true}).click();
 await expect(edit).toHaveCount(0);
 await expect(page.getByRole('button',{name:'فصل جديد الاسم',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'فصل جديد الاسم',exact:true}).click();
 await page.getByRole('button',{name:'أرشفة الفصل',exact:true}).click();
 await page.getByRole('dialog',{name:'أرشفة الفصل'}).getByRole('button',{name:'تأكيد',exact:true}).click();
 await expect(page.getByRole('button',{name:'فصل جديد الاسم',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:/كافة الطلاب/}).click();
 await expect(page.getByRole('row').filter({hasText:email})).toContainText('بدون فصل');
 await page.getByRole('button',{name:'الفصول المؤرشفة',exact:true}).click();
 await page.getByRole('button',{name:'إعادة فتح الفصل',exact:true}).click();
 await page.getByRole('dialog',{name:'إعادة فتح الفصل'}).getByRole('button',{name:'تأكيد',exact:true}).click();
 await expect(page.getByRole('button',{name:'فصل جديد الاسم',exact:true})).toBeVisible();
 const roster=await page.request.get(base+'/students?search='+email);
 expect((await roster.json()).students[0]).toMatchObject({isActive:true,classId:null});
 console.log('ACTUAL_SCHOOL_CLASS_LIFECYCLE');
});
