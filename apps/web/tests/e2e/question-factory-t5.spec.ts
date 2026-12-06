import { createHash } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';

const admin = { id: 'admin-t5-1', name: 'مدير المصنع', email: 'admin-t5@almeaa.test', role: 'admin', roles: ['admin'], emailVerified: true };

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function auth(page: Page, user: typeof admin) {
  await page.route('**/api/v1/auth/me', (r) => json(r, { user }));
  await page.route('**/api/v1/auth/csrf', (r) => json(r, { csrfToken: 'csrf-t5' }));
  await page.route('**/api/v1/notifications/**', (r) => json(r, { items: [], unreadCount: 0 }));
}

async function mockBase(page: Page) {
  await page.route('**/api/v1/taxonomy/bootstrap**', (r) =>
    json(r, {
      paths: [{ id: 'path-1', name: 'القدرات', code: 'QDR' }],
      subjects: [
        { id: 'subject-1', pathId: 'path-1', name: 'الكمي', code: 'QNT' },
        { id: 'subject-2', pathId: 'path-1', name: 'اللفظي', code: 'VRB' },
      ],
      skills: [
        { id: 'skill-main', pathId: 'path-1', subjectId: 'subject-1', kind: 'main', name: 'الجبر والمعادلات', code: 'ALG' },
        { id: 'skill-geo', pathId: 'path-1', subjectId: 'subject-1', kind: 'main', name: 'الهندسة', code: 'GEO' },
      ],
    }),
  );
  await page.route('**/api/v1/questions/collections**', (r) => json(r, { items: [] }));
  await page.route('**/api/v1/questions?**', (r) => json(r, { items: [], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/questions/import-batches', (r) =>
    json(r, { status: 'PASS', mode: 'DRY_RUN', batchId: 'BATCH_T5', requested: 1, prepared: 1, inserted: 0, questionCodes: [], issues: [], conflicts: [] }),
  );
}

function buildTwoPageMathPdf(): Buffer {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 240] /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 240] /Contents 6 0 R >>\nendobj\n',
    '5 0 obj\n<< /Length 84 >>\nstream\n0.1 0.1 0.1 rg\n20 140 260 60 re\nf\n0.1 0.3 0.7 rg\n20 30 260 60 re\nf\nendstream\nendobj\n',
    '6 0 obj\n<< /Length 84 >>\nstream\n0.1 0.5 0.2 rg\n20 140 260 60 re\nf\n0.6 0.2 0.2 rg\n20 30 260 60 re\nf\nendstream\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

test('T5(b)+T5(c): smart region detection, 15MiB guard, verified same-file PDF resume without re-upload, scope isolation, and similarity review', async ({ page }) => {
  test.setTimeout(60000);
  await auth(page, admin);
  await mockBase(page);

  const pdfA = buildTwoPageMathPdf();
  const pdfASha = createHash('sha256').update(pdfA).digest('hex');
  const pdfOther = Buffer.from('%PDF-1.4\n%different\n%%EOF\n', 'ascii');

  let sourcePresignCalls = 0;
  let cropCounter = 0;

  await page.route('**/api/v1/media/uploads/presign', (r) => {
    const body = r.request().postDataJSON() as { kind?: string; mimeType?: string; sha256?: string; sizeBytes?: number };
    if (body.kind === 'question_source_page') {
      sourcePresignCalls++;
      return json(r, {
        asset: { id: 'asset-src-pdf-1', publicUrl: '', mimeType: body.mimeType, sizeBytes: body.sizeBytes, sha256: body.sha256, version: 1, status: 'pending_upload' },
        uploadRequired: true,
        upload: { url: 'http://127.0.0.1:4173/__mock-r2/src.pdf', method: 'PUT', headers: { 'Content-Type': body.mimeType! } },
      });
    }
    cropCounter++;
    const id = `asset-crop-${cropCounter}`;
    return json(r, {
      asset: { id, publicUrl: `https://cdn.example.test/${id}.webp`, mimeType: 'image/webp', sizeBytes: body.sizeBytes, sha256: body.sha256, version: 1, status: 'pending_upload' },
      uploadRequired: true,
      upload: { url: `http://127.0.0.1:4173/__mock-r2/${id}.webp`, method: 'PUT', headers: { 'Content-Type': 'image/webp' } },
    });
  });
  await page.route('**/__mock-r2/**', (r) => r.fulfill({ status: 200, body: '' }));
  await page.route('**/api/v1/media/uploads/*/complete', (r) => {
    const id = r.request().url().split('/').slice(-2, -1)[0];
    const isSrc = id === 'asset-src-pdf-1';
    return json(r, {
      asset: {
        id,
        publicUrl: isSrc ? '' : `https://cdn.example.test/${id}.webp`,
        mimeType: isSrc ? 'application/pdf' : 'image/webp',
        sizeBytes: 120,
        sha256: isSrc ? pdfASha : 'a'.repeat(64),
        version: 1,
        status: 'active',
      },
    });
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');

  const factory = page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('MATHPDF');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('1');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');

  const cropper = page.getByTestId('question-page-cropper');

  // 1. Oversized (>15MiB) PDF fails immediately before presign
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 'too-big.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.alloc(15 * 1024 * 1024 + 8, 0x25),
  });
  await expect(cropper.getByRole('alert')).toContainText('15 ميجابايت');
  expect(sourcePresignCalls).toBe(0);

  // 2. Open valid 2-page math PDF, navigate to page 2, run Smart Region Detection
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 'math-sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfA,
  });
  const nav = cropper.getByTestId('pdf-page-navigator');
  await expect(nav).toContainText('فهرس PDF: صفحة 1 من 2');
  await nav.getByRole('button', { name: 'الصفحة التالية في PDF' }).click();
  await expect(nav).toContainText('فهرس PDF: صفحة 2 من 2');

  await cropper.getByTestId('smart-detect-regions-btn').click();
  const candBoxes = cropper.getByTestId('smart-candidate-box');
  await expect(candBoxes.first()).toBeVisible();
  expect(await candBoxes.count()).toBeGreaterThanOrEqual(2);

  // Click first candidate and crop
  await candBoxes.nth(0).click();
  await cropper.getByRole('button', { name: /قص وإضافة إلى الدفعة/ }).click();
  await expect.poll(() => cropCounter).toBe(1);
  expect(sourcePresignCalls).toBe(1);

  // 3. Scope isolation: switching to subject-2 resets manifest & does not leak subject-1 draft
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-2');
  await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue('[]');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');

  // 4. Reload, resume saved draft, test hash mismatch rejection, then re-select matching PDF & crop 2nd region without re-uploading PDF
  await page.reload();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');

  const resumeBanner = page.getByTestId('question-import-resume-banner');
  await expect(resumeBanner).toBeVisible();
  await expect(resumeBanner).toContainText('أعد اختيار ملف PDF');
  await resumeBanner.getByRole('button', { name: 'استئناف المشروع' }).click();
  await expect(page.getByTestId('question-import-reselect-pdf-prompt')).toBeVisible();

  // Wrong PDF rejected (fail closed)
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 'wrong.pdf',
    mimeType: 'application/pdf',
    buffer: pdfOther,
  });
  await expect(cropper.getByRole('alert')).toContainText('لا تطابق ملف المسودة المستأنفة');

  // Matching PDF accepted at page 2, smart-crop 2nd region without re-uploading source PDF
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 'math-sample.pdf',
    mimeType: 'application/pdf',
    buffer: pdfA,
  });
  await expect(nav).toContainText('فهرس PDF: صفحة 2 من 2');
  await cropper.getByTestId('smart-detect-regions-btn').click();
  await expect(candBoxes.nth(1)).toBeVisible();
  await candBoxes.nth(1).click();
  await cropper.getByRole('button', { name: /قص وإضافة إلى الدفعة/ }).click();
  await expect.poll(() => cropCounter).toBe(2);
  expect(sourcePresignCalls).toBe(1);

  // Review checklist works in item review panel
  const reviewPanel = page.getByTestId('question-import-item-review');
  await reviewPanel.getByRole('checkbox', { name: 'تمت المراجعة' }).first().check();
  await expect(reviewPanel).toContainText('تمت مراجعة 1 من 2');
});
