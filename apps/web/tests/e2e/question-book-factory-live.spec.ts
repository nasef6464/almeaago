import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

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

  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) test(`admin hands off analyzed PDF, preserves scoped identity and cancels (${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    test.setTimeout(180_000);
    page.setDefaultTimeout(20_000);
    await loginFromUi(page, required('QF7_ADMIN_EMAIL'), required('QF7_PASSWORD'));
    await page.goto('/admin-dashboard/questions', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'مركز بنك الأسئلة' })).toBeVisible({ timeout: 30000 });
    await page.getByLabel('مسار فلتر الأسئلة').selectOption('018f0000-0000-7000-a000-000000000001');
    await page.getByLabel('مادة فلتر الأسئلة').selectOption('018f0000-0000-7000-b000-000000000001');
    await page.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
    const bookOperation = page.getByRole('group', { name: 'عمليات مصنع الأسئلة' }).getByRole('button', { name: 'مصنع الكتب' });
    await expect(bookOperation).toBeVisible();
    await bookOperation.click();
    await expect(page.getByRole('heading', { name: 'مصنع الكتب — تحليل PDF قبل الاستيراد' })).toBeVisible();

    let mediaUploadsDuringAnalysis = 0;
    page.on('request', (request) => { if (request.url().includes('/api/v1/media/uploads/')) mediaUploadsDuringAnalysis += 1; });
    const sourceInput = page.getByLabel('اختيار ملف كتاب PDF');
    await sourceInput.setInputFiles({ name: 'invalid.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
    await expect(page.getByRole('alert').filter({ hasText: 'تعذر تحليل ملف الكتاب' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'فتح الاستيراد الجماعي' })).toHaveCount(0);
    await sourceInput.setInputFiles({ name: 'book-sample.pdf', mimeType: 'application/pdf', buffer: buildTwoPageMathPdf() });
    const summary = page.getByTestId('book-analysis-summary');
    await expect(summary).toBeVisible({ timeout: 60000 });
    await expect(summary).toContainText('2 صفحة');
    await expect(summary).toContainText('4 مرشح سؤال');
    await expect(page.getByRole('list', { name: 'صفحات الكتاب المحللة' }).getByRole('listitem').filter({ hasText: 'الصفحة 1' })).toContainText('2 مرشح');
    await expect(page.getByRole('list', { name: 'صفحات الكتاب المحللة' }).getByRole('listitem').filter({ hasText: 'الصفحة 2' })).toContainText('2 مرشح');
    expect(mediaUploadsDuringAnalysis).toBe(0);
    await page.screenshot({ path: testInfo.outputPath('qf9-book-analysis.png'), fullPage: true });
    await page.getByRole('radio', { name: 'بدء القص من الصفحة 2' }).check();
    await page.getByRole('button', { name: 'فتح الاستيراد الجماعي' }).click();
    await expect(page.getByRole('region', { name: 'استيراد الأسئلة' })).toBeVisible();
    const navigator = page.getByTestId('pdf-page-navigator');
    await expect(navigator).toContainText('صفحة 2 من 2');
    await expect(navigator).toContainText(createHash('sha256').update(buildTwoPageMathPdf()).digest('hex').slice(0, 10));
    await expect(page.getByTestId('smart-candidate-box')).toHaveCount(2);
    await expect(page.getByLabel('صفحة PDF', { exact: true })).toHaveValue('2');
    await page.getByLabel('دقة تصيير PDF').selectOption('3');
    await expect(page.getByTestId('smart-candidate-box')).toHaveCount(2);
    await page.getByTestId('smart-candidate-box').first().click();
    expect(Number(await page.getByLabel('عرض القص').inputValue())).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'الصفحة السابقة في PDF' }).click();
    await expect(navigator).toContainText('صفحة 1 من 2');
    await expect(page.getByTestId('smart-candidate-box')).toHaveCount(2);
    // The handoff never creates a question or uploads media before explicit crop.
    await page.getByRole('button', { name: 'قص وإضافة إلى الدفعة (WebP)' }).click();
    await expect(page.getByTestId('question-page-cropper')).toContainText('حدّد الإجابة الصحيحة الافتراضية');
    expect(mediaUploadsDuringAnalysis).toBe(0);
    const draftText = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('qbank_import_draft_v1:')).map((key) => localStorage.getItem(key)).join(''));
    expect(draftText).toContain(createHash('sha256').update(buildTwoPageMathPdf()).digest('hex'));
    expect(draftText).not.toContain('Q1: Solve');
    expect(draftText).not.toContain('%PDF-1.4');
    await page.screenshot({ path: testInfo.outputPath('qf9-crop-handoff.png'), fullPage: true });

    // Scope changes must detach the file and not reopen it across subjects.
    await page.getByLabel('مسار فلتر الأسئلة').selectOption('');
    await expect(navigator).toHaveCount(0);
    await page.getByLabel('مسار فلتر الأسئلة').selectOption('018f0000-0000-7000-a000-000000000001');
    await page.getByLabel('مادة فلتر الأسئلة').selectOption('018f0000-0000-7000-b000-000000000001');
    await expect(navigator).toHaveCount(0);
    await expect(page.getByTestId('question-import-resume-banner')).toBeVisible();
    // A new analyzed book must not silently replace the matching stored project.
    await bookOperation.click();
    const different = Buffer.from(buildTwoPageMathPdf());
    different[different.indexOf('Solve')] = 'X'.charCodeAt(0);
    await sourceInput.setInputFiles({ name: 'different.pdf', mimeType: 'application/pdf', buffer: different });
    await expect(summary).toContainText('2 صفحة');
    await page.getByRole('button', { name: 'فتح الاستيراد الجماعي' }).click();
    await expect(page.getByText('يوجد مشروع محفوظ. اختر استئنافه أو مسحه قبل فتح الكتاب المحلل.')).toBeVisible();
    await expect(navigator).toHaveCount(0);
    await page.getByRole('button', { name: 'استئناف المشروع' }).click();
    await expect(page.getByText('الكتاب المختار مختلف عن ملف المسودة المستأنفة. لن يُستبدل الأصل.')).toBeVisible();
    await page.getByRole('button', { name: 'إلغاء نقل الكتاب' }).click();
    await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toBeVisible();
    const cropFile = page.getByTestId('question-page-cropper').locator('input[type=file]');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/m9sAAAAASUVORK5CYII=', 'base64');
    await cropFile.setInputFiles({ name: 'wrong-format.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByTestId('question-page-cropper')).toContainText('لا تطابق ملف المسودة المستأنفة');
    await expect(page.getByAltText('معاينة صفحة الأسئلة للقص')).toHaveCount(0);
    await cropFile.setInputFiles({ name: 'same-filename.pdf', mimeType: 'application/pdf', buffer: different });
    await expect(page.getByTestId('question-page-cropper')).toContainText('لا تطابق ملف المسودة المستأنفة');
    await expect(navigator).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'مسح مشروع PDF الفارغ' })).toBeVisible();
    // Cancel a matching PDF in flight without releasing the persisted source fence.
    await page.getByLabel('معرف دفعة الاستيراد').fill('QF9B-LOCAL-RESUME');
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      File.prototype.arrayBuffer = async function () {
        if (this.name === 'slow-resume.pdf') await new Promise((resolve) => setTimeout(resolve, 1200));
        return read.call(this);
      };
    });
    await cropFile.setInputFiles({ name: 'slow-resume.pdf', mimeType: 'application/pdf', buffer: buildTwoPageMathPdf() });
    await page.getByRole('button', { name: 'إغلاق صفحة القص' }).click();
    await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toBeVisible();
    await expect(navigator).toHaveCount(0);
    await cropFile.setInputFiles({ name: 'book-sample.pdf', mimeType: 'application/pdf', buffer: buildTwoPageMathPdf() });
    await expect(navigator).toContainText('صفحة 1 من 2');
    await page.getByRole('button', { name: 'إغلاق صفحة القص' }).click();
    await expect(navigator).toHaveCount(0);
    await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toBeVisible();
    await expect(page.getByLabel('معرف دفعة الاستيراد')).toHaveValue('QF9B-LOCAL-RESUME');
    const preserved = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('qbank_import_draft_v1:')).map((key) => localStorage.getItem(key)).join(''));
    expect(preserved).toContain(createHash('sha256').update(buildTwoPageMathPdf()).digest('hex'));
    await expect(page.getByRole('button', { name: 'مسح مشروع PDF الفارغ' })).toHaveCount(0);
    // The existing deliberate discard action (not closing the preview) removes the source fence.
    await bookOperation.click();
    await page.getByRole('group', { name: 'عمليات مصنع الأسئلة' }).getByRole('button', { name: 'الاستيراد الجماعي' }).click();
    await expect(page.getByTestId('question-import-resume-banner')).toBeVisible();
    await page.getByRole('button', { name: 'مسح المسودة', exact: true }).click();
    await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toHaveCount(0);
    await cropFile.setInputFiles({ name: 'now-allowed.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByAltText('معاينة صفحة الأسئلة للقص')).toBeVisible();
    await page.getByRole('button', { name: 'إغلاق صفحة القص' }).click();
    expect(mediaUploadsDuringAnalysis).toBe(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await writeFile(testInfo.outputPath('qf9-book-analysis-result.json'), JSON.stringify({
      fileName: 'book-sample.pdf', pageCount: 2, candidateCount: 4, pagesWithCandidates: 2,
      mediaUploadsDuringAnalysis, importPanelOpened: true, selectedPageHandoff: 2, scopeDetached: true, matchRequiredOnResume: true, closedWithoutUploads: true,
    }, null, 2));
  });
});
