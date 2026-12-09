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
const REDIS_URL = process.env.E2E_REDIS_URL || `redis://127.0.0.1:${REDIS_PORT}/0`;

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
const redisParsed = assertLoopbackUrl(REDIS_URL, 'E2E_REDIS_URL');
const redisHost = redisParsed.hostname;
const redisPort = Number(redisParsed.port || REDIS_PORT);

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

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
  throw new Error(`Timed out waiting for real Redis on ${host}:${port}`);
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

function scrubbedApiEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(R2_|CLOUDINARY_|S3_|AWS_|VERCEL_|OPENAI_|GEMINI_|ANTHROPIC_|STRIPE_|TAP_)/i.test(k)) {
      delete env[k];
    }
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

function psqlExec(sql) {
  execFileSync(PSQL_BIN, [DB_URL, '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

let redisProc = null;
let apiProc = null;
let webProc = null;
let browser = null;

try {
  if (REDIS_BIN) {
    redisProc = spawn(
      REDIS_BIN,
      ['--port', String(redisPort), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
  }
  await waitForRedis(redisHost, redisPort);
  const infoRaw = await redisCommand(redisHost, redisPort, ['INFO', 'server']);
  const verMatch = /redis_version:([^\r\n]+)/.exec(infoRaw);
  const redisVersion = verMatch ? verMatch[1].trim() : 'unknown';

  apiProc = spawn(API_BIN, [], {
    cwd: path.resolve(WEB_DIR, '../..'),
    env: scrubbedApiEnv(),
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
      env: { ...process.env, E2E_API_TARGET: API_URL },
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

  psqlExec(`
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
    ON CONFLICT DO NOTHING;

    INSERT INTO classes(id, school_id, code, name, status) VALUES
      ('${classA}'::uuid, '${schoolA}'::uuid, 'P7-C1', 'فصل المئة', 'active')
    ON CONFLICT DO NOTHING;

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
    SELECT sm.id, 'SCHOOL_ASSESSMENTS_MANAGE'
    FROM school_memberships sm
    JOIN users u ON u.id = sm.user_id
    WHERE u.email = '${users.director}' AND sm.school_id = '${schoolA}'::uuid
    ON CONFLICT DO NOTHING;

    INSERT INTO school_memberships(school_id, user_id, role, status)
    SELECT '${schoolA}'::uuid, id, 'teacher', 'active' FROM users WHERE email = '${users.teacher}'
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

  async function loginInContext(email) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    attachListeners(page);
    await page.goto(`${WEB_URL}/login`, { waitUntil: 'networkidle' });
    const status = await page.evaluate(
      async ({ email, pw }) => {
        const c = await (await fetch('/api/v1/auth/csrf', { credentials: 'include' })).json();
        const r = await fetch('/api/v1/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': c.csrfToken },
          body: JSON.stringify({ email, password: pw }),
        });
        return r.status;
      },
      { email, pw },
    );
    if (status !== 200) {
      throw new Error(`Login failed for ${email}: status ${status}`);
    }
    return { ctx, page };
  }

  // 2. Admin: verify real Redis + PG in /api/v1/operations/readiness and admin routes
  {
    const { ctx, page } = await loginInContext(users.admin);
    const readiness = await page.evaluate(async () => {
      const r = await fetch('/api/v1/operations/readiness', { credentials: 'include' });
      return { status: r.status, body: await r.json() };
    });
    if (readiness.status !== 200 || !readiness.body?.dependencies?.postgres || !readiness.body?.dependencies?.redis) {
      throw new Error(`Admin readiness failed with real Redis: ${JSON.stringify(readiness)}`);
    }
    await page.goto(`${WEB_URL}/admin/operations`, { waitUntil: 'networkidle' });
    await verifyRtlAndViewports(page, 'admin-operations');
    rolesVerified.push('admin');
    await ctx.close();
  }

  // 3. School Director: overview + cross-school 403
  {
    const { ctx, page } = await loginInContext(users.director);
    await page.goto(`${WEB_URL}/school-director-dashboard?schoolId=${schoolA}`, { waitUntil: 'networkidle' });
    await verifyRtlAndViewports(page, 'director-dashboard');
    const crossStatus = await page.evaluate(
      async (sb) => (await fetch(`/api/v1/schools/${sb}/roster`, { credentials: 'include' })).status,
      schoolB,
    );
    if (crossStatus !== 403) {
      throw new Error(`Expected 403 for director cross-school access, got ${crossStatus}`);
    }
    const adminStatus = await page.evaluate(async () => (await fetch('/api/v1/operations/readiness', { credentials: 'include' })).status);
    if (adminStatus !== 403) {
      throw new Error(`Expected 403 for director on /api/v1/operations/readiness, got ${adminStatus}`);
    }
    negativeAuthChecks.push({ role: 'director', endpoint: `/api/v1/schools/${schoolB}/roster`, status: crossStatus });
    negativeAuthChecks.push({ role: 'director', endpoint: '/api/v1/operations/readiness', status: adminStatus });
    rolesVerified.push('school_admin');
    await ctx.close();
  }

  // 4. School Teacher + Supervisor + Parent + Student
  for (const spec of [
    { role: 'teacher', email: users.teacher, route: `/school-teacher-dashboard?schoolId=${schoolA}` },
    { role: 'supervisor', email: users.supervisor, route: `/supervisor-dashboard?schoolId=${schoolA}` },
    { role: 'parent', email: users.parent, route: '/parent-dashboard' },
    { role: 'student', email: users.student, route: '/learning' },
  ]) {
    const { ctx, page } = await loginInContext(spec.email);
    await page.goto(`${WEB_URL}${spec.route}`, { waitUntil: 'networkidle' });
    await verifyRtlAndViewports(page, spec.role);
    const adminStatus = await page.evaluate(async () => (await fetch('/api/v1/operations/readiness', { credentials: 'include' })).status);
    if (adminStatus !== 403) {
      throw new Error(`Expected 403 for ${spec.role} on /api/v1/operations/readiness, got ${adminStatus}`);
    }
    negativeAuthChecks.push({ role: spec.role, endpoint: '/api/v1/operations/readiness', status: adminStatus });
    rolesVerified.push(spec.role);
    await ctx.close();
  }

  const dbsizeRaw = await redisCommand(redisHost, redisPort, ['DBSIZE']);
  const dbsizeMatch = /^:(\d+)/.exec(dbsizeRaw);
  const redisKeysAfterRun = dbsizeMatch ? Number(dbsizeMatch[1]) : -1;

  if (consoleErrors.length > 0 || pageErrors.length > 0 || http5xx.length > 0) {
    throw new Error(
      `Browser/API errors detected: consoleErrors=${JSON.stringify(consoleErrors)} pageErrors=${JSON.stringify(pageErrors)} http5xx=${JSON.stringify(http5xx)}`,
    );
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        redisMode: 'real_redis_server',
        redisVersion,
        redisKeysAfterRun,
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
