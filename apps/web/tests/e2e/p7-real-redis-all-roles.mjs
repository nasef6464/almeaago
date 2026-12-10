import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '../..');

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('p7-real-redis-all-roles.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

function assertLoopbackUrl(raw, label) {
  if (!raw) throw new Error(`${label} is required`);
  const parsed = new URL(raw);
  if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
    throw new Error(`${label} must target loopback only, got ${parsed.hostname}`);
  }
  return parsed;
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18093';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14186';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_BIN = process.env.E2E_REDIS_BIN || '';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16399');
const REDIS_URL = `redis://127.0.0.1:${REDIS_PORT}/0`;

assertLoopbackUrl(API_URL, 'E2E_API_URL');
assertLoopbackUrl(WEB_URL, 'E2E_WEB_URL');
const dbParsed = assertLoopbackUrl(DB_URL, 'E2E_DATABASE_URL');
for (const [k, v] of dbParsed.searchParams.entries()) {
  if (k !== 'sslmode' || v !== 'disable') {
    throw new Error(`Refusing E2E_DATABASE_URL query override "${k}=${v}"; only sslmode=disable is permitted`);
  }
}
const dbName = dbParsed.pathname.replace(/^\//, '');
if (!/^almeaa_[a-z0-9_]*_(test|e2e|p7|verify)$/i.test(dbName) || /prod|neon/i.test(dbName)) {
  throw new Error(`Refusing non-disposable database "${dbName}"; must match almeaa_*_(test|e2e|p7|verify)`);
}
if (!API_BIN) {
  throw new Error('E2E_API_BIN is required');
}
if (!REDIS_BIN) {
  throw new Error('E2E_REDIS_BIN is required so this harness owns a fresh disposable Redis instance');
}

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

function isPortListening(host, port) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (up) => {
      sock.destroy();
      resolve(up);
    };
    sock.setTimeout(500);
    sock.on('connect', () => done(true));
    sock.on('timeout', () => done(false));
    sock.on('error', () => done(false));
  });
}

function redisCommand(host, port, args) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    let data = '';
    const timer = setTimeout(() => {
      sock.destroy();
      reject(new Error(`Redis command ${args[0]} timed out`));
    }, 5000);
    sock.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    sock.on('connect', () => {
      const chunks = [`*${args.length}\r\n`];
      for (const a of args) {
        const s = String(a);
        chunks.push(`$${Buffer.byteLength(s)}\r\n${s}\r\n`);
      }
      sock.write(chunks.join(''));
    });
    sock.on('data', (chunk) => {
      data += chunk.toString('utf8');
      if (data.endsWith('\r\n')) {
        clearTimeout(timer);
        sock.end();
        resolve(data);
      }
    });
  });
}

async function waitForRedis(host, port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const pong = await redisCommand(host, port, ['PING']);
      if (pong.startsWith('+PONG')) return;
    } catch {}
    await delay(200);
  }
  throw new Error(`Timed out waiting for owned Redis on ${host}:${port}`);
}

async function waitForOk(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function allowlistedApiEnv() {
  const env = {};
  for (const key of ['PATH', 'Path', 'SYSTEMROOT', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'HOME', 'LOCALAPPDATA', 'APPDATA']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const apiParsed = new URL(API_URL);
  const webParsed = new URL(WEB_URL);
  return {
    ...env,
    APP_ENV: 'local',
    HTTP_ADDR: apiParsed.host,
    DATABASE_URL: DB_URL,
    REDIS_URL,
    WEB_ORIGIN: `${webParsed.protocol}//${webParsed.host}`,
    CLASSROOM_PIN_SECRET: 'p7-real-redis-pin-secret-32chars',
    AUTH_COOKIE_SECURE: 'false',
    CSRF_SECRET: 'p7-real-redis-csrf-secret-0123456789abcdef',
    LOG_LEVEL: 'warn',
  };
}

function psqlQuery(sql) {
  return execFileSync(PSQL_BIN, [DB_URL, '-t', '-A', '-v', 'ON_ERROR_STOP=1'], {
    input: `${sql}\n`,
    encoding: 'utf8',
    env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
}

function psqlExec(sql) {
  execFileSync(PSQL_BIN, [DB_URL, '-v', 'ON_ERROR_STOP=1'], {
    input: `${sql}\n`,
    encoding: 'utf8',
    env: { ...process.env, PGCLIENTENCODING: 'UTF8' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

let redisProc = null;
let apiProc = null;
let webProc = null;
let browser = null;

try {
  // Verify target database identity before any writes
  const actualDb = psqlQuery('SELECT current_database();');
  if (actualDb !== dbName) {
    throw new Error(`Database identity check failed: expected "${dbName}", got "${actualDb}"`);
  }

  // Ensure no pre-existing listener on REDIS_PORT before spawning owned Redis
  if (await isPortListening('127.0.0.1', REDIS_PORT)) {
    throw new Error(`Port 127.0.0.1:${REDIS_PORT} is already in use; refusing to connect to unowned Redis listener`);
  }

  redisProc = spawn(
    REDIS_BIN,
    ['--port', String(REDIS_PORT), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let redisExited = false;
  redisProc.on('exit', () => {
    redisExited = true;
  });
  await waitForRedis('127.0.0.1', REDIS_PORT);
  if (redisExited) {
    throw new Error('Owned redis-server process exited unexpectedly');
  }

  const infoRaw = await redisCommand('127.0.0.1', REDIS_PORT, ['INFO', 'server']);
  const verMatch = /redis_version:([^\r\n]+)/.exec(infoRaw);
  const redisVersion = verMatch ? verMatch[1].trim() : 'unknown';
  if (!redisVersion || redisVersion === 'unknown') {
    throw new Error(`Could not determine real Redis version from INFO server`);
  }

  // Verify real Redis SET/GET/DEL roundtrip on owned instance
  const probeKey = `p7:probe:${Date.now()}`;
  const setAck = await redisCommand('127.0.0.1', REDIS_PORT, ['SET', probeKey, 'ok', 'EX', '30']);
  const getAck = await redisCommand('127.0.0.1', REDIS_PORT, ['GET', probeKey]);
  const delAck = await redisCommand('127.0.0.1', REDIS_PORT, ['DEL', probeKey]);
  if (!setAck.startsWith('+OK') || !getAck.includes('ok') || !delAck.startsWith(':1')) {
    throw new Error(`Owned Redis SET/GET/DEL roundtrip failed: set=${setAck} get=${getAck} del=${delAck}`);
  }

  apiProc = spawn(API_BIN, [], {
    cwd: path.resolve(WEB_DIR, '../..'),
    env: allowlistedApiEnv(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
  apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));
  await waitForOk(`${API_URL}/health/ready`, 30000);

  const webParsed = new URL(WEB_URL);
  webProc = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
    {
      cwd: WEB_DIR,
      env: { ...allowlistedApiEnv(), E2E_API_TARGET: API_URL },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  await waitForOk(`${WEB_URL}/`, 45000);

  const suffix = Date.now();
  const pw = 'P7RealRedis!2026';
  const users = {
    admin: `p7-admin-${suffix}@example.invalid`,
    director: `p7-director-${suffix}@example.invalid`,
    teacher: `p7-teacher-${suffix}@example.invalid`,
    supervisor: `p7-supervisor-${suffix}@example.invalid`,
    parent: `p7-parent-${suffix}@example.invalid`,
    student: `p7-student-${suffix}@example.invalid`,
  };

  async function registerUser(email, name) {
    const csrfRes = await fetch(`${API_URL}/api/v1/auth/csrf`);
    const csrfCookie = csrfRes.headers.get('set-cookie')?.split(';')[0] || '';
    const csrfJson = await csrfRes.json();
    const reg = await fetch(`${API_URL}/api/v1/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: csrfCookie,
        'X-CSRF-Token': csrfJson.csrfToken,
      },
      body: JSON.stringify({ email, password: pw, name }),
    });
    if (!reg.ok) {
      throw new Error(`Register ${email} failed: ${reg.status} ${await reg.text()}`);
    }
  }

  for (const [role, email] of Object.entries(users)) {
    await registerUser(email, `P7 ${role}`);
  }

  const schoolA = '77000000-0000-4000-8000-000000000001';
  const schoolB = '77000000-0000-4000-8000-000000000002';
  const classA = '77000000-0000-4000-8000-000000000011';
  const contractA = '77000000-0000-4000-8000-000000000021';
  const pathA = '77000000-0000-4000-8000-000000000031';
  const subjA = '77000000-0000-4000-8000-000000000041';

  psqlExec(`
    INSERT INTO paths(id, code, name, status) VALUES
      ('${pathA}'::uuid, 'P7-PATH-${suffix}', 'مسار المئة التجريبي', 'active')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;
    INSERT INTO subjects(id, path_id, code, name, status) VALUES
      ('${subjA}'::uuid, '${pathA}'::uuid, 'P7-SUBJ-${suffix}', 'القدرات الكمية', 'active')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

    INSERT INTO user_roles(user_id, role)
    SELECT id, 'admin' FROM users WHERE email = '${users.admin}' ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id, role)
    SELECT id, 'school_admin' FROM users WHERE email = '${users.director}' ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id, role)
    SELECT id, 'teacher' FROM users WHERE email = '${users.teacher}' ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id, role)
    SELECT id, 'supervisor' FROM users WHERE email = '${users.supervisor}' ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id, role)
    SELECT id, 'parent' FROM users WHERE email = '${users.parent}' ON CONFLICT DO NOTHING;

    INSERT INTO schools(id, code, name, status) VALUES
      ('${schoolA}'::uuid, 'P7-SCH-A-${suffix}', 'مدرسة ألف التجريبية', 'active'),
      ('${schoolB}'::uuid, 'P7-SCH-B-${suffix}', 'مدرسة باء المعزولة', 'active')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

    INSERT INTO classes(id, school_id, code, name, status) VALUES
      ('${classA}'::uuid, '${schoolA}'::uuid, 'P7-C1', 'فصل المئة', 'active')
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;

    INSERT INTO school_contracts(id, school_id, status) VALUES
      ('${contractA}'::uuid, '${schoolA}'::uuid, 'active')
    ON CONFLICT DO NOTHING;

    INSERT INTO school_contract_modules(contract_id, module_code, enabled) VALUES
      ('${contractA}'::uuid, 'SCHOOL_CORE', true),
      ('${contractA}'::uuid, 'SCHOOL_ASSESSMENTS', true)
    ON CONFLICT DO NOTHING;

    INSERT INTO school_memberships(school_id, user_id, role, status)
    SELECT '${schoolA}'::uuid, id, 'school_admin', 'active' FROM users WHERE email = '${users.director}'
    ON CONFLICT DO NOTHING;

    INSERT INTO school_membership_permissions(membership_id, permission)
    SELECT sm.id, perm
    FROM school_memberships sm
    JOIN users u ON u.id = sm.user_id
    CROSS JOIN (VALUES ('SCHOOL_OVERVIEW_VIEW'),('SCHOOL_STUDENTS_VIEW'),('SCHOOL_ASSESSMENTS_MANAGE')) AS p(perm)
    WHERE u.email = '${users.director}' AND sm.school_id = '${schoolA}'::uuid
    ON CONFLICT DO NOTHING;

    INSERT INTO school_memberships(school_id, user_id, role, status)
    SELECT '${schoolA}'::uuid, id, 'teacher', 'active' FROM users WHERE email = '${users.teacher}'
    ON CONFLICT DO NOTHING;

    INSERT INTO teaching_assignments(school_id, teacher_id, class_id, subject_id, status)
    SELECT '${schoolA}'::uuid, id, '${classA}'::uuid, '${subjA}'::uuid, 'active'
    FROM users WHERE email = '${users.teacher}'
    ON CONFLICT DO NOTHING;

    INSERT INTO school_memberships(school_id, user_id, role, status)
    SELECT '${schoolA}'::uuid, id, 'student', 'active' FROM users WHERE email = '${users.student}'
    ON CONFLICT DO NOTHING;

    INSERT INTO class_memberships(class_id, user_id, status)
    SELECT '${classA}'::uuid, id, 'active' FROM users WHERE email = '${users.student}'
    ON CONFLICT DO NOTHING;

    INSERT INTO school_supervisor_scopes(school_id, supervisor_user_id, scope_type, status)
    SELECT '${schoolA}'::uuid, id, 'school', 'active' FROM users WHERE email = '${users.supervisor}'
    ON CONFLICT DO NOTHING;

    INSERT INTO parent_student_relationships(parent_user_id, student_user_id, school_id, status, source)
    SELECT p.id, s.id, '${schoolA}'::uuid, 'active', 'admin'
    FROM users p, users s
    WHERE p.email = '${users.parent}' AND s.email = '${users.student}'
    ON CONFLICT DO NOTHING;
  `);

  browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];
  const http5xx = [];
  const negativeAuthChecks = [];
  const rolesVerified = [];
  const viewports = [390, 820, 1440];

  function attachListeners(page) {
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (/Failed to load resource: the server responded with a status of (401|403)/.test(txt)) {
          return;
        }
        consoleErrors.push(txt);
      }
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('response', (res) => {
      if (res.status() >= 500) http5xx.push(`${res.status()} ${res.url()}`);
    });
  }

  async function verifyRtlAndViewports(page, label) {
    const dir = await page.evaluate(() => document.documentElement.dir || getComputedStyle(document.documentElement).direction);
    if (dir !== 'rtl') {
      throw new Error(`${label}: expected RTL direction, got "${dir}"`);
    }
    for (const width of viewports) {
      await page.setViewportSize({ width, height: 900 });
      await delay(100);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      if (overflow) {
        throw new Error(`${label}: horizontal overflow at ${width}px`);
      }
    }
  }

  async function loginViaUi(email) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    attachListeners(page);
    await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
    const form = page.locator('#smart-login-form');
    await form.waitFor({ state: 'visible', timeout: 15000 });
    await form.locator('input:not([type="password"])').first().fill(email);
    await page.locator('#smart-login-password').fill(pw);
    const loginPromise = page.waitForResponse((r) => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
    await page.locator('#smart-login-submit').click();
    const loginRes = await loginPromise;
    if (loginRes.status() !== 200) {
      throw new Error(`UI login failed for ${email}: HTTP ${loginRes.status()}`);
    }
    await form.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
    await page.waitForFunction(() => !location.pathname.startsWith('/login'), null, { timeout: 10000 }).catch(() => {});
    const meStatus = await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'include' })).status);
    if (meStatus !== 200) {
      throw new Error(`Post-login /api/v1/auth/me failed for ${email}: HTTP ${meStatus}`);
    }
    return { ctx, page };
  }

  async function waitForRoleText(page, text, label) {
    try {
      await page.getByText(text).first().waitFor({ state: 'visible', timeout: 15000 });
    } catch (err) {
      const url = page.url();
      const snippet = await page.evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 300)).catch(() => '');
      throw new Error(`${label} timed out waiting for "${text}" at ${url}; body="${snippet}": ${err?.message || err}`);
    }
  }

  // 1. Guest check
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    attachListeners(page);
    await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });
    await verifyRtlAndViewports(page, 'guest-home');
    const readinessRes = await page.evaluate(async () => (await fetch('/api/v1/operations/readiness')).status);
    if (readinessRes !== 401) {
      throw new Error(`Expected 401 for guest /api/v1/operations/readiness, got ${readinessRes}`);
    }
    negativeAuthChecks.push({ role: 'guest', endpoint: '/api/v1/operations/readiness', status: readinessRes });
    rolesVerified.push('guest');
    await ctx.close();
  }

  // 2. Admin: real UI login + verify real Redis + PG in /api/v1/operations/readiness and admin UI
  {
    const { ctx, page } = await loginViaUi(users.admin);
    const readiness = await page.evaluate(async () => {
      const r = await fetch('/api/v1/operations/readiness', { credentials: 'include' });
      return { status: r.status, body: await r.json() };
    });
    if (readiness.status !== 200 || !readiness.body?.dependencies?.postgres || !readiness.body?.dependencies?.redis) {
      throw new Error(`Admin readiness failed with real Redis: ${JSON.stringify(readiness)}`);
    }
    await page.goto(`${WEB_URL}/admin-dashboard/operations`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'مركز العمليات والتدقيق' }).waitFor({ state: 'visible', timeout: 15000 });
    const refreshReadiness = page.waitForResponse((r) => r.url().includes('/api/v1/operations/readiness') && r.status() === 200);
    await page.getByRole('button', { name: 'تحديث' }).click();
    await refreshReadiness;
    await verifyRtlAndViewports(page, 'admin-operations');
    rolesVerified.push('admin');
    await ctx.close();
  }

  // 3. School Director: real UI login + school overview text + cross-school 403
  {
    const { ctx, page } = await loginViaUi(users.director);
    await page.goto(`${WEB_URL}/school-director-dashboard?schoolId=${schoolA}`, { waitUntil: 'domcontentloaded' });
    await waitForRoleText(page, 'مدرسة ألف التجريبية', 'director-dashboard');
    await verifyRtlAndViewports(page, 'director-dashboard');
    const crossStatus = await page.evaluate(
      async (sb) => (await fetch(`/api/v1/schools/${sb}/roster`, { credentials: 'include' })).status,
      schoolB,
    );
    const adminStatus = await page.evaluate(async () => (await fetch('/api/v1/operations/readiness', { credentials: 'include' })).status);
    if (crossStatus !== 403 || adminStatus !== 403) {
      throw new Error(`Expected 403 for director negative checks, got cross=${crossStatus} admin=${adminStatus}`);
    }
    negativeAuthChecks.push({ role: 'director', endpoint: `/api/v1/schools/${schoolB}/roster`, status: crossStatus });
    negativeAuthChecks.push({ role: 'director', endpoint: '/api/v1/operations/readiness', status: adminStatus });
    rolesVerified.push('school_admin');
    await ctx.close();
  }

  // 4. School Teacher, Supervisor, Parent, Student: real UI login + role-specific content + 403 checks
  for (const spec of [
    { role: 'teacher', email: users.teacher, route: `/school-teacher-dashboard?schoolId=${schoolA}`, expectedText: 'فصل المئة' },
    { role: 'supervisor', email: users.supervisor, route: `/supervisor-dashboard?schoolId=${schoolA}`, expectedText: 'لوحة الإشراف' },
    { role: 'parent', email: users.parent, route: '/parent-dashboard', expectedText: 'P7 student' },
    { role: 'student', email: users.student, route: '/learning', expectedText: 'مسار المئة التجريبي' },
  ]) {
    const { ctx, page } = await loginViaUi(spec.email);
    await page.goto(`${WEB_URL}${spec.route}`, { waitUntil: 'domcontentloaded' });
    await waitForRoleText(page, spec.expectedText, spec.role);
    await verifyRtlAndViewports(page, spec.role);
    const adminStatus = await page.evaluate(async () => (await fetch('/api/v1/operations/readiness', { credentials: 'include' })).status);
    if (adminStatus !== 403) {
      throw new Error(`Expected 403 for ${spec.role} on /api/v1/operations/readiness, got ${adminStatus}`);
    }
    negativeAuthChecks.push({ role: spec.role, endpoint: '/api/v1/operations/readiness', status: adminStatus });
    rolesVerified.push(spec.role);
    await ctx.close();
  }

  const dbsizeRaw = await redisCommand('127.0.0.1', REDIS_PORT, ['DBSIZE']);
  const dbsizeMatch = /^:(\d+)/.exec(dbsizeRaw);
  const redisKeysAfterRun = dbsizeMatch ? Number(dbsizeMatch[1]) : -1;
  if (redisKeysAfterRun <= 0) {
    throw new Error(`Expected Go API to populate real Redis keys (>0), got ${redisKeysAfterRun}`);
  }

  if (consoleErrors.length > 0 || pageErrors.length > 0 || http5xx.length > 0) {
    throw new Error(
      `Browser/API errors detected: consoleErrors=${JSON.stringify(consoleErrors)} pageErrors=${JSON.stringify(pageErrors)} http5xx=${JSON.stringify(http5xx)}`,
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        scope: 'isolated_real_redis_and_role_entry_smoke',
        redisMode: 'owned_real_redis_server',
        redisVersion,
        redisKeysAfterRun,
        uiLoginUsed: true,
        rolesVerified,
        viewportsVerified: viewports,
        negativeAuthChecks,
        consoleErrors: 0,
        pageErrors: 0,
        http5xx: 0,
      },
      null,
      2,
    ),
  );
} finally {
  if (browser) await browser.close().catch(() => {});
  if (webProc) webProc.kill();
  if (apiProc) apiProc.kill();
  if (redisProc) redisProc.kill();
}
