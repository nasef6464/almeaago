import crypto from 'node:crypto';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { validateMediaStack, startOwnedRedis } from './courses-media-local-stack.mjs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(WEB_DIR, '../..');

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('courses-media-real-stack.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18089';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14182';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const { redisPort: REDIS_PORT, r2Port: R2_PORT } = validateMediaStack(process.env);

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium, request: playwrightRequest } = require('@playwright/test');

let redis, r2Server, apiProc, viteProc, browser;
try {
  redis = await startOwnedRedis(process.env.E2E_REDIS_BIN, REDIS_PORT);
const r2Objects = new Map();
r2Server = http.createServer((req, res) => {
  const parsed = new URL(req.url || '/', `http://127.0.0.1:${R2_PORT}`);
  const key = parsed.pathname;
  // The local object-store substitute permits the exact isolated web origin
  // so the real browser upload path exercises presign, PUT and completion.
  if (req.headers.origin === WEB_URL) {
    res.setHeader('Access-Control-Allow-Origin', WEB_URL);
    res.setHeader('Access-Control-Allow-Methods', 'PUT, GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'content-type,x-amz-meta-sha256,cache-control');
  }
  if (req.method === 'OPTIONS') { res.writeHead(req.headers.origin === WEB_URL ? 204 : 403); res.end(); return; }
  if (req.method === 'PUT') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      const actualSha = crypto.createHash('sha256').update(body).digest('hex');
      r2Objects.set(key, {
        body,
        contentType: req.headers['content-type'] || 'application/octet-stream',
        cacheControl: req.headers['cache-control'] || '',
        sha256: String(req.headers['x-amz-meta-sha256'] || actualSha).toLowerCase(),
      });
      res.writeHead(200);
      res.end();
    });
    return;
  }
  const obj = r2Objects.get(key);
  if (!obj) {
    res.writeHead(404);
    res.end();
    return;
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Length': String(obj.body.length),
      'Content-Type': obj.contentType,
      'X-Amz-Meta-Sha256': obj.sha256,
    });
    res.end();
    return;
  }
  if (req.method === 'GET') {
    if (key.startsWith('/almeaa-private/') && !parsed.searchParams.get('X-Amz-Signature')) {
      res.writeHead(403);
      res.end('private');
      return;
    }
    res.writeHead(200, { 'Content-Length': String(obj.body.length), 'Content-Type': obj.contentType });
    res.end(obj.body);
    return;
  }
  res.writeHead(405);
  res.end();
});
await new Promise((resolve, reject) => {
  r2Server.once('error', reject);
  r2Server.listen(R2_PORT, '127.0.0.1', resolve);
});

async function waitForOk(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const apiParsed = new URL(API_URL);
const webParsed = new URL(WEB_URL);

function scrubbedApiEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(R2_|CLOUDINARY_|S3_|AWS_|VERCEL_|OPENAI_|GEMINI_|ANTHROPIC_|STRIPE_|TAP_)/i.test(k)) {
      delete env[k];
    }
  }
  return {
    ...env,
    DATABASE_URL: DB_URL,
    REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
    CLASSROOM_PIN_SECRET: 'courses-media-local-pin-secret-32c',
    HTTP_ADDR: apiParsed.host,
    WEB_ORIGIN: WEB_URL,
    AUTH_COOKIE_SECURE: 'false',
    MEDIA_STORAGE_PROVIDER: 'r2',
    R2_ACCOUNT_ID: 'local-r2',
    R2_BUCKET: 'almeaa-public',
    R2_PRIVATE_BUCKET: 'almeaa-private',
    R2_PUBLIC_BASE_URL: `http://127.0.0.1:${R2_PORT}/almeaa-public`,
    R2_ENDPOINT: `http://127.0.0.1:${R2_PORT}`,
    R2_ACCESS_KEY_ID: 'local-r2-key',
    R2_SECRET_ACCESS_KEY: 'local-r2-secret',
  };
}

apiProc = spawn(API_BIN, [], {
  cwd: REPO_ROOT,
  env: scrubbedApiEnv(),
  stdio: ['ignore', 'pipe', 'pipe'],
});
apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

viteProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
  { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function freshCsrf(page) {
  return (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
}

async function registerAndLoginUI(page, name, email, roleToGrant) {
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(60000);
  // Register fixtures in a separate request context; registration otherwise
  // establishes a session before the real login form can be exercised.
  const register = await playwrightRequest.newContext({ baseURL: WEB_URL });
  let body;
  try {
    const csrf = (await (await register.get('/api/v1/auth/csrf')).json()).csrfToken;
    const reg = await register.post('/api/v1/auth/register', {
      headers: { 'X-CSRF-Token': csrf },
      data: { name, email, password: 'Password123!' },
    });
    if (!reg.ok()) throw new Error(`Register local fixture failed: ${reg.status()}`);
    body = await reg.json();
  } finally {
    await register.dispose();
  }
  if (roleToGrant) {
    execFileSync(PSQL_BIN, [
      DB_URL, '-c',
      `INSERT INTO user_roles(user_id, role) SELECT id, '${roleToGrant}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;`,
    ], { stdio: 'inherit' });
  }
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  const form = page.locator('#smart-login-form');
  await form.waitFor({ state: 'visible', timeout: 60000 });
  await form.locator('input').nth(0).fill(email);
  await form.locator('input[type="password"]').fill('Password123!');
  const loggedIn = page.waitForResponse(response => response.url().endsWith('/api/v1/auth/login') && response.request().method() === 'POST');
  await form.locator('button[type="submit"]').click();
  const authResponse = await loggedIn;
  if (!authResponse.ok()) throw new Error(`Login failed: ${authResponse.status()}`);
  const me = await page.request.get(`${WEB_URL}/api/v1/auth/me`);
  if (!me.ok() || (await me.json()).user.id !== body.user.id) throw new Error('Local UI session did not match fixture');
  return body.user.id;
}

async function apiPost(page, pathSuffix, data) {
  const res = await page.request.post(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`POST ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
  return res.json();
}

async function apiPut(page, pathSuffix, data) {
  const res = await page.request.put(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`PUT ${pathSuffix} failed: ${res.status()}`);
  return res.json();
}

async function configurePaidCourse(page, courseId) {
  return apiPut(page, `/api/v1/commerce/admin/courses/${courseId}/offer`, {
    accessMode: 'paid', priceMinor: 10000, currency: 'SAR', status: 'active', isVisible: true, expectedOfferRevision: 0,
  });
}

async function apiPatch(page, pathSuffix, data) {
  const res = await page.request.patch(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`PATCH ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
  return res.json();
}

  await waitForOk(`${API_URL}/health/live`);
  await waitForOk(`${WEB_URL}/`);

  browser = await chromium.launch({ headless: true });
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  const studentPage = await studentCtx.newPage();
  const teacherCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const teacherPage = await teacherCtx.newPage();

  const ts = Date.now();
  const courseTitle = `دورة تأسيس الجبر الشاملة ${ts}`;
  await registerAndLoginUI(adminPage, 'مدير الدورات', `crs_admin_${ts}@test.local`, 'admin');
  const studentId = await registerAndLoginUI(studentPage, 'طالب الدورات', `crs_student_${ts}@test.local`, 'student');
  const teacherId = await registerAndLoginUI(teacherPage, 'مدرب الدورات', `crs_teacher_${ts}@test.local`, 'teacher');
  const readiness = await adminPage.request.get(`${WEB_URL}/api/v1/operations/readiness`);
  const readyBody = await readiness.json();
  if (readiness.status() !== 200 || !readyBody.dependencies?.postgres || !readyBody.dependencies?.redis) throw new Error('Local PostgreSQL/Redis readiness failed');

  // Seed taxonomy + 2 approved lessons + draft course
  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: `CRS-P-${ts}`, name: 'مسار القدرات' })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: `CRS-S-${ts}`, name: 'الرياضيات' })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: `CRS-SK-${ts}`, name: 'الجبر', kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });
  await apiPut(adminPage, `/api/v1/content/trainer-scopes/${teacherId}`, {
    pathIds: [pathId], subjectIds: [subjectId], permissions: { manageCourses: true, manageLessons: true },
  });

  const lesson1 = (await apiPost(adminPage, '/api/v1/lessons', {
    pathId, subjectId, title: 'الدرس التمهيدي المجاني', description: 'شرح تمهيدي',
    type: 'text', contentText: 'محتوى الدرس التمهيدي المجاني', durationSeconds: 180,
    ownerType: 'platform', isVisible: true, isLocked: false, skillIds: [skillId], assetIds: [],
  })).lesson;
  const l1Rev = (await apiPatch(adminPage, `/api/v1/lessons/${lesson1.id}/workflow`, { status: 'pending_review', expectedRevision: lesson1.revision, reviewerNotes: 'للمراجعة' })).lesson.revision;
  await apiPatch(adminPage, `/api/v1/lessons/${lesson1.id}/workflow`, { status: 'approved', expectedRevision: l1Rev, reviewerNotes: 'معتمد' });

  const lesson2 = (await apiPost(adminPage, '/api/v1/lessons', {
    pathId, subjectId, title: 'الدرس المتقدم المحمي', description: 'شرح متقدم',
    type: 'text', contentText: 'محتوى الدرس المتقدم للباقة', durationSeconds: 300,
    ownerType: 'platform', isVisible: true, isLocked: false, skillIds: [skillId], assetIds: [],
  })).lesson;
  const l2Rev = (await apiPatch(adminPage, `/api/v1/lessons/${lesson2.id}/workflow`, { status: 'pending_review', expectedRevision: lesson2.revision, reviewerNotes: 'للمراجعة' })).lesson.revision;
  await apiPatch(adminPage, `/api/v1/lessons/${lesson2.id}/workflow`, { status: 'approved', expectedRevision: l2Rev, reviewerNotes: 'معتمد' });

  const course = (await apiPost(adminPage, '/api/v1/courses', {
    pathId, subjectId, title: courseTitle, description: 'دورة متكاملة',
    instructorName: 'أ. ناصف', durationMinutes: 90, level: 'beginner',
    ownerType: 'platform', assignedTeacherId: teacherId, isVisible: true, dripContentEnabled: false, certificateEnabled: true, skillIds: [skillId],
  })).course;

  // Admin UI: open CourseEditorPanel, add module, attach both lessons, test inline Student Preview & lesson reorder
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=courses`, { waitUntil: 'domcontentloaded' });
  await adminPage.locator('tr', { hasText: courseTitle }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByRole('heading', { name: 'تعديل الدورة (Master Builder)' }).waitFor({ state: 'visible', timeout: 60000 });

  await adminPage.getByRole('button', { name: 'إضافة قسم' }).click();
  await adminPage.getByText('لا توجد دروس في هذا القسم.').waitFor({ state: 'visible', timeout: 60000 });

  const lessonSelect = adminPage.locator('select').filter({ hasText: 'استدعاء درس مرئي / نصي موجود...' }).first();
  await lessonSelect.selectOption(lesson1.id);
  await adminPage.getByRole('checkbox', { name: 'معاينة مجانية' }).first().check();
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).first().click();
  await adminPage.getByText('الدرس التمهيدي المجاني').first().waitFor({ state: 'visible', timeout: 60000 });

  await lessonSelect.selectOption(lesson2.id);
  await adminPage.getByRole('checkbox', { name: 'معاينة مجانية' }).first().uncheck();
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).first().click();
  await adminPage.getByText('الدرس المتقدم المحمي').first().waitFor({ state: 'visible', timeout: 60000 });

  // Inline Student Preview works even before publishing
  await adminPage.getByTestId('course-student-preview-btn').click();
  const preview = adminPage.getByTestId('course-student-preview');
  await preview.waitFor({ state: 'visible', timeout: 30000 });
  await preview.getByText('مسودة قبل النشر').waitFor({ state: 'visible', timeout: 30000 });
  await preview.getByText('الدرس التمهيدي المجاني').waitFor({ state: 'visible', timeout: 30000 });
  await preview.getByText('الدرس المتقدم المحمي').waitFor({ state: 'visible', timeout: 30000 });

  // Reorder lesson 2 above lesson 1 and verify persistence after reload
  await adminPage.getByRole('button', { name: 'نقل الدرس للأعلى: الدرس المتقدم المحمي' }).click();
  await adminPage.getByText('تم تحديث ترتيب الدروس.', { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  const reordered = (await (await adminPage.request.get(`${WEB_URL}/api/v1/courses/${course.id}/modules`)).json()).modules[0].lessons
    .slice().sort((a, b) => a.sortOrder - b.sortOrder).map(item => item.lessonId);
  if (reordered.length !== 2 || reordered[0] !== lesson2.id || reordered[1] !== lesson1.id) {
    throw new Error('Lesson order did not persist after UI reorder');
  }

  // The current approval gate requires an explicit active Commerce offer.
  // Configure it through the same production API as the course pricing tab.
  await configurePaidCourse(adminPage, course.id);
  // Approve and publish course
  const latestCourseRes = await adminPage.request.get(`${WEB_URL}/api/v1/courses/${course.id}`);
  const latestRev = (await latestCourseRes.json()).course.revision;
  const cReviewRev = (await apiPatch(adminPage, `/api/v1/courses/${course.id}/workflow`, { status: 'pending_review', expectedRevision: latestRev, reviewerNotes: 'للمراجعة' })).course.revision;
  const cApprovedRev = (await apiPatch(adminPage, `/api/v1/courses/${course.id}/workflow`, { status: 'approved', expectedRevision: cReviewRev, reviewerNotes: 'معتمد' })).course.revision;
  await apiPatch(adminPage, `/api/v1/courses/${course.id}/publication`, { isPublished: true, expectedRevision: cApprovedRev });

  // Student un-enrolled: free preview lesson succeeds, locked lesson returns 403 from Go
  const freeLessonRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${course.id}/lessons/${lesson1.id}`);
  if (!freeLessonRes.ok()) throw new Error(`Expected 200 on free preview lesson, got ${freeLessonRes.status()}`);
  const lockedLessonRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${course.id}/lessons/${lesson2.id}`);
  if (lockedLessonRes.status() !== 403) throw new Error(`Expected 403 on locked lesson before enrollment, got ${lockedLessonRes.status()}`);

  // Grant course entitlement via commerce product + entitlement & verify student reads locked lesson
  execFileSync(PSQL_BIN, [
    DB_URL, '-c',
    `WITH prod AS (
      SELECT id FROM commerce_products WHERE course_id='${course.id}'::uuid AND access_mode='paid' AND status='active'
    )
    INSERT INTO commerce_entitlements(subject_type, user_id, product_id, source_type, source_id, status, idempotency_key)
    SELECT 'user', '${studentId}'::uuid, prod.id, 'admin_manual', 'e2e-${ts}', 'active', 'e2e-ent-${ts}' FROM prod
    ON CONFLICT (idempotency_key) DO NOTHING;`,
  ], { stdio: 'inherit' });

  const unlockedRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${course.id}/lessons/${lesson2.id}`);
  if (!unlockedRes.ok()) throw new Error(`Expected 200 on enrolled lesson, got ${unlockedRes.status()}`);

  // Real synthetic R2 upload -> complete -> attach -> unauthorized 403 -> authorized signed video & course PDF download
  async function uploadSyntheticMedia(kind, code, mimeType, bytes) {
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const pre = await apiPost(adminPage, '/api/v1/media/uploads/presign', {
      kind, questionCode: code, mimeType, sizeBytes: bytes.length, sha256,
    });
    if (pre.asset.publicUrl) throw new Error(`Private ${kind} unexpectedly received publicUrl: ${pre.asset.publicUrl}`);
    const uploadPath = new URL(pre.upload.url).pathname;
    const putRes = await fetch(pre.upload.url, { method: 'PUT', headers: pre.upload.headers, body: bytes });
    if (!putRes.ok) throw new Error(`R2 mock PUT failed for ${kind}: ${putRes.status}`);
    const comp = await apiPost(adminPage, `/api/v1/media/uploads/${pre.asset.id}/complete`, {});
    if (comp.asset.status !== 'active' || comp.asset.publicUrl) {
      throw new Error(`Unexpected completed asset for ${kind}: ${JSON.stringify(comp.asset)}`);
    }
    return { asset: comp.asset, sha256, uploadPath };
  }

  const videoBytes = readFileSync(new URL('./fixtures/course-player-qa.webm', import.meta.url));
  const { asset: videoAsset, uploadPath: videoUploadPath } = await uploadSyntheticMedia('lesson_video', `LES-${ts}`, 'video/webm', videoBytes);
  function localPDF(label) {
    const stream = `BT /F1 14 Tf 40 90 Td (${label}) Tj ET`;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 220 120] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((obj, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`; });
    const startXref = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n${offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n ').join('\n')}\ntrailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;
    return Buffer.from(pdf);
  }
  const pdfBytes = localPDF(`Local course QA ${ts}`);
  const { asset: docAsset, uploadPath: docUploadPath } = await uploadSyntheticMedia('course_document', `CRS-${ts}`, 'application/pdf', pdfBytes);

  // Assert bytes landed ONLY in private bucket, ZERO leakage to public bucket
  if (!videoUploadPath.startsWith('/almeaa-private/courses/videos/') || !r2Objects.has(videoUploadPath) || r2Objects.has(videoUploadPath.replace('/almeaa-private/', '/almeaa-public/'))) {
    throw new Error(`Private video leaked or missing from private bucket: ${videoUploadPath}`);
  }
  if (!docUploadPath.startsWith('/almeaa-private/courses/documents/') || !r2Objects.has(docUploadPath) || r2Objects.has(docUploadPath.replace('/almeaa-private/', '/almeaa-public/'))) {
    throw new Error(`Private course doc leaked or missing from private bucket: ${docUploadPath}`);
  }
  // Use a private source image and an allowed public image MIME so validation
  // reaches the actual cross-privacy dedupe gate, rather than an invalid-MIME 400.
  const sourceBytes = Buffer.from(`DOC25_PRIVATE_SOURCE_IMAGE_${ts}`);
  const { sha256: sourceSha, uploadPath: sourceUploadPath } = await uploadSyntheticMedia('question_source_page', `SRC-${ts}`, 'image/png', sourceBytes);
  if (!sourceUploadPath.startsWith('/almeaa-private/question-sources/') || !r2Objects.has(sourceUploadPath)) {
    throw new Error('Private source image fixture missing');
  }
  const publicBefore = [...r2Objects.keys()].filter(key => key.startsWith('/almeaa-public/')).length;
  const crossReuse = await adminPage.request.post(`${WEB_URL}/api/v1/media/uploads/presign`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { kind: 'course_thumbnail', questionCode: `CRS-${ts}`, mimeType: 'image/png', sizeBytes: sourceBytes.length, sha256: sourceSha },
  });
  if (crossReuse.status() !== 409) {
    throw new Error(`Expected 409 on same-MIME cross-privacy SHA reuse, got ${crossReuse.status()}`);
  }
  const conflictBody = await crossReuse.json();
  if (conflictBody.asset || conflictBody.upload || [...r2Objects.keys()].filter(key => key.startsWith('/almeaa-public/')).length !== publicBefore) {
    throw new Error('Cross-privacy conflict returned an asset/upload or changed public storage');
  }

  // Create a second course with uploaded video lesson + paid course PDF
  const videoLesson = (await apiPost(adminPage, '/api/v1/lessons', {
    pathId, subjectId, title: 'درس فيديو خاص R2', description: 'فيديو مرفوع',
    type: 'video', contentText: '', videoUrl: '', videoSource: 'upload',
    durationSeconds: 120, ownerType: 'platform', isVisible: true, isLocked: false,
    skillIds: [skillId], assetIds: [videoAsset.id],
  })).lesson;
  const vlRev = (await apiPatch(adminPage, `/api/v1/lessons/${videoLesson.id}/workflow`, { status: 'pending_review', expectedRevision: videoLesson.revision, reviewerNotes: 'r' })).lesson.revision;
  await apiPatch(adminPage, `/api/v1/lessons/${videoLesson.id}/workflow`, { status: 'approved', expectedRevision: vlRev, reviewerNotes: 'ok' });

  const mediaCourse = (await apiPost(adminPage, '/api/v1/courses', {
    pathId, subjectId, title: 'دورة وسائط خاصة R2', description: 'دورة محمية',
    instructorName: 'أ. ناصف', durationMinutes: 30, level: 'beginner',
    ownerType: 'platform', isVisible: true, dripContentEnabled: false, certificateEnabled: false,
    skillIds: [skillId],
    presentation: { files: [{ id: `f-${ts}`, title: 'ملزمة خاصة.pdf', size: '0.01 ميجابايت', assetId: docAsset.id, access: 'enrolled_paid' }] },
  })).course;
  // Upload a second PDF through the actual administrator form, persist the
  // chosen access mode, and independently re-read the asset reference.
  const browserPdfBytes = localPDF(`Browser upload QA ${ts}`);
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=courses&editCourse=${mediaCourse.id}`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: /ملفات الدورة/ }).click();
  await adminPage.getByLabel('اسم الملف / المذكرة *').fill('ملزمة من واجهة الرفع');
  await adminPage.getByLabel('صلاحية الوصول').selectOption('enrolled_paid');
  await adminPage.locator('input[type="file"][accept="application/pdf"]').setInputFiles({ name: 'qa-browser-upload.pdf', mimeType: 'application/pdf', buffer: browserPdfBytes });
  await adminPage.getByText('ملزمة من واجهة الرفع', { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  await adminPage.getByRole('button', { name: 'حفظ الملفات' }).click();
  await adminPage.getByText('تم حفظ إعدادات الدورة.').waitFor({ state: 'visible', timeout: 60000 });
  const persistedMediaCourse = (await (await adminPage.request.get(`${WEB_URL}/api/v1/courses/${mediaCourse.id}`)).json()).course;
  const uiDoc = persistedMediaCourse.presentation.files.find(file => file.title === 'ملزمة من واجهة الرفع');
  if (!uiDoc?.assetId || uiDoc.access !== 'enrolled_paid') throw new Error('Browser upload did not persist a paid asset reference');
  const modRes = await apiPost(adminPage, `/api/v1/courses/${mediaCourse.id}/modules`, {
    expectedRevision: persistedMediaCourse.revision, title: 'وحدة الوسائط', description: '', sortOrder: 1, status: 'active',
  });
  const placeRes = await adminPage.request.put(`${WEB_URL}/api/v1/courses/${mediaCourse.id}/modules/${modRes.module.id}/lessons/${videoLesson.id}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { expectedRevision: modRes.courseRevision, sortOrder: 1, isPreview: false },
  });
  if (!placeRes.ok()) throw new Error(`place video lesson failed: ${placeRes.status()}`);
  await configurePaidCourse(adminPage, mediaCourse.id);
  const mcRev1 = (await apiPatch(adminPage, `/api/v1/courses/${mediaCourse.id}/workflow`, { status: 'pending_review', expectedRevision: (await placeRes.json()).courseRevision, reviewerNotes: 'r' })).course.revision;
  const mcRev2 = (await apiPatch(adminPage, `/api/v1/courses/${mediaCourse.id}/workflow`, { status: 'approved', expectedRevision: mcRev1, reviewerNotes: 'ok' })).course.revision;
  await apiPatch(adminPage, `/api/v1/courses/${mediaCourse.id}/publication`, { isPublished: true, expectedRevision: mcRev2 });

  // Un-enrolled student is denied both uploaded video and private course file (403)
  const unauthVideo = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/lessons/${videoLesson.id}`);
  if (unauthVideo.status() !== 403) throw new Error(`Expected 403 on un-enrolled uploaded video, got ${unauthVideo.status()}`);
  const unauthDoc = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/files/${docAsset.id}/download`, { maxRedirects: 0 });
  if (unauthDoc.status() !== 403) throw new Error(`Expected 403 on un-enrolled private doc, got ${unauthDoc.status()}`);
  const unauthBrowserDoc = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/files/${uiDoc.assetId}/download`, { maxRedirects: 0 });
  if (unauthBrowserDoc.status() !== 403) throw new Error('Paid browser-uploaded document exposed before entitlement');

  // Enroll student -> signed video URL & signed PDF download both succeed with exact bytes
  execFileSync(PSQL_BIN, [
    DB_URL, '-c',
    `WITH prod AS (
      SELECT id FROM commerce_products WHERE course_id='${mediaCourse.id}'::uuid AND access_mode='paid' AND status='active'
    )
    INSERT INTO commerce_entitlements(subject_type, user_id, product_id, source_type, source_id, status, idempotency_key)
    SELECT 'user', '${studentId}'::uuid, prod.id, 'admin_manual', 'e2e-m-${ts}', 'active', 'e2e-m-ent-${ts}' FROM prod
    ON CONFLICT (idempotency_key) DO NOTHING;`,
  ], { stdio: 'inherit' });

  const authVideo = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/lessons/${videoLesson.id}`);
  if (!authVideo.ok()) throw new Error(`Expected 200 on enrolled uploaded video, got ${authVideo.status()}`);
  const authVideoUrl = (await authVideo.json()).lesson.videoUrl;
  if (!authVideoUrl.includes('/almeaa-private/courses/videos/') || !authVideoUrl.includes('X-Amz-Signature=')) {
    throw new Error(`Expected signed private video URL, got ${authVideoUrl}`);
  }
  const fetchedVideo = await fetch(authVideoUrl);
  if (!fetchedVideo.ok || Buffer.compare(Buffer.from(await fetchedVideo.arrayBuffer()), videoBytes) !== 0) {
    throw new Error(`Signed video download mismatch or failed: ${fetchedVideo.status}`);
  }

  const authDocRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/files/${docAsset.id}/download`);
  if (!authDocRes.ok()) throw new Error(`Expected 200 on enrolled private doc download, got ${authDocRes.status()}`);
  if (Buffer.compare(Buffer.from(await authDocRes.body()), pdfBytes) !== 0) {
    throw new Error('Downloaded private course PDF bytes mismatch');
  }

  // Actual student overview and player expose the same server-authorized upload link.
  await studentPage.goto(`${WEB_URL}/course/${mediaCourse.id}?tab=files`, { waitUntil: 'domcontentloaded' });
  const browserUploadLink = studentPage.getByRole('link', { name: 'تحميل ملزمة من واجهة الرفع' });
  await browserUploadLink.waitFor({ state: 'visible', timeout: 60000 });
  const browserHref = await browserUploadLink.getAttribute('href');
  if (browserHref !== `/api/v1/learning-spaces/courses/${mediaCourse.id}/files/${uiDoc.assetId}/download`) throw new Error('Browser-uploaded document href mismatch');
  const browserDownload = await studentPage.request.get(`${WEB_URL}${browserHref}`);
  if (!browserDownload.ok() || Buffer.compare(await browserDownload.body(), browserPdfBytes) !== 0) throw new Error('Browser-uploaded document bytes mismatch');
  const uploadedLink = studentPage.getByRole('link', { name: 'تحميل ملزمة خاصة.pdf' });
  await uploadedLink.waitFor({ state: 'visible', timeout: 60000 });
  const expectedDocLink = `/api/v1/learning-spaces/courses/${mediaCourse.id}/files/${docAsset.id}/download`;
  if (await uploadedLink.getAttribute('href') !== expectedDocLink) throw new Error('Overview uploaded document link mismatch');
  await studentPage.goto(`${WEB_URL}/course/${mediaCourse.id}?learn=1&lesson=${videoLesson.id}`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: /الملفات والمرفقات/ }).click();
  if (await studentPage.locator(`a[href="${expectedDocLink}"]`).count() !== 1) throw new Error('Player uploaded document link mismatch');

  // Notes are local to the student/browser. Discussion crosses the server
  // boundary and is readable only by permitted actors in this exact lesson.
  await studentPage.goto(`${WEB_URL}/course/${course.id}?learn=1&lesson=${lesson1.id}`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: 'الملاحظات والنقاش' }).click();
  const noteText = 'ملاحظة خاصة لا تذهب للمدرب';
  const questionText = 'سؤال محلي عن الدرس التمهيدي';
  const replyText = 'رد المدرب في اختبار الدورة';
  await studentPage.getByLabel('ملاحظة خاصة لهذا الدرس').fill(noteText);
  await studentPage.getByRole('button', { name: 'حفظ ملاحظة خاصة' }).click();
  await studentPage.getByLabel('اكتب سؤالك أو مناقشتك').fill(questionText);
  await studentPage.getByRole('button', { name: 'إرسال', exact: true }).click();
  await studentPage.getByText(questionText, { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  await studentPage.reload({ waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: 'الملاحظات والنقاش' }).click();
  await studentPage.getByText(noteText, { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  await studentPage.getByText(questionText, { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  await teacherPage.goto(`${WEB_URL}/trainer-dashboard`, { waitUntil: 'domcontentloaded' });
  await teacherPage.getByRole('button', { name: 'دوراتي ومساراتي' }).click();
  const trainerCourse = teacherPage.locator('article', { hasText: courseTitle }).first();
  await trainerCourse.getByRole('link', { name: 'إدارة الدورة والمناقشات' }).click();
  await teacherPage.getByRole('button', { name: 'مناقشات الدروس' }).click();
  await teacherPage.getByLabel('الدرس', { exact: true }).selectOption(lesson1.id);
  const studentQuestion = teacherPage.getByText(questionText, { exact: true });
  await studentQuestion.waitFor({ state: 'visible', timeout: 60000 });
  if (await teacherPage.getByText(noteText, { exact: true }).count() !== 0) throw new Error('Private note leaked to teacher');
  await studentQuestion.locator('xpath=ancestor::li').getByRole('button', { name: 'رد', exact: true }).click();
  await teacherPage.getByLabel('اكتب سؤالك أو مناقشتك').fill(replyText);
  await teacherPage.getByRole('button', { name: 'إرسال', exact: true }).click();
  await teacherPage.getByText(replyText, { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  const unassigned = await teacherPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${mediaCourse.id}/lessons/${videoLesson.id}/discussion`);
  if (unassigned.status() !== 403) throw new Error(`Same-subject but unassigned trainer discussion should be forbidden: ${unassigned.status()}`);
  await studentPage.reload({ waitUntil: 'domcontentloaded' });
  await studentPage.getByRole('button', { name: 'الملاحظات والنقاش' }).click();
  await studentPage.getByText(replyText, { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  const otherLesson = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${course.id}/lessons/${lesson2.id}/discussion`);
  if (!otherLesson.ok() || (await otherLesson.json()).items.some(item => item.body === questionText)) throw new Error('Discussion leaked to another lesson');

  // Certificate issuance is a deliberate action on the course details page,
  // never a fake certificate from a local progress percentage.
  const premature = await studentPage.request.post(`${WEB_URL}/api/v1/learning-progress/courses/${course.id}/certificate`, { headers: { 'X-CSRF-Token': await freshCsrf(studentPage) } });
  if (premature.status() !== 409) throw new Error(`Incomplete learner certificate not rejected: ${premature.status()}`);
  for (const lesson of [lesson1, lesson2]) {
    await studentPage.goto(`${WEB_URL}/course/${course.id}?learn=1&lesson=${lesson.id}`, { waitUntil: 'domcontentloaded' });
    await studentPage.getByRole('button', { name: 'تحديد كمكتمل' }).click();
    await studentPage.getByTestId('active-lesson-completed').waitFor({ state: 'visible', timeout: 60000 });
  }
  await studentPage.getByRole('button', { name: 'الشهادة والإنجاز' }).click();
  await studentPage.getByRole('link', { name: 'عرض خيارات إصدار الشهادة' }).click();
  await studentPage.getByRole('button', { name: 'إصدار شهادة إتمام الدورة' }).click();
  await studentPage.getByText('تم إصدار شهادتك بنجاح', { exact: true }).waitFor({ state: 'visible', timeout: 60000 });
  const certs = await studentPage.request.get(`${WEB_URL}/api/v1/learning-progress/certificates/mine`);
  const matches = (await certs.json()).certificates.filter(cert => cert.courseId === course.id);
  if (matches.length !== 1 || !matches[0].verificationCode) throw new Error('Certificate not durably issued');
  const verification = await studentPage.request.get(`${WEB_URL}/api/v1/learning-progress/certificates/${encodeURIComponent(matches[0].verificationCode)}`);
  if (!verification.ok()) throw new Error('Certificate verification endpoint failed');

  for (const width of [390, 820, 1440]) {
    await studentPage.setViewportSize({ width, height: 900 });
    await studentPage.goto(`${WEB_URL}/learning/courses/${course.id}?lesson=${lesson1.id}`, { waitUntil: 'domcontentloaded' });
    await studentPage.getByText('محتوى الدرس التمهيدي المجاني').waitFor({ state: 'visible', timeout: 60000 });
    const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`Horizontal overflow on course learning page at ${width}px: ${overflow}px`);
  }

  console.log(JSON.stringify({
    ok: true,
    redisMode: 'real_redis_server',
    redisVersion: redis.version,
    storageMode: 'loopback_r2_test_double',
    inlinePreviewBeforePublish: true,
    lessonReordered: true,
    lockedLessonStatusBeforeEnroll: lockedLessonRes.status(),
    enrolledLessonStatus: unlockedRes.status(),
    privateR2VideoAndDocVerified: true,
    zeroPublicBucketLeakage: true,
    rtlViewportsVerified: [390, 820, 1440],
    sameMimeCrossPrivacyDedupeVerified: true,
    overviewAndPlayerUploadedFileLinksVerified: true,
    browserUploadedPDFAuthorizedAndPersisted: true,
    studentNotePrivateAndDiscussionReplyVerified: true,
    sameSubjectUnassignedTrainerDenied: true,
    prematureCertificateDeniedAndCompletedCertificateIssued: true,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc?.kill();
  viteProc?.kill();
  redis?.proc.kill();
  if (r2Server?.listening) r2Server.close();
}
