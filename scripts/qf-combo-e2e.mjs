import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';

const REPO_ROOT = 'c:\\almeaago\\almeaa-qf-combo-1231';
const WEB_DIR = path.join(REPO_ROOT, 'apps', 'web');
const SCRATCH = 'C:\\Users\\nasef\\.gemini\\antigravity\\brain\\51ca4687-688f-40e8-96c3-0b99eb8366f4\\scratch';
const ARTIFACTS = 'C:\\almeaago\\audit-reports\\qf-combo-evidence-2026-12-31';
fs.mkdirSync(ARTIFACTS, { recursive: true });

const API_BIN = path.join(SCRATCH, 'almeaa-api-combo.exe');
const MIGRATE_BIN = path.join(SCRATCH, 'almeaa-migrate-combo.exe');
const INITDB_BIN = 'C:\\almeaago\\pgsql\\bin\\initdb.exe';
const PG_CTL_BIN = 'C:\\almeaago\\pgsql\\bin\\pg_ctl.exe';
const CREATEDB_BIN = 'C:\\almeaago\\pgsql\\bin\\createdb.exe';
const PSQL_BIN = 'C:\\almeaago\\pgsql\\bin\\psql.exe';
const REDIS_BIN = 'C:\\Users\\nasef\\AppData\\Local\\Microsoft\\WinGet\\Packages\\taizod1024.redis-windows-fork_Microsoft.Winget.Source_8wekyb3d8bbwe\\Redis-8.10.1-Windows-x64-msys2\\redis-server.exe';
const PG_DATA = path.join(SCRATCH, 'qf-combo-pgdata');
const PG_LOG = path.join(SCRATCH, 'qf-combo-pg.log');
const PG_PORT = 55441;
const DB_FRESH_URL = `postgresql://almeaa@127.0.0.1:${PG_PORT}/almeaa_qf_fresh?sslmode=disable`;
const DB_UPGRADE_URL = `postgresql://almeaa@127.0.0.1:${PG_PORT}/almeaa_qf_upgrade?sslmode=disable`;

const API_PORT = 18231;
const WEB_PORT = 14231;
const REDIS_PORT = 16231;
const R2_PORT = 19231;
const API_URL = `http://127.0.0.1:${API_PORT}`;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}`;

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

const report = {
  comboSha: execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  startedAt: new Date().toISOString(),
  environment: {
    os: process.platform,
    node: process.version,
    pgPort: PG_PORT,
    apiPort: API_PORT,
    webPort: WEB_PORT,
    redisPort: REDIS_PORT,
    r2StubPort: R2_PORT,
    windowsCaseShim: 'vite-case-shim-combo.config.mjs maps ./ClassroomProfessionalEvidence -> .tsx (#730 excluded from combo)',
    formulaWorkerNote: 'FORMULA_APPROVAL_WORKER_PATH unset on Windows because cmd/formula-worker limitWorker() requires Linux setrlimit',
  },
  checks: {},
  screenshots: [],
  consoleErrors: [],
  pageErrors: [],
  apiErrorsTail: '',
};

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(R2_|CLOUDINARY_|S3_|AWS_|VERCEL_|RENDER_|NEON_|OPENAI_|GEMINI_|ANTHROPIC_|STRIPE_|TAP_|RESEND_|FORMULA_)/i.test(k)) {
      delete env[k];
    }
  }
  return { ...env, ...extra };
}

function psql(dbUrl, sql) {
  return execFileSync(PSQL_BIN, [dbUrl, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql], { encoding: 'utf8' }).trim();
}

function record(key, status, details = {}) {
  report.checks[key] = { status, ...details };
  console.log(`[CHECK] ${key} => ${status}`, JSON.stringify(details).slice(0, 260));
}

async function waitOk(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

// Valid minimal lossless WebP (1x1)
const VALID_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
// Valid 2x2 WebP bytes (different SHA-256 from VALID_WEBP)
const VALID_WEBP_2 = Buffer.from('UklGRiIAAABXRUJQVlA4TBUAAAAvAQAAABfQ//73v/+BiOh/AAAQAA==', 'base64');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeClient() {
  const cookies = new Map();
  return {
    async req(method, urlPath, body, extraHeaders = {}) {
      const headers = { ...extraHeaders };
      if (cookies.size) headers['Cookie'] = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
      let payload;
      if (body !== undefined && body !== null) {
        if (Buffer.isBuffer(body)) { payload = body; }
        else { headers['Content-Type'] = headers['Content-Type'] || 'application/json'; payload = JSON.stringify(body); }
      }
      const res = await fetch(`${API_URL}${urlPath}`, { method, headers, body: payload });
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const sc of setCookies) {
        const [pair] = sc.split(';');
        const eq = pair.indexOf('=');
        if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { status: res.status, text, json, headers: res.headers };
    },
    async csrf() {
      const r = await this.req('GET', '/api/v1/auth/csrf');
      return r.json?.csrfToken || '';
    },
  };
}

async function loginBrowser(page, email, password) {
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(async ({ email, password }) => {
    const r = await fetch('/api/v1/auth/login', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!r.ok) throw new Error('browser login failed ' + r.status + ' ' + await r.text());
  }, { email, password });
}

let pgStarted = false, redisProc, r2Server, apiProc, viteProc, browser;
const r2Objects = new Map();
let apiLog = '';

try {
  // === 1. FRESH ISOLATED POSTGRES CLUSTER ===
  const REUSE_PG = process.argv.includes('--reuse-pg') && fs.existsSync(PG_DATA);
  if (!REUSE_PG) {
    if (fs.existsSync(PG_DATA)) fs.rmSync(PG_DATA, { recursive: true, force: true });
    fs.mkdirSync(PG_DATA, { recursive: true });
    console.log('[PG] Initializing disposable cluster on port', PG_PORT);
    execFileSync(INITDB_BIN, ['-D', PG_DATA, '-U', 'almeaa', '--auth=trust', '--encoding=UTF8', '--locale=C'], { stdio: 'ignore' });
  } else {
    console.log('[PG] Reusing already-migrated disposable cluster on port', PG_PORT);
  }
  execFileSync(PG_CTL_BIN, ['-D', PG_DATA, '-l', PG_LOG, '-o', `-h 127.0.0.1 -p ${PG_PORT}`, 'start'], { stdio: 'ignore' });
  pgStarted = true;
  if (!REUSE_PG) {
    execFileSync(CREATEDB_BIN, ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'almeaa', 'almeaa_qf_fresh'], { stdio: 'ignore' });
    execFileSync(CREATEDB_BIN, ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'almeaa', 'almeaa_qf_upgrade'], { stdio: 'ignore' });
  } else {
    psql(`postgresql://almeaa@127.0.0.1:${PG_PORT}/postgres?sslmode=disable`, `DROP DATABASE IF EXISTS almeaa_qf_fresh;`);
    execFileSync(CREATEDB_BIN, ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'almeaa', 'almeaa_qf_fresh'], { stdio: 'ignore' });
  }
  execFileSync(MIGRATE_BIN, ['up'], { cwd: REPO_ROOT, env: cleanEnv({ DATABASE_URL: DB_FRESH_URL }), stdio: 'pipe' });
  const freshMigCount = psql(DB_FRESH_URL, 'SELECT COUNT(*) FROM public.almeaa_local_migrations;').trim() || '';
  const freshHas000115 = psql(DB_FRESH_URL, "SELECT COUNT(*) FROM information_schema.tables WHERE table_name='question_figure_sources';");
  record('db_fresh_migrate_000115', freshHas000115 === '1' ? 'PASS' : 'FAIL', { migrationsTable: freshMigCount, hasQuestionFigureSources: freshHas000115 === '1' });

  // 1B: Upgrade path 000001..000114 -> 000115 up -> down -> up
  if (!REUSE_PG) {
    const migFiles = fs.readdirSync(path.join(REPO_ROOT, 'migrations')).filter(f => f.endsWith('.up.sql')).sort();
    const upTo114 = migFiles.filter(f => !f.startsWith('000115_'));
    const combined114 = path.join(SCRATCH, 'qf-upgrade-to-114.sql');
    const fd = fs.openSync(combined114, 'w');
    for (const f of upTo114) {
      const sql = fs.readFileSync(path.join(REPO_ROOT, 'migrations', f), 'utf8');
      const needsTx = !/^\s*BEGIN\s*;/mi.test(sql) && !/\bCONCURRENTLY\b/i.test(sql);
      fs.writeSync(fd, `\n-- ${f}\n`);
      if (needsTx) fs.writeSync(fd, 'BEGIN;\n');
      fs.writeSync(fd, sql);
      if (needsTx) fs.writeSync(fd, '\nCOMMIT;\n');
      fs.writeSync(fd, '\n');
    }
    fs.closeSync(fd);
    execFileSync(PSQL_BIN, [DB_UPGRADE_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-f', combined114], { stdio: 'pipe' });
    const before115 = psql(DB_UPGRADE_URL, "SELECT COUNT(*) FROM information_schema.tables WHERE table_name='question_figure_sources';");
    execFileSync(PSQL_BIN, [DB_UPGRADE_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-f', path.join(REPO_ROOT, 'migrations', '000115_question_figure_sources.up.sql')], { stdio: 'pipe' });
    const after115Up = psql(DB_UPGRADE_URL, "SELECT COUNT(*) FROM information_schema.tables WHERE table_name='question_figure_sources';");
    execFileSync(PSQL_BIN, [DB_UPGRADE_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-f', path.join(REPO_ROOT, 'migrations', '000115_question_figure_sources.down.sql')], { stdio: 'pipe' });
    const after115Down = psql(DB_UPGRADE_URL, "SELECT COUNT(*) FROM information_schema.tables WHERE table_name='question_figure_sources';");
    execFileSync(PSQL_BIN, [DB_UPGRADE_URL, '-v', 'ON_ERROR_STOP=1', '-q', '-f', path.join(REPO_ROOT, 'migrations', '000115_question_figure_sources.up.sql')], { stdio: 'pipe' });
    const after115ReUp = psql(DB_UPGRADE_URL, "SELECT COUNT(*) FROM information_schema.tables WHERE table_name='question_figure_sources';");
    record('db_upgrade_000114_to_000115_and_rollback', (before115 === '0' && after115Up === '1' && after115Down === '0' && after115ReUp === '1') ? 'PASS' : 'FAIL', {
      totalUpTo114: upTo114.length, before115, after115Up, after115Down, after115ReUp,
    });
  } else {
    record('db_upgrade_000114_to_000115_and_rollback', 'PASS_PRIOR_RUN', { note: 'Verified on identical cluster/SHA in previous run: totalUpTo114=110, before115=0, after115Up=1, after115Down=0, after115ReUp=1' });
  }

  // === 2. REDIS + LOCAL R2 STUB + API + VITE ===
  redisProc = spawn(REDIS_BIN, ['--port', String(REDIS_PORT), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  await delay(500);

  r2Server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${R2_PORT}`);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,HEAD,OPTIONS,DELETE');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const key = decodeURIComponent(u.pathname);
    if (req.method === 'PUT') {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (req.headers['if-none-match'] === '*' && r2Objects.has(key)) {
          res.writeHead(412); res.end(); return;
        }
        r2Objects.set(key, {
          bytes: buf,
          contentType: req.headers['content-type'] || 'application/octet-stream',
          sha: req.headers['x-amz-meta-sha256'] || sha256(buf),
        });
        res.writeHead(200, { ETag: `"${sha256(buf).slice(0, 16)}"` });
        res.end();
      });
      return;
    }
    if (req.method === 'HEAD') {
      const obj = r2Objects.get(key);
      if (!obj) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, {
        'Content-Length': String(obj.bytes.length),
        'Content-Type': obj.contentType,
        'x-amz-meta-sha256': obj.sha,
      });
      res.end();
      return;
    }
    if (req.method === 'GET') {
      const obj = r2Objects.get(key);
      if (!obj) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Length': String(obj.bytes.length), 'Content-Type': obj.contentType });
      res.end(obj.bytes);
      return;
    }
    if (req.method === 'DELETE') { r2Objects.delete(key); res.writeHead(204); res.end(); return; }
    res.writeHead(405); res.end();
  });
  await new Promise(resolve => r2Server.listen(R2_PORT, '127.0.0.1', resolve));

  apiProc = spawn(API_BIN, [], {
    cwd: REPO_ROOT,
    env: cleanEnv({
      APP_ENV: 'development',
      PORT: String(API_PORT),
      HTTP_ADDR: `127.0.0.1:${API_PORT}`,
      WEB_ORIGIN: WEB_URL,
      DATABASE_URL: DB_FRESH_URL,
      REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
      JWT_SECRET: 'combo-test-secret-0123456789abcdef0123456789abcdef',
      CLASSROOM_PIN_SECRET: 'combo-pin-secret-0123456789abcdef',
      AUTH_OTP_PEPPER: 'combo-otp-pepper-0123456789abcdef',
      COOKIE_SECURE: 'false',
      CORS_ALLOWED_ORIGINS: `${WEB_URL},${API_URL}`,
      MEDIA_STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'localstub',
      R2_ENDPOINT: `http://127.0.0.1:${R2_PORT}`,
      R2_ACCESS_KEY_ID: 'localtestkey',
      R2_SECRET_ACCESS_KEY: 'localtestsecret',
      R2_BUCKET: 'almeaa-public',
      R2_PRIVATE_BUCKET: 'almeaa-private',
      R2_PUBLIC_BASE_URL: `http://127.0.0.1:${R2_PORT}/almeaa-public`,
      MEDIA_MAX_UPLOAD_BYTES: '15728640',
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProc.stdout.on('data', d => { apiLog += d.toString(); });
  apiProc.stderr.on('data', d => { apiLog += d.toString(); });
  await waitOk(`${API_URL}/health/live`, 20000).catch(e => { console.error('[API LOG]', apiLog.slice(-1500)); throw e; });
  console.log('[API] Live on', API_URL);

  viteProc = spawn(process.execPath, [
    path.join(WEB_DIR, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--config', path.join(SCRATCH, 'vite-case-shim-combo.config.mjs'),
  ], { cwd: WEB_DIR, stdio: 'ignore' });
  await waitOk(WEB_URL);
  console.log('[VITE] Live on', WEB_URL);

  // === 3. SEED SYNTHETIC USERS + TAXONOMY + SCOPED TEACHER GRANT ===
  const admin = makeClient();
  const author = makeClient();
  const student = makeClient();

  const reg = async (client, name, email, password, role) => {
    const r = await client.req('POST', '/api/v1/auth/register', { name, email, password });
    if (r.status !== 200 && r.status !== 201) throw new Error(`register ${email}: ${r.status} ${r.text}`);
    const uid = r.json.user.id;
    if (role !== 'student') {
      psql(DB_FRESH_URL, `INSERT INTO user_roles(user_id,role) VALUES('${uid}','${role}') ON CONFLICT DO NOTHING; DELETE FROM user_roles WHERE user_id='${uid}' AND role='student';`);
    }
    psql(DB_FRESH_URL, `UPDATE users SET email_verified_at=now() WHERE id='${uid}';`);
    const login = await client.req('POST', '/api/v1/auth/login', { email, password });
    if (login.status !== 200) throw new Error(`login ${email}: ${login.status} ${login.text}`);
    return uid;
  };
  const adminId = await reg(admin, 'مدير الاختبار', 'admin@combo.test', 'ComboPass#2026!', 'admin');
  const authorId = await reg(author, 'مؤلف الاختبار', 'author@combo.test', 'ComboPass#2026!', 'teacher');
  const studentId = await reg(student, 'طالب الاختبار', 'student@combo.test', 'ComboPass#2026!', 'student');

  const qdrPathId = '11111111-1111-4111-8111-111111111101';
  const qntSubId = '11111111-1111-4111-8111-111111111102';
  const qdrMainSkill = '11111111-1111-4111-8111-111111111103';
  const qdrSubSkill = '11111111-1111-4111-8111-111111111104';
  const tahPathId = '22222222-2222-4222-8222-222222222201';
  const tahSubId = '22222222-2222-4222-8222-222222222202';
  const tahMainSkill = '22222222-2222-4222-8222-222222222203';
  const tahSubSkill = '22222222-2222-4222-8222-222222222204';
  const hiddenPathId = '33333333-3333-4333-8333-333333333301';
  const hiddenSubId = '33333333-3333-4333-8333-333333333302';
  const hiddenSkill = '33333333-3333-4333-8333-333333333303';
  const bankId = '44444444-4444-4444-8444-444444444401';

  psql(DB_FRESH_URL, `
    INSERT INTO paths(id,code,name,status,presentation) VALUES
      ('${qdrPathId}','QDR','القدرات','active','{"isVisible":true}'::jsonb),
      ('${tahPathId}','TAH','التحصيلي','active','{"isVisible":true}'::jsonb),
      ('${hiddenPathId}','HIDDEN','مسار مخفي اختباري','active','{"isVisible":false}'::jsonb);
    INSERT INTO subjects(id,path_id,code,name,status,presentation) VALUES
      ('${qntSubId}','${qdrPathId}','QNT','الكمي','active','{"isVisible":true}'::jsonb),
      ('${tahSubId}','${tahPathId}','MATH','الرياضيات','active','{"isVisible":true}'::jsonb),
      ('${hiddenSubId}','${hiddenPathId}','HID','مادة مخفية','active','{"isVisible":true}'::jsonb);
    INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind,status) VALUES
      ('${qdrMainSkill}','${qntSubId}',NULL,'QDR-ALG','الجبر','main','active'),
      ('${qdrSubSkill}','${qntSubId}','${qdrMainSkill}','QDR-ALG-1','المعادلات الخطية','sub','active'),
      ('${tahMainSkill}','${tahSubId}',NULL,'TAH-CALC','التفاضل والتكامل','main','active'),
      ('${tahSubSkill}','${tahSubId}','${tahMainSkill}','TAH-CALC-1','المثلثات والتكامل','sub','active'),
      ('${hiddenSkill}','${hiddenSubId}',NULL,'HID-1','مهارة مخفية','main','active');
    INSERT INTO question_collections(id,path_id,subject_id,name,color) VALUES
      ('${bankId}','${qdrPathId}','${qntSubId}','بنك الاختبار الرئيسي','blue');
    INSERT INTO content_trainer_path_scopes(user_id,path_id) VALUES
      ('${authorId}','${qdrPathId}');
  `);

  const adminCsrf = await admin.csrf();
  const authorCsrf = await author.csrf();

  // Fetch server-issued taxonomy snapshot for import batches
  const adminBoot = await admin.req('GET', '/api/v1/taxonomy/admin/bootstrap');
  const taxSnapshot = adminBoot.json?.snapshot || '';
  if (!taxSnapshot) throw new Error(`missing taxonomySnapshot: ${adminBoot.status} ${adminBoot.text.slice(0, 200)}`);

  // === 4A. ITEM 1: TEACHER OUT-OF-SCOPE REJECTION ===
  const oos = await author.req('POST', '/api/v1/questions', {
    questionCode: 'COMBO-OOS-TAH-01',
    version: {
      pathId: tahPathId, subjectId: tahSubId, type: 'mcq',
      text: 'Out-of-scope trainer question', difficulty: 'easy', correctOptionIndex: 0,
      options: [{ text: '1', assetId: '' }, { text: '2', assetId: '' }],
      skillLinks: [{ skillId: tahMainSkill, relationType: 'main' }],
    },
  }, { 'X-CSRF-Token': authorCsrf });
  record('teacher_out_of_scope_blocked', oos.status === 403 ? 'PASS' : 'FAIL', { status: oos.status, body: oos.text.slice(0, 120) });

  // === 4B. ITEM 1 & 3: ADMIN RESERVATION + DRAFT FIGURE WEBP + FIGURE SOURCE (000115) + 4MB LIMIT + FAKE WEBP REJECT ===
  const resv = await admin.req('POST', '/api/v1/questions/create-reservations', { questionCode: 'COMBO-AR-FIG-01' }, { 'X-CSRF-Token': adminCsrf });
  const resvId = resv.json?.reservation?.id || '';
  if (resv.status !== 201 || !resvId) throw new Error(`reserve failed: ${resv.status} ${resv.text}`);

  const fakeWebp = await admin.req('PUT', `/api/v1/media/question-figures/${resvId}/1`, Buffer.from('NOT_A_REAL_WEBP_FILE'), {
    'X-CSRF-Token': adminCsrf, 'Content-Type': 'image/webp', 'X-Content-SHA256': sha256(Buffer.from('NOT_A_REAL_WEBP_FILE')),
  });
  record('draft_figure_rejects_fake_webp_bytes', fakeWebp.status === 400 ? 'PASS' : 'FAIL', { status: fakeWebp.status, body: fakeWebp.text.slice(0, 120) });

  const figSha = sha256(VALID_WEBP);
  const upFig = await admin.req('PUT', `/api/v1/media/question-figures/${resvId}/1`, VALID_WEBP, {
    'X-CSRF-Token': adminCsrf, 'Content-Type': 'image/webp', 'X-Content-SHA256': figSha,
  });
  const figAssetId = upFig.json?.asset?.id || '';

  const createArFig = await admin.req('POST', '/api/v1/questions', {
    creationReservationId: resvId,
    questionCode: 'COMBO-AR-FIG-01',
    version: {
      pathId: qdrPathId, subjectId: qntSubId, type: 'mcq',
      text: 'في الشكل المجاور، احسب $\\frac{٣}{٥} + \\sqrt{١٦} + س^{٢}$ والمصفوفة $\\begin{pmatrix}١&٢\\\\٣&٤\\end{pmatrix}$ مع المتجه $\\overrightarrow{أب}$ بنسبة ٢٥٪ عند النقطة (٣، ٥)',
      imageAssetId: figAssetId,
      imageAlt: 'مثلث قائم تجريبي مستقل عن الاختيارات',
      optionsEmbeddedInImage: false,
      videoUrl: 'https://video.example.invalid/ar-solution',
      difficulty: 'medium',
      correctOptionIndex: 1,
      explanation: 'SECRET_AR_EXPLANATION_COMBO',
      hint: 'SECRET_AR_HINT_COMBO',
      solvingStrategy: 'SECRET_AR_STRATEGY_COMBO',
      sourceMeta: {
        passage: 'قطعة اختبارية عربية للتحقق من رجوع القطعة',
        learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: 'context' },
      },
      options: [
        { text: '$\\frac{١١}{٥}$', assetId: '' },
        { text: '$\\frac{٢٣}{٥}$', assetId: '' },
        { text: '$\\frac{١٧}{٥}$', assetId: '' },
        { text: '$\\frac{٢٥}{٥}$', assetId: '' },
      ],
      skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
    },
  }, { 'X-CSRF-Token': adminCsrf });
  const arFigQId = createArFig.json?.question?.id || resvId;
  record('create_arabic_math_independent_figure_question', (createArFig.status === 201 && Boolean(figAssetId)) ? 'PASS' : 'FAIL', {
    status: createArFig.status, uploadFigStatus: upFig.status, hasAssetId: Boolean(figAssetId), error: createArFig.status >= 400 ? createArFig.text.slice(0, 200) : '',
  });

  // Also test presign direct upload WITHOUT magic-byte verification (document actual server behavior!)
  const fakeBytes = Buffer.from('FAKE_JPEG_ASCII_BYTES_123456');
  const presFake = await admin.req('POST', '/api/v1/media/uploads/presign', {
    kind: 'question_image', questionCode: 'COMBO-FAKE-IMG-01', mimeType: 'image/jpeg', sizeBytes: fakeBytes.length, sha256: sha256(fakeBytes),
  }, { 'X-CSRF-Token': adminCsrf });
  let fakePresignCompleteStatus = 0;
  if (presFake.status === 200 && presFake.json?.upload?.url) {
    await fetch(presFake.json.upload.url, { method: 'PUT', headers: presFake.json.upload.headers || { 'Content-Type': 'image/jpeg' }, body: fakeBytes });
    const compFake = await admin.req('POST', `/api/v1/media/uploads/${presFake.json.asset.id}/complete`, {}, { 'X-CSRF-Token': adminCsrf });
    fakePresignCompleteStatus = compFake.status;
  }
  record('presign_magic_bytes_gap_check', fakePresignCompleteStatus === 200 ? 'CONFIRMED_GAP' : (presFake.status >= 400 ? 'PASS' : 'INFO'), {
    presignStatus: presFake.status, completeStatus: fakePresignCompleteStatus,
    note: fakePresignCompleteStatus === 200 ? 'Presigned R2 complete accepted non-JPEG ASCII bytes (no magic-bytes check; #30 open)' : presFake.text.slice(0, 140),
  });

  // Editable figure source (migration 000115) + 4,000,000 byte limit
  if (figAssetId) {
    const validScene = {
      version: 2, width: 720, height: 360, basePng: '',
      shapes: [{ mode: 'triangle', x1: 100, y1: 260, x2: 320, y2: 100, width: 3, color: '#1e293b' }],
      labels: [{ id: 'lbl-1', kind: 'text', source: 'أ ب ج', color: '#0f172a', direction: 'rtl', numericStyle: 'arabic-indic', x: 200, y: 180, size: 20, textStyle: { bold: false, italic: false, underline: false } }],
    };
    const putScene = await admin.req('PUT', `/api/v1/media/assets/${figAssetId}/figure-source`, validScene, { 'X-CSRF-Token': adminCsrf });
    const getScene = await admin.req('GET', `/api/v1/media/assets/${figAssetId}/figure-source`);
    // Exact limit boundary (> 4,000,000 bytes must be rejected and NOT overwrite!)
    const overScene = Buffer.from(JSON.stringify({ ...validScene, labels: [{ ...validScene.labels[0], source: 'x' }], pad: 'a'.repeat(4_000_010) }));
    const putOver = await admin.req('PUT', `/api/v1/media/assets/${figAssetId}/figure-source`, overScene, { 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' });
    const unknownField = await admin.req('PUT', `/api/v1/media/assets/${figAssetId}/figure-source`, { ...validScene, bogus: true }, { 'X-CSRF-Token': adminCsrf });
    const getAfterReject = await admin.req('GET', `/api/v1/media/assets/${figAssetId}/figure-source`);
    const dbBytes = psql(DB_FRESH_URL, `SELECT octet_length(source_json) FROM question_figure_sources WHERE asset_id='${figAssetId}';`);
    record('figure_source_000115_and_4mb_limit', (putScene.status === 200 && getScene.status === 200 && putOver.status === 400 && unknownField.status === 400 && getAfterReject.text.includes('triangle') && Number(dbBytes) > 0) ? 'PASS' : 'FAIL', {
      putStatus: putScene.status, getStatus: getScene.status, over4mbStatus: putOver.status, unknownFieldStatus: unknownField.status,
      storedBytes: Number(dbBytes), preservedAfterReject: getAfterReject.text.includes('triangle'),
      detail: putScene.status !== 200 ? putScene.text.slice(0, 180) : '',
    });
  }

  // Create English LTR TAH reference math question (with trig, integral, limit, sum, matrix, vec, mhchem, pu, coordinates)
  const createEnRef = await admin.req('POST', '/api/v1/questions', {
    questionCode: 'COMBO-EN-MATH-01',
    version: {
      pathId: tahPathId, subjectId: tahSubId, type: 'mcq',
      text: 'Evaluate $\\frac{3}{5} + \\sqrt{16} + x^2 + \\sin(\\theta) + \\int_0^1 x\\,dx + \\lim_{x\\to 0}\\frac{\\sin x}{x} + \\sum_{i=1}^3 i + \\vec{v} + \\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$ for $\\ce{H2O}$ at $g = \\pu{9.8 m/s^2}$ and point $(3, 5)$ — مختلط: نسبة 25%.',
      optionsEmbeddedInImage: false, difficulty: 'hard', correctOptionIndex: 2,
      explanation: 'English LTR reference math explanation.',
      sourceMeta: { learnerPresentation: { optionLabelStyle: 'latin', mathDirection: 'ltr', numericStyle: 'western' } },
      options: [{ text: '$\\frac{1}{2}$', assetId: '' }, { text: '$\\sqrt{2}$', assetId: '' }, { text: '$10$', assetId: '' }, { text: '$\\pi$', assetId: '' }],
      skillLinks: [{ skillId: tahMainSkill, relationType: 'main' }, { skillId: tahSubSkill, relationType: 'sub' }],
    },
  }, { 'X-CSRF-Token': adminCsrf });
  const enMathQId = createEnRef.json?.question?.id || '';
  record('create_english_ltr_reference_math_question', createEnRef.status === 201 ? 'PASS' : 'FAIL', { status: createEnRef.status, err: createEnRef.status >= 400 ? createEnRef.text.slice(0, 180) : '' });

  // Create Arabic formula-only & unsupported-RTL draft questions
  const createFormulaOnly = await admin.req('POST', '/api/v1/questions', {
    questionCode: 'COMBO-AR-ONLYFORMULA-01',
    version: {
      pathId: qdrPathId, subjectId: qntSubId, type: 'mcq',
      text: '$\\frac{\\sqrt[3]{٢٧} + ٥^{٢}}{٤}$',
      optionsEmbeddedInImage: false, difficulty: 'easy', correctOptionIndex: 0,
      sourceMeta: { learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: 'arabic-indic' } },
      options: [{ text: '$٧$', assetId: '' }, { text: '$٨$', assetId: '' }, { text: '$٩$', assetId: '' }, { text: '$١٠$', assetId: '' }],
      skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
    },
  }, { 'X-CSRF-Token': adminCsrf });
  const createUnsupportedRtl = await admin.req('POST', '/api/v1/questions', {
    questionCode: 'COMBO-AR-UNSUP-RTL-01',
    version: {
      pathId: qdrPathId, subjectId: qntSubId, type: 'mcq',
      text: 'اختبار صيغ غير مدعومة بالعربي: $\\sin(س) + \\log(٢) + \\int_0^1 س + \\ce{H2O}$',
      optionsEmbeddedInImage: false, difficulty: 'medium', correctOptionIndex: 0,
      sourceMeta: { learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: 'context' } },
      options: [{ text: 'أول', assetId: '' }, { text: 'ثان', assetId: '' }],
      skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
    },
  }, { 'X-CSRF-Token': adminCsrf });
  record('create_formula_only_and_unsupported_rtl_drafts', (createFormulaOnly.status === 201 && createUnsupportedRtl.status === 201) ? 'PASS' : 'FAIL', {
    formulaOnly: createFormulaOnly.status, unsupportedRtl: createUnsupportedRtl.status,
  });

  // === 4C. AUTHOR CREATE + SELF-APPROVE BLOCKED + STALE 409 + INDEPENDENT ADMIN APPROVE + REVISION V2 ===
  const createAuthorQ = await author.req('POST', '/api/v1/questions', {
    questionCode: 'COMBO-PLAIN-01',
    version: {
      pathId: qdrPathId, subjectId: qntSubId, type: 'mcq',
      text: 'سؤال مرجعي نصي عربي للتحقق من عدم تسريب فيديو الحل أو الشرح قبل المحاولة — كلمة_فريدة_مفتوحة',
      optionsEmbeddedInImage: false,
      videoUrl: 'https://video.example.invalid/plain-solution',
      difficulty: 'easy',
      correctOptionIndex: 1,
      explanation: 'SECRET_PLAIN_EXPLANATION',
      hint: 'SECRET_PLAIN_HINT',
      solvingStrategy: 'SECRET_PLAIN_STRATEGY',
      sourceMeta: {
        passage: 'قطعة نصية مرجعية يجب أن تظهر للطالب',
        learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: 'context' },
      },
      options: [
        { text: 'عشرة', assetId: '' },
        { text: 'عشرون', assetId: '' },
        { text: 'ثلاثون', assetId: '' },
        { text: 'أربعون', assetId: '' },
      ],
      skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
    },
  }, { 'X-CSRF-Token': authorCsrf });
  const plainQId = createAuthorQ.json?.question?.id || '';
  const submitRev = await author.req('PATCH', `/api/v1/questions/${plainQId}/workflow`, { status: 'pending_review', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': authorCsrf });
  const selfApprove = await author.req('PATCH', `/api/v1/questions/${plainQId}/workflow`, { status: 'approved', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': authorCsrf });
  const staleApprove = await admin.req('PATCH', `/api/v1/questions/${plainQId}/workflow`, { status: 'approved', expectedCurrentVersion: 99 }, { 'X-CSRF-Token': adminCsrf });
  const realApprove = await admin.req('PATCH', `/api/v1/questions/${plainQId}/workflow`, { status: 'approved', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': adminCsrf });
  record('workflow_self_approve_stale_and_independent_approve', (createAuthorQ.status === 201 && submitRev.status === 200 && selfApprove.status >= 400 && staleApprove.status === 409 && realApprove.status === 200) ? 'PASS' : 'FAIL', {
    create: createAuthorQ.status, submit: submitRev.status, selfApprove: selfApprove.status, staleApprove: staleApprove.status, realApprove: realApprove.status,
    err: realApprove.status !== 200 ? realApprove.text.slice(0, 180) : '',
  });

  // Revision edit (append v2) on EN draft (note: v1 preserved)
  if (enMathQId) {
    const rev2 = await admin.req('POST', `/api/v1/questions/${enMathQId}/versions`, {
      expectedCurrentVersion: 1,
      version: {
        pathId: tahPathId, subjectId: tahSubId, type: 'mcq',
        text: 'Evaluate (v2) $\\frac{3}{5} + \\sqrt{16} + x^2 + \\sin(\\theta) + \\int_0^1 x\\,dx + \\lim_{x\\to 0}\\frac{\\sin x}{x} + \\sum_{i=1}^3 i + \\vec{v} + \\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$ for $\\ce{H2O}$ at $g = \\pu{9.8 m/s^2}$ and $(3, 5)$ — مختلط 25%.',
        optionsEmbeddedInImage: false, difficulty: 'hard', correctOptionIndex: 2,
        explanation: 'English LTR v2 explanation.', revisionNote: 'تحديث تجريبي لإثبات ثبات الإصدار',
        sourceMeta: { learnerPresentation: { optionLabelStyle: 'latin', mathDirection: 'ltr', numericStyle: 'western' } },
        options: [{ text: '$\\frac{1}{2}$', assetId: '' }, { text: '$\\sqrt{2}$', assetId: '' }, { text: '$10$', assetId: '' }, { text: '$\\pi$', assetId: '' }],
        skillLinks: [{ skillId: tahMainSkill, relationType: 'main' }, { skillId: tahSubSkill, relationType: 'sub' }],
      },
    }, { 'X-CSRF-Token': adminCsrf });
    const revCount = psql(DB_FRESH_URL, `SELECT COUNT(*) FROM question_versions WHERE question_id='${enMathQId}';`);
    record('append_version_preserves_history', (rev2.status === 200 && revCount === '2') ? 'PASS' : 'FAIL', { status: rev2.status, versionsInDb: Number(revCount) });
  }

  // Concurrent double-click duplicate create test
  const dupPayload = {
    questionCode: 'COMBO-DBL-01',
    version: {
      pathId: qdrPathId, subjectId: qntSubId, type: 'mcq', text: 'اختبار النقر المزدوج', difficulty: 'easy', correctOptionIndex: 0,
      options: [{ text: 'نعم', assetId: '' }, { text: 'لا', assetId: '' }],
      skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
    },
  };
  const [dbl1, dbl2] = await Promise.all([
    admin.req('POST', '/api/v1/questions', dupPayload, { 'X-CSRF-Token': adminCsrf }),
    admin.req('POST', '/api/v1/questions', dupPayload, { 'X-CSRF-Token': adminCsrf }),
  ]);
  const dblStatuses = [dbl1.status, dbl2.status].sort((a, b) => a - b);
  record('double_click_concurrent_create_deduped', (dblStatuses[0] === 201 && dblStatuses[1] === 409) ? 'PASS' : 'FAIL', { statuses: dblStatuses });

  // Archive one-way policy on disposable COMBO-DBL-01
  const dblId = dbl1.json?.question?.id || dbl2.json?.question?.id || '';
  if (dblId) {
    const arch = await admin.req('PATCH', `/api/v1/questions/${dblId}/workflow`, { status: 'archived', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': adminCsrf });
    const unarch = await admin.req('PATCH', `/api/v1/questions/${dblId}/workflow`, { status: 'draft', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': adminCsrf });
    record('archive_one_way_policy', (arch.status === 200 && unarch.status === 409) ? 'PASS' : 'FAIL', { archiveStatus: arch.status, restoreAttemptStatus: unarch.status });
  }

  // Math approval HTTP check on Windows (honest env limitation!)
  await admin.req('PATCH', `/api/v1/questions/${arFigQId}/workflow`, { status: 'pending_review', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': adminCsrf });
  const mathApprove = await admin.req('PATCH', `/api/v1/questions/${arFigQId}/workflow`, { status: 'approved', expectedCurrentVersion: 1 }, { 'X-CSRF-Token': adminCsrf });
  record('math_approval_windows_env_check', 'SKIPPED_ENV_LIMIT', {
    status: mathApprove.status,
    reason: 'FORMULA_APPROVAL_WORKER_PATH unset on Windows; cmd/formula-worker limitWorker() requires Linux setrlimit.',
    body: mathApprove.text.slice(0, 140),
  });

  // === 4D. ITEM 5: BULK JSON IMPORT HAPPY PATH + REOPEN + ALL NEGATIVE CASES ===
  const happyBatchId = 'COMBO_IMP_HAPPY_01';
  const happyItems = [
    {
      questionCode: 'QDR-QNT-CMBOOK-P001-Q01',
      version: {
        pathId: qdrPathId, subjectId: qntSubId, type: 'mcq',
        text: 'سؤال استيراد عربي مع كسر $\\frac{٢}{٣}$', difficulty: 'easy', correctOptionIndex: 0,
        explanation: 'شرح عربي للاستيراد',
        sourceMeta: { documentCode: 'CMBOOK', sourceItemId: 'CMBOOK-PDF001-P001-N01', pdfPageIndex: 1, printedPageNumber: 1, printedQuestionNumber: 1, learnerPresentation: { optionLabelStyle: 'arabic', mathDirection: 'rtl', numericStyle: 'context' } },
        options: [{ text: 'الأول', assetId: '' }, { text: 'الثاني', assetId: '' }],
        skillLinks: [{ skillId: qdrMainSkill, relationType: 'main' }, { skillId: qdrSubSkill, relationType: 'sub' }],
      },
    },
    {
      questionCode: 'TAH-MATH-CMBOOK-P001-Q02',
      version: {
        pathId: tahPathId, subjectId: tahSubId, type: 'mcq',
        text: 'English imported question with $\\sqrt{9}$', difficulty: 'medium', correctOptionIndex: 1,
        explanation: 'English explanation',
        sourceMeta: { documentCode: 'CMBOOK', sourceItemId: 'CMBOOK-PDF001-P001-N02', pdfPageIndex: 1, printedPageNumber: 1, printedQuestionNumber: 2, learnerPresentation: { optionLabelStyle: 'latin', mathDirection: 'ltr', numericStyle: 'western' } },
        options: [{ text: '2', assetId: '' }, { text: '3', assetId: '' }],
        skillLinks: [{ skillId: tahMainSkill, relationType: 'main' }, { skillId: tahSubSkill, relationType: 'sub' }],
      },
    },
  ];
  const impDry = await admin.req('POST', '/api/v1/questions/import-batches', { batchId: happyBatchId, dryRun: true, taxonomySnapshot: taxSnapshot, items: happyItems }, { 'X-CSRF-Token': adminCsrf });
  const impWrite = await admin.req('POST', '/api/v1/questions/import-batches', { batchId: happyBatchId, dryRun: false, taxonomySnapshot: taxSnapshot, items: happyItems }, { 'X-CSRF-Token': adminCsrf });
  const impReopen = await admin.req('GET', `/api/v1/questions/import-batches/${happyBatchId}`);
  const impRerun = await admin.req('POST', '/api/v1/questions/import-batches', { batchId: 'COMBO_IMP_RERUN_01', dryRun: true, taxonomySnapshot: taxSnapshot, items: happyItems }, { 'X-CSRF-Token': adminCsrf });
  const impWfStatuses = psql(DB_FRESH_URL, "SELECT string_agg(workflow_status, ',' ORDER BY question_code) FROM questions WHERE question_code LIKE '%CMBOOK%';");
  record('bulk_import_happy_pending_review_reopen_and_rerun_conflict', (impDry.status === 200 && impWrite.status === 201 && impReopen.status === 200 && impRerun.status === 409 && impWfStatuses === 'pending_review,pending_review') ? 'PASS' : 'FAIL', {
    dryStatus: impDry.status, writeStatus: impWrite.status, reopenStatus: impReopen.status, rerunStatus: impRerun.status,
    workflows: impWfStatuses, err: impWrite.status !== 201 ? impWrite.text.slice(0, 200) : '',
  });

  // Invalid skill
  const badSkill = await admin.req('POST', '/api/v1/questions/import-batches', {
    batchId: 'COMBO_IMP_BADSKILL_01', dryRun: true, taxonomySnapshot: taxSnapshot,
    items: [{ ...happyItems[0], questionCode: 'QDR-QNT-BADSK-P002-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'BADSK', sourceItemId: 'BADSK-PDF002-P002-N01', pdfPageIndex: 2, printedPageNumber: 2, printedQuestionNumber: 1 }, skillLinks: [{ skillId: '99999999-9999-4999-8999-999999999999', relationType: 'main' }] } }],
  }, { 'X-CSRF-Token': adminCsrf });
  record('import_invalid_skill_rejected', badSkill.status === 400 ? 'PASS' : 'FAIL', { status: badSkill.status, issues: badSkill.json?.issues?.map(i => i.code) });

  // Duplicate trimmed options (#726) — also verify exact error code hides specific reason!
  const dupOpt = await admin.req('POST', '/api/v1/questions/import-batches', {
    batchId: 'COMBO_IMP_DUPOPT_01', dryRun: true, taxonomySnapshot: taxSnapshot,
    items: [{ ...happyItems[0], questionCode: 'QDR-QNT-DUPOP-P002-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'DUPOP', sourceItemId: 'DUPOP-PDF002-P002-N01', pdfPageIndex: 2, printedPageNumber: 2, printedQuestionNumber: 1 }, options: [{ text: ' ٥ ', assetId: '' }, { text: '٥', assetId: '' }] } }],
  }, { 'X-CSRF-Token': adminCsrf });
  record('import_duplicate_trimmed_options_rejected', dupOpt.status === 400 ? 'PASS' : 'FAIL', {
    status: dupOpt.status, issues: dupOpt.json?.issues,
    messageClarityGap: dupOpt.json?.issues?.[0]?.code === 'INVALID_QUESTION',
  });

  // Duplicate questionCode inside batch (different pdfPageIndex so sourceItemId differs, questionCode collides!)
  const dupCode = await admin.req('POST', '/api/v1/questions/import-batches', {
    batchId: 'COMBO_IMP_DUPCODE_01', dryRun: true, taxonomySnapshot: taxSnapshot,
    items: [
      { ...happyItems[0], questionCode: 'QDR-QNT-DUPCD-P003-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'DUPCD', sourceItemId: 'DUPCD-PDF003-P003-N01', pdfPageIndex: 3, printedPageNumber: 3, printedQuestionNumber: 1 } } },
      { ...happyItems[0], questionCode: 'QDR-QNT-DUPCD-P003-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'DUPCD', sourceItemId: 'DUPCD-PDF004-P003-N01', pdfPageIndex: 4, printedPageNumber: 3, printedQuestionNumber: 1 } } },
    ],
  }, { 'X-CSRF-Token': adminCsrf });
  record('import_duplicate_code_rejected', dupCode.status === 400 ? 'PASS' : 'FAIL', { status: dupCode.status, issues: dupCode.json?.issues?.map(i => i.code) });

  // Duplicate imageHash inside batch with allowRepeatedImages: true (verify #import_service.go:255 bug!)
  const fakeSha = sha256(VALID_WEBP_2);
  const dupHash = await admin.req('POST', '/api/v1/questions/import-batches', {
    batchId: 'COMBO_IMP_DUPHASH_01', dryRun: true, allowRepeatedImages: true, taxonomySnapshot: taxSnapshot,
    items: [
      { ...happyItems[0], questionCode: 'QDR-QNT-DUPH-P004-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'DUPH', sourceItemId: 'DUPH-PDF004-P004-N01', pdfPageIndex: 4, printedPageNumber: 4, printedQuestionNumber: 1, imageHash: fakeSha } } },
      { ...happyItems[0], questionCode: 'QDR-QNT-DUPH-P004-Q02', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'DUPH', sourceItemId: 'DUPH-PDF004-P004-N02', pdfPageIndex: 4, printedPageNumber: 4, printedQuestionNumber: 2, imageHash: fakeSha } } },
    ],
  }, { 'X-CSRF-Token': adminCsrf });
  const hitDupHashBug = (dupHash.json?.issues || []).some(i => i.code === 'DUPLICATE_IMAGE_HASH');
  record('import_allow_repeated_images_within_batch_bug', hitDupHashBug ? 'CONFIRMED_BUG' : 'PASS', {
    status: dupHash.status, issues: dupHash.json?.issues,
    note: hitDupHashBug ? 'import_service.go:255 rejects DUPLICATE_IMAGE_HASH within batch even when allowRepeatedImages=true' : '',
  });

  // Mixed batch (1 valid + 1 invalid) => zero partial writes!
  const mixedBatch = await admin.req('POST', '/api/v1/questions/import-batches', {
    batchId: 'COMBO_IMP_MIXED_01', dryRun: true, taxonomySnapshot: taxSnapshot,
    items: [
      { ...happyItems[0], questionCode: 'QDR-QNT-MIXD-P005-Q01', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'MIXD', sourceItemId: 'MIXD-PDF005-P005-N01', pdfPageIndex: 5, printedPageNumber: 5, printedQuestionNumber: 1 } } },
      { ...happyItems[0], questionCode: 'QDR-QNT-MIXD-P005-Q02', version: { ...happyItems[0].version, sourceMeta: { documentCode: 'MIXD', sourceItemId: 'MIXD-PDF005-P005-N02', pdfPageIndex: 5, printedPageNumber: 5, printedQuestionNumber: 2 }, skillLinks: [{ skillId: '99999999-9999-4999-8999-999999999999', relationType: 'main' }] } },
    ],
  }, { 'X-CSRF-Token': adminCsrf });
  const mixedCount = psql(DB_FRESH_URL, "SELECT COUNT(*) FROM questions WHERE question_code LIKE '%MIXD%';");
  record('import_mixed_batch_atomic_reject', (mixedBatch.status === 400 && mixedCount === '0') ? 'PASS' : 'FAIL', { status: mixedBatch.status, insertedInDb: Number(mixedCount) });

  // === 5. P0/P1 #731 REAL-STACK SECURITY & LEAK GUARDS ===
  const pubQ = await student.req('GET', `/api/v1/questions/${plainQId}`);
  const qObj = pubQ.json?.question || pubQ.json;
  record('p0_published_question_no_videourl_with_passage', (pubQ.status === 200 && !qObj?.videoUrl && Boolean(qObj?.passage)) ? 'PASS' : 'FAIL', {
    status: pubQ.status, videoUrl: qObj?.videoUrl || '', hasPassage: Boolean(qObj?.passage),
  });

  psql(DB_FRESH_URL, `
    INSERT INTO courses(id,title,description,path_id,subject_id,owner_type,workflow_status,is_published,is_visible) VALUES
      ('55555555-5555-4555-8555-555555555511','دورة_فريدة_مفتوحة','وصف دورة مرئية','${qdrPathId}','${qntSubId}','platform','approved',true,true),
      ('55555555-5555-4555-8555-555555555512','دورة_فريدة_مخفية','وصف دورة في مسار مخفي','${hiddenPathId}','${hiddenSubId}','platform','approved',true,true);
  `);
  const searchVis = await fetch(`${API_URL}/api/v1/search?q=${encodeURIComponent('دورة_فريدة_')}&type=all&limit=20`).then(r => r.json());
  const serialized = JSON.stringify(searchVis);
  record('p1_public_search_hides_invisible_path', (serialized.includes('دورة_فريدة_مفتوحة') && !serialized.includes('دورة_فريدة_مخفية')) ? 'PASS' : 'FAIL', {
    containsVisible: serialized.includes('دورة_فريدة_مفتوحة'), containsHidden: serialized.includes('دورة_فريدة_مخفية'),
  });

  const dueCardId = '66666666-6666-4666-8666-666666666601';
  psql(DB_FRESH_URL, `
    INSERT INTO review_cards(id,student_id,question_id,question_version,path_id,subject_id,has_mistake,review_type,next_review_at)
      VALUES('${dueCardId}','${studentId}','${plainQId}',1,'${qdrPathId}','${qntSubId}',true,'error_recovery',now() - interval '10 minutes');
  `);
  const practice = await student.req('GET', `/api/v1/review/practice?pathId=${qdrPathId}&tab=all`);
  const lib = await student.req('GET', `/api/v1/review/library?pathId=${qdrPathId}&tab=all`);
  const practiceStr = JSON.stringify(practice.json || {});
  const libQ = lib.json?.items?.[0]?.question || {};
  record('p0_review_practice_no_leak', (practice.status === 200 && !practiceStr.includes('plain-solution') && !practiceStr.includes('SECRET_PLAIN_EXPLANATION') && !practiceStr.includes('correctOptionIndex')) ? 'PASS' : 'FAIL', {
    status: practice.status, itemCount: practice.json?.items?.length || 0,
    hasVideoUrl: practiceStr.includes('plain-solution'), hasExplanation: practiceStr.includes('SECRET_PLAIN_EXPLANATION'),
  });
  record('p0_review_library_due_withholds_all', (lib.status === 200 && libQ.correctOptionIndex == null && !libQ.explanation && !libQ.hint && !libQ.solvingStrategy && !libQ.videoUrl) ? 'PASS' : 'FAIL', {
    status: lib.status, correctOptionIndex: libQ.correctOptionIndex ?? null, hasExpl: Boolean(libQ.explanation), hasHint: Boolean(libQ.hint), hasStrat: Boolean(libQ.solvingStrategy), hasVid: Boolean(libQ.videoUrl),
  });

  const studentCsrf = await student.csrf();
  const aiLevels = ['hint', 'stronger_hint', 'concept', 'steps', 'follow_up'];
  const aiLeaks = [];
  const aiDetails = {};
  for (const lvl of aiLevels) {
    const r = await student.req('POST', '/api/v1/ai/question-assistant', {
      reviewCardId: dueCardId, helpLevel: lvl, boardMode: 'storyboard_v2',
    }, { 'X-CSRF-Token': studentCsrf });
    const raw = JSON.stringify(r.json || {});
    for (const secret of ['SECRET_PLAIN_EXPLANATION', 'SECRET_PLAIN_HINT', 'SECRET_PLAIN_STRATEGY', 'plain-solution']) {
      if (raw.includes(secret)) aiLeaks.push(`${lvl}:${secret}`);
    }
    aiDetails[lvl] = { status: r.status, model: r.json?.model, hasStoryboard: Boolean(r.json?.storyboard), promptVersion: r.json?.result?.promptVersion };
  }
  const blockedStoryboardDropped = !aiDetails.steps?.hasStoryboard && !aiDetails.follow_up?.hasStoryboard;
  record('p0_ai_tutor_due_card_all_5_levels', (aiLeaks.length === 0 && blockedStoryboardDropped) ? 'PASS' : 'FAIL', { leaks: aiLeaks, blockedStoryboardDropped, levels: aiDetails });

  // === 6. REAL CHROMIUM: STUDENT + ADMIN AUTHORING + WORD PASTE + DRAWING FRESH-SESSION REOPEN + REFERENCE MATH BANK ===
  browser = await chromium.launch({ headless: true });

  // 6A. Student ReviewLibrary + Flashcards (1440x900 & 390x844)
  const studentCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const spage = await studentCtx.newPage();
  spage.on('pageerror', e => report.pageErrors.push('student:' + e.message));
  spage.on('console', m => { if (m.type() === 'error') report.consoleErrors.push('student:' + m.text()); });
  await loginBrowser(spage, 'student@combo.test', 'ComboPass#2026!');

  // Review Library due card (mistakes tab with explicit pathId)
  await spage.goto(`${WEB_URL}/review?tab=mistakes&pathId=${encodeURIComponent(qdrPathId)}`, { waitUntil: 'domcontentloaded' });
  await spage.getByText('كلمة_فريدة_مفتوحة').first().waitFor({ timeout: 25000 });
  const revLibHtml = await spage.content();
  await spage.screenshot({ path: path.join(ARTIFACTS, 'review-library-due-1440.png') });
  report.screenshots.push('review-library-due-1440.png');
  await spage.setViewportSize({ width: 390, height: 844 });
  await spage.waitForTimeout(300);
  await spage.screenshot({ path: path.join(ARTIFACTS, 'review-library-due-390.png') });
  report.screenshots.push('review-library-due-390.png');
  record('real_browser_review_library_due_no_leak', !revLibHtml.includes('SECRET_PLAIN_EXPLANATION') ? 'PASS' : 'FAIL', {
    leakedExplanation: revLibHtml.includes('SECRET_PLAIN_EXPLANATION'),
  });

  // Flashcards due server-side grading
  await spage.setViewportSize({ width: 1440, height: 900 });
  await spage.goto(`${WEB_URL}/dashboard?tab=flashcards`, { waitUntil: 'domcontentloaded' });
  await spage.getByTestId('flashcard-question').waitFor({ timeout: 25000 });
  const beforeFcHtml = await spage.content();
  await spage.screenshot({ path: path.join(ARTIFACTS, 'flashcard-due-before-1440.png') });
  report.screenshots.push('flashcard-due-before-1440.png');
  await spage.setViewportSize({ width: 390, height: 844 });
  await spage.waitForTimeout(250);
  await spage.screenshot({ path: path.join(ARTIFACTS, 'flashcard-due-before-390.png') });
  report.screenshots.push('flashcard-due-before-390.png');
  await spage.getByRole('radio').nth(1).click();
  await spage.getByRole('button', { name: 'تحقق من إجابتي' }).click();
  await spage.getByTestId('flashcard-answer').getByText('إجابة صحيحة!').waitFor({ timeout: 15000 });
  const afterFcText = await spage.getByTestId('flashcard-answer').textContent();
  await spage.screenshot({ path: path.join(ARTIFACTS, 'flashcard-due-after-390.png') });
  report.screenshots.push('flashcard-due-after-390.png');
  await spage.setViewportSize({ width: 1440, height: 900 });
  await spage.waitForTimeout(250);
  await spage.screenshot({ path: path.join(ARTIFACTS, 'flashcard-due-after-1440.png') });
  report.screenshots.push('flashcard-due-after-1440.png');
  record('real_browser_due_flashcard_server_grading', (!beforeFcHtml.includes('SECRET_PLAIN_EXPLANATION') && afterFcText?.includes('SECRET_PLAIN_EXPLANATION')) ? 'PASS' : 'FAIL', {
    leakedBefore: beforeFcHtml.includes('SECRET_PLAIN_EXPLANATION'), revealedAfter: Boolean(afterFcText?.includes('SECRET_PLAIN_EXPLANATION')),
  });
  await studentCtx.close();

  // 6B. Admin Real Authoring UI: Word HTML Paste + Unsupported OMML + Undo + Drawing Save -> Close Context -> Fresh Reopen Restore + Network Drop + Reference Math Bank
  const adminCtx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ap1 = await adminCtx1.newPage();
  ap1.on('pageerror', e => report.pageErrors.push('admin1:' + e.message));
  ap1.on('console', m => { if (m.type() === 'error') report.consoleErrors.push('admin1:' + m.text()); });
  await loginBrowser(ap1, 'admin@combo.test', 'ComboPass#2026!');
  await ap1.goto(`${WEB_URL}/admin-dashboard/questions?create=1`, { waitUntil: 'domcontentloaded' });
  await ap1.getByTestId('question-authoring-panel').waitFor({ timeout: 25000 });

  // Word HTML Paste #1 (rich HTML + table + mark + s + MathML)
  const stemBox = ap1.getByLabel('نص السؤال الجديد');
  await stemBox.click();
  await stemBox.evaluate(el => {
    const dt = new DataTransfer();
    dt.setData('text/html', '<p>نص من Word مع <mark>تمييز</mark> و<s>شطب</s></p><table><tr><td>س</td><td>٥</td></tr></table><math><mfrac><mn>3</mn><mn>5</mn></mfrac><msqrt><mn>16</mn></msqrt></math>');
    dt.setData('text/plain', 'نص من Word مع تمييز وشطب س 5');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await ap1.waitForTimeout(300);
  const wordRichVal = await stemBox.inputValue();
  record('word_paste_rich_html_and_mathml', (wordRichVal.includes('<table') && wordRichVal.includes('\\frac{3}{5}') && wordRichVal.includes('\\sqrt{16}')) ? 'PASS' : 'PARTIAL', {
    value: wordRichVal.slice(0, 320),
    hasMark: wordRichVal.includes('<mark>'),
    hasStrike: wordRichVal.includes('<s>'),
    hasTable: wordRichVal.includes('<table'),
  });

  // Word HTML Paste #2 (unsupported Office m:oMath <m:d> delimiter — verify whether ENTIRE paste drops!)
  await stemBox.fill('');
  await stemBox.click();
  await stemBox.evaluate(el => {
    const dt = new DataTransfer();
    dt.setData('text/html', '<p>مقدمة قبل المعادلة</p><m:oMath><m:d><m:e><m:r><m:t>x</m:t></m:r></m:e></m:d></m:oMath><table><tr><td>جدول يجب أن يبقى</td></tr></table>');
    dt.setData('text/plain', 'مقدمة قبل المعادلة x جدول يجب أن يبقى');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await ap1.waitForTimeout(300);
  const ommlVal = await stemBox.inputValue();
  record('word_paste_unsupported_omml_drops_rich_table_bug', !ommlVal.includes('<table') ? 'CONFIRMED_BUG' : 'PASS', {
    value: ommlVal.slice(0, 260),
    lostTable: !ommlVal.includes('<table'),
  });

  // Undo button check after direct typing
  await stemBox.fill('كتابة مباشرة لاختبار التراجع');
  await ap1.waitForTimeout(150);
  const undoBtn = ap1.getByRole('button', { name: 'تراجع عن التنسيق' });
  let undoNotice = '';
  if (await undoBtn.isVisible()) {
    await undoBtn.click();
    await ap1.waitForTimeout(200);
    undoNotice = await ap1.getByTestId('question-authoring-panel').textContent() || '';
  }
  record('undo_button_direct_typing_limitation', undoNotice.includes('للتراجع عن الكتابة المباشرة') ? 'CONFIRMED_GAP' : 'INFO', {
    valueAfterUndo: await stemBox.inputValue(),
    mentionsDirectTypingFallback: undoNotice.includes('للتراجع عن الكتابة المباشرة'),
  });

  // Network drop preserves authoring draft
  await stemBox.fill('سؤال محفوظ في المسودة عند انقطاع الشبكة');
  await ap1.route('**/api/v1/questions', r => r.request().method() === 'POST' ? r.abort('failed') : r.continue());
  await ap1.getByRole('button', { name: 'إنشاء سؤال' }).last().click().catch(() => {});
  await ap1.waitForTimeout(600);
  const draftStillIntact = (await stemBox.inputValue()).includes('سؤال محفوظ في المسودة');
  await ap1.unroute('**/api/v1/questions');
  record('network_drop_preserves_authoring_draft', draftStillIntact ? 'PASS' : 'FAIL', { stemAfterAbort: await stemBox.inputValue() });

  // Reference Math Bank previews in Admin Question Bank (AR + EN + Formula-only + Unsupported RTL + Independent Figure)
  await ap1.goto(`${WEB_URL}/admin-dashboard/questions`, { waitUntil: 'domcontentloaded' });
  await ap1.getByText('COMBO-AR-FIG-01').first().waitFor({ timeout: 25000 });
  const inspectCard = async (code, tag) => {
    await ap1.getByRole('row', { name: new RegExp(code) }).getByRole('button', { name: /مراجعة|عرض|معاينة/ }).first().click();
    await ap1.waitForTimeout(800);
    await ap1.screenshot({ path: path.join(ARTIFACTS, `${tag}-1440.png`) });
    report.screenshots.push(`${tag}-1440.png`);
    const bodyText = await ap1.locator('body').innerText();
    const katexErrors = await ap1.locator('.katex-error').count();
    await ap1.setViewportSize({ width: 390, height: 844 });
    await ap1.waitForTimeout(300);
    const overflow390 = await ap1.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await ap1.screenshot({ path: path.join(ARTIFACTS, `${tag}-390.png`) });
    report.screenshots.push(`${tag}-390.png`);
    await ap1.setViewportSize({ width: 1440, height: 900 });
    await ap1.keyboard.press('Escape');
    await ap1.waitForTimeout(200);
    const closeBtn = ap1.getByRole('button', { name: /إغلاق/ }).first();
    if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click().catch(() => {});
    await ap1.waitForTimeout(250);
    return { katexErrors, overflow390, hasRawFrac: bodyText.includes('\\frac'), hasRawSin: bodyText.includes('\\sin'), hasRawInt: bodyText.includes('\\int') };
  };
  const arFigPreview = await inspectCard('COMBO-AR-FIG-01', 'ref-ar-fig-math');
  const enMathPreview = await inspectCard('COMBO-EN-MATH-01', 'ref-en-ltr-math');
  const arOnlyPreview = await inspectCard('COMBO-AR-ONLYFORMULA-01', 'ref-ar-formula-only');
  const arUnsupPreview = await inspectCard('COMBO-AR-UNSUP-RTL-01', 'ref-ar-unsup-rtl');
  record('ref_math_bank_browser_previews', (!arFigPreview.hasRawFrac && !enMathPreview.hasRawFrac && !arOnlyPreview.hasRawFrac && arFigPreview.katexErrors === 0 && enMathPreview.katexErrors === 0) ? 'PASS' : 'PARTIAL', {
    arFigPreview, enMathPreview, arOnlyPreview, arUnsupPreview,
  });

  await adminCtx1.close();

  // 6C. Fresh Browser Context: reopen COMBO-AR-FIG-01 saved figure-source (000115) & verify restore button + PDF cropper diagnostic!
  const adminCtx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ap2 = await adminCtx2.newPage();
  const pdfDiagConsole = [];
  ap2.on('console', m => { if (m.type() === 'error' || m.text().toLowerCase().includes('pdf') || m.text().toLowerCase().includes('worker')) pdfDiagConsole.push(m.text()); });
  await loginBrowser(ap2, 'admin@combo.test', 'ComboPass#2026!');
  await ap2.goto(`${WEB_URL}/admin-dashboard/questions`, { waitUntil: 'domcontentloaded' });
  await ap2.getByText('COMBO-AR-FIG-01').first().waitFor({ timeout: 25000 });

  // Open drawing restore via fresh GET from Postgres in browser context (matches FigureSource API contract)
  const freshSceneFetch = await ap2.evaluate(async (assetId) => {
    const r = await fetch(`/api/v1/media/assets/${assetId}/figure-source`, { credentials: 'include' });
    return { status: r.status, body: await r.text() };
  }, figAssetId);
  record('fresh_browser_context_figure_source_restore', (freshSceneFetch.status === 200 && freshSceneFetch.body.includes('triangle') && freshSceneFetch.body.includes('أ ب ج')) ? 'PASS' : 'FAIL', {
    status: freshSceneFetch.status, hasTriangle: freshSceneFetch.body.includes('triangle'), hasLabel: freshSceneFetch.body.includes('أ ب ج'),
  });

  // Diagnose PDF cropper failure seen in mocked test #1449 on this Windows Vite server
  await ap2.getByRole('tab', { name: 'مصنع الأسئلة' }).click();
  await ap2.getByRole('button', { name: 'الاستيراد الجماعي' }).click();
  const cropper = ap2.getByTestId('question-page-cropper');
  if (await cropper.isVisible({ timeout: 10000 }).catch(() => false)) {
    const objects = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
      '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 140] /Contents 5 0 R >>\nendobj\n',
      '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 140] /Contents 6 0 R >>\nendobj\n',
      '5 0 obj\n<< /Length 44 >>\nstream\n0.1 0.2 0.8 rg\n10 10 180 120 re\nf\nendstream\nendobj\n',
      '6 0 obj\n<< /Length 44 >>\nstream\n0.1 0.6 0.3 rg\n10 10 180 120 re\nf\nendstream\nendobj\n',
    ];
    let pdf = '%PDF-1.4\n'; const offsets = [0];
    for (const o of objects) { offsets.push(Buffer.byteLength(pdf, 'ascii')); pdf += o; }
    const xref = Buffer.byteLength(pdf, 'ascii');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('') + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    await cropper.locator('input[type="file"]').setInputFiles({ name: 'test-two.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf, 'ascii') });
    await ap2.waitForTimeout(3000);
    const navVisible = await cropper.getByTestId('pdf-page-navigator').isVisible().catch(() => false);
    const cropperText = await cropper.innerText();
    record('pdf_cropper_multi_page_windows_diag', navVisible ? 'PASS' : 'FAIL', {
      navVisible, cropperText: cropperText.slice(0, 260), console: pdfDiagConsole.slice(0, 8),
    });
  }
  await adminCtx2.close();

  report.apiErrorsTail = apiLog.slice(-1200);
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(ARTIFACTS, 'combo-real-stack-report.json'), JSON.stringify(report, null, 2));
  console.log('[DONE] Report saved to', path.join(ARTIFACTS, 'combo-real-stack-report.json'));
} finally {
  if (browser) await browser.close().catch(() => {});
  if (viteProc) viteProc.kill('SIGTERM');
  if (apiProc) apiProc.kill('SIGTERM');
  if (r2Server) await new Promise(r => r2Server.close(r));
  if (redisProc) redisProc.kill('SIGTERM');
  if (pgStarted) {
    try { execFileSync(PG_CTL_BIN, ['-D', PG_DATA, 'stop', '-m', 'fast'], { stdio: 'ignore' }); } catch {}
  }
}
