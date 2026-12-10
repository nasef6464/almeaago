import crypto from 'node:crypto';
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
  throw new Error('public-auth-real-stack.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18083';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14176';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16382');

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
      for (let i = 0; i < count; i++) {
        idx++;
        args.push(lines[idx++]);
      }
      buf = buf.slice(lines.slice(0, idx).join('\r\n').length + 2);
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
        let d = 0;
        for (const k of args.slice(1)) if (redisKv.delete(k)) d++;
        sock.write(`:${d}\r\n`);
      } else if (cmd === 'INCR') {
        const n = (Number(redisKv.get(args[1]) || '0') || 0) + 1;
        redisKv.set(args[1], String(n));
        sock.write(`:${n}\r\n`);
      } else if (cmd === 'EXISTS') sock.write(`:${redisKv.has(args[1]) ? 1 : 0}\r\n`);
      else if (cmd === 'PUBLISH') sock.write(':0\r\n');
      else sock.write('+OK\r\n');
    }
  });
});
await new Promise((resolve) => redisServer.listen(REDIS_PORT, '127.0.0.1', resolve));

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

const apiParsed = new URL(API_URL);
const webParsed = new URL(WEB_URL);

const apiProc = spawn(API_BIN, [], {
  cwd: REPO_ROOT,
  env: {
    ...process.env,
    DATABASE_URL: DB_URL,
    REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
    CLASSROOM_PIN_SECRET: 'public-auth-local-pin-secret-32c',
    HTTP_ADDR: apiParsed.host,
    WEB_ORIGIN: WEB_URL,
    AUTH_COOKIE_SECURE: 'false',
  },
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

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
}

function psqlScalar(sql) {
  return execFileSync(PSQL_BIN, [DB_URL, '-Atc', sql], { encoding: 'utf8' }).trim();
}

let browser;
try {
  await waitForOk(`${API_URL}/health/live`, 30000);
  await waitForOk(`${WEB_URL}/`, 30000);

  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' });
  const page = await context.newPage();

  // 1. Public indexable routes: RTL, canonical, index/follow, and no horizontal overflow at 390/820/1440
  const publicRoutes = ['/', '/courses', '/pricing', '/for-schools', '/blog', '/mock-exams', '/terms', '/privacy', '/about', '/contact', '/faq'];
  for (const route of publicRoutes) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${WEB_URL}${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(250);
    const meta = await page.evaluate(() => ({
      dir: document.documentElement.getAttribute('dir'),
      robots: document.head.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
      canonical: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    }));
    if (meta.dir !== 'rtl') throw new Error(`Expected dir=rtl on ${route}, got ${meta.dir}`);
    if (meta.robots !== 'index, follow') throw new Error(`Expected index, follow on ${route}, got ${meta.robots}`);
    if (meta.canonical !== `https://almeaago.vercel.app${route}`) {
      throw new Error(`Expected canonical https://almeaago.vercel.app${route}, got ${meta.canonical}`);
    }
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 2) {
        throw new Error(`Horizontal overflow on ${route} at ${width}px: ${overflow}px`);
      }
    }
  }

  // 2. 404 page & non-indexable auth/private routes
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${WEB_URL}/non-existent-route-verify`, { waitUntil: 'domcontentloaded' });
  await page.getByText('الصفحة غير موجودة').waitFor({ state: 'visible', timeout: 10000 });
  const notFoundMeta = await page.evaluate(() => ({
    robots: document.head.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
    canonical: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
  }));
  if (notFoundMeta.robots !== 'noindex, follow') throw new Error(`Expected noindex, follow on 404, got ${notFoundMeta.robots}`);
  if (notFoundMeta.canonical) throw new Error(`Expected no canonical on 404, got ${notFoundMeta.canonical}`);

  for (const noindexRoute of ['/forgot-password', '/reset-password', '/verify-email', '/dashboard', '/profile', '/learning', '/qa', '/book-session', '/live-sessions']) {
    await page.goto(`${WEB_URL}${noindexRoute}`, { waitUntil: 'domcontentloaded' });
    const routeMeta = await page.evaluate(() => ({
      robots: document.head.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
      canonical: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
    }));
    if (routeMeta.robots !== 'noindex, nofollow') {
      throw new Error(`Expected noindex, nofollow on ${noindexRoute}, got ${routeMeta.robots}`);
    }
    if (routeMeta.canonical) throw new Error(`Expected no canonical on ${noindexRoute}, got ${routeMeta.canonical}`);
  }
  await page.goto(`${WEB_URL}/category/quant`, { waitUntil: 'domcontentloaded' });
  const catRobots = await page.evaluate(() => document.head.querySelector('meta[name="robots"]')?.getAttribute('content') || '');
  if (catRobots !== 'index, follow') throw new Error(`Expected index, follow on /category/quant, got ${catRobots}`);

  // 3. Signup -> Profile unverified badge + /verify-email link -> ForgotPassword -> ResetPassword -> Login -> VerifyEmail -> Profile verified -> Logout
  const email = 'public.student@local.test';
  const regRes = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { name: 'طالب تجريبي', email, password: 'Password123!' },
  });
  if (!regRes.ok()) throw new Error(`Register failed: ${regRes.status()}`);
  const userId = (await regRes.json()).user.id;

  await page.goto(`${WEB_URL}/profile`, { waitUntil: 'domcontentloaded' });
  await page.getByText('البريد غير مؤكد').waitFor({ state: 'visible', timeout: 10000 });
  await page.getByRole('link', { name: 'تأكيد البريد الإلكتروني' }).click();
  await page.waitForURL('**/verify-email', { timeout: 10000 });

  // Forgot password UI creates password_reset token row in PG
  await page.goto(`${WEB_URL}/forgot-password`, { waitUntil: 'domcontentloaded' });
  await page.locator('#forgot-email').fill(email);
  await page.getByRole('button', { name: 'إرسال التعليمات' }).click();
  await page.getByText(/إذا كان البريد مسجلًا/).waitFor({ state: 'visible', timeout: 10000 });
  const resetRowCount = Number(psqlScalar(`SELECT count(*) FROM auth_one_time_tokens WHERE user_id='${userId}' AND purpose='password_reset' AND used_at IS NULL;`));
  if (resetRowCount < 1) throw new Error('Expected password_reset token row in PG');

  // Seed deterministic raw tokens for local E2E reset + email verification UI verification (hash stored in DB)
  const rawResetToken = 'local-e2e-reset-token-001';
  const rawVerifyToken = 'local-e2e-verify-token-001';
  psqlScalar(`INSERT INTO auth_one_time_tokens(user_id,purpose,token_hash,expires_at) VALUES('${userId}','password_reset','${sha256Hex(rawResetToken)}',now()+interval '1 hour');`);
  psqlScalar(`INSERT INTO auth_one_time_tokens(user_id,purpose,token_hash,expires_at) VALUES('${userId}','email_verification','${sha256Hex(rawVerifyToken)}',now()+interval '1 hour');`);

  await page.goto(`${WEB_URL}/reset-password?token=${rawResetToken}`, { waitUntil: 'domcontentloaded' });
  await page.locator('input[type="password"]').fill('NewPassword456!');
  await page.getByRole('button', { name: 'حفظ كلمة المرور' }).click();
  await page.getByText(/Password has been reset|تم تحديث كلمة المرور/).waitFor({ state: 'visible', timeout: 10000 });

  const oldLogin = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { email, password: 'Password123!' },
  });
  if (oldLogin.status() !== 401) throw new Error(`Expected 401 for old password after reset, got ${oldLogin.status()}`);

  const newLogin = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { email, password: 'NewPassword456!' },
  });
  if (!newLogin.ok()) throw new Error(`Expected login with new password to succeed, got ${newLogin.status()}`);

  // Verify email via UI -> Profile shows verified badge
  await page.goto(`${WEB_URL}/verify-email?token=${rawVerifyToken}`, { waitUntil: 'domcontentloaded' });
  await page.getByText(/Email has been verified|تم تأكيد البريد/).waitFor({ state: 'visible', timeout: 10000 });

  await page.goto(`${WEB_URL}/profile`, { waitUntil: 'domcontentloaded' });
  await page.getByText('حساب نشط وموثق').waitFor({ state: 'visible', timeout: 10000 });

  // Logout clears session
  const logoutRes = await page.request.post(`${WEB_URL}/api/v1/auth/logout`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
  });
  if (!logoutRes.ok()) throw new Error(`Logout failed: ${logoutRes.status()}`);
  const meAfterLogout = await page.request.get(`${WEB_URL}/api/v1/auth/me`);
  if (meAfterLogout.status() !== 401) throw new Error(`Expected 401 after logout, got ${meAfterLogout.status()}`);

  console.log(JSON.stringify({
    ok: true,
    publicRoutesChecked: publicRoutes.length,
    notFoundRobots: notFoundMeta.robots,
    resetTokenRowsCreated: resetRowCount,
    oldPasswordLoginStatus: oldLogin.status(),
    newPasswordLoginStatus: newLogin.status(),
    meAfterLogoutStatus: meAfterLogout.status(),
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
