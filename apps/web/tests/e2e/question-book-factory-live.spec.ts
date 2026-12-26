import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const LIVE = process.env.QF7_LIVE === '1';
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

test.describe('QF-9 live book-factory PDF analysis', () => {
  test.skip(!LIVE, 'requires isolated Go API + PostgreSQL + Redis and QF7_LIVE=1');

  test('admin opens book factory, analyses a two-page PDF locally and opens existing import', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    page.setDefaultTimeout(20_000);
    await loginFromUi(page, required('QF7_ADMIN_EMAIL'), required('QF7_PASSWORD'));
    await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible({ timeout: 30000 });
    await page.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
    const bookOperation = page.getByRole('group', { name: 'عمليات مصنع الأسئلة' }).getByRole('button', { name: 'مصنع الكتب' });
    await expect(bookOperation).toBeVisible();
    await bookOperation.click();
    await expect(page.getByRole('heading', { name: 'مصنع الكتب — تحليل PDF قبل الاستيراد' })).toBeVisible();

    let mediaUploadsDuringAnalysis = 0;
    page.on('request', (request) => { if (request.url().includes('/api/v1/media/uploads/')) mediaUploadsDuringAnalysis += 1; });
    await page.getByLabel('اختيار ملف كتاب PDF').setInputFiles({ name: 'book-sample.pdf', mimeType: 'application/pdf', buffer: buildTwoPageMathPdf() });
    const summary = page.getByTestId('book-analysis-summary');
    await expect(summary).toBeVisible({ timeout: 60000 });
    await expect(summary).toContainText('2 صفحة');
    await expect(summary).toContainText('4 مرشح سؤال');
    await expect(page.getByRole('list', { name: 'صفحات الكتاب المحللة' }).getByRole('listitem').filter({ hasText: 'الصفحة 1' })).toContainText('2 مرشح');
    await expect(page.getByRole('list', { name: 'صفحات الكتاب المحللة' }).getByRole('listitem').filter({ hasText: 'الصفحة 2' })).toContainText('2 مرشح');
    expect(mediaUploadsDuringAnalysis).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('qf9-book-analysis.png'), fullPage: true });
    await page.getByRole('button', { name: 'فتح الاستيراد الجماعي' }).click();
    await expect(page.getByRole('region', { name: 'استيراد الأسئلة' })).toBeVisible();
    await writeFile(testInfo.outputPath('qf9-book-analysis-result.json'), JSON.stringify({
      fileName: 'book-sample.pdf', pageCount: 2, candidateCount: 4, pagesWithCandidates: 2,
      mediaUploadsDuringAnalysis, importPanelOpened: true,
    }, null, 2));
  });
});
