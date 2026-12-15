import fs from 'node:fs';
import { launch, BASE, sleep } from './lib.mjs';

const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36).toUpperCase();
const prefix = `IMRG-${stamp}`;
const out = { stamp, prefix, steps: [] };
const step = (name, ok, detail = '') => {
  out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 200)}`);
};

async function session(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf) => {
    const r = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const x of r.headers.getSetCookie?.() || []) {
      const [kv] = x.split(';'); const i = kv.indexOf('=');
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await r.text(); let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const login = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: csrfRes.json?.csrfToken || login.json?.csrfToken, loginStatus: login.status };
}
const inbox = async (s) => {
  const r = await s.call('GET', '/api/v1/notifications/me?page=1&limit=50');
  return r.json?.items || r.json?.notifications || [];
};

const ids = part1.ids;
const admin = await session('<redacted-email>');
step('login admin', admin.loginStatus === 200, `${admin.loginStatus}`);

const teacherEmail = `imrg-teacher-${stamp.toLowerCase()}@example.test`;
const tRes = await admin.call('POST', '/api/v1/auth/admin/users',
  { name: 'معلم قبول الدمج', email: teacherEmail, password: PASS, role: 'teacher', schoolId: ids.school1 }, admin.csrf);
let teacherUser = tRes.json?.user;
if (!teacherUser) {
  const found = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(teacherEmail)}&limit=5`);
  teacherUser = found.json?.users?.[0];
}
step('setup teacher', !!teacherUser?.id, `${tRes.status}`);
const assign = await admin.call('PUT', `/api/v1/schools/${ids.school1}/assignments`,
  { teacherId: teacherUser.id, classId: ids.classA, subjectId: ids.subject, status: 'active' }, admin.csrf);
step('setup exact assignment', assign.status < 300, `${assign.status}`);
const teacher = await session(teacherEmail);
step('login teacher', teacher.loginStatus === 200, `${teacher.loginStatus}`);

async function approvedQuestion(suffix, ownerType, ownerId) {
  const code = `${prefix}-${suffix}`;
  const created = await admin.call('POST', '/api/v1/questions', {
    questionCode: code, ownerType, ownerId,
    version: { pathId: ids.path, subjectId: ids.subject, type: 'mcq',
      text: `سؤال قبول الدمج ${suffix} ${stamp}`, correctOptionIndex: 1,
      explanation: `شرح ${code}`, difficulty: 'easy',
      options: [{ text: '١' }, { text: '٢' }, { text: '٣' }],
      skillLinks: ids.skill ? [{ skillId: ids.skill, relationType: 'main' }] : [] },
  }, admin.csrf);
  const q = created.json?.question || created.json;
  for (const status of ['pending_review', 'approved']) {
    const cur = await admin.call('GET', `/api/v1/questions/${q.id}`);
    const ver = cur.json?.question?.currentVersion || cur.json?.currentVersion || 1;
    await admin.call('PATCH', `/api/v1/questions/${q.id}/workflow`,
      { expectedCurrentVersion: ver, status, reviewerNotes: 'merge1 acceptance' }, admin.csrf);
  }
  return { code, id: q.id };
}
const schoolQ = await approvedQuestion('SCH1', 'school', ids.school1);
const otherSchoolQ = await approvedQuestion('SCH2', 'school', ids.school2);
step('setup approved school questions', !!schoolQ.id && !!otherSchoolQ.id, '');

const browser = await launch();
let examCode = `${prefix}-EXAM`;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-EG' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
  const pickerRequests = [];
  page.on('response', (r) => { if (r.url().includes('/api/v1/questions?')) pickerRequests.push({ status: r.status(), url: r.url() }); });

  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(teacherEmail);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3000);
  await page.goto(BASE + '/admin-dashboard/assessments', { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  await page.getByLabel('المسار').selectOption(ids.path);
  await sleep(800);
  await page.getByLabel('المادة').selectOption(ids.subject);
  await sleep(1500);
  await page.getByRole('button', { name: 'اختبار جديد' }).click({ force: true });
  await sleep(2500);
  await page.locator('input[placeholder*="EXAM-TAH"]').fill(examCode);
  await page.locator('input[placeholder*="الاختبار المحاكي"]').fill(`اختبار قبول الدمج ${stamp}`);
  const pathSel = page.getByLabel('مسار الاختبار');
  if (await pathSel.inputValue() !== ids.path) await pathSel.selectOption(ids.path);
  await sleep(600);
  const subjSel = page.getByLabel('مادة الاختبار');
  if (await subjSel.inputValue() !== ids.subject) await subjSel.selectOption(ids.subject);
  await page.getByRole('button', { name: 'الأسئلة', exact: true }).first().click({ force: true });
  await sleep(2000);
  await page.getByLabel('بحث بنك الأسئلة').fill(prefix);
  await sleep(2500);
  let body = await page.locator('body').innerText();
  step('UI picker shows own-school question with badge, hides other school',
    body.includes(schoolQ.code) && body.includes('بنك المدرسة') && !body.includes(otherSchoolQ.code), '');
  step('UI picker request is bounded picker mode',
    pickerRequests.some((r) => r.status === 200 && r.url.includes('picker=true') && r.url.includes('limit=50')),
    JSON.stringify(pickerRequests.slice(-2)));
  await page.getByRole('button', { name: `إضافة السؤال ${schoolQ.code}` }).click({ force: true });
  await sleep(800);
  body = await page.locator('body').innerText();
  step('UI school question added', body.includes('✓ مضاف'), '');
  await page.getByRole('button', { name: 'حفظ الاختبار', exact: true }).first().click({ force: true });
  await sleep(3500);
  body = await page.locator('body').innerText();
  step('UI save succeeds', !/تعذر حفظ|خطأ/.test(body.slice(0, 4000)) || body.includes('حُفظ'), body.slice(0, 300).replace(/\s+/g, ' '));

  // Reopen from the list by code and verify the same school question.
  await page.goto(BASE + '/admin-dashboard/assessments', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  await page.getByLabel('المسار').selectOption(ids.path);
  await sleep(600);
  await page.getByLabel('المادة').selectOption(ids.subject);
  await sleep(1200);
  await page.getByLabel('بحث الاختبارات').fill(examCode);
  await sleep(2500);
  body = await page.locator('body').innerText();
  step('saved exam appears in list by code', body.includes(examCode), '');
  const editBtn = page.getByRole('button', { name: 'فتح / تعديل' }).first();
  if (await editBtn.count()) { await editBtn.click({ force: true }); await sleep(3000); }
  const qTab = page.getByRole('button', { name: 'الأسئلة', exact: true }).first();
  if (await qTab.count()) { await qTab.click({ force: true }); await sleep(2000); }
  body = await page.locator('body').innerText();
  step('reopened exam still contains same school question',
    body.includes(schoolQ.code) || body.includes(`سؤال قبول الدمج SCH1 ${stamp}`), '');
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-merge1-picker-reopen.png' });
  step('no page errors or 5xx in picker journey', errors.length === 0, errors.join(' | '));

  // Header at 820 and 1440, keyboard reachability.
  for (const width of [820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await sleep(2500);
    const metrics = await page.evaluate(() => {
      const vis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && r.left >= -1 && r.right <= innerWidth + 1; };
      const byLabel = (label) => [...document.querySelectorAll('button,a')].find((el) => (el.getAttribute('aria-label') || '') === label);
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        menu: vis(byLabel('فتح القائمة')),
        account: vis(byLabel('قائمة المستخدم')),
        search: vis(byLabel('فتح البحث')),
        nav: vis(document.querySelector('nav[aria-label="التنقل الرئيسي"]')),
      };
    });
    step(`header ${width} no overflow, account and search reachable`,
      metrics.overflow <= 0 && metrics.account && metrics.search, JSON.stringify(metrics));
    if (width === 820) {
      step('header 820 menu button instead of clipped nav', metrics.menu && !metrics.nav, JSON.stringify(metrics));
      await page.getByRole('button', { name: 'فتح القائمة' }).click();
      await sleep(1200);
      const menuOpen = await page.evaluate(() => {
        const el = document.querySelector('[aria-label="قائمة التنقل الكاملة"]');
        return !!el && getComputedStyle(el).display !== 'none';
      });
      step('header 820 menu opens navigation panel', menuOpen, '');
      await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-merge1-header-820-menu.png' });
      await page.keyboard.press('Escape');
      await sleep(600);
      const menuClosed = await page.evaluate(() => !document.querySelector('[aria-label="قائمة التنقل الكاملة"]'));
      step('header 820 Escape closes menu', menuClosed, '');
    } else {
      step('header 1440 full nav visible', metrics.nav, JSON.stringify(metrics));
      await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-merge1-header-1440.png' });
    }
    // Keyboard: tab from top, record focus labels, account must be reached.
    await page.evaluate(() => { document.body.focus(); });
    const focused = [];
    for (let i = 0; i < 220; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement;
        return (el?.getAttribute?.('aria-label') || el?.innerText || el?.tagName || '').trim().slice(0, 60);
      });
      if (label) focused.push(label);
      if (label === 'قائمة المستخدم') break;
    }
    step(`header ${width} keyboard reaches account menu`, focused.includes('قائمة المستخدم'), focused.join(' > ').slice(0, 300));
    await page.keyboard.press('Enter');
    await sleep(800);
    const accountOpen = await page.evaluate(() =>
      document.querySelector('button[aria-label="قائمة المستخدم"]')?.getAttribute('aria-expanded') === 'true');
    step(`header ${width} Enter opens account menu`, accountOpen, '');
    await page.keyboard.press('Escape');
    await sleep(400);
    if (width === 820) await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-merge1-header-820.png' });
  }
  await ctx.close();
} finally {
  await browser.close();
}

// Rejection with long Arabic notes + resend idempotency (API, same version).
const list = await teacher.call('GET', `/api/v1/assessments?search=${examCode}&limit=5`);
const exam = (list.json?.items || [])[0];
step('saved exam readable by teacher', !!exam?.id, `${list.status}`);
if (exam?.id) {
  const get = async (s) => (await s.call('GET', `/api/v1/assessments/${exam.id}`)).json?.assessment;
  let a = await get(teacher);
  let r = await teacher.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
    { expectedRevision: a.revision, status: 'pending_review', reviewerNotes: '' }, teacher.csrf);
  step('teacher submits for review', r.status === 200, `${r.status} ${r.text}`);
  a = await get(admin);
  const notes = 'راجع صياغة السؤال ووضّح المطلوب للطالب قبل إعادة الإرسال. '.repeat(45); // ~2700 chars, >4000 bytes
  step('fixture notes exceed byte limit within character limit',
    new TextEncoder().encode(notes).length > 4000 && [...notes].length < 4000,
    `chars=${[...notes].length} bytes=${new TextEncoder().encode(notes).length}`);
  const before = (await inbox(teacher)).length;
  r = await admin.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
    { expectedRevision: a.revision, status: 'rejected', reviewerNotes: notes }, admin.csrf);
  step('long Arabic rejection saved and author notified',
    r.status === 200 && r.json?.authorNotified === true, `${r.status} ${r.text}`);
  const afterReject = await inbox(teacher);
  step('author inbox gained exactly one rejection notification',
    afterReject.length === before + 1, `before=${before} after=${afterReject.length}`);
  r = await admin.call('POST', `/api/v1/assessments/${exam.id}/workflow/rejection-notification`, {}, admin.csrf);
  step('resend notification without rejecting again succeeds',
    r.status === 200 && r.json?.authorNotified === true, `${r.status} ${r.text}`);
  const afterResend = await inbox(teacher);
  step('resend does not duplicate notification', afterResend.length === afterReject.length,
    `afterReject=${afterReject.length} afterResend=${afterResend.length}`);
  a = await get(teacher);
  step('rejection notes remain visible to author',
    a?.workflowStatus === 'rejected' && (a?.reviewerNotes || '').includes('راجع صياغة السؤال'), `${a?.workflowStatus}`);
}

fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/instinct-merge1-response-2026-12-14.json',
  JSON.stringify(out, null, 2));
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
