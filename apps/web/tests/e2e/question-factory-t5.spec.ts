import { createHash } from 'node:crypto';
import { expect, test, type Page, type Route } from '@playwright/test';

const admin = { id: 'admin-t5-1', name: 'مدير المصنع', email: 'admin-t5@almeaa.test', role: 'admin', roles: ['admin'], emailVerified: true };
const adminTwo = { id: 'admin-t5-2', name: 'مدير ثانٍ', email: 'admin-t5-2@almeaa.test', role: 'admin', roles: ['admin'], emailVerified: true };
type ImportBatchBody = {
  dryRun?: boolean;
  items?: Array<{ version?: { sourceMeta?: { learnerPresentation?: Record<string, unknown> }; text?: string; options?: Array<{text:string;assetId:string}>; explanation?:string;hint?:string;solvingStrategy?:string } }>;
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function auth(page: Page, userRef: { current: typeof admin }) {
  await page.route('**/api/v1/auth/me', (r) => json(r, { user: userRef.current }));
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
  await page.route('**/api/v1/taxonomy/admin/bootstrap', (r) => json(r, {
    snapshot: 'TAX-SNAPSHOT-T5',
    paths: [{ id: 'path-1', name: 'القدرات', code: 'QDR', status: 'active' }],
    levels: [],
    subjects: [
      { id: 'subject-1', pathId: 'path-1', name: 'الكمي', code: 'QNT', status: 'active' },
      { id: 'subject-2', pathId: 'path-1', name: 'اللفظي', code: 'VRB', status: 'active' },
    ],
    skills: [
      { id: 'skill-main', pathId: 'path-1', subjectId: 'subject-1', kind: 'main', name: 'الجبر والمعادلات', code: 'ALG', status: 'active' },
      { id: 'skill-geo', pathId: 'path-1', subjectId: 'subject-1', kind: 'main', name: 'الهندسة', code: 'GEO', status: 'active' },
    ],
  }));
  await page.route('**/api/v1/questions/collections**', (r) => json(r, { items: [] }));
  await page.route('**/api/v1/questions?**', (r) => json(r, { items: [], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/questions/import-batches', (r) =>
    json(r, { status: 'PASS', mode: 'DRY_RUN', batchId: 'BATCH_T5', requested: 1, prepared: 1, inserted: 0, questionCodes: [], issues: [], conflicts: [] }),
  );
}

function buildTwoPageMathPdf(): Buffer {
  const page1Stream =
    'BT\n/F1 12 Tf\n24 205 Td (Q1: Solve 2x + 3 = 11) Tj\n0 -16 Td (A 2  B 4  C 6  D 8) Tj\n0 -60 Td (Q2: Area of triangle base 6 height 4) Tj\n0 -16 Td (A 10  B 12  C 14  D 24) Tj\nET\n';
  const page2Stream =
    'BT\n/F1 12 Tf\n24 205 Td (Q3: Find x^2 when x = 5) Tj\n0 -16 Td (A 10  B 20  C 25  D 30) Tj\n0 -60 Td (Q4: Perimeter of square side 7) Tj\n0 -16 Td (A 14  B 21  C 28  D 49) Tj\nET\n';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(page1Stream, 'ascii')} >>\nstream\n${page1Stream}endstream\nendobj\n`,
    `6 0 obj\n<< /Length ${Buffer.byteLength(page2Stream, 'ascii')} >>\nstream\n${page2Stream}endstream\nendobj\n`,
    '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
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

test('T5(b)+T5(c)+T5(d): real math PDF layout, keyed actor/scope isolation, bank similarity, bulk & AI Context review', async ({ page }) => {
  test.setTimeout(90000);
  const currentUser = { current: admin };
  await auth(page, currentUser);
  await mockBase(page);

  let bankSimCalls = 0;
  let failNextSim = true;
  let capturedFirstDHash = '';
  let workflowStatusState = 'pending_review';
  const importBodies: ImportBatchBody[] = [];
  await page.route('**/api/v1/questions/import-similarity-candidates**', (r) => {
    bankSimCalls++;
    if (failNextSim) {
      failNextSim = false;
      return json(r, { message: 'db timeout' }, 500);
    }
    const url = new URL(r.request().url());
    const offset = Number(url.searchParams.get('offset') || '0');
    if (offset === 0) {
      const filler = Array.from({ length: 100 }, (_, i) => ({
        questionId: `q-fill-${i}`,
        questionCode: `QDR-QNT-OLD-P001-Q${String(i + 1).padStart(2, '0')}`,
        dhash: 'ffffffffffffffff',
      }));
      return json(r, {
        items: filler,
        totalQuestions: 116,
        withDHashCount: 101,
        missingDHashCount: 15,
        scannedCount: 100,
        hasMore: true,
        nextOffset: 100,
      });
    }
    return json(r, {
      items: capturedFirstDHash
        ? [{ questionId: 'q-existing-old', questionCode: 'QDR-QNT-OLD-P001-Q01', dhash: capturedFirstDHash }]
        : [],
      totalQuestions: 116,
      withDHashCount: 101,
      missingDHashCount: 15,
      scannedCount: 101,
      hasMore: false,
      nextOffset: 101,
    });
  });
  await page.route('**/api/v1/questions/coverage**', (r) =>
    json(r, {
      questionsTotal: 10,
      approved: workflowStatusState === 'approved' ? 8 : 7,
      pendingReview: workflowStatusState === 'pending_review' ? 2 : 1,
      unlinked: 0,
      mainSkillCoverage: 2,
      subSkillCoverage: 0,
      skills: [],
      skillPage: 1,
      skillLimit: 50,
      skillsHasMore: false,
    }),
  );
  await page.route('**/api/v1/questions/import-batches', (r) => {
    const body = r.request().postDataJSON() as ImportBatchBody & { batchId?: string };
    importBodies.push(body);
    if (body.dryRun) {
      return json(r, { status: 'PASS', mode: 'DRY_RUN', batchId: body.batchId, requested: 2, prepared: 2, inserted: 0, questionCodes: ['QDR-QNT-MATHPDF-P001-Q01', 'QDR-QNT-MATHPDF-P001-Q02'], issues: [], conflicts: [] });
    }
    return json(r, { status: 'IMPORTED', mode: 'WRITE', batchId: body.batchId, requested: 2, prepared: 2, inserted: 2, questionCodes: ['QDR-QNT-MATHPDF-P001-Q01', 'QDR-QNT-MATHPDF-P001-Q02'], issues: [], conflicts: [] }, 201);
  });
  await page.route('**/api/v1/questions/import-batches/*', (r) =>
    json(r, {
      batch: {
        batchId: 'BATCH_MATHPDF_P001',
        status: 'imported',
        requestedCount: 2,
        insertedCount: 2,
        createdAt: '2026-12-06T12:00:00Z',
        questions: [
          { ID: 'q-imp-1', QuestionCode: 'QDR-QNT-MATHPDF-P001-Q01', WorkflowStatus: workflowStatusState },
        ],
      },
    }),
  );
  await page.route('**/api/v1/questions/q-imp-1/staff', (r) => {
    const stored = importBodies.findLast(body => body.dryRun === false)?.items?.[0]?.version;
    if (!stored) return json(r, {message:'Missing imported version fixture'},404);
    return json(r, { question: { id: 'q-imp-1', currentVersion: 1, pathCode:'QDR', workflowStatus: workflowStatusState,
      version: { ...stored, version:1, text:stored.text ?? '' },
      options: (stored.options ?? []).map((option,index)=>({...option,index})),
      learnerPresentation: stored.sourceMeta?.learnerPresentation,
    } });
  });
  await page.route('**/api/v1/questions/q-imp-1/workflow', (r) => {
    const body = r.request().postDataJSON() as { status: string };
    workflowStatusState = body.status;
    return json(r, { question: { id: 'q-imp-1', currentVersion: 1, workflowStatus: workflowStatusState } });
  });
  await page.route('**/api/v1/media/assets/*', (r) =>
    json(r, {
      asset: {
        id: 'asset-crop-1',
        publicUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
    }),
  );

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
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');

  const factory = page.getByTestId('question-import-media-factory');
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toHaveValue('arabic');
  await expect(factory.getByLabel('اتجاه رياضيات الدفعة')).toHaveValue('rtl');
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

  // 3. Scope + Actor isolation: verify stored namespace in localStorage is NOT overwritten when switching scopes or actors
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-2');
  await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue('[]');
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toHaveValue('arabic');
  // Qudurat verbal follows the qudurat rule: Arabic labels and RTL math.
  await expect(factory.getByLabel('اتجاه رياضيات الدفعة')).toHaveValue('rtl');
  const storedSubj1 = await page.evaluate(() => window.localStorage.getItem('qbank_import_draft_v1:admin-t5-1:path-1:subject-1:all'));
  expect(storedSubj1).toBeTruthy();
  expect(JSON.parse(storedSubj1!).text).toContain('MATHPDF');
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill('[{"questionCode":"VRB-TMP"}]');
  const storedSubj2 = await page.evaluate(() => window.localStorage.getItem('qbank_import_draft_v1:admin-t5-1:path-1:subject-2:all'));
  expect(storedSubj2).toContain('VRB-TMP');

  // Actor 2 does not see Actor 1's subject-1 draft
  currentUser.current = adminTwo;
  await page.reload();
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await expect(page.getByTestId('question-import-resume-banner')).toBeHidden();
  currentUser.current = admin;

  // 4. Reload, resume saved draft, test hash mismatch rejection, then re-select matching PDF & crop 2nd region without re-uploading PDF
  await page.reload();
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toHaveValue('arabic');
  await expect(factory.getByLabel('اتجاه رياضيات الدفعة')).toHaveValue('rtl');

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

  // T5(d): Check similarity failure/retry + bounded paginated >100 candidate scan, canonical aiContext, visual preview & T5(e) workflow
  const parsedBeforeSim = JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  capturedFirstDHash = parsedBeforeSim[0].version.sourceMeta.dhash;
  await page.getByTestId('check-bank-similarity-btn').click();
  await expect(page.getByRole('alert').filter({hasText:'تعذر فحص التشابه'})).toContainText('تعذر فحص التشابه');
  await expect(page.getByTestId('check-bank-similarity-btn')).toContainText('إعادة فحص التشابه');

  await page.getByTestId('check-bank-similarity-btn').click();
  await expect.poll(() => bankSimCalls).toBe(3); // 1 failed + 2 paginated pages (>100 candidates)
  await expect(page.getByTestId('check-bank-similarity-btn')).toContainText('تم فحص 101 من أصل 101 ببصمة dHash (15 بدون dHash)');
  await expect(page.getByTestId('bank-similarity-badge-0')).toContainText('QDR-QNT-OLD-P001-Q01');

  const reviewPanel = page.getByTestId('question-import-item-review');
  await reviewPanel.getByRole('checkbox', { name: 'جاهز للمراجعة' }).first().check();
  await expect(reviewPanel).toContainText('جاهز للمراجعة 1 من 2 (لا يُعد اعتمادًا أكاديميًا)');

  // Bulk difficulty edit invalidates the review mark for edited items without altering correctOptionIndex
  const bulkBar = page.getByTestId('question-import-bulk-bar');
  await bulkBar.getByLabel('تطبيق الصعوبة جماعيًا').selectOption('hard');
  await bulkBar.getByRole('button', { name: 'تطبيق الصعوبة' }).click();
  await expect(reviewPanel).toContainText('جاهز للمراجعة 0 من 2');

  // Inline canonical AI Context & visual preview preserves original imageAssetId & cropRect
  await page.getByTestId('toggle-ai-context-0').click();
  const aiEditor = page.getByTestId('ai-context-editor-0');
  await expect(aiEditor).toBeVisible();
  await expect(aiEditor.locator('img')).toBeVisible();
  await aiEditor.getByLabel('النص المقروء (aiContext.readableText)').fill('أوجد قيمة س إذا كان 2س + 3 = 11');
  await aiEditor.getByLabel('وصف الرسم / الشكل (aiContext.visualDescription)').fill('معادلة خطية');
  await aiEditor.getByLabel('قراءة الصوت (aiContext.speechText)').fill('اثنان سين زائد ثلاثة يساوي أحد عشر');
  await aiEditor.getByLabel('مهارة ثانوية للسؤال 1').selectOption('skill-geo');
  await aiEditor.getByLabel('الشرح المقترح في المسودة (غير معتمد أكاديميًا)').fill('بطرح 3 ثم القسمة على 2 نحصل على س = 4');

  const updatedManifest = JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  expect(updatedManifest[0].version.imageAssetId).toBe('asset-crop-1');
  expect(updatedManifest[0].version.difficulty).toBe('hard');
  expect(updatedManifest[0].version.correctOptionIndex).toBe(1);
  expect(updatedManifest[0].version.aiContext.readableText).toBe('أوجد قيمة س إذا كان 2س + 3 = 11');
  expect(updatedManifest[0].version.aiContext.visualDescription).toBe('معادلة خطية');
  expect(updatedManifest[0].version.aiContext.speechText).toBe('اثنان سين زائد ثلاثة يساوي أحد عشر');
  expect(updatedManifest[0].version.skillLinks).toEqual([
    { skillId: 'skill-main', relationType: 'main' },
    { skillId: 'skill-geo', relationType: 'secondary' },
  ]);

  // T5(e): Dry-run -> Write -> pending_review default -> rejected with reason -> pending_review -> direct admin approval
  await page.getByRole('button', { name: 'فحص الدفعة قبل الاستيراد' }).click();
  await expect(page.getByRole('button', { name: 'استيراد الدفعة للمراجعة' })).toBeEnabled();
  const defaultBody = importBodies.at(-1)!;
  expect(defaultBody.items?.[0]?.version?.sourceMeta?.learnerPresentation).toMatchObject({ optionLabelStyle: 'arabic', mathDirection: 'rtl' });

  // The owner-defined Qudurat path convention is fixed, but a numeric-style batch change invalidates the prior dry run.
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toBeDisabled();
  await expect(factory.getByLabel('اتجاه رياضيات الدفعة')).toBeDisabled();
  await factory.getByLabel('شكل أرقام الدفعة').selectOption('preserve');
  await expect(page.getByRole('button', { name: 'استيراد الدفعة للمراجعة' })).toBeDisabled();
  await page.getByRole('button', { name: 'فحص الدفعة قبل الاستيراد' }).click();
  await expect(page.getByRole('button', { name: 'استيراد الدفعة للمراجعة' })).toBeEnabled();
  const overriddenBody = importBodies.at(-1)!;
  expect(overriddenBody.items).toHaveLength(2);
  for (const item of overriddenBody.items ?? []) {
    expect(item.version?.sourceMeta?.learnerPresentation).toMatchObject({ optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle:'preserve' });
  }
  await page.getByRole('button', { name: 'استيراد الدفعة للمراجعة' }).click();

  const handoff = page.getByTestId('batch-workflow-handoff');
  await expect(handoff).toBeVisible();
  const row = handoff.getByTestId('batch-workflow-row-QDR-QNT-MATHPDF-P001-Q01');
  await expect(row).toContainText('pending_review');
  await expect(row.getByRole('button', { name: 'تقديم للمراجعة' })).toHaveCount(0);
  await row.getByLabel('ملاحظة مراجعة QDR-QNT-MATHPDF-P001-Q01').fill('يرجى توضيح الخطوة الأولى');
  await row.getByRole('button', { name: 'إرجاع للتعديل' }).click();
  await expect(row).toContainText('rejected');
  await expect(row.getByRole('button', { name: 'اعتماد مباشر' })).toHaveCount(0);
  await row.getByRole('button', { name: 'تقديم للمراجعة' }).click();
  await expect(row).toContainText('pending_review');
  await row.getByRole('button', { name: 'اعتماد مباشر' }).click();
  await expect(row).toContainText('approved');
  await expect(page.getByTestId('batch-coverage-gaps')).toContainText('المعتمد 8');
});
