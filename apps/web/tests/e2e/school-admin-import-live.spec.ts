import { readFile } from 'node:fs/promises';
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

test('actual school admin imports only confirmed class/learner rows and scopes credentials to the school', async ({ page, baseURL }) => {
  test.skip(process.env.SCHOOL_ADMIN_LIVE !== '1', 'requires disposable actual stack');
  test.setTimeout(120_000);
  for (const url of [baseURL, process.env.E2E_API_TARGET]) expect(['127.0.0.1', 'localhost', '[::1]']).toContain(new URL(url!).hostname);
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.locator('a[href="/admin-dashboard/schools"]').first().click();
  const unique = crypto.randomUUID();
  const schoolId = await createSchool(page, 'مدرسة تدقيق '+unique, 'AUDIT-'+unique);
  await page.getByRole('button', { name: /الفصول وكشف الطلاب/ }).click();
  for (let index=0; index<2; index++) {
    await page.getByRole('button', { name: 'فصل جديد', exact: true }).click();
    await page.getByPlaceholder('مثال: أول ثانوي / أ').fill('فصل مكرر');
    const createdClass = page.waitForResponse(r => r.url().endsWith('/classes') && r.request().method()==='POST');
    await page.getByRole('button', { name: 'إضافة الفصل', exact: true }).click();
    expect((await createdClass).status()).toBe(201);
    await expect(page.getByRole('button',{name:'إضافة الفصل',exact:true})).toHaveCount(0);
  }
  await page.getByRole('button', { name: /الاستيراد الجماعي/ }).click();
  const upload = page.getByLabel('رفع ملف الكشف');
  await expect(upload).toBeVisible({ timeout: 20_000 });
  const good = 'new-'+unique+'@example.invalid';
  const bad = 'failed-'+unique+'@example.invalid';
  const ambiguous = 'ambiguous-'+unique+'@example.invalid';
  const csv = Buffer.from('اسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\n=2+2,'+good+',فصل اختبار أ,\nطالب فصل مرفوض,'+bad+','+'X'.repeat(180)+',\nطالب فصل مكرر,'+ambiguous+',فصل مكرر,');
  await upload.setInputFiles({ name: 'school-audit.csv', mimeType: 'text/csv', buffer: csv });
  await expect(page.getByText(bad, { exact: true })).toBeVisible();
  // Pause only the transport, then allow the real write to proceed unchanged.
  let release!: () => void;
  let reached!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const called = new Promise<void>(resolve => { reached = resolve; });
  await page.route(`**/api/v1/schools/${schoolId}/students`, async route => { reached(); await hold; await route.continue(); }, { times: 1 });
  await page.getByRole('button', { name: 'بدء إنشاء حسابات الطلاب والفصول', exact: true }).click();
  await called;
  try {
    await expect(page.getByRole('button', { name: 'إلغاء الملف', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'العودة لمحفظة المدارس', exact: true })).toBeDisabled();
  } finally { release(); }
  await expect(page.getByText('تم استيراد 1 من 3 طلاب.', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'الصفوف المتعثرة' }).getByText(bad, { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'الصفوف المتعثرة' }).getByText(ambiguous, { exact: true })).toBeVisible();
  const verifyRoster = async () => {
    const response = await page.request.get(`/api/v1/schools/${schoolId}/roster?role=student&limit=100`);
    expect(response.status()).toBe(200);
    const { members } = await response.json();
    const valid = members.filter((x: { email: string }) => x.email === good);
    expect(valid).toHaveLength(1);
    expect(members.some((x: { email: string }) => x.email === bad || x.email === ambiguous)).toBe(false);
    const classesResponse = await page.request.get(`/api/v1/schools/${schoolId}/classes`);
    expect(classesResponse.status()).toBe(200);
    const { classes } = await classesResponse.json();
    expect(classes.find((c: { id: string }) => c.id === valid[0].classIds[0]).name).toBe('فصل اختبار أ');
  };
  await verifyRoster();
  await page.getByRole('button', { name: 'إعادة محاولة الصفوف المتعثرة', exact: true }).click();
  await expect(page.getByText('تم استيراد 1 من 3 طلاب.', { exact: true })).toBeVisible({ timeout: 30_000 });
  await verifyRoster();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: /تحميل بيانات الدخول/ }).click();
  const download = await file;
  const exported = await readFile(await download.path(), 'utf8');
  expect(exported).toContain(good);
  expect(exported).toContain("'=2+2");
  expect(exported).not.toContain(bad);
  expect(exported).not.toContain(ambiguous);
  await page.getByRole('button', { name: 'العودة لمحفظة المدارس', exact: true }).click();
  const foreignSchool = await createSchool(page, 'مدرسة تدقيق ثانية '+unique, 'SECOND-'+unique, true);
  expect(foreignSchool).not.toBe(schoolId);
  await page.getByRole('button', { name: /الاستيراد الجماعي/ }).click();
  await expect(upload).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(good, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /تحميل بيانات الدخول/ })).toHaveCount(0);
  expect(await upload.getAttribute('accept')).not.toContain('.xlsx');
  await upload.setInputFiles({ name: 'school.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from([80, 75, 3, 4]) });
  await expect(page.getByText('احفظ كشف Excel بصيغة CSV ثم ارفعه من جديد.', { exact: true })).toBeVisible();
  console.log('ACTUAL_SCHOOL_ADMIN_IMPORT_ROW_RETRY_SCOPE');
  console.log('ACTUAL_SCHOOL_CONTRACT_PRESET_METADATA');
});
