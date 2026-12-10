import http from 'node:http';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('BLOCKED: Set E2E_ISOLATED_STACK=1 after verifying isolated local stack before running t5f-real-stack');
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
function assertLoopbackUrl(name, raw) {
  if (!raw) throw new Error(`BLOCKED: ${name} is required`);
  const parsed = new URL(raw);
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`BLOCKED: ${name} must target loopback only, got ${parsed.hostname}`);
  }
  return parsed;
}

const WEB_URL = process.env.REAL_STACK_URL || 'http://127.0.0.1:14173';
const API_URL = process.env.REAL_STACK_API_URL || 'http://127.0.0.1:18080';
const DB_URL = process.env.REAL_STACK_DB_URL || '';
assertLoopbackUrl('REAL_STACK_URL', WEB_URL);
assertLoopbackUrl('REAL_STACK_API_URL', API_URL);
const parsedDb = assertLoopbackUrl('REAL_STACK_DB_URL', DB_URL);
const dbName = parsedDb.pathname.replace(/^\//, '').toLowerCase();
if (!dbName || dbName.includes('neon') || dbName.includes('prod')) {
  throw new Error(`BLOCKED: REAL_STACK_DB_URL must point to a disposable local DB, got "${dbName}"`);
}

const API_BIN = process.env.T5F_API_BIN || '';
if (!API_BIN) {
  throw new Error('BLOCKED: T5F_API_BIN env var pointing to built local Go API binary is required');
}
const PSQL_BIN = process.env.T5F_PSQL_BIN || 'psql';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = process.env.T5F_WEB_DIR || path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(WEB_DIR, '../..');

const S3_PORT = Number(process.env.T5F_S3_PORT || '19000');
const REDIS_PORT = Number(process.env.T5F_REDIS_PORT || '16379');
const WEB_PORT = Number(new URL(WEB_URL).port || '14173');

const PATH_ID = '10000000-0000-4000-8000-000000000001';
const SUBJECT_ID = '10000000-0000-4000-8000-000000000002';
const SKILL_ID = '10000000-0000-4000-8000-000000000003';

// 1. Local S3/R2-compatible object store
const objects = new Map();
const s3Server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'PUT, GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const key = decodeURIComponent((req.url || '/').split('?')[0]);
  if (req.method === 'PUT') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      const etag = createHash('md5').update(buf).digest('hex');
      const sha256 = createHash('sha256').update(buf).digest('hex');
      objects.set(key, { buf, mime: req.headers['content-type'] || 'application/octet-stream', etag, sha256 });
      res.writeHead(200, { ETag: `"${etag}"` });
      res.end();
    });
    return;
  }
  const entry = objects.get(key);
  if (!entry) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': entry.mime,
    'Content-Length': String(entry.buf.length),
    ETag: `"${entry.etag}"`,
    'X-Amz-Meta-Sha256': entry.sha256,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(entry.buf);
});
await new Promise((resolve) => s3Server.listen(S3_PORT, '127.0.0.1', resolve));

// 2. Minimal RESP2 stub for Redis session/rate-limit calls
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
      for (let i = 0; i < count; i++) {
        idx++;
        args.push(lines[idx++]);
      }
      const consumed = lines.slice(0, idx).join('\r\n').length + 2;
      buf = buf.slice(consumed);
      const cmd = (args[0] || '').toUpperCase();
      if (cmd === 'PING') sock.write('+PONG\r\n');
      else if (cmd === 'HELLO') sock.write('%1\r\n$5\r\nproto\r\n:2\r\n');
      else if (cmd === 'GET') {
        const val = redisKv.get(args[1]);
        sock.write(val === undefined ? '$-1\r\n' : `$${Buffer.byteLength(val)}\r\n${val}\r\n`);
      } else if (cmd === 'SET') {
        redisKv.set(args[1], args[2] ?? '');
        sock.write('+OK\r\n');
      } else if (cmd === 'DEL') {
        let deleted = 0;
        for (const k of args.slice(1)) if (redisKv.delete(k)) deleted++;
        sock.write(`:${deleted}\r\n`);
      } else if (cmd === 'INCR') {
        const next = (Number(redisKv.get(args[1]) || '0') || 0) + 1;
        redisKv.set(args[1], String(next));
        sock.write(`:${next}\r\n`);
      } else if (cmd === 'EXISTS') {
        sock.write(`:${redisKv.has(args[1]) ? 1 : 0}\r\n`);
      } else if (cmd === 'PUBLISH') {
        sock.write(':0\r\n');
      } else {
        sock.write('+OK\r\n');
      }
    }
  });
});
await new Promise((resolve) => redisServer.listen(REDIS_PORT, '127.0.0.1', resolve));

function buildTwoPageMathPdf() {
  const page2Stream = [
    'q',
    '0.08 0.08 0.08 rg',
    '72 680 468 28 re f',
    '72 560 468 46 re f',
    '72 420 468 46 re f',
    'Q',
  ].join('\n');
  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(page2Stream, 'utf8')} >>\nstream\n${page2Stream}\nendstream\nendobj\n`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

async function waitForOk(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const apiProc = spawn(API_BIN, [], {
  cwd: REPO_ROOT,
  env: {
    ...process.env,
    DATABASE_URL: DB_URL,
    REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
    CLASSROOM_PIN_SECRET: 't5f-local-pin-secret-32-chars-ok',
    HTTP_ADDR: new URL(API_URL).host,
    WEB_ORIGIN: WEB_URL,
    AUTH_COOKIE_SECURE: 'false',
    R2_ENDPOINT: `http://127.0.0.1:${S3_PORT}`,
    R2_ACCOUNT_ID: 'local',
    R2_BUCKET: 'public',
    R2_PRIVATE_BUCKET: 'private',
    R2_ACCESS_KEY_ID: 'test',
    R2_SECRET_ACCESS_KEY: 'test',
    R2_PUBLIC_BASE_URL: `http://127.0.0.1:${S3_PORT}/public`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

const viteProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(WEB_PORT)],
  {
    cwd: WEB_DIR,
    env: { ...process.env, E2E_API_TARGET: API_URL },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

function grantRoleSql(email, role) {
  execFileSync(PSQL_BIN, [
    '-h', parsedDb.hostname, '-p', parsedDb.port || '5432', '-U', parsedDb.username || 'almeaa', '-d', dbName, '-c',
    `INSERT INTO user_roles(user_id, role) SELECT id, '${role}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;`,
  ], { stdio: 'inherit' });
}

async function registerAndLogin(page, name, email, roleToGrant) {
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  const csrf0 = (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
  const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
    headers: { 'X-CSRF-Token': csrf0 },
    data: { name, email, password: 'Password123!' },
  });
  if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()}`);
  const regBody = await reg.json();
  if (roleToGrant) grantRoleSql(email, roleToGrant);
  const csrf1 = (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
  const login = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
    headers: { 'X-CSRF-Token': csrf1 },
    data: { email, password: 'Password123!' },
  });
  if (!login.ok()) throw new Error(`Login ${email} failed: ${login.status()}`);
  return { userId: regBody.user.id, csrf: (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken };
}

async function freshCsrf(page) {
  return (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
}

let browser;
try {
  await waitForOk(`${API_URL}/health/live`, 30000);
  await waitForOk(`${WEB_URL}/`, 30000);

  browser = await chromium.launch();
  const makePage = async (label) => {
    const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
    p.on('response', async (r) => {
      if (r.status() >= 400 && r.url().includes('/workflow')) {
        console.log(`[${label} WORKFLOW ERR]`, r.status(), r.url(), await r.text().catch(() => ''));
      }
    });
    return p;
  };

  const adminPage = await makePage('admin');
  const authorPage = await makePage('author');
  const reviewerPage = await makePage('reviewer');
  const unrelatedPage = await makePage('unrelated');
  const studentPage = await makePage('student');

  const admin = await registerAndLogin(adminPage, 'مدير المصنع', 'admin@t5f.local', 'admin');
  const author = await registerAndLogin(authorPage, 'المؤلف الأول', 'author@t5f.local', 'teacher');
  const reviewer = await registerAndLogin(reviewerPage, 'المراجع العلمي', 'reviewer@t5f.local', 'teacher');
  const unrelated = await registerAndLogin(unrelatedPage, 'مدرب غير مكلف', 'unrelated@t5f.local', 'teacher');
  const student = await registerAndLogin(studentPage, 'طالب الاختبار', 'student@t5f.local', null);

  // Admin sets scoped trainer scopes & permissions
  const setScope = async (uid, canPublish) => {
    const res = await adminPage.request.put(`${WEB_URL}/api/v1/content/trainer-scopes/${uid}`, {
      headers: { 'X-CSRF-Token': admin.csrf },
      data: {
        pathIds: [],
        subjectIds: [SUBJECT_ID],
        permissions: { manageQuestions: true, canPublish },
      },
    });
    if (!res.ok()) throw new Error(`setTrainerScope(${uid}) failed: ${res.status()} ${await res.text()}`);
  };
  await setScope(author.userId, false);
  await setScope(reviewer.userId, true);
  await setScope(unrelated.userId, false);

  // Admin creates a question collection to verify draft vs approved collection membership
  const colRes = await adminPage.request.post(`${WEB_URL}/api/v1/questions/collections`, {
    headers: { 'X-CSRF-Token': admin.csrf },
    data: {
      name: 'تجميعات T5F',
      pathId: PATH_ID,
      subjectId: SUBJECT_ID,
      color: 'red',
      showPractice: true,
      showSkills: true,
      showExams: false,
      showMocks: false,
      showLibrary: false,
    },
  });
  if (!colRes.ok()) throw new Error(`Create collection failed: ${colRes.status()} ${await colRes.text()}`);
  const collectionId = (await colRes.json()).item.id;

  // Admin opens /admin-dashboard/questions, selects author & reviewer, uploads PDF -> page 2 -> smart crop 1 -> reload -> resume -> crop 2
  await adminPage.goto(`${WEB_URL}/admin-dashboard/questions`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByLabel('مسار فلتر الأسئلة').selectOption(PATH_ID);
  await adminPage.getByLabel('مادة فلتر الأسئلة').selectOption(SUBJECT_ID);

  const factory = adminPage.getByTestId('question-import-media-factory');
  await factory.getByLabel('المؤلف المكلف للدفعة').waitFor({ state: 'visible', timeout: 10000 });
  await factory.getByLabel('المؤلف المكلف للدفعة').selectOption(author.userId);
  await factory.getByLabel('المراجع العلمي المكلف للدفعة').selectOption(reviewer.userId);
  await factory.getByLabel('رمز المستند').fill('T5F');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('1');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption(SKILL_ID);

  const cropper = adminPage.getByTestId('question-page-cropper');
  const pdfBuf = buildTwoPageMathPdf();
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 't5f-math.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuf,
  });

  const nav = cropper.getByTestId('pdf-page-navigator');
  await nav.getByRole('button', { name: 'الصفحة التالية في PDF' }).click();
  await nav.getByText('فهرس PDF: صفحة 2 من 2').waitFor({ state: 'visible', timeout: 10000 });

  await cropper.getByTestId('smart-detect-regions-btn').click();
  const cands = cropper.getByTestId('smart-candidate-box');
  await cands.first().waitFor({ state: 'visible', timeout: 10000 });
  await cands.nth(0).click();
  await cropper.getByRole('button', { name: /قص وإضافة إلى الدفعة/ }).click();

  await adminPage.waitForFunction(() => {
    const ta = document.querySelector('textarea[dir="ltr"]');
    if (!ta) return false;
    try { return JSON.parse(ta.value).length === 1; } catch { return false; }
  }, { timeout: 15000 });

  const privateKeysBeforeReload = Array.from(objects.keys()).filter((k) => k.startsWith('/private/'));
  const publicKeysBeforeReload = Array.from(objects.keys()).filter((k) => k.startsWith('/public/'));
  if (privateKeysBeforeReload.length !== 1 || publicKeysBeforeReload.length !== 1) {
    throw new Error(`Expected 1 private PDF + 1 public WebP, got priv=${privateKeysBeforeReload.length} pub=${publicKeysBeforeReload.length}`);
  }

  // Reload, resume, reselect matching PDF, crop 2nd region WITHOUT re-uploading private PDF and WITHOUT manual question number edit
  await adminPage.reload({ waitUntil: 'domcontentloaded' });
  await adminPage.getByLabel('مسار فلتر الأسئلة').selectOption(PATH_ID);
  await adminPage.getByLabel('مادة فلتر الأسئلة').selectOption(SUBJECT_ID);
  await adminPage.getByTestId('question-import-resume-banner').getByRole('button', { name: 'استئناف المشروع' }).click();
  await factory.getByLabel('المؤلف المكلف للدفعة').selectOption(author.userId);
  await factory.getByLabel('المراجع العلمي المكلف للدفعة').selectOption(reviewer.userId);
  await cropper.locator('input[type="file"]').setInputFiles({
    name: 't5f-math.pdf',
    mimeType: 'application/pdf',
    buffer: pdfBuf,
  });
  await nav.getByText('فهرس PDF: صفحة 2 من 2').waitFor({ state: 'visible', timeout: 10000 });
  await cropper.getByTestId('smart-detect-regions-btn').click();
  await cands.nth(1).waitFor({ state: 'visible', timeout: 10000 });
  await cands.nth(1).click();
  await cropper.getByRole('button', { name: /قص وإضافة إلى الدفعة/ }).click();

  await adminPage.waitForFunction(() => {
    const ta = document.querySelector('textarea[dir="ltr"]');
    if (!ta) return false;
    try { return JSON.parse(ta.value).length === 2; } catch { return false; }
  }, { timeout: 15000 });

  const privateKeysAfter = Array.from(objects.keys()).filter((k) => k.startsWith('/private/'));
  if (privateKeysAfter.length !== 1) {
    throw new Error(`Expected NO duplicate PDF upload on resume, got ${privateKeysAfter.length}`);
  }

  // Fill draft explanation for both questions
  const editBtns = adminPage.getByRole('button', { name: 'تحرير AI Context والشرح' });
  await editBtns.nth(0).click();
  await adminPage.getByText('الشرح المقترح في المسودة (غير معتمد أكاديميًا)').locator('..').locator('textarea').fill('شرح السؤال الأول.');
  await adminPage.getByRole('button', { name: 'إغلاق AI Context' }).click();
  await editBtns.nth(1).click();
  await adminPage.getByText('الشرح المقترح في المسودة (غير معتمد أكاديميًا)').locator('..').locator('textarea').fill('شرح السؤال الثاني.');
  await adminPage.getByRole('button', { name: 'إغلاق AI Context' }).click();

  // Similarity + Dry-Run + Write
  await adminPage.getByTestId('check-bank-similarity-btn').click();
  await adminPage.getByTestId('check-bank-similarity-btn').filter({ hasText: 'تم فحص' }).waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.getByRole('button', { name: 'فحص الدفعة قبل الاستيراد' }).click();
  await adminPage.getByRole('button', { name: 'استيراد الأسئلة كمسودات' }).waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.waitForFunction(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('استيراد الأسئلة كمسودات'));
    return btn && !btn.disabled;
  }, { timeout: 10000 });
  await adminPage.getByRole('button', { name: 'استيراد الأسئلة كمسودات' }).click();

  const handoff = adminPage.getByTestId('batch-workflow-handoff');
  await handoff.waitFor({ state: 'visible', timeout: 15000 });

  const batchRes = await (await adminPage.request.get(`${WEB_URL}/api/v1/questions/import-batches/BATCH_T5F_P001`)).json();
  const q1Id = batchRes.batch.questions[0].ID;
  const q2Id = batchRes.batch.questions[1].ID;

  // Link both draft questions to the collection
  const linkCsrf = await freshCsrf(adminPage);
  for (const qId of [q1Id, q2Id]) {
    const linkRes = await adminPage.request.put(`${WEB_URL}/api/v1/questions/${qId}/collections`, {
      headers: { 'X-CSRF-Token': linkCsrf },
      data: { collectionIds: [collectionId] },
    });
    if (!linkRes.ok()) throw new Error(`Link draft collection member ${qId} failed: ${linkRes.status()} ${await linkRes.text()}`);
  }

  // 1. Draft blocked from student & practice
  const draftLearnerRes = await studentPage.request.get(`${WEB_URL}/api/v1/questions/${q1Id}`);
  if (draftLearnerRes.status() === 200) throw new Error(`Draft ${q1Id} leaked to student!`);
  const draftSelfRes = await studentPage.request.post(`${WEB_URL}/api/v1/assessment-attempts/self`, {
    headers: { 'X-CSRF-Token': await freshCsrf(studentPage) },
    data: {
      collectionId, collectionSurface: 'training', pathId: PATH_ID, subjectId: SUBJECT_ID,
      sectionId: '', skillIds: [], difficulty: '', questionType: '', evidenceType: 'assessment',
      questionCount: 1, timeLimitMinutes: 10, startKey: 't5f-draft-1',
    },
  });
  if (draftSelfRes.status() === 200 || draftSelfRes.status() === 201) {
    throw new Error(`Draft self-practice unexpectedly succeeded: ${draftSelfRes.status()}`);
  }

  // 2. Unrelated teacher blocked (403 on StaffGet, excluded from StaffList)
  const unrelatedStaffGet = await unrelatedPage.request.get(`${WEB_URL}/api/v1/questions/${q1Id}/staff`);
  if (unrelatedStaffGet.status() !== 403) throw new Error(`Expected 403 for unrelated staff get, got ${unrelatedStaffGet.status()}`);
  const unrelatedList = await (await unrelatedPage.request.get(`${WEB_URL}/api/v1/questions`)).json();
  if ((unrelatedList.items || []).some((it) => it.id === q1Id)) {
    throw new Error(`Unrelated trainer saw unassigned question ${q1Id} in StaffList!`);
  }

  // 3. Assigned author cannot self-approve (409), submits via /trainer-dashboard UI
  const selfApprove = await authorPage.request.patch(`${WEB_URL}/api/v1/questions/${q1Id}/workflow`, {
    headers: { 'X-CSRF-Token': await freshCsrf(authorPage) },
    data: { expectedCurrentVersion: 1, status: 'approved', reviewerNotes: '' },
  });
  if (selfApprove.status() === 200) throw new Error('Author must NOT be able to self-approve!');

  await authorPage.goto(`${WEB_URL}/trainer-dashboard`, { waitUntil: 'domcontentloaded' });
  await authorPage.getByRole('button', { name: 'بنك الأسئلة والتمارين' }).click();
  const authorQ1Card = authorPage.locator('div.rounded-3xl', { hasText: 'QDR-QNT-T5F-P001-Q01' });
  await authorQ1Card.getByText('مؤلف مكلف').waitFor({ state: 'visible', timeout: 10000 });
  await authorQ1Card.getByRole('button', { name: 'مسودة (إرسال للمراجعة)' }).click();
  await authorQ1Card.getByRole('button', { name: 'قيد المراجعة (سحب)' }).waitFor({ state: 'visible', timeout: 10000 });

  // 4. Assigned reviewer rejects with reason via /trainer-dashboard UI, author resubmits, reviewer approves
  await reviewerPage.goto(`${WEB_URL}/trainer-dashboard`, { waitUntil: 'domcontentloaded' });
  await reviewerPage.getByRole('button', { name: 'بنك الأسئلة والتمارين' }).click();
  const reviewerQ1Card = reviewerPage.locator('div.rounded-3xl', { hasText: 'QDR-QNT-T5F-P001-Q01' });
  await reviewerQ1Card.getByText('مراجع علمي مكلف').waitFor({ state: 'visible', timeout: 10000 });
  await reviewerQ1Card.getByLabel('ملاحظة مراجعة QDR-QNT-T5F-P001-Q01').fill('توضيح المعطيات');
  await reviewerQ1Card.getByRole('button', { name: 'إرجاع للتعديل' }).click();
  await reviewerQ1Card.getByText('بانتظار إرسال المؤلف (rejected)').waitFor({ state: 'visible', timeout: 10000 });

  await authorPage.reload({ waitUntil: 'domcontentloaded' });
  await authorPage.getByRole('button', { name: 'بنك الأسئلة والتمارين' }).click();
  await authorQ1Card.getByRole('button', { name: 'مرفوض (إعادة للمراجعة)' }).click();
  await authorQ1Card.getByRole('button', { name: 'قيد المراجعة (سحب)' }).waitFor({ state: 'visible', timeout: 10000 });

  await reviewerPage.reload({ waitUntil: 'domcontentloaded' });
  await reviewerPage.getByRole('button', { name: 'بنك الأسئلة والتمارين' }).click();
  await reviewerQ1Card.getByRole('button', { name: 'اعتماد أكاديمي' }).click();
  await reviewerQ1Card.getByText('معتمد', { exact: true }).waitFor({ state: 'visible', timeout: 10000 });

  // 5. Revoke author scope mid-work -> author blocked (403) on q2Id
  const revokeRes = await adminPage.request.put(`${WEB_URL}/api/v1/content/trainer-scopes/${author.userId}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { pathIds: [], subjectIds: [], permissions: { manageQuestions: false, canPublish: false } },
  });
  if (!revokeRes.ok()) throw new Error(`Revoke scope failed: ${revokeRes.status()}`);
  const afterRevoke = await authorPage.request.patch(`${WEB_URL}/api/v1/questions/${q2Id}/workflow`, {
    headers: { 'X-CSRF-Token': await freshCsrf(authorPage) },
    data: { expectedCurrentVersion: 1, status: 'pending_review', reviewerNotes: '' },
  });
  if (afterRevoke.status() !== 403) throw new Error(`Expected 403 after scope revoke, got ${afterRevoke.status()}`);

  // 6. Approved q1 visible to student (200) without private fields; entitled self-practice consumes only approved q1 (q2 still hidden)
  const approvedLearnerRes = await studentPage.request.get(`${WEB_URL}/api/v1/questions/${q1Id}`);
  if (!approvedLearnerRes.ok()) throw new Error(`Approved ${q1Id} not visible to student: ${approvedLearnerRes.status()}`);
  const learnerBody = await approvedLearnerRes.json();
  if ('correctOptionIndex' in learnerBody.question || 'sourceMeta' in learnerBody.question || 'aiContext' in learnerBody.question) {
    throw new Error(`Private fields leaked: ${JSON.stringify(Object.keys(learnerBody.question))}`);
  }
  execFileSync(PSQL_BIN, [
    '-h', parsedDb.hostname, '-p', parsedDb.port || '5432', '-U', parsedDb.username || 'almeaa', '-d', dbName, '-c',
    `INSERT INTO entitlements(user_id, source_type, scope_type, scope_id, status, idempotency_key) VALUES ('${student.userId}', 'admin_grant', 'path', '${PATH_ID}', 'active', 't5f-student-path') ON CONFLICT DO NOTHING;`,
  ], { stdio: 'inherit' });
  const draftExcludeRes = await studentPage.request.post(`${WEB_URL}/api/v1/assessment-attempts/self`, {
    headers: { 'X-CSRF-Token': await freshCsrf(studentPage) },
    data: {
      collectionId, collectionSurface: 'training', pathId: PATH_ID, subjectId: SUBJECT_ID,
      sectionId: '', skillIds: [], difficulty: '', questionType: '', evidenceType: 'assessment',
      questionCount: 2, timeLimitMinutes: 10, startKey: 't5f-entitled-2',
    },
  });
  if (draftExcludeRes.status() === 200 || draftExcludeRes.status() === 201) {
    throw new Error(`Expected draft q2 to be excluded from 2-question collection practice, got ${draftExcludeRes.status()}`);
  }
  const practiceAfterRes = await studentPage.request.post(`${WEB_URL}/api/v1/assessment-attempts/self`, {
    headers: { 'X-CSRF-Token': await freshCsrf(studentPage) },
    data: {
      collectionId, collectionSurface: 'training', pathId: PATH_ID, subjectId: SUBJECT_ID,
      sectionId: '', skillIds: [], difficulty: '', questionType: '', evidenceType: 'assessment',
      questionCount: 1, timeLimitMinutes: 10, startKey: 't5f-entitled-1',
    },
  });
  if (!practiceAfterRes.ok()) throw new Error(`Entitled practice start failed: ${practiceAfterRes.status()} ${await practiceAfterRes.text()}`);
  const practiceAfter = await practiceAfterRes.json();
  const practiceIds = (practiceAfter.attempt?.questions || []).map((it) => it.questionId || it.id);
  if (!practiceIds.includes(q1Id) || practiceIds.includes(q2Id)) {
    throw new Error(`Expected only approved ${q1Id} in student practice collection, got ${JSON.stringify(practiceIds)}`);
  }

  console.log(JSON.stringify({
    ok: true,
    privatePdfCount: privateKeysAfter.length,
    publicWebpCount: Array.from(objects.keys()).filter((k) => k.startsWith('/public/')).length,
    q1Id,
    q2Id,
    draftBlockedStatus: draftLearnerRes.status(),
    unrelatedBlockedStatus: unrelatedStaffGet.status(),
    selfApproveStatus: selfApprove.status(),
    afterRevokeStatus: afterRevoke.status(),
    approvedVisibleStatus: approvedLearnerRes.status(),
    practiceIds,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  viteProc.kill();
  apiProc.kill();
  s3Server.close();
  redisServer.close();
}
