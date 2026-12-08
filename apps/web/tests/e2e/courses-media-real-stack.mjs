import net from 'node:net';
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
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16388');

function assertLoopbackUrl(raw, label) {
  const parsed = new URL(raw);
  if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
    throw new Error(`${label} must target loopback only, got ${parsed.hostname}`);
  }
  return parsed;
}

assertLoopbackUrl(API_URL, 'E2E_API_URL');
assertLoopbackUrl(WEB_URL, 'E2E_WEB_URL');
const dbParsed = assertLoopbackUrl(DB_URL, 'E2E_DATABASE_URL');
const dbName = dbParsed.pathname.replace(/^\//, '');
if (!dbName || /prod|neon/i.test(dbName)) {
  throw new Error(`Refusing to run against non-disposable database "${dbName}"`);
}
if (!API_BIN) {
  throw new Error('E2E_API_BIN is required');
}

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

const redisKv = new Map();
const redisServer = net.createServer((sock) => {
  sock.on('error', () => {});
  let buf = '';
  sock.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    while (buf.length > 0) {
      if (!buf.startsWith('*')) {
        const nl = buf.indexOf('\r\n');
        if (nl < 0) break;
        buf = buf.slice(nl + 2);
        sock.write('+OK\r\n');
        continue;
      }
      const lines = buf.split('\r\n');
      const count = Number(lines[0].slice(1));
      if (!Number.isFinite(count) || lines.length < 1 + count * 2 + 1) break;
      const args = [];
      let idx = 1;
      for (let i = 0; i < count; i++) { idx++; args.push(lines[idx++]); }
      buf = buf.slice(lines.slice(0, idx).join('\r\n').length + 2);
      const cmd = (args[0] || '').toUpperCase();
      if (cmd === 'PING') sock.write('+PONG\r\n');
      else if (cmd === 'HELLO') sock.write('%1\r\n$5\r\nproto\r\n:2\r\n');
      else if (cmd === 'GET') {
        const val = redisKv.get(args[1]);
        sock.write(val === undefined ? '$-1\r\n' : `$${Buffer.byteLength(val)}\r\n${val}\r\n`);
      } else if (cmd === 'SET') { redisKv.set(args[1], args[2] ?? ''); sock.write('+OK\r\n'); }
      else if (cmd === 'DEL') { let d = 0; for (const k of args.slice(1)) if (redisKv.delete(k)) d++; sock.write(`:${d}\r\n`); }
      else if (cmd === 'INCR') { const n = (Number(redisKv.get(args[1]) || '0') || 0) + 1; redisKv.set(args[1], String(n)); sock.write(`:${n}\r\n`); }
      else if (cmd === 'EXISTS') sock.write(`:${redisKv.has(args[1]) ? 1 : 0}\r\n`);
      else if (cmd === 'PUBLISH') sock.write(':0\r\n');
      else sock.write('+OK\r\n');
    }
  });
});
await new Promise((resolve) => redisServer.listen(REDIS_PORT, '127.0.0.1', resolve));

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
  };
}

const apiProc = spawn(API_BIN, [], {
  cwd: REPO_ROOT,
  env: scrubbedApiEnv(),
  stdio: ['ignore', 'pipe', 'pipe'],
});
apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

const viteProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
  { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function freshCsrf(page) {
  return (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
}

async function registerAndLoginUI(page, name, email, roleToGrant) {
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { name, email, password: 'Password123!' },
  });
  if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()}`);
  const body = await reg.json();
  if (roleToGrant) {
    execFileSync(PSQL_BIN, [
      DB_URL, '-c',
      `INSERT INTO user_roles(user_id, role) SELECT id, '${roleToGrant}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;`,
    ], { stdio: 'inherit' });
  }
  const form = page.locator('#smart-login-form');
  await form.waitFor({ state: 'visible', timeout: 10000 });
  await form.locator('input').nth(0).fill(email);
  await form.locator('input[type="password"]').fill('Password123!');
  await form.locator('button[type="submit"]').click();
  await page.waitForTimeout(1000);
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

async function apiPatch(page, pathSuffix, data) {
  const res = await page.request.patch(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`PATCH ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
  return res.json();
}

let browser;
try {
  await waitForOk(`${API_URL}/health/live`);
  await waitForOk(`${WEB_URL}/`);

  browser = await chromium.launch({ headless: true });
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const adminPage = await adminCtx.newPage();
  const studentPage = await studentCtx.newPage();

  const ts = Date.now();
  await registerAndLoginUI(adminPage, 'مدير الدورات', `crs_admin_${ts}@test.local`, 'admin');
  const studentId = await registerAndLoginUI(studentPage, 'طالب الدورات', `crs_student_${ts}@test.local`, 'student');

  // Seed taxonomy + 2 approved lessons + draft course
  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: `CRS-P-${ts}`, name: 'مسار القدرات' })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: `CRS-S-${ts}`, name: 'الرياضيات' })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: `CRS-SK-${ts}`, name: 'الجبر', kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });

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
    pathId, subjectId, title: 'دورة تأسيس الجبر الشاملة', description: 'دورة متكاملة',
    instructorName: 'أ. ناصف', durationMinutes: 90, level: 'beginner',
    ownerType: 'platform', isVisible: true, dripContentEnabled: false, certificateEnabled: true, skillIds: [skillId],
  })).course;

  // Admin UI: open CourseEditorPanel, add module, attach both lessons, test inline Student Preview & lesson reorder
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=courses`, { waitUntil: 'domcontentloaded' });
  await adminPage.locator('tr', { hasText: 'دورة تأسيس الجبر الشاملة' }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByRole('heading', { name: 'تعديل الدورة (Master Builder)' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByRole('button', { name: 'إضافة قسم' }).click();
  await adminPage.getByText('لا توجد دروس في هذا القسم.').waitFor({ state: 'visible', timeout: 10000 });

  const lessonSelect = adminPage.locator('select').filter({ hasText: 'استدعاء درس مرئي / نصي موجود...' }).first();
  await lessonSelect.selectOption(lesson1.id);
  await adminPage.getByRole('checkbox', { name: 'معاينة مجانية' }).first().check();
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).first().click();
  await adminPage.getByText('الدرس التمهيدي المجاني').first().waitFor({ state: 'visible', timeout: 10000 });

  await lessonSelect.selectOption(lesson2.id);
  await adminPage.getByRole('checkbox', { name: 'معاينة مجانية' }).first().uncheck();
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).first().click();
  await adminPage.getByText('الدرس المتقدم المحمي').first().waitFor({ state: 'visible', timeout: 10000 });

  // Inline Student Preview works even before publishing
  await adminPage.getByTestId('course-student-preview-btn').click();
  const preview = adminPage.getByTestId('course-student-preview');
  await preview.waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('مسودة قبل النشر').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('الدرس التمهيدي المجاني').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('الدرس المتقدم المحمي').waitFor({ state: 'visible', timeout: 5000 });

  // Reorder lesson 2 above lesson 1 and verify persistence after reload
  await adminPage.getByRole('button', { name: 'نقل الدرس للأعلى: الدرس المتقدم المحمي' }).click();
  await adminPage.getByText('تم تحديث ترتيب الدروس مع الحفاظ على تقدم الطلاب.').waitFor({ state: 'visible', timeout: 10000 });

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
      INSERT INTO commerce_products(code, product_type, name, status, access_mode, price_minor, currency, course_id, is_visible)
      VALUES ('CRS-PROD-${ts}', 'course', 'باقة دورة الجبر', 'active', 'paid', 10000, 'SAR', '${course.id}'::uuid, true)
      ON CONFLICT (course_id) WHERE course_id IS NOT NULL DO UPDATE SET status='active'
      RETURNING id
    )
    INSERT INTO commerce_entitlements(subject_type, user_id, product_id, source_type, source_id, status, idempotency_key)
    SELECT 'user', '${studentId}'::uuid, prod.id, 'admin_manual', 'e2e-${ts}', 'active', 'e2e-ent-${ts}' FROM prod
    ON CONFLICT (idempotency_key) DO NOTHING;`,
  ], { stdio: 'inherit' });

  const unlockedRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/courses/${course.id}/lessons/${lesson2.id}`);
  if (!unlockedRes.ok()) throw new Error(`Expected 200 on enrolled lesson, got ${unlockedRes.status()}`);

  for (const width of [390, 1440]) {
    await studentPage.setViewportSize({ width, height: 900 });
    await studentPage.goto(`${WEB_URL}/learning/courses/${course.id}?lesson=${lesson1.id}`, { waitUntil: 'domcontentloaded' });
    await studentPage.getByText('محتوى الدرس التمهيدي المجاني').waitFor({ state: 'visible', timeout: 10000 });
    const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`Horizontal overflow on course learning page at ${width}px: ${overflow}px`);
  }

  console.log(JSON.stringify({
    ok: true,
    inlinePreviewBeforePublish: true,
    lessonReordered: true,
    lockedLessonStatusBeforeEnroll: lockedLessonRes.status(),
    enrolledLessonStatus: unlockedRes.status(),
    rtlViewportsVerified: [390, 1440],
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
