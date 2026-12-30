import {readFile} from 'node:fs/promises';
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




test('actual school handover report exports current facts instead of placeholder checkmarks',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable actual stack');test.setTimeout(120000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
 await page.locator('a[href="/admin-dashboard/schools"]').first().click();
 const unique=crypto.randomUUID();const schoolName='مدرسة التقرير '+unique;
 const created=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
 const schoolId=await createSchool(page,schoolName,'REPORT-'+unique);
 const csrf=(await(await created).request().allHeaders())['x-csrf-token'];const headers={'X-CSRF-Token':csrf,'Content-Type':'application/json'};
 const base='/api/v1/schools/'+schoolId;
 const {classes}=await(await page.request.get(base+'/classes')).json();
 expect((await page.request.post(base+'/students',{headers,data:{name:'طالب تقرير',email:'report-'+unique+'@example.invalid',password:'Report'+unique,classId:classes[0].id}})).status()).toBe(201);
 await page.getByRole('button',{name:/باقات الوصول والأكواد/}).click();
 await page.evaluate(()=>{Object.defineProperty(window,'print',{value:()=>{document.documentElement.dataset.printCalls=String(Number(document.documentElement.dataset.printCalls||'0')+1)},configurable:true})});
 await page.getByRole('button',{name:/^(طباعة التقرير|فتح تقرير التسليم)$/}).click();
 expect(await page.locator('html').getAttribute('data-print-calls')).toBeNull();
 const report=page.getByRole('region',{name:'وثيقة تسليم المدرسة'});
 await expect(report).toContainText(schoolName,{timeout:5000});
 await expect(report.getByLabel('الطلاب النشطون')).toHaveText('1');
 await expect(report.getByLabel('الفصول النشطة')).toHaveText('2');
 await expect(report.getByLabel('القيادة المدرسية')).toContainText('غير مكتمل');
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'تصدير تقرير المدرسة CSV',exact:true}).click();
 const csv=await readFile(await(await download).path(),'utf8');expect(csv).toContain(schoolName);expect(csv).toContain('"الطلاب النشطون","1"');expect(csv).toContain('"الفصول النشطة","2"');
 const preparedAt=await report.locator('time').getAttribute('datetime');
 expect(preparedAt).toBeTruthy();
 expect(csv).toContain('"أكواد التفعيل النشطة","غير مكتمل"');
 expect(csv).toContain(preparedAt!);
 await page.getByRole('button',{name:'طباعة وثيقة التسليم',exact:true}).click();
 expect(await page.locator('html').getAttribute('data-print-calls')).toBe('1');
 await page.locator('html').evaluate(el=>el.classList.add('dark'));
 await page.emulateMedia({media:'print'});
 const paper=page.locator('#school-handover-print');
 await expect(paper).toBeVisible();
 await expect(report).toBeHidden();
 await expect(paper).toContainText(schoolName);
 await expect(paper.locator('time')).toHaveAttribute('datetime',preparedAt!);
 await expect(paper).not.toContainText('طالب تقرير');
 await expect(paper).not.toContainText('report-'+unique+'@example.invalid');
 expect(await paper.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');
 expect(await paper.locator('h3').evaluate(el=>getComputedStyle(el).color)).toBe('rgb(17, 17, 17)');
 await page.pdf({path:test.info().outputPath('school-handover-only.pdf'),format:'A4',printBackground:true,preferCSSPageSize:true});
 await page.emulateMedia({media:'screen'});
 await expect(paper).toBeHidden();
 // Delay a refresh and leave that school before the old response settles.
 let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve});
 let intercepted!:()=>void;
 const requested=new Promise<void>(resolve=>{intercepted=resolve});
 await page.route('**/api/v1/schools/'+schoolId+'/contract',async route=>{intercepted();await gate;await route.continue().catch(()=>{});});
 await page.getByRole('button',{name:'تحديث التقرير',exact:true}).click();
 await requested;
 await expect(page.getByRole('button',{name:'طباعة وثيقة التسليم',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'تصدير تقرير المدرسة CSV',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();
 const newName='مدرسة التقرير الثانية '+unique;
 await createSchool(page,newName,'REPORT-SECOND-'+unique);
 release();
 await page.getByRole('button',{name:'فتح تقرير التسليم',exact:true}).click();
 await expect(report).toContainText(newName);
 await expect(report.getByLabel('الطلاب النشطون')).toHaveText('0');
 await expect(report).not.toContainText(schoolName);
 console.log('ACTUAL_SCHOOL_HANDOVER_REPORT');
 console.log('ACTUAL_SCHOOL_HANDOVER_PRINT_CURRENT_SCOPE');
});
