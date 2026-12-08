import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, '..', '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..', '..');
const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18088';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14181';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16387');

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('Refusing to run e2e:lessons-real-stack without E2E_ISOLATED_STACK=1.');
}
if (!DB_URL) throw new Error('E2E_DATABASE_URL is required.');
const parsedDb = new URL(DB_URL);
const dbName = parsedDb.pathname.replace(/^\//, '');
if (!dbName || !/(_verify|_test|^test_|^e2e_)/i.test(dbName)) {
  throw new Error(`Refusing to run against non-disposable database name: ${dbName}`);
}
if (!['127.0.0.1', 'localhost'].includes(parsedDb.hostname) || !['127.0.0.1', 'localhost'].includes(new URL(API_URL).hostname) || !['127.0.0.1', 'localhost'].includes(new URL(WEB_URL).hostname)) {
  throw new Error('e2e:lessons-real-stack must only target loopback hosts.');
}

function cleanLocalEnv() {
  const scrubbed = { ...process.env };
  for (const key of Object.keys(scrubbed)) {
    if (/^(RENDER|VERCEL|NEON|R2_|CLOUDFLARE|RESEND|STRIPE|OPENAI|GEMINI)/i.test(key)) {
      delete scrubbed[key];
    }
  }
  return scrubbed;
}

function startRedisStub(port) {
  const store = new Map();
  const server = net.createServer((socket) => {
    socket.on('error', () => {});
    let buf = '';
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      while (buf.includes('\r\n')) {
        if (!buf.startsWith('*')) {
          const idx = buf.indexOf('\r\n');
          buf = buf.slice(idx + 2);
          socket.write('+OK\r\n');
          continue;
        }
        const lines = buf.split('\r\n');
        const argc = Number(lines[0].slice(1));
        if (lines.length < 1 + argc * 2 + 1) break;
        const args = [];
        for (let i = 0; i < argc; i++) args.push(lines[1 + i * 2 + 1]);
        buf = lines.slice(1 + argc * 2).join('\r\n');
        const cmd = (args[0] || '').toUpperCase();
        if (cmd === 'PING') socket.write('+PONG\r\n');
        else if (cmd === 'HELLO') socket.write('%1\r\n$5\r\nproto\r\n:2\r\n');
        else if (cmd === 'SET') { store.set(args[1], args[2]); socket.write('+OK\r\n'); }
        else if (cmd === 'GET') {
          const v = store.get(args[1]);
          socket.write(v === undefined ? '$-1\r\n' : `$${Buffer.byteLength(v)}\r\n${v}\r\n`);
        } else if (cmd === 'DEL') { store.delete(args[1]); socket.write(':1\r\n'); }
        else if (cmd === 'INCR') {
          const next = Number(store.get(args[1]) || '0') + 1;
          store.set(args[1], String(next));
          socket.write(`:${next}\r\n`);
        } else if (cmd === 'EXISTS') socket.write(`:${store.has(args[1]) ? 1 : 0}\r\n`);
        else if (cmd === 'PUBLISH') socket.write(':0\r\n');
        else if (cmd === 'QUIT') { socket.end('+OK\r\n'); }
        else socket.write('+OK\r\n');
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function waitReady(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const redisServer = await startRedisStub(REDIS_PORT);
const apiParsed = new URL(API_URL);
const webParsed = new URL(WEB_URL);
const apiEnv = {
  ...cleanLocalEnv(),
  DATABASE_URL: DB_URL,
  REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
  CLASSROOM_PIN_SECRET: 'lessons-local-pin-secret-32chars',
  HTTP_ADDR: apiParsed.host,
  WEB_ORIGIN: WEB_URL,
  AUTH_COOKIE_SECURE: 'false',
};
const apiProc = API_BIN
  ? spawn(API_BIN, [], { cwd: REPO_ROOT, env: apiEnv, stdio: ['ignore', 'pipe', 'pipe'] })
  : spawn('go', ['run', './cmd/api'], { cwd: REPO_ROOT, env: apiEnv, stdio: ['ignore', 'pipe', 'pipe'] });

apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

const viteProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
  { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
);
viteProc.stdout.on('data', (d) => process.stdout.write(`[WEB] ${d}`));
viteProc.stderr.on('data', (d) => process.stderr.write(`[WEB] ${d}`));

let browser;
try {
  await waitReady(`${API_URL}/health/live`, 90000);
  await waitReady(WEB_URL, 45000);

  browser = await chromium.launch({ headless: true });
  async function makePage() {
    const ctx = await browser.newContext({ locale: 'ar-SA', viewport: { width: 1440, height: 900 } });
    return ctx.newPage();
  }
  async function freshCsrf(page) {
    const res = await page.request.get(`${WEB_URL}/api/v1/auth/csrf`);
    return (await res.json()).csrfToken;
  }
  async function registerAndLogin(page, name, email, role, useUiForm = false) {
    await page.goto(WEB_URL, { waitUntil: 'domcontentloaded' });
    const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
      headers: { 'X-CSRF-Token': await freshCsrf(page) },
      data: { name, email, password: 'Password123!' },
    });
    if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()} ${await reg.text()}`);
    const body = await reg.json();
    if (role) {
      execFileSync(PSQL_BIN, [
        '-h', parsedDb.hostname, '-p', parsedDb.port || '5432', '-U', parsedDb.username || 'almeaa', '-d', dbName, '-c',
        `INSERT INTO user_roles(user_id, role) VALUES ('${body.user.id}', '${role}') ON CONFLICT DO NOTHING;`,
      ], { stdio: 'inherit' });
    }
    if (useUiForm) {
      await page.context().clearCookies();
      await page.goto(WEB_URL, { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: /تسجيل الدخول/ }).first().click();
      await page.locator('#smart-login-form input').first().fill(email);
      await page.locator('#smart-login-form input[type="password"]').fill('Password123!');
      await page.locator('#smart-login-form button[type="submit"]').click();
      await page.locator('#smart-login-form').waitFor({ state: 'hidden', timeout: 15000 });
    } else {
      const login = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
        headers: { 'X-CSRF-Token': await freshCsrf(page) },
        data: { email, password: 'Password123!' },
      });
      if (!login.ok()) throw new Error(`Login ${email} failed: ${login.status()}`);
    }
    return body.user.id;
  }
  async function apiPost(page, pathSuffix, data) {
    const res = await page.request.post(`${WEB_URL}${pathSuffix}`, { headers: { 'X-CSRF-Token': await freshCsrf(page) }, data });
    if (!res.ok()) throw new Error(`POST ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }
  async function apiPatch(page, pathSuffix, data) {
    const res = await page.request.patch(`${WEB_URL}${pathSuffix}`, { headers: { 'X-CSRF-Token': await freshCsrf(page) }, data });
    if (!res.ok()) throw new Error(`PATCH ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }

  const adminPage = await makePage();
  adminPage.on('response', async (res) => {
    if (res.url().includes('/api/v1/lessons') && res.status() >= 400) {
      console.error(`[BROWSER-ERR] ${res.request().method()} ${res.url()} -> ${res.status()} ${await res.text().catch(() => '')}`);
    }
  });
  const reviewerPage = await makePage();
  const studentPage = await makePage();
  await registerAndLogin(adminPage, 'مؤلف الدروس', 'author@lessons.local', 'admin', true);
  await registerAndLogin(reviewerPage, 'مراجع الدروس', 'reviewer@lessons.local', 'admin', false);
  await registerAndLogin(studentPage, 'طالب الدروس', 'student@lessons.local', null, true);

  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: 'LSN-PATH', name: 'القدرات اللفظية' })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: 'LSN-SUBJ', name: 'التناظر اللفظي' })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: 'LSN-SKL', name: 'علاقة الترادف', kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });

  // 1. Create lesson via LessonEditorPanel using template + Student Preview + Submit for Review
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=lessons`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: 'الدروس' }).click();
  await adminPage.getByRole('button', { name: /إضافة درس/ }).click();
  await adminPage.getByRole('heading', { name: 'إضافة درس جديد' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByLabel('عنوان الدرس *').fill('درس التناظر اللفظي النموذجي');
  await adminPage.getByLabel('المسار *').selectOption(pathId);
  await adminPage.getByLabel('المادة *').selectOption(subjectId);
  await adminPage.getByLabel('نوع الدرس').selectOption('text');
  await adminPage.getByRole('button', { name: 'قالب شرح مفهوم' }).click();
  await adminPage.locator('label', { hasText: 'علاقة الترادف' }).locator('input[type="checkbox"]').check();
  await adminPage.getByLabel('ظاهر على المنصة').check();

  await adminPage.getByTestId('lesson-student-preview-btn').click();
  const preview = adminPage.getByTestId('lesson-student-preview');
  await preview.waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('درس التناظر اللفظي النموذجي').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText(/الفكرة الأساسية/).waitFor({ state: 'visible', timeout: 5000 });

  // Simulate transition rejection on first submit-for-review, then retry without duplicate
  let rejectedWorkflowOnce = false;
  await adminPage.route('**/api/v1/lessons/*/workflow', async (route) => {
    if (!rejectedWorkflowOnce && route.request().method() === 'PATCH') {
      rejectedWorkflowOnce = true;
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'تعذر تحويل حالة الدرس مؤقتًا' }),
      });
      return;
    }
    await route.continue();
  });

  await adminPage.getByTestId('lesson-submit-review-btn').click();
  await adminPage.getByText(/تم حفظ المسودة بنجاح، لكن تعذر إرسالها للمراجعة/).waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.getByRole('heading', { name: 'تعديل الدرس' }).waitFor({ state: 'visible', timeout: 5000 });

  await adminPage.unroute('**/api/v1/lessons/*/workflow');
  await adminPage.getByTestId('lesson-submit-review-btn').click();
  await adminPage.locator('tr', { hasText: 'درس التناظر اللفظي النموذجي' }).waitFor({ state: 'visible', timeout: 10000 });

  const listRes = await (await adminPage.request.get(`${WEB_URL}/api/v1/lessons?search=${encodeURIComponent('درس التناظر اللفظي النموذجي')}`)).json();
  if ((listRes.items || []).length !== 1) {
    throw new Error(`Expected exactly 1 lesson after partial-save retry, got ${(listRes.items || []).length}`);
  }
  const createdLesson = listRes.items[0];
  if (!createdLesson || createdLesson.workflowStatus !== 'pending_review') {
    throw new Error(`Expected pending_review lesson, got ${createdLesson?.workflowStatus}`);
  }

  // 2. Student cannot read pending_review lesson (strict 403 or 404, never 500)
  const studentPendingRes = await studentPage.request.get(`${WEB_URL}/api/v1/lessons/${createdLesson.id}`);
  if (![403, 404].includes(studentPendingRes.status())) {
    throw new Error(`Expected 403 or 404 for pending_review lesson, got ${studentPendingRes.status()}`);
  }

  // 3. Reviewer returns with notes -> author sees reviewer notes -> resubmits -> approves
  const rejected = (await apiPatch(reviewerPage, `/api/v1/lessons/${createdLesson.id}/workflow`, {
    status: 'rejected',
    expectedRevision: createdLesson.revision,
    reviewerNotes: 'أضف مثالاً عددياً واضحاً',
  })).lesson;

  await adminPage.locator('tr', { hasText: 'درس التناظر اللفظي النموذجي' }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByTestId('lesson-reviewer-notes').getByText('أضف مثالاً عددياً واضحاً').waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.locator('label', { hasText: 'علاقة الترادف' }).locator('input[type="checkbox"]').waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.getByLabel('المحتوى النصي *').fill('شرح محدث مع مثال واضح: ليل : نهار (تضاد).');
  await adminPage.getByTestId('lesson-submit-review-btn').click();
  await adminPage.locator('tr', { hasText: 'درس التناظر اللفظي النموذجي' }).waitFor({ state: 'visible', timeout: 10000 });

  const afterResubmit = (await (await reviewerPage.request.get(`${WEB_URL}/api/v1/lessons/${createdLesson.id}`)).json()).lesson;
  await apiPatch(reviewerPage, `/api/v1/lessons/${createdLesson.id}/workflow`, {
    status: 'approved',
    expectedRevision: afterResubmit.revision,
    reviewerNotes: 'تم الاعتماد',
  });

  // 4. Approved lesson is locked from direct edits in UI + learner positive read (via learning-spaces) & forbidden mutation
  await adminPage.locator('tr', { hasText: 'درس التناظر اللفظي النموذجي' }).getByRole('button', { name: /تعديل/ }).click();
  await adminPage.getByText('الدرس معتمد أو مؤرشف؛ التعديل المباشر مقفول في الـBackend.').waitFor({ state: 'visible', timeout: 10000 });

  const topic = (await apiPost(reviewerPage, '/api/v1/foundation/topics', {
    pathId,
    subjectId,
    code: 'LSN-FND-1',
    title: 'موضوع عرض الدرس المعتمد',
    description: 'اختبار قراءة الطالب للدرس المعتمد',
    sortOrder: 1,
    status: 'active',
    isVisible: true,
    isLocked: false,
    skillIds: [skillId],
  })).topic;
  const linkRes = await reviewerPage.request.put(`${WEB_URL}/api/v1/foundation/topics/${topic.id}/lessons/${createdLesson.id}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(reviewerPage) },
    data: { expectedRevision: topic.revision || 1, sortOrder: 1 },
  });
  if (!linkRes.ok()) {
    throw new Error(`Link approved lesson to topic failed: ${linkRes.status()} ${await linkRes.text()}`);
  }
  const studentApprovedRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/foundation/${topic.id}/lessons/${createdLesson.id}`);
  if (studentApprovedRes.status() !== 200) {
    throw new Error(`Expected 200 for student reading approved visible lesson via learning-spaces, got ${studentApprovedRes.status()}`);
  }
  const studentLessonBody = await studentApprovedRes.json();
  if (!String(studentLessonBody?.lesson?.contentText || '').includes('ليل : نهار')) {
    throw new Error(`Expected updated lesson content in learner response, got ${JSON.stringify(studentLessonBody)}`);
  }
  const studentStaffReadRes = await studentPage.request.get(`${WEB_URL}/api/v1/lessons/${createdLesson.id}`);
  if (studentStaffReadRes.status() !== 403) {
    throw new Error(`Expected 403 for student reading staff lesson endpoint, got ${studentStaffReadRes.status()}`);
  }
  const studentMutateRes = await studentPage.request.put(`${WEB_URL}/api/v1/lessons/${createdLesson.id}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(studentPage) },
    data: { expectedRevision: afterResubmit.revision, title: 'محاولة تعديل غير مصرح بها' },
  });
  if (studentMutateRes.status() !== 403) {
    throw new Error(`Expected 403 for student mutating lesson, got ${studentMutateRes.status()}`);
  }

  console.log(JSON.stringify({
    ok: true,
    uiLoginVerified: true,
    partialSaveRetryNoDuplicate: true,
    templateUsed: true,
    previewVerified: true,
    reviewerNotesVerified: true,
    lockedAfterApprove: true,
    learnerPositiveAndForbiddenVerified: true,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
