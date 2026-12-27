import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';

const LIVE = process.env.QF7_LIVE === '1' && process.env.QF9_LOCAL_MEDIA === '1';
const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(name + ' is required when QF7_LIVE=1');
  return value;
};

async function loginFromUi(page: Page, email: string, password: string) {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 30000 });
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(password);
  const login = page.waitForResponse((response) => response.url().includes('/api/v1/auth/login') && response.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await login).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 30000 });
}

function buildTwoPageMathPdf(): Buffer {
  const page1Stream = 'BT\n/F1 12 Tf\n24 205 Td (Q1: Solve 2x + 3 = 11) Tj\n0 -16 Td (A 2  B 4  C 6  D 8) Tj\n0 -60 Td (Q2: Area of triangle base 6 height 4) Tj\n0 -16 Td (A 10  B 12  C 14  D 24) Tj\nET\n';
  const page2Stream = 'BT\n/F1 12 Tf\n24 205 Td (Q3: Find x^2 when x = 5) Tj\n0 -16 Td (A 10  B 20  C 25  D 30) Tj\n0 -60 Td (Q4: Perimeter of square side 7) Tj\n0 -16 Td (A 14  B 21  C 28  D 49) Tj\nET\n';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '5 0 obj\n<< /Length ' + Buffer.byteLength(page1Stream, 'ascii') + ' >>\nstream\n' + page1Stream + 'endstream\nendobj\n',
    '6 0 obj\n<< /Length ' + Buffer.byteLength(page2Stream, 'ascii') + ' >>\nstream\n' + page2Stream + 'endstream\nendobj\n',
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += object;
  }
  const xrefPos = Buffer.byteLength(pdf, 'ascii');
  pdf += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
  for (let index = 1; index < offsets.length; index += 1) pdf += String(offsets[index]).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n';
  return Buffer.from(pdf, 'ascii');
}


test('canonical crop handoff archives original PDF and a verified crop with local media substitute', async ({ page }) => {
  test.skip(!LIVE, 'requires explicitly enabled isolated Go/PG/Redis/local media stack');
  test.setTimeout(120000);
  const web = new URL(required('PLAYWRIGHT_BASE_URL'));
  const api = new URL(required('E2E_API_TARGET'));
  const stub = new URL(required('QF9_LOCAL_MEDIA_URL'));
  for (const target of [web, api, stub]) {
    expect(target.protocol).toBe('http:');
    expect(target.hostname).toBe('127.0.0.1');
  }
  // Keep all real product requests, but fail closed if a deployment ever
  // returns an external object-storage URL in this disposable test.
  await page.route('**/*', async (route) => {
    const target = new URL(route.request().url());
    if (['http:', 'https:'].includes(target.protocol) && target.hostname !== '127.0.0.1') {
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  await loginFromUi(page, required('QF7_ADMIN_EMAIL'), required('QF7_PASSWORD'));
  await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('018f0000-0000-7000-a000-000000000001');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('018f0000-0000-7000-b000-000000000001');
  await page.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
  await page.getByRole('group', { name: 'عمليات مصنع الأسئلة' }).getByRole('button', { name: 'مصنع الكتب' }).click();
  let media = 0;
  let writes = 0;
  page.on('request', r => {
    if(r.url().includes('/api/v1/media/uploads/')) media++;
    if(r.url().includes('/api/v1/questions') && r.method() === 'POST') writes++;
  });
  const buf=buildTwoPageMathPdf();
  const sha=createHash('sha256').update(buf).digest('hex');
  await page.getByLabel('اختيار ملف كتاب PDF').setInputFiles({ name: 'book-sample.pdf', mimeType: 'application/pdf', buffer: buf });
  await expect(page.getByTestId('book-analysis-summary')).toContainText('4 مرشح سؤال');
  await page.getByRole('radio', { name: 'بدء القص من الصفحة 2' }).check();
  await page.getByRole('button', { name: 'فتح الاستيراد الجماعي' }).click();
  await expect(page.getByTestId('pdf-page-navigator')).toContainText('صفحة 2 من 2');
  const boxes=page.getByTestId('smart-candidate-box');
  await expect(boxes).toHaveCount(2);
  expect(media).toBe(0); expect(writes).toBe(0);
  await boxes.first().click();
  await page.getByLabel('رمز المستند').fill('QF9BPROOF');
  await page.getByLabel('الصفحة المطبوعة').fill('2');
  await page.getByLabel('الإجابة الصحيحة',{exact:true}).selectOption('2');
  await page.getByLabel('المهارة الرئيسية للاستيراد').selectOption('018f0000-0000-7000-c000-000000000001');
  await page.getByRole('button',{name:'قص وإضافة إلى الدفعة (WebP)'}).click();
  const manifest=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await expect.poll(async()=>JSON.parse(await manifest.inputValue()).length,{timeout:20000}).toBe(1);
  const row=JSON.parse(await manifest.inputValue())[0];
  expect(row.version.sourceMeta.sourcePdfSha256).toBe(sha);
  expect(row.version.sourceMeta.sourcePageArchiveSha256).toBe(sha);
  expect(row.version.sourceMeta.pdfPageIndex).toBe(2);
  expect(row.version.sourceMeta.pdfPageNumber).toBe(2);
  expect(row.version.sourceMeta.cropSha256).toBe(row.version.sourceMeta.imageHash);
  expect(row.version.correctOptionIndex).toBe(2);
  expect(media).toBe(4); expect(writes).toBe(0);
  const source=await page.request.get('/api/v1/media/assets/'+row.version.sourceMeta.sourcePageAssetId);
  const cropped=await page.request.get('/api/v1/media/assets/'+row.version.imageAssetId);
  expect(source.status()).toBe(200); expect(cropped.status()).toBe(200);
  const sourceAsset = (await source.json()).asset;
  expect(sourceAsset.sha256).toBe(sha);
  expect(sourceAsset.status).toBe('active');
  const cropAsset = (await cropped.json()).asset;
  expect(cropAsset.sha256).toBe(row.version.sourceMeta.cropSha256);
  expect(cropAsset.status).toBe('active');
  await page.getByRole('button',{name:'إغلاق صفحة القص'}).click();
  await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toContainText(sha.slice(0,10));
  await expect.poll(async()=>JSON.parse(await manifest.inputValue()).length).toBe(1);
  // Reload the actual frontend and reselect the original from the project.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('018f0000-0000-7000-a000-000000000001');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('018f0000-0000-7000-b000-000000000001');
  await page.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
  await page.getByRole('group', { name: 'عمليات مصنع الأسئلة' }).getByRole('button', { name: 'الاستيراد الجماعي' }).click();
  await expect(page.getByTestId('question-import-resume-banner')).toBeVisible();
  await page.getByRole('button',{name:'استئناف المشروع'}).click();
  await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toContainText(sha.slice(0,10));
  await page.getByTestId('question-page-cropper').locator('input[type=file]').setInputFiles({name:'book-sample.pdf',mimeType:'application/pdf',buffer:buf});
  await expect(page.getByTestId('pdf-page-navigator')).toContainText('صفحة 2 من 2');
  await page.getByTestId('smart-detect-regions-btn').click();
  await expect(boxes).toHaveCount(2);
  await boxes.nth(1).click();
  await page.getByRole('button',{name:'قص وإضافة إلى الدفعة (WebP)'}).click();
  await expect.poll(async()=>JSON.parse(await manifest.inputValue()).length,{timeout:20000}).toBe(2);
  const second=JSON.parse(await manifest.inputValue())[1];
  expect(second.version.sourceMeta.sourcePdfSha256).toBe(sha);
  expect(second.version.sourceMeta.sourcePageAssetId).toBe(row.version.sourceMeta.sourcePageAssetId);
  expect(second.version.sourceMeta.cropSha256).toBe(second.version.sourceMeta.imageHash);
  expect(media).toBe(6);
  expect(writes).toBe(0);
  const objectResponse=await page.request.get(new URL('/__qf9_media_proof',stub).toString());
  expect(objectResponse.status()).toBe(200);
  const objects=await objectResponse.json() as Array<{key:string,sha256:string,size:number}>;
  expect(objects.filter(object => object.key.startsWith('/private/'))).toEqual([{key:expect.stringContaining('.pdf'),sha256:sha,size:buf.byteLength}]);
  expect(objects.filter(object => object.key.startsWith('/public/')).map(object=>object.sha256).sort()).toEqual([row.version.sourceMeta.cropSha256,second.version.sourceMeta.cropSha256].sort());
  console.log('QF9B_LOCAL_MEDIA_PROOF', JSON.stringify({media,writes,sourceSha:sha,cropSha:row.version.sourceMeta.cropSha256,page:row.version.sourceMeta.pdfPageNumber,correctOptionIndex:row.version.correctOptionIndex}));
});
