// Local-only journey: Instinct review response 2026-12-14.
// Synthetic accounts only; no production, no real email (provider forced
// to none so the delivery failure path and its monitoring log are proven).
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { launch, newPage, BASE, sleep, events, shot } from './lib.mjs';

const stackEnv = {};
for (const line of fs.readFileSync(process.env.HOME + '/workspace/tools/almeaa-stack/stack.env', 'utf8').split('\n')) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) stackEnv[line.slice(0, i)] = line.slice(i + 1);
}
const api = spawn('/tmp/almeaa-api-instinct', [], {
  env: { ...process.env, ...stackEnv, HTTP_ADDR: '127.0.0.1:8080', APP_ENV: 'development',
    WEB_ORIGIN: 'http://127.0.0.1:5173', EMAIL_PROVIDER: 'http',
    EMAIL_FROM: '<redacted-email>',
    EMAIL_WEBHOOK_URL: 'http://127.0.0.1:59999/hook', EMAIL_WEBHOOK_TOKEN: 'local-test-only' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
api.stdout.on('data', (d) => (apiLog += d));
api.stderr.on('data', (d) => (apiLog += d));

const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026'; // synthetic local-stack seed password only
const stamp = Date.now().toString(36);
const childName = `ابن مراجعة إنستنكت ${stamp}`;
const out = { stamp, startedAt: new Date().toISOString(), steps: [], ids: {} };
const step = (name, ok, detail = '') => {
  out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 200)}`);
};
async function session(email) {
  const jar = new Map();
  const call = async (m, p, b, c) => {
    const r = await fetch(API + p, {
      method: m,
      headers: { 'Content-Type': 'application/json', ...(c ? { 'X-CSRF-Token': c } : {}),
        ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) },
      body: b ? JSON.stringify(b) : undefined,
    });
    for (const x of r.headers.getSetCookie?.() || []) {
      const [kv] = x.split(';'); const i = kv.indexOf('=');
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, json: j, text: t.slice(0, 500) };
  };
  const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const cr = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: cr.json?.csrfToken || lr.json?.csrfToken, loginStatus: lr.status };
}

try {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(API + '/health/ready'); if (r.ok) break; } catch {}
    await sleep(300);
  }
  const admin = await session('<redacted-email>');
  step('setup admin login', admin.loginStatus === 200, admin.loginStatus);
  let r = await admin.call('POST', '/api/v1/schools', { name: `مدرسة مراجعة إنستنكت ${stamp}`, code: `INS-${stamp}` }, admin.csrf);
  const schoolId = r.json?.school?.id;
  step('setup school', !!schoolId, r.status);
  await admin.call('PUT', `/api/v1/schools/${schoolId}/contract`,
    { status: 'active', modules: ['SCHOOL_CORE', 'SCHOOL_ASSESSMENTS', 'SMART_CLASSROOM'] }, admin.csrf);

  async function makeUser(name, role, extra = {}) {
    const email = `ins-${name}-${stamp}@example.test`;
    const rr = await admin.call('POST', '/api/v1/auth/admin/users',
      { name: name === 'child' ? childName : `مراجعة إنستنكت ${name}`, email, password: PASS, role, schoolId, ...extra }, admin.csrf);
    let u = rr.json?.user;
    if (!u?.id) {
      const f = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);
      u = f.json?.users?.[0];
    }
    step(`setup create ${name}`, !!u?.id, rr.status);
    return { ...u, email };
  }
  const child = await makeUser('child', 'student');
  const parent = await makeUser('parent', 'parent', { linkedStudentIds: [child.id] });
  out.ids = { schoolId, childId: child.id, parentId: parent.id };

  const par = await session(parent.email);
  step('parent login', par.loginStatus === 200, par.loginStatus);
  r = await par.call('DELETE', `/api/v1/parents/linked-students/${child.id}`, { confirmName: childName }, par.csrf);
  step('unlink with exact name succeeds', r.status === 200, r.status);
  r = await par.call('GET', '/api/v1/parents/linked-students/recently-unlinked');
  step('recently-unlinked lists child while member', (r.json?.items || []).some((c) => c.studentId === child.id), r.status);

  // School withdraws the student's membership after the unlink.
  r = await admin.call('PUT', `/api/v1/schools/${schoolId}/memberships`,
    { userId: child.id, role: 'student', status: 'revoked' }, admin.csrf);
  step('school revokes student membership', r.status >= 200 && r.status < 300, r.status);
  r = await par.call('GET', '/api/v1/parents/linked-students/recently-unlinked');
  step('recently-unlinked hides non-restorable child', !(r.json?.items || []).some((c) => c.studentId === child.id), r.status);
  r = await par.call('POST', `/api/v1/parents/linked-students/${child.id}/undo-unlink`, {}, par.csrf);
  step('undo blocked while membership revoked', r.status >= 400, r.status);

  // Membership restored: undo works again.
  r = await admin.call('PUT', `/api/v1/schools/${schoolId}/memberships`,
    { userId: child.id, role: 'student', status: 'active' }, admin.csrf);
  step('school restores student membership', r.status >= 200 && r.status < 300, r.status);
  r = await par.call('POST', `/api/v1/parents/linked-students/${child.id}/undo-unlink`, {}, par.csrf);
  step('undo succeeds after membership restored', r.status === 200, `${r.status} ${r.json?.message || ''}`);
  r = await par.call('GET', '/api/v1/parents/dashboard?page=1&limit=20');
  step('child back on parent dashboard', (r.json?.children || []).some((c) => c.studentId === child.id), r.status);

  // Recovery email failure: generic public answer, internal monitoring log
  // without the submitted address.
  const anon = await session('nobody-' + stamp + '@example.test').catch(() => null);
  const forgot = await fetch(API + '/api/v1/auth/forgot-password', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: parent.email }),
  });
  const forgotBody = await forgot.text();
  step('forgot-password stays generic 200', forgot.status === 200 && !forgotBody.includes(parent.email), forgot.status);
  await sleep(600);
  step('monitoring log records delivery failure',
    apiLog.includes('identity_email_delivery_failed') && apiLog.includes('forgot_password_delivery_failed'));
  step('monitoring log has no recipient address', !apiLog.includes(parent.email));

  // Browser consumer check: parent sees the restored child.
  const browser = await launch();
  const { ctx, page } = await newPage(browser, 'instinct-parent');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  await page.locator('input[placeholder*="example.com"],input[type=email]').first().fill(parent.email);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click();
  await sleep(3500);
  await page.goto(BASE + '/parent-dashboard', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const body = await page.locator('body').innerText();
  step('ui parent sees restored child', body.includes(childName), page.url());
  await shot(page, 'instinct-parent-restored');
  const bad = events.filter((e) => e.type === 'pageerror' || (e.type === 'http' && e.status >= 500 && !e.url.includes('/notifications/stream')));
  step('ui no page errors or 5xx', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  await ctx.close();
  await browser.close();
} catch (e) {
  step('journey exception', false, e?.message || e);
} finally {
  const passed = out.steps.filter((s) => s.ok).length;
  out.result = `${passed}/${out.steps.length}`;
  console.log('RESULT', out.result);
  fs.writeFileSync(new URL('./instinct-review-response-2026-12-14.json', import.meta.url), JSON.stringify(out, null, 2));
  api.kill('SIGTERM');
}
