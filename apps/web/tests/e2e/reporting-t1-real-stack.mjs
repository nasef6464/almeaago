import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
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
const REDIS_BIN = process.env.E2E_REDIS_BIN || '';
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
if (!/^almeaa_[a-z0-9_]*_(test|e2e|p7|verify|t1)$/i.test(dbName) || /prod|neon/i.test(dbName)) {
  throw new Error(`Refusing non-disposable database "${dbName}"`);
}
if (!API_BIN) {
  throw new Error('E2E_API_BIN is required');
}
if (!REDIS_BIN) {
  throw new Error('E2E_REDIS_BIN is required so reporting-t1-real-stack runs against a real Redis instance');
}

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

function isPortListening(host, port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (up) => { sock.destroy(); resolve(up); };
    sock.setTimeout(500);
    sock.on('connect', () => done(true));
    sock.on('timeout', () => done(false));
    sock.on('error', () => done(false));
  });
}

function redisCommand(port, ...args) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: '127.0.0.1', port });
    let data = '';
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      if (err) reject(err);
      else resolve(val);
    };
    sock.setTimeout(3000);
    sock.on('timeout', () => finish(new Error(`Redis ${args[0]} timed out`)));
    sock.on('error', (err) => finish(err));
    sock.on('connect', () => {
      const payload = [`*${args.length}`, ...args.map((a) => `$${Buffer.byteLength(String(a))}\r\n${String(a)}`)].join('\r\n') + '\r\n';
      sock.write(payload);
    });
    sock.on('data', (chunk) => {
      data += chunk.toString('utf8');
      if (data.startsWith('+') || data.startsWith(':') || data.startsWith('-')) {
        if (data.includes('\r\n')) finish(null, data.trim());
      } else if (data.startsWith('$')) {
        const firstCr = data.indexOf('\r\n');
        if (firstCr >= 0) {
          const len = Number(data.slice(1, firstCr));
          if (len === -1) return finish(null, null);
          const rest = data.slice(firstCr + 2);
          if (Buffer.byteLength(rest) >= len + 2) finish(null, rest.slice(0, len));
        }
      }
    });
  });
}

if (await isPortListening('127.0.0.1', REDIS_PORT)) {
  throw new Error(`Refusing to share pre-existing Redis port 127.0.0.1:${REDIS_PORT}`);
}

const redisDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'almeaa-t1-redis-'));
const redisProc = spawn(
  REDIS_BIN,
  ['--bind', '127.0.0.1', '--port', String(REDIS_PORT), '--dir', redisDataDir, '--save', '', '--appendonly', 'no'],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);
let redisExited = false;
redisProc.on('exit', () => { redisExited = true; });
let redisVersion = '';
for (let i = 0; i < 40; i++) {
  if (redisExited) throw new Error('Owned redis-server exited before becoming ready');
  try {
    const pong = await redisCommand(REDIS_PORT, 'PING');
    if (pong === '+PONG') {
      const info = await redisCommand(REDIS_PORT, 'INFO', 'server');
      const m = String(info || '').match(/redis_version:([^\r\n]+)/);
      redisVersion = m ? m[1] : 'unknown';
      const probeKey = `t1:probe:${Date.now()}`;
      await redisCommand(REDIS_PORT, 'SET', probeKey, 'ok');
      const got = await redisCommand(REDIS_PORT, 'GET', probeKey);
      await redisCommand(REDIS_PORT, 'DEL', probeKey);
      if (got !== 'ok') throw new Error(`Redis roundtrip failed: ${got}`);
      break;
    }
  } catch {}
  await delay(150);
}
if (!redisVersion) throw new Error('Timed out waiting for owned redis-server');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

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
  ['node_modules/vite/bin/vite.js', ...(process.env.E2E_REPORTING_BUILT_PREVIEW==='1'?['preview']:[]), '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
  { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
);
viteProc.stdout.on('data', (d) => process.stdout.write(`[VITE] ${d}`));
viteProc.stderr.on('data', (d) => process.stderr.write(`[VITE] ${d}`));

async function freshCsrf(page) {
  return (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
}

async function registerAndLoginUI(page, name, email, roleToGrant) {
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { name, email, password: 'Password123!' },
  });
  if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()}`);
  const body = await reg.json();
  if (roleToGrant) {
    execFileSync(PSQL_BIN, [DB_URL, '-v', 'ON_ERROR_STOP=1'], {
      input: `INSERT INTO user_roles(user_id, role) SELECT id, '${roleToGrant}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;\n`,
      encoding: 'utf8',
      env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
      stdio: ['pipe', 'inherit', 'inherit'],
    });
  }
  const form = page.locator('#smart-login-form');
  await form.waitFor({ state: 'visible', timeout: 10000 });
  await form.locator('input').nth(0).fill(email);
  await form.locator('input[type="password"]').fill('Password123!');
  const loginPromise = page.waitForResponse((r) => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await form.locator('button[type="submit"]').click();
  const loginRes = await loginPromise;
  if (loginRes.status() !== 200) throw new Error(`Login ${email} failed: ${loginRes.status()}`);
  await form.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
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

  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) });
  const adminPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const studentPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const teacherPage = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();

  const ts = Date.now();
  const reportTitle = `+اختبار التقارير المهنية ${ts}`;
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
      version: 1, accessType: 'free', title: reportTitle, description: 'اختبار تقارير',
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

  // 1. Admin CSV export includes UTF-8 BOM and neutralizes formula injection on student_name and title (verified via CSV parser)
  const csvRes = await adminPage.request.get(`${WEB_URL}/api/v1/reports/results.csv`);
  if (!csvRes.ok()) throw new Error(`Expected 200 on admin CSV export, got ${csvRes.status()}`);
  const csvBuf = await csvRes.body();
  if (csvBuf[0] !== 0xEF || csvBuf[1] !== 0xBB || csvBuf[2] !== 0xBF) {
    throw new Error('Expected UTF-8 BOM on CSV export');
  }
  const csvText = csvBuf.subarray(3).toString('utf8');
  const parsedCsv = parseCsv(csvText);
  if (parsedCsv.length < 2) {
    throw new Error(`Expected CSV header + at least 1 row, got ${parsedCsv.length}`);
  }
  const header = parsedCsv[0];
  const studentIdx = header.indexOf('student_name');
  const titleIdx = header.indexOf('title');
  if (studentIdx < 0 || titleIdx < 0) {
    throw new Error(`Expected student_name and title columns in CSV header: ${JSON.stringify(header)}`);
  }
  const matchedRow = parsedCsv.slice(1).find(
    (r) => r[studentIdx] === "'=SUM(1,1)" && r[titleIdx] === "'"+reportTitle,
  );
  if (!matchedRow) {
    throw new Error(`Expected formula-neutralized parsed CSV cells, got rows=${JSON.stringify(parsedCsv)}`);
  }

  // Native Excel: actual browser download plus an independent spreadsheet
  // reader of the emitted file. Python/openpyxl is a test-only tool.
  await adminPage.goto(`${WEB_URL}/reports`,{waitUntil:'domcontentloaded'});
  const xlsxButton=adminPage.getByRole('button',{name:'Excel (XLSX)'});
  await xlsxButton.waitFor({state:'visible'});
  const xlsxResponsePromise=adminPage.waitForResponse(r=>r.url().includes('/api/v1/reports/results.xlsx'));
  const xlsxDownloadPromise=adminPage.waitForEvent('download');
  await xlsxButton.click();
  const xlsxResponse=await xlsxResponsePromise;
  if(xlsxResponse.status()!==200 || !xlsxResponse.headers()['content-type']?.includes('spreadsheetml.sheet') || !xlsxResponse.headers()['cache-control']?.includes('no-store')) throw new Error('Excel response must be a private native workbook');
  const xlsxDownload=await xlsxDownloadPromise;
  if(xlsxDownload.suggestedFilename()!=='assessment-results.xlsx')throw new Error('Incorrect Excel filename');
  const xlsxDir=fs.mkdtempSync(path.join(os.tmpdir(),'almeaa-t1-xlsx-'));
  try {
    const workbookPath=path.join(xlsxDir,'report.xlsx');
    await xlsxDownload.saveAs(workbookPath);
    execFileSync(process.env.E2E_PYTHON_BIN||'python3',['-c',`
import sys
from openpyxl import load_workbook
book=load_workbook(sys.argv[1],data_only=False,read_only=False,keep_links=True)
sheet=book.active
assert sheet.max_row==int(sys.argv[2]) and sheet.max_column==15
assert sheet.sheet_view.rightToLeft and sheet.freeze_panes=='A2'
assert sheet.auto_filter.ref=='A1:O'+sys.argv[2]
assert sheet['A1'].font.bold and sheet['C1'].value=='اسم الطالب'
rows=[r for r in sheet.iter_rows(min_row=2) if r[2].value=='=SUM(1,1)' and r[5].value==sys.argv[3]]
assert len(rows)==1
row=rows[0]
assert row[2].data_type=='s' and row[5].data_type=='s'
assert row[8].data_type=='n' and row[9].data_type=='b'
assert all(c.data_type!='f' for r in sheet.iter_rows() for c in r)
assert not book._external_links
book.close()
`,workbookPath,String(parsedCsv.length),reportTitle],{stdio:'inherit'});
  } finally { fs.rmSync(xlsxDir,{recursive:true,force:true}); }
  console.log('ACTUAL_REPORT_XLSX_NATIVE: browser download, openpyxl typed literal strings, numeric and boolean cells, RTL, filter, same rows');

  // 2. Unscoped teacher cannot export platform results
  const teacherCsvRes = await teacherPage.request.get(`${WEB_URL}/api/v1/reports/results.csv`);
  if (teacherCsvRes.status() !== 403 && teacherCsvRes.status() !== 400) {
    throw new Error(`Expected 400/403 for unscoped teacher CSV export, got ${teacherCsvRes.status()}`);
  }

  const teacherXlsxRes=await teacherPage.request.get(`${WEB_URL}/api/v1/reports/results.xlsx`);
  if(![400,403].includes(teacherXlsxRes.status()))throw new Error(`Unscoped teacher Excel not denied: ${teacherXlsxRes.status()}`);
  // Preserve the authenticated request context for later denial checks,
  // but release completed browser pages before Chromium paginates the PDF.
  const studentRequest=studentPage.request;
  await studentPage.close();
  await teacherPage.context().close();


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
  const dirAttr = await preview.getAttribute('dir');
  if (dirAttr !== 'rtl') throw new Error(`Expected dir="rtl" on print preview, got ${dirAttr}`);
  await preview.getByText('تقرير التقييم والأداء المهني').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText(reportTitle,{exact:true}).waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText(/النطاق:/).waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('النتائج الموثقة').waitFor({ state: 'visible', timeout: 5000 });
  const overviewRes = await adminPage.request.get(`${WEB_URL}/api/v1/reports/overview`);
  if (!overviewRes.ok()) throw new Error(`Expected overview 200, got ${overviewRes.status()}`);
  const overview = await overviewRes.json();
  const evidence = preview.getByRole('region', { name: 'حدود أدلة التقرير' });
  await evidence.getByText(`الطلاب في النظرة العامة: ${overview.scope.sampledStudentCount} من ${overview.scope.studentCount}`).waitFor({ state: 'visible' });
  await evidence.getByText(`النتائج المستخدمة في المتوسط ونسبة النجاح: ${overview.assessment.sampledResultCount} من ${overview.assessment.resultCount}`).waitFor({ state: 'visible' });
  await evidence.getByText(`حد عينة المحاولات المعلن: ${overview.assessment.sampledAttemptCount} من ${overview.assessment.attemptCount}`).waitFor({ state: 'visible' });


  await adminPage.locator('html').evaluate(el=>el.classList.add('dark'));
  await adminPage.emulateMedia({media:'print'});
  const printRoot=adminPage.locator('#professional-report-print');
  await printRoot.waitFor({state:'visible'});
  await preview.waitFor({state:'hidden'});
  await adminPage.locator('h1').filter({hasText:'التقارير والتحليلات'}).waitFor({state:'hidden'});
  if(await printRoot.locator('h2').evaluate(el=>getComputedStyle(el).color)!=='rgb(17, 17, 17)'||
     await printRoot.evaluate(el=>getComputedStyle(el).backgroundColor)!=='rgb(255, 255, 255)')throw new Error('Report print contrast missing');
  const pdfBuffer = await adminPage.pdf({ format: 'A4', printBackground: true, preferCSSPageSize:true });
  await adminPage.emulateMedia({media:'screen'});
  console.log('ACTUAL_REPORT_PRINT_ISOLATED: dashboard hidden, dark mode white paper, approved report only');
  const pdfLatin = pdfBuffer.toString('latin1');
  if (!pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new Error('Generated PDF does not start with %PDF- signature');
  }
  if (!pdfLatin.includes('%%EOF') || !/\/Type\s*\/Page\b/.test(pdfLatin)) {
    throw new Error('Generated PDF missing %%EOF or /Type /Page structure');
  }

  // 4. School director with aggregate permission only, then school-specific detail permission.
  // These fixture rows are in the isolated PostgreSQL database guarded above.
  const directorPage = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-SA' })).newPage();
  const directorId = await registerAndLoginUI(directorPage, 'مدير تقارير مجمعة', `rep_director_${ts}@test.local`, 'school_admin');
  const firstSchool = randomUUID();
  const secondSchool = randomUUID();
  const directorSQL = (sql) => execFileSync(PSQL_BIN, [DB_URL, '-v', 'ON_ERROR_STOP=1'], {
    input: sql, encoding: 'utf8', env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  directorSQL(`
    INSERT INTO schools(id, code, name) VALUES ('${firstSchool}', 'REP-A-${ts}', 'مدرسة تقارير أولى'), ('${secondSchool}', 'REP-B-${ts}', 'مدرسة تقارير ثانية');
    INSERT INTO school_memberships(school_id,user_id,role) VALUES ('${firstSchool}', '${directorId}', 'school_admin'), ('${secondSchool}', '${directorId}', 'school_admin');
    INSERT INTO school_membership_permissions(membership_id,permission)
      SELECT id, 'SCHOOL_REPORTS_AGGREGATE_VIEW' FROM school_memberships WHERE user_id='${directorId}' AND school_id IN ('${firstSchool}', '${secondSchool}');
    INSERT INTO school_memberships(school_id,user_id,role) SELECT '${firstSchool}',id,'student' FROM users WHERE email='rep_student_${ts}@test.local';
  `);
  const aggregateRes = await directorPage.request.get(`${WEB_URL}/api/v1/reports/overview?schoolId=${firstSchool}`);
  if (aggregateRes.status() !== 200) throw new Error(`Director aggregate denied: ${aggregateRes.status()}`);
  const aggregate = await aggregateRes.json();
  const aggregateXlsx=await directorPage.request.get(`${WEB_URL}/api/v1/reports/results.xlsx?schoolId=${firstSchool}`);
  if(aggregateXlsx.status()!==403)throw new Error('Aggregate-only director gained Excel export');

  if (aggregate.scope.canDetail !== false || aggregate.scope.canExport !== false || aggregate.scope.studentCount !== 1) {
    throw new Error('Aggregate-only scope was not resolved from the actual school membership');
  }
  const restrictedRes = await directorPage.request.get(`${WEB_URL}/api/v1/reports/results?schoolId=${firstSchool}&page=1&limit=20`);
  if (restrictedRes.status() !== 403) throw new Error(`Expected aggregate-only result detail 403, got ${restrictedRes.status()}`);
  const detailRequests = [];
  directorPage.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/v1/reports/results') detailRequests.push(url.searchParams.get('schoolId'));
  });
  const restrictedText = 'تفاصيل النتائج غير متاحة لصلاحيات هذا النطاق.';
  const emptyText = 'لا توجد نتائج في النطاق الحالي.';
  await directorPage.goto(`${WEB_URL}/reports?schoolId=${firstSchool}`, { waitUntil: 'domcontentloaded' });
  await directorPage.getByRole('status').filter({ hasText: restrictedText }).waitFor({ state: 'visible', timeout: 10000 });
  if (detailRequests.length !== 0 || await directorPage.getByText(emptyText, { exact: true }).count() !== 0) {
    throw new Error('Restricted summary triggered unnecessary detail or claimed an empty result');
  }
  await directorPage.getByTestId('report-print-preview-btn').click();
  const directorPreview = directorPage.getByTestId('report-print-preview');
  await directorPreview.getByText(restrictedText, { exact: true }).waitFor({ state: 'visible' });
  if (await directorPreview.getByText(emptyText, { exact: true }).count() || await directorPreview.getByText(/الصفحة الحالية تعرض/).count()) {
    throw new Error('Aggregate-only print claimed result-page data');
  }
  await directorPage.reload({ waitUntil: 'domcontentloaded' });
  await directorPage.getByRole('status').filter({ hasText: restrictedText }).waitFor({ state: 'visible' });
  directorSQL(`
    INSERT INTO school_membership_permissions(membership_id,permission)
      SELECT id,'SCHOOL_REPORTS_DETAILED_VIEW' FROM school_memberships WHERE user_id='${directorId}' AND school_id='${secondSchool}';
  `);
  const allowedRes = await directorPage.request.get(`${WEB_URL}/api/v1/reports/results?schoolId=${secondSchool}&page=1&limit=20`);
  if (allowedRes.status() !== 200) throw new Error(`Detailed scope expected 200, got ${allowedRes.status()}`);
  const allowed = await allowedRes.json();
  if (allowed.items.length !== 0) throw new Error('Platform-only attempt leaked into school result detail');
  await directorPage.getByLabel('مدرسة التقرير').selectOption(secondSchool);
  await directorPage.getByText(emptyText, { exact: true }).waitFor({ state: 'visible', timeout: 10000 });
  if (detailRequests.length !== 1 || detailRequests[0] !== secondSchool) throw new Error(`Unexpected school detail reads: ${JSON.stringify(detailRequests)}`);
  await directorPage.getByLabel('مدرسة التقرير').selectOption(firstSchool);
  await directorPage.getByRole('status').filter({ hasText: restrictedText }).waitFor({ state: 'visible' });
  if (detailRequests.length !== 1 || await directorPage.getByText(emptyText, { exact: true }).count()) {
    throw new Error('Switching to aggregate-only scope retained stale detail or issued an unauthorized request');
  }
  console.log('ACTUAL_REPORT_AGGREGATE_SCOPE_READS: overview=200 detail=403 aggregateAutomaticReads=0 allowedDetail=200 allowedAutomaticReads=1 switchBack=restricted print=truthful');

  // Adjacent admin operation: reuse this isolated real stack and real actors to verify
  // that a genuine forbidden request is visible to the admin only, without raw IDs.
  const operationPath = '/api/v1/operations/observability';
  const guestOps = await fetch(`${API_URL}${operationPath}`);
  const studentOps = await studentRequest.get(`${WEB_URL}${operationPath}`);
  if (guestOps.status !== 401 || studentOps.status() !== 403) {
    throw new Error(`Observability auth expected 401/403; got ${guestOps.status}/${studentOps.status()}`);
  }
  // The bounded top-five display may legitimately omit an isolated 403
  // after the additional export-denial checks. Prove a recurring group.
  for(let i=0;i<3;i++){
    const denied=await studentRequest.get(`${WEB_URL}${operationPath}`);
    if(denied.status()!==403)throw new Error('Repeated synthetic operations denial changed');
  }
  const adminOps = await adminPage.request.get(`${WEB_URL}${operationPath}`);
  if (adminOps.status() !== 200 || !adminOps.headers()['cache-control']?.includes('no-store')) {
    throw new Error('Admin observability must succeed with private/no-store');
  }
  const ops = await adminOps.json();
  const triage = ops.http.errorTriage;
  if (!ops.countsAvailable || !ops.counts || !triage || triage.sampleCount > triage.capacity ||
      triage.capacity !== 512 || triage.clientResponses < 1 ||
      !triage.groups.some(row => row.status === 403 && row.method === 'GET' && row.path === operationPath && row.count>=4)) {
    throw new Error('Real bounded triage missing the authorized aggregate of forbidden operations requests');
  }
  if (JSON.stringify(triage).includes(firstSchool) || JSON.stringify(triage).includes(secondSchool) ||
      JSON.stringify(triage).includes(directorId)) {
    throw new Error('Triage returned a private resource identifier');
  }
  for (const width of [390, 1440]) {
    await adminPage.setViewportSize({width,height:900});
    await adminPage.goto(`${WEB_URL}/admin-dashboard/operations`,{waitUntil:'domcontentloaded'});
    const triagePanel = adminPage.getByTestId('operations-error-triage');
    await triagePanel.getByText('متابعة الأخطاء المتكررة',{exact:true}).waitFor({state:'visible',timeout:10000});
    await triagePanel.getByText('403 GET '+operationPath,{exact:true}).waitFor({state:'visible',timeout:10000});
    const overflow = await adminPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`Horizontal overflow on operations at ${width}px: ${overflow}px`);
  }
  console.log('ACTUAL_OPERATIONS_TRIAGE_ADMIN_ONLY: guest=401 student=403 admin=200 no-store canonical-group responsive=390/1440');

  console.log(JSON.stringify({
    ok: true,
    redisMode: 'owned_real_redis_server',
    redisVersion,
    csvUtf8BomVerified: true,
    csvParsedCellsVerified: true,
    csvFormulaInjectionNeutralized: true,
    xlsxNativeIndependentReaderVerified: true,
    unscopedTeacherDeniedStatus: teacherCsvRes.status(),
    printPreviewVerified: true,
    directorAggregateScopeVerified: true,
    directorAggregateAutomaticDetailReads: 0,
    directorAllowedAutomaticDetailReads: 1,
    directorAggregatePrintVerified: true,
    generatedPdfBytes: pdfBuffer.length,
    rtlViewportsVerified: [390, 1440],
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  if (!redisExited) redisProc.kill();
  fs.rmSync(redisDataDir, { recursive: true, force: true });
}
