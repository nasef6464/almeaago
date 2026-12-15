// Local-only journey: synthetic parent + child, unlink protection.
// No real data, no production, no hosted services.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { launch, newPage, BASE, sleep, events, shot } from './lib.mjs';

const stackEnv = {};
for (const line of fs.readFileSync(process.env.HOME + '/workspace/tools/almeaa-stack/stack.env', 'utf8').split('\n')) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) stackEnv[line.slice(0, i)] = line.slice(i + 1);
}
const api = spawn('/tmp/almeaa-api-unlink', [], {
  env: { ...process.env, ...stackEnv, HTTP_ADDR: '127.0.0.1:8080', APP_ENV: 'development', WEB_ORIGIN: 'http://127.0.0.1:5173' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
api.stdout.on('data', (d) => (apiLog += d));
api.stderr.on('data', (d) => (apiLog += d));

const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026'; // synthetic local-stack seed password only
const stamp = Date.now().toString(36);
const childName = `ابن حماية الفك ${stamp}`;
const out = { stamp, startedAt: new Date().toISOString(), steps: [], ids: {} };
const step = (name, ok, detail = '') => {
  out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 600) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 220)}`);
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
    return { status: r.status, json: j, text: t.slice(0, 800) };
  };
  const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const cr = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: cr.json?.csrfToken || lr.json?.csrfToken, loginStatus: lr.status, user: lr.json?.user };
}

try {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(API + '/health/ready'); if (r.ok) break; } catch {}
    await sleep(300);
  }
  const admin = await session('<redacted-email>');
  step('setup admin login', admin.loginStatus === 200, admin.loginStatus);
  let r = await admin.call('POST', '/api/v1/schools', { name: `مدرسة حماية الفك ${stamp}`, code: `PUP-${stamp}` }, admin.csrf);
  const schoolId = r.json?.school?.id;
  step('setup school', !!schoolId, r.status);
  await admin.call('PUT', `/api/v1/schools/${schoolId}/contract`,
    { status: 'active', modules: ['SCHOOL_CORE', 'SCHOOL_ASSESSMENTS', 'SMART_CLASSROOM'] }, admin.csrf);

  async function makeUser(name, role, extra = {}) {
    const email = `pup-${name}-${stamp}@example.test`;
    const rr = await admin.call('POST', '/api/v1/auth/admin/users',
      { name: name === 'child' ? childName : `حماية فك ${name}`, email, password: PASS, role, schoolId, ...extra }, admin.csrf);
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
  out.ids = { schoolId, childId: child.id, parentId: parent.id, childName };

  const par = await session(parent.email);
  step('parent login', par.loginStatus === 200, par.loginStatus);
  r = await par.call('GET', '/api/v1/parents/dashboard?page=1&limit=20');
  step('child linked before', (r.json?.children || []).some((c) => c.studentId === child.id && c.name === childName), r.status);

  // 1) No confirmation name -> refused, link unchanged.
  r = await par.call('DELETE', `/api/v1/parents/linked-students/${child.id}`, {}, par.csrf);
  step('unlink without name refused 400', r.status === 400, `${r.status} ${r.json?.message || ''}`);
  r = await par.call('DELETE', `/api/v1/parents/linked-students/${child.id}`, { confirmName: 'اسم غلط' }, par.csrf);
  step('unlink wrong name refused 400', r.status === 400, `${r.status} ${r.json?.message || ''}`);
  r = await par.call('GET', '/api/v1/parents/dashboard?page=1&limit=20');
  step('link unchanged after refused attempts', (r.json?.children || []).some((c) => c.studentId === child.id), r.status);

  // 2) Correct name -> unlinked with undo window, recently-unlinked lists it.
  r = await par.call('DELETE', `/api/v1/parents/linked-students/${child.id}`, { confirmName: childName }, par.csrf);
  step('unlink with exact name succeeds', r.status === 200 && !!r.json?.undoUntil && !!r.json?.unlinkedAt,
    `${r.status} undoUntil=${r.json?.undoUntil || ''}`);
  const undoDays = r.json?.undoUntil && r.json?.unlinkedAt
    ? (new Date(r.json.undoUntil) - new Date(r.json.unlinkedAt)) / 86400000 : 0;
  step('undo window is 7 days', Math.abs(undoDays - 7) < 0.01, undoDays.toFixed(3));
  r = await par.call('GET', '/api/v1/parents/dashboard?page=1&limit=20');
  step('child gone after unlink', !(r.json?.children || []).some((c) => c.studentId === child.id), r.status);
  r = await par.call('GET', '/api/v1/parents/linked-students/recently-unlinked');
  step('recently-unlinked lists child', (r.json?.items || []).some((c) => c.studentId === child.id && c.name === childName), r.status);

  // 3) Undo restores exactly.
  r = await par.call('POST', `/api/v1/parents/linked-students/${child.id}/undo-unlink`, {}, par.csrf);
  step('undo unlink succeeds', r.status === 200, `${r.status} ${r.json?.message || ''}`);
  r = await par.call('GET', '/api/v1/parents/dashboard?page=1&limit=20');
  step('child restored after undo', (r.json?.children || []).some((c) => c.studentId === child.id), r.status);
  r = await par.call('GET', '/api/v1/parents/linked-students/recently-unlinked');
  step('recently-unlinked empty after undo', (r.json?.items || []).length === 0, r.status);

  // 4) UI: confirm dialog requires typing the name; undo button restores.
  const browser = await launch();
  const { ctx, page } = await newPage(browser, 'parent-unlink');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  await page.locator('input[placeholder*="example.com"],input[type=email]').first().fill(parent.email);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click();
  await sleep(3500);
  await page.goto(BASE + '/parent-dashboard', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const linkTab = page.getByRole('button', { name: 'ربط ابن جديد' }).first();
  if (await linkTab.count()) { await linkTab.click(); await sleep(1200); }
  const unlinkBtn = page.getByRole('button', { name: 'إلغاء الربط', exact: true }).first();
  step('ui unlink button visible', await unlinkBtn.count() > 0, page.url());
  if (await unlinkBtn.count()) {
    await unlinkBtn.click(); await sleep(800);
    const confirmBtn = page.getByRole('button', { name: 'تأكيد إلغاء الربط' });
    step('ui confirm disabled before typing name', await confirmBtn.isDisabled().catch(() => false));
    await page.locator('input[aria-label="اسم الابن للتأكيد"]').fill(childName);
    await sleep(400);
    step('ui confirm enabled after exact name', !(await confirmBtn.isDisabled().catch(() => true)));
    await shot(page, 'parent-unlink-confirm');
    await confirmBtn.click(); await sleep(2500);
    const undoBtn = page.getByRole('button', { name: 'التراجع واستعادة الربط' }).first();
    step('ui undo offered after unlink', await undoBtn.count() > 0);
    if (await undoBtn.count()) { await undoBtn.click(); await sleep(2500); }
    const body = await page.locator('body').innerText();
    step('ui child back after undo', body.includes(childName));
    await shot(page, 'parent-unlink-restored');
  }
  const bad = events.filter((e) => e.type === 'pageerror' || (e.type === 'http' && e.status >= 500 && !e.url.includes('/notifications/stream')));
  step('ui no page errors or 5xx', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  await ctx.close();
  await browser.close();
} catch (e) {
  step('journey exception', false, e?.stack || e);
} finally {
  out.finishedAt = new Date().toISOString();
  out.passed = out.steps.filter((s) => s.ok).length;
  out.total = out.steps.length;
  fs.writeFileSync(process.env.HOME + '/workspace/tools/almeaa-stack/journey/parent-unlink-protection-2026-12-14.json', JSON.stringify(out, null, 2));
  console.log(`RESULT ${out.passed}/${out.total}`);
  api.kill('SIGTERM');
}
