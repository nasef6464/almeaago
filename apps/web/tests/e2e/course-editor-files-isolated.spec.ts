import { test, expect } from '@playwright/test';

test('admin adds file URL, handles save failure and sees it after reload', async ({ page }) => {
  test.setTimeout(180_000);
  let writes=0;
  let course:any = { id:'course-1',pathId:'path-1',subjectId:'sub-1',title:'دورة تجريبية',description:'',instructorName:'',durationMinutes:0,level:'beginner',ownerType:'platform',ownerUserId:'',ownerSchoolId:'',assignedTeacherId:'',revenueSharePercentage:0,workflowStatus:'draft',revision:1,isVisible:true,dripContentEnabled:false,certificateEnabled:false,thumbnailAssetId:'',presentation:{files:[]},skillIds:['skill-1'] };
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full', route => route.fulfill({json:{paths:[{id:'path-1',code:'p',name:'مسار'}],subjects:[{id:'sub-1',pathId:'path-1',code:'s',name:'مادة'}],skills:[{id:'skill-1',subjectId:'sub-1',code:'k',name:'مهارة'}]}}));
  await page.route('**/api/v1/courses/course-1/modules', route => route.fulfill({json:{modules:[]}}));
  await page.route('**/api/v1/lessons?*', route => route.fulfill({json:{items:[],hasMore:false}}));
  await page.route('**/api/v1/assessments?*', route => route.fulfill({json:{items:[],hasMore:false}}));
  await page.route('**/api/v1/courses/course-1', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:{course}});
    writes++;
    const input = route.request().postDataJSON();
    expect(input.presentation.files[0]).toMatchObject({title:'مذكرة حقيقية',url:'https://example.test/notes.pdf',access:'free_preview'});
    if (writes === 1) return route.fulfill({status:503,json:{message:'تعذر الحفظ مؤقتًا'}});
    course = {...course,...input,revision:2};
    return route.fulfill({json:{course}});
  });
  await page.goto('/tests/e2e/fixtures/course-editor-files.html');
  await page.getByRole('button',{name:/ملفات الدورة/}).click();
  await page.getByLabel('اسم الملف / المذكرة *').fill('مذكرة حقيقية');
  await page.getByLabel('رابط الملف *').fill('https://example.test/notes.pdf');
  await page.getByRole('button',{name:'إضافة ملف'}).click();
  await expect(page.getByText('مذكرة حقيقية')).toBeVisible();
  await page.getByRole('button',{name:'حفظ الملفات'}).click();
  await expect(page.getByText('تعذر الحفظ مؤقتًا')).toBeVisible();
  await page.getByRole('button',{name:'حفظ الملفات'}).click();
  await expect(page.getByText('تم حفظ إعدادات الدورة.')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:/ملفات الدورة/}).click();
  await expect(page.getByText('مذكرة حقيقية')).toBeVisible();
  expect(writes).toBe(2);
  await page.route('**/api/v1/auth/me', route => route.fulfill({json:{user:{id:'student-1',name:'طالب',role:'student',roles:['student'],status:'active'}}}));
  await page.route('**/api/v1/learning-spaces/courses/course-1', route => route.fulfill({json:{course:{...course,modules:[],access:{allowed:true,configured:true,reason:'free_product'}}}}));
  await page.goto('/course/course-1?tab=files', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', {name:'تحميل مذكرة حقيقية'})).toHaveAttribute('href','https://example.test/notes.pdf',{timeout:60_000});
});

test('course details offers authenticated downloads for uploaded assets without exposing locked files', async ({ page }) => {
  test.setTimeout(120_000);
  let signedIn = true;
  let allowed = true;
  const files = [
    { id: 'file-preview', title: 'ملف معاينة مرفوع', access: 'free_preview', assetId: 'preview-asset' },
    { id: 'file-paid', title: 'ملف مدفوع مرفوع', access: 'enrolled_paid', assetId: 'paid-asset' },
    { id: 'file-link', title: 'رابط خارجي', access: 'free_preview', url: 'https://example.test/notes.pdf' },
  ];
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { user: signedIn ? { id: 'student-1', name: 'طالب', role: 'student', roles: ['student'], status: 'active' } : null } }));
  await page.route('**/api/v1/learning-spaces/courses/course-asset-qa', route => route.fulfill({ json: {
    course: { id: 'course-asset-qa', title: 'دورة الملفات المرفوعة', pathId: 'path-1', subjectId: 'sub-1', modules: [],
      access: { configured: true, allowed, reason: allowed ? 'account_entitlement' : 'paid_required' },
      presentation: { files: files.map(file => file.access === 'enrolled_paid' && !allowed ? { ...file, assetId: undefined } : file) },
    },
  } }));
  await page.route('**/api/v1/content/homepage-settings', route => route.fulfill({ json: {} }));
  await page.route('**/api/v1/content/platform-font-settings', route => route.fulfill({ json: {} }));
  await page.goto('/course/course-asset-qa?tab=files', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('ملف معاينة مرفوع', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('link', { name: 'تحميل ملف معاينة مرفوع' })).toHaveAttribute('href', '/api/v1/learning-spaces/courses/course-asset-qa/files/preview-asset/download');
  await expect(page.getByRole('link', { name: 'تحميل ملف مدفوع مرفوع' })).toHaveAttribute('href', '/api/v1/learning-spaces/courses/course-asset-qa/files/paid-asset/download');
  await expect(page.getByRole('link', { name: 'تحميل رابط خارجي' })).toHaveAttribute('href', 'https://example.test/notes.pdf');

  signedIn = false;
  allowed = false;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText('ملف معاينة مرفوع', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('سجّل الدخول لتحميل الملف', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'تحميل ملف مدفوع مرفوع' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'تحميل ملف معاينة مرفوع' })).toHaveCount(0);
});
