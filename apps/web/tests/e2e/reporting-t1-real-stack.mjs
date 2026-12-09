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
  throw new Error('reporting-t1-real-stack.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18091';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14184';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16390');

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
    CLASSROOM_PIN_SECRET: 'reporting-t1-local-pin-secret-32c',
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
  const adminPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const studentPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const teacherPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();

  const ts = Date.now();
  await registerAndLoginUI(adminPage, 'مدير التقارير', `rep_admin_${ts}@test.local`, 'admin');
  await registerAndLoginUI(studentPage, '=SUM(1,1)', `rep_student_${ts}@test.local`, 'student');
  await registerAndLoginUI(teacherPage, 'معلم خارج النطاق', `rep_teacher_${ts}@test.local`, 'teacher');

  // Seed taxonomy, approved question + published assessment, and one finalized student attempt
  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: `REP-P-${ts}`, name: 'مسار التقارير' })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: `REP-S-${ts}`, name: 'الرياضيات' })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: `REP-SK-${ts}`, name: 'النسبة المئوية', kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });

  const question = (await apiPost(adminPage, '/api/v1/questions', {
    questionCode: `REP-Q-${ts}`,
    ownerType: 'platform',
    version: {
      pathId,
      subjectId,
      type: 'mcq',
      text: 'ما قيمة ٥٠٪ من ٢٠؟',
      options: [{ text: '١٠' }, { text: '٥' }, { text: '١٥' }, { text: '٢٠' }],
      correctOptionIndex: 0,
      explanation: 'نصف العشرين يساوي ١٠.',
      skillLinks: [{ skillId, relationType: 'main' }],
    },
  })).question;
  await apiPatch(adminPage, `/api/v1/questions/${question.id}/workflow`, { status: 'pending_review', expectedCurrentVersion: question.currentVersion || 1, reviewerNotes: 'r' });
  await apiPatch(adminPage, `/api/v1/questions/${question.id}/workflow`, { status: 'approved', expectedCurrentVersion: question.currentVersion || 1, reviewerNotes: 'ok' });

  const assessment = (await apiPost(adminPage, '/api/v1/assessments', {
    code: `REP-A-${ts}`, ownerType: 'platform', isVisible: true,
    version: {
      version: 1, accessType: 'free', title: '+اختبار التقارير المهنية', description: 'اختبار تقارير',
      pathId, subjectId, kind: 'normal', normalMode: 'practice',
      showExplanations: true, showAnswers: true, showResultsReport: true, returnToSourceOnFinish: false,
      maxAttempts: 3, passingScore: 50, timeLimitSeconds: null,
      randomizeQuestions: false, randomizeOptions: false, showProgressBar: true,
      requireAnswerBeforeNext: false, allowQuestionReview: true, optionLayout: 'auto',
      mockCategory: '', mockTargetScore: null, mockStrictSectionLock: null, mockPresentationMode: '',
      presentation: {}, revisionNote: 'تقرير',
    },
    sections: [{ title: 'القسم الأول', subjectId, sortOrder: 1, timeLimitSeconds: null, domain: 'foundation', strictLock: false }],
    questions: [{ questionId: question.id, questionVersion: 1, sectionId: '', sortOrder: 1, points: 1 }],
  })).assessment;
  const assessInReview = (await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/workflow`, { status: 'pending_review', expectedRevision: assessment.revision, reviewerNotes: 'r' })).assessment;
  const assessApproved = (await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/workflow`, { status: 'approved', expectedRevision: assessInReview.revision, reviewerNotes: 'ok' })).assessment;
  await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/publication`, { published: true, expectedRevision: assessApproved.revision });

  const placement = (await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/placements`, {
    slot: 'training', accessType: 'free', pathId, subjectId, isVisible: true, sortOrder: 1,
  })).placement;

  // Student completes attempt through real UI
  const started = await apiPost(studentPage, `/api/v1/assessment-placements/${placement.id}/start`, { startKey: `rep-start-${ts}` });
  const attemptId = started.attempt.id;
  await studentPage.goto(`${WEB_URL}/assessment-attempts/${encodeURIComponent(attemptId)}`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByText('ما قيمة ٥٠٪ من ٢٠؟').waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('button', { name: /١٠/ }).first().click();
  await studentPage.getByRole('button', { name: /إنهاء وتسليم|تسليم/ }).click();
  await studentPage.waitForURL(/\/assessment-results\//, { timeout: 15000 });

  // 1. Admin CSV export includes UTF-8 BOM and neutralizes formula injection on student_name and title
  const csvRes = await adminPage.request.get(`${WEB_URL}/api/v1/reports/results.csv`);
  if (!csvRes.ok()) throw new Error(`Expected 200 on admin CSV export, got ${csvRes.status()}`);
  const csvBuf = await csvRes.body();
  if (csvBuf[0] !== 0xEF || csvBuf[1] !== 0xBB || csvBuf[2] !== 0xBF) {
    throw new Error('Expected UTF-8 BOM on CSV export');
  }
  const csvText = csvBuf.toString('utf8');
  if (!csvText.includes("'=SUM(1,1)") || !csvText.includes("'+اختبار التقارير المهنية")) {
    throw new Error(`Expected formula-neutralized cells in CSV:\n${csvText}`);
  }

  // 2. Unscoped teacher cannot export platform results
  const teacherCsvRes = await teacherPage.request.get(`${WEB_URL}/api/v1/reports/results.csv`);
  if (teacherCsvRes.status() !== 403 && teacherCsvRes.status() !== 400) {
    throw new Error(`Expected 400/403 for unscoped teacher CSV export, got ${teacherCsvRes.status()}`);
  }

  // 3. Admin /reports UI + Printable Report / PDF Preview at 390px and 1440px RTL
  for (const width of [390, 1440]) {
    await adminPage.setViewportSize({ width, height: 900 });
    await adminPage.goto(`${WEB_URL}/reports`, { waitUntil: 'domcontentloaded' });
    await adminPage.getByTestId('report-print-preview-btn').waitFor({ state: 'visible', timeout: 10000 });
    const overflow = await adminPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`Horizontal overflow on /reports at ${width}px: ${overflow}px`);
  }

  await adminPage.getByTestId('report-print-preview-btn').click();
  const preview = adminPage.getByTestId('report-print-preview');
  await preview.waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('تقرير التقييم والأداء المهني').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('+اختبار التقارير المهنية').waitFor({ state: 'visible', timeout: 5000 });

  const pdfBuffer = await adminPage.pdf({ format: 'A4', printBackground: true });
  if (!pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new Error('Generated PDF does not start with %PDF- signature');
  }

  console.log(JSON.stringify({
    ok: true,
    redisMode: 'loopback_mock',
    csvUtf8BomVerified: true,
    csvFormulaInjectionNeutralized: true,
    unscopedTeacherDeniedStatus: teacherCsvRes.status(),
    printPreviewVerified: true,
    generatedPdfBytes: pdfBuffer.length,
    rtlViewportsVerified: [390, 1440],
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
