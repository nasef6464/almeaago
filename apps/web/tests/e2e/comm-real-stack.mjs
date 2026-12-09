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
  throw new Error('comm-real-stack.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18082';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14175';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16381');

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
    CLASSROOM_PIN_SECRET: 'comm-local-pin-secret-32-chars-ok',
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

async function registerAndLogin(page, name, email, roleToGrant) {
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
  const login = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { email, password: 'Password123!' },
  });
  if (!login.ok()) throw new Error(`Login ${email} failed: ${login.status()}`);
  return body.user.id;
}

let browser;
try {
  await waitForOk(`${API_URL}/health/live`, 30000);
  await waitForOk(`${WEB_URL}/`, 30000);

  browser = await chromium.launch();
  const makePage = async () => (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const adminPage = await makePage();
  const admin2Page = await makePage();
  const supervisorPage = await makePage();
  const s1Page = await makePage();
  const s2Page = await makePage();

  await registerAndLogin(adminPage, 'مدير الإشعارات 1', 'admin1@comm.local', 'admin');
  await registerAndLogin(admin2Page, 'مدير الإشعارات 2', 'admin2@comm.local', 'admin');
  await registerAndLogin(supervisorPage, 'مشرف', 'supervisor@comm.local', 'supervisor');
  await registerAndLogin(s1Page, 'الطالب الأول', 's1@comm.local', null);
  await registerAndLogin(s2Page, 'الطالب الثاني', 's2@comm.local', null);

  // 1. Student and supervisor must be blocked from preview & send (403)
  for (const [label, actorPage] of [['student', s1Page], ['supervisor', supervisorPage]]) {
    const prevRes = await actorPage.request.post(`${WEB_URL}/api/v1/notifications/admin/preview`, {
      headers: { 'X-CSRF-Token': await freshCsrf(actorPage) },
      data: { title: 'x', body: 'y', channels: ['in_app'], roles: ['student'], variables: {} },
    });
    if (prevRes.status() !== 403) throw new Error(`Expected 403 for ${label} preview, got ${prevRes.status()}`);
    const sendRes = await actorPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
      headers: { 'X-CSRF-Token': await freshCsrf(actorPage) },
      data: { title: 'x', body: 'y', channels: ['in_app'], roles: ['student'], variables: {} },
    });
    if (sendRes.status() !== 403) throw new Error(`Expected 403 for ${label} send, got ${sendRes.status()}`);
  }

  // 2. Admin UI: send disabled before preview, disabled after preview until confirmed, invalidated on edit
  await adminPage.goto(`${WEB_URL}/admin-dashboard/notifications`, { waitUntil: 'domcontentloaded' });
  const sendBtn = adminPage.getByRole('button', { name: 'إنشاء الحملة' });
  await adminPage.getByLabel('عنوان الحملة').fill('مرحبًا {{name}}');
  await adminPage.getByLabel('محتوى الحملة').fill('مسودة أولى.');
  await adminPage.getByLabel('متغيرات الحملة').fill('{"name":"طالب"}');
  await adminPage.getByRole('button', { name: 'طالب', exact: true }).click();
  if (!(await sendBtn.isDisabled())) throw new Error('Send button must be disabled before preview');

  await adminPage.getByRole('button', { name: 'معاينة الجمهور والرسالة' }).click();
  const previewBox = adminPage.getByTestId('notification-campaign-preview');
  await previewBox.waitFor({ state: 'visible', timeout: 10000 });
  if (!(await sendBtn.isDisabled())) throw new Error('Send button must remain disabled before explicit confirmation');

  // Editing text invalidates preview
  await adminPage.getByLabel('محتوى الحملة').fill('موعد التدريب اليوم.');
  await previewBox.waitFor({ state: 'hidden', timeout: 5000 });
  if (!(await sendBtn.isDisabled())) throw new Error('Send button must become disabled when campaign text changes');

  // Edit while a delayed preview request is in flight: must not leave saving='preview' stuck
  let delayedOnce = true;
  await adminPage.route('**/api/v1/notifications/admin/preview', async (route) => {
    if (delayedOnce) {
      delayedOnce = false;
      await delay(800);
    }
    await route.continue();
  });
  const previewBtn = adminPage.getByRole('button', { name: 'معاينة الجمهور والرسالة' });
  await previewBtn.click();
  await delay(100);
  await adminPage.getByLabel('محتوى الحملة').fill('موعد التدريب اليوم المحدث.');
  await delay(900);
  if (await previewBtn.isDisabled()) throw new Error('Preview button must not remain stuck disabled after editing during delayed preview');

  // Re-preview -> zero deliveries created -> confirm -> send
  await previewBtn.click();
  await previewBox.waitFor({ state: 'visible', timeout: 10000 });
  await previewBox.getByText(/معاينة الجمهور والرسالة: 5 مستلم/).waitFor({ state: 'visible', timeout: 5000 });
  await previewBox.getByText('مرحبًا طالب', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });

  const deliveriesBeforeSend = await (await adminPage.request.get(`${WEB_URL}/api/v1/notifications/admin/deliveries`)).json();
  if ((deliveriesBeforeSend.items || []).length !== 0) throw new Error('Preview must not create deliveries!');

  await adminPage.getByTestId('notification-preview-confirm').check();
  if (await sendBtn.isDisabled()) throw new Error('Send button must be enabled after valid preview + confirmation');
  await sendBtn.click();
  await adminPage.getByText('تم إنشاء الحملة لـ 5 مستلم و5 سجل تسليم.').waitFor({ state: 'visible', timeout: 10000 });

  // 3. Direct API guards: missing token (400), stale token (409), concurrent idempotency, changed payload (409), different actor isolation
  const idemPayload = {
    idempotencyKey: 'comm-retry-test-001',
    templateKey: '',
    title: 'إشعار متكرر',
    subject: '',
    body: 'اختبار عدم التكرار.',
    channels: ['in_app'],
    userIds: [],
    roles: ['student'],
    variables: {},
  };

  const noTokenRes = await adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: idemPayload,
  });
  if (noTokenRes.status() !== 400) throw new Error(`Expected 400 without previewToken, got ${noTokenRes.status()}`);

  const preview1Res = await adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/preview`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: idemPayload,
  });
  const preview1 = (await preview1Res.json()).preview;
  if (!preview1?.previewToken) throw new Error('Expected previewToken in preview response');

  const staleRes = await adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { ...idemPayload, body: 'تعديل غير معاين', previewToken: preview1.previewToken },
  });
  if (staleRes.status() !== 409) throw new Error(`Expected 409 for stale previewToken, got ${staleRes.status()}`);

  // Concurrent retries with same actor + same key + same payload -> one campaign, zero extra deliveries
  const concurrentCsrf = await freshCsrf(adminPage);
  const [rA, rB] = await Promise.all([
    adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
      headers: { 'X-CSRF-Token': concurrentCsrf },
      data: { ...idemPayload, previewToken: preview1.previewToken },
    }),
    adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
      headers: { 'X-CSRF-Token': concurrentCsrf },
      data: { ...idemPayload, previewToken: preview1.previewToken },
    }),
  ]);
  if (!rA.ok() || !rB.ok()) {
    throw new Error(`Concurrent idempotent send failed: A=${rA.status()} B=${rB.status()}`);
  }
  const jA = await rA.json();
  const jB = await rB.json();
  if (jA.campaign.campaignId !== jB.campaign.campaignId || !(jA.campaign.reused || jB.campaign.reused)) {
    throw new Error(`Expected concurrent idempotent reuse, got A=${JSON.stringify(jA)} B=${JSON.stringify(jB)}`);
  }

  // Same actor reusing same key with different payload -> 409 Conflict
  const diffPayload = { ...idemPayload, body: 'محتوى مختلف لنفس المفتاح' };
  const diffPreview = (await (await adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/preview`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: diffPayload,
  })).json()).preview;
  const conflictRes = await adminPage.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { ...diffPayload, previewToken: diffPreview.previewToken },
  });
  if (conflictRes.status() !== 409) throw new Error(`Expected 409 for reused idempotencyKey with different payload, got ${conflictRes.status()}`);

  // Different actor (admin2) with same key -> isolated campaign, does not reuse admin1's campaign
  const a2Preview = (await (await admin2Page.request.post(`${WEB_URL}/api/v1/notifications/admin/preview`, {
    headers: { 'X-CSRF-Token': await freshCsrf(admin2Page) },
    data: idemPayload,
  })).json()).preview;
  const a2Send = await (await admin2Page.request.post(`${WEB_URL}/api/v1/notifications/admin/send`, {
    headers: { 'X-CSRF-Token': await freshCsrf(admin2Page) },
    data: { ...idemPayload, previewToken: a2Preview.previewToken },
  })).json();
  if (a2Send.campaign.reused || a2Send.campaign.campaignId === jA.campaign.campaignId) {
    throw new Error(`Expected isolated campaign for admin2, got ${JSON.stringify(a2Send)}`);
  }

  // 4. Student inbox & mark read + cross-user read blocked
  const s1Inbox = await (await s1Page.request.get(`${WEB_URL}/api/v1/notifications/me`)).json();
  if ((s1Inbox.items || []).length !== 3) throw new Error(`Expected 3 inbox items for s1, got ${(s1Inbox.items || []).length}`);
  const d1Id = s1Inbox.items[0].id;
  const crossMark = await s2Page.request.patch(`${WEB_URL}/api/v1/notifications/${d1Id}/read`, {
    headers: { 'X-CSRF-Token': await freshCsrf(s2Page) },
  });
  if (crossMark.status() === 200) throw new Error('Cross-user mark read must fail!');

  await s1Page.goto(`${WEB_URL}/notifications`, { waitUntil: 'domcontentloaded' });
  await s1Page.getByText('مرحبًا طالب').first().waitFor({ state: 'visible', timeout: 10000 });
  const markRes = await s1Page.request.patch(`${WEB_URL}/api/v1/notifications/${d1Id}/read`, {
    headers: { 'X-CSRF-Token': await freshCsrf(s1Page) },
  });
  if (!markRes.ok()) throw new Error(`s1 mark read failed: ${markRes.status()}`);
  const unreadAfter = await (await s1Page.request.get(`${WEB_URL}/api/v1/notifications/me/unread-count`)).json();
  if (unreadAfter.unreadCount !== 2) throw new Error(`Expected unreadCount=2, got ${JSON.stringify(unreadAfter)}`);

  console.log(JSON.stringify({
    ok: true,
    deliveriesBeforeSend: (deliveriesBeforeSend.items || []).length,
    noTokenStatus: noTokenRes.status(),
    staleTokenStatus: staleRes.status(),
    concurrentReused: Boolean(jA.campaign.reused || jB.campaign.reused),
    differentPayloadConflictStatus: conflictRes.status(),
    admin2IsolatedCampaign: a2Send.campaign.campaignId !== jA.campaign.campaignId,
    s1InboxCount: s1Inbox.items.length,
    crossUserReadStatus: crossMark.status(),
    unreadAfterReadOne: unreadAfter.unreadCount,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
