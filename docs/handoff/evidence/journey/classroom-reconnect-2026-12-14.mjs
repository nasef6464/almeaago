import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';
const mode = process.argv[2] || 'before';
const BLOCK_WS = process.env.BLOCK_WS === '1';
const API = 'http://127.0.0.1:8080', PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36);
const out = { mode, stamp, startedAt: new Date().toISOString(), steps: [], counts: {} };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 200)}`); };
async function login(page, email) { await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }); await sleep(2000); await page.locator('input[placeholder*="example.com"],input[type=email]').first().fill(email); await page.locator('input[type=password]').first().fill(PASS); await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click(); await sleep(3500); }
async function session(email) { const jar = new Map(); const call = async (m, p, b, c) => { const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(c ? { 'X-CSRF-Token': c } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: b ? JSON.stringify(b) : undefined }); for (const x of r.headers.getSetCookie?.() || []) { const [kv] = x.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); } const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { status: r.status, json: j, text: t.slice(0, 400) }; }; const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS }); const cr = await call('GET', '/api/v1/auth/csrf'); return { email, call, csrf: cr.json?.csrfToken || lr.json?.csrfToken, loginStatus: lr.status }; }

// ---- setup (synthetic) ----
const admin = await session('<redacted-email>');
step('setup admin login', admin.loginStatus === 200, admin.loginStatus);
let r = await admin.call('POST', '/api/v1/schools', { name: `مدرسة تقليل استطلاع ${stamp}`, code: `PR-${stamp}` }, admin.csrf);
const schoolId = r.json?.school?.id;
await admin.call('PUT', `/api/v1/schools/${schoolId}/contract`, { status: 'active', modules: ['SCHOOL_CORE', 'SCHOOL_ASSESSMENTS', 'SMART_CLASSROOM'] }, admin.csrf);
r = await admin.call('POST', `/api/v1/schools/${schoolId}/classes`, { name: 'فصل تقليل الاستطلاع' }, admin.csrf);
const classId = r.json?.class?.id;
async function makeUser(name, role, extra = {}) { const email = `pr-${name}-${stamp}@example.test`; const rr = await admin.call('POST', '/api/v1/auth/admin/users', { name: `استطلاع ${name}`, email, password: PASS, role, schoolId, ...extra }, admin.csrf); let u = rr.json?.user; if (!u?.id) { const f = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`); u = f.json?.users?.[0]; } step(`setup create ${name}`, !!u?.id, rr.status); return { ...u, email }; }
const director = await makeUser('director', 'school_admin');
const supervisor = await makeUser('supervisor', 'supervisor', { groupIds: [classId] });
const teacher = await makeUser('teacher', 'teacher');
const stu1 = await makeUser('student1', 'student');
const stu2 = await makeUser('student2', 'student');
await admin.call('PUT', `/api/v1/schools/${schoolId}/directors/${director.id}`, { status: 'active', permissions: ['SCHOOL_OVERVIEW_VIEW', 'SCHOOL_STUDENTS_VIEW', 'SCHOOL_STUDENTS_ADD', 'SCHOOL_STUDENTS_MOVE_CLASS', 'SCHOOL_CLASSES_MANAGE', 'SCHOOL_TEACHERS_ASSIGN', 'SCHOOL_ASSESSMENTS_MANAGE', 'SCHOOL_REPORTS_AGGREGATE_VIEW', 'SCHOOL_REPORTS_DETAILED_VIEW'] }, admin.csrf);
const dirS = await session(director.email);
for (const stu of [stu1, stu2]) await dirS.call('PUT', `/api/school-access/director/schools/${schoolId}/students/${stu.id}/class`, { classId }, dirS.csrf);
const tax = await admin.call('GET', '/api/v1/taxonomy/bootstrap?phase=full');
const path = (tax.json.paths || []).find(p => p.code === 'qudrat') || tax.json.paths?.[0];
const subject = (tax.json.subjects || []).find(s => s.pathId === path.id) || tax.json.subjects?.[0];
const skill = (tax.json.skills || []).filter(s => s.subjectId === subject.id)[0];
await admin.call('PUT', `/api/v1/schools/${schoolId}/assignments`, { teacherId: teacher.id, classId, subjectId: subject.id, status: 'active' }, admin.csrf);
const supS = await session(supervisor.email);
async function makeQuestion(i) {
  const payload = { questionCode: `PRQ-${stamp}-${i}`, ownerType: 'school', ownerId: schoolId, version: { pathId: path.id, subjectId: subject.id, type: 'mcq', text: `سؤال استطلاع ${stamp} رقم ${i}: ما ناتج ${i}+${i}؟`, correctOptionIndex: 1, explanation: `شرح ${i}`, difficulty: 'easy', options: [{ text: String(i) }, { text: String(i * 2) }, { text: String(i * 3) }], skillLinks: [{ skillId: skill.id, relationType: 'main' }] } };
  const cr = await supS.call('POST', '/api/v1/questions', payload, supS.csrf);
  const q = cr.json?.question || cr.json;
  if (q?.id) for (const [sess, to] of [[supS, 'pending_review'], [dirS, 'approved']]) { const cur = await admin.call('GET', `/api/v1/questions/${q.id}`); const ver = cur.json?.question?.currentVersion || cur.json?.currentVersion || 1; await sess.call('PATCH', `/api/v1/questions/${q.id}/workflow`, { expectedCurrentVersion: ver, status: to, reviewerNotes: 'polling slice' }, sess.csrf); }
  return q;
}
const qs = []; for (let i = 1; i <= 5; i++) qs.push(await makeQuestion(i));
step('setup 5 approved questions', qs.every(q => q?.id), qs.map(q => !!q?.id).join(','));
const teaS = await session(teacher.email);
const create = await teaS.call('POST', '/api/v1/classroom/sessions', { schoolId, classId, subjectId: subject.id, questionIds: qs.slice(0, 3).map(q => q.id), day: 'sunday', period: 1, publishedMode: 'batch' }, teaS.csrf);
const sess = create.json?.session, pin = create.json?.pin;
const start = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/start`, { expectedRevision: sess.revision }, teaS.csrf);
step('session live', start.status < 300, start.status);
const s1 = await session(stu1.email), s2 = await session(stu2.email);
for (const s of [s1, s2]) await s.call('POST', '/api/v1/classroom/join-by-pin', { pin, method: 'pin' }, s.csrf);

// ---- open the three live pages and count classroom GETs ----
const browser = await launch();
const counters = {};
async function openCounted(label, email, url) {
  const { page } = await newPage(browser, label);
  page.setDefaultTimeout(20000);
  counters[label] = { total: 0, byPath: {}, counting: false };
  page.on('request', req => {
    if (!counters[label].counting) return;
    const u = new URL(req.url());
    if (req.method() === 'GET' && u.pathname.startsWith(`/api/v1/classroom/sessions/${sess.id}/`)) {
      counters[label].total += 1;
      const key = u.pathname.split('/').slice(6).join('/');
      counters[label].byPath[key] = (counters[label].byPath[key] || 0) + 1;
    }
  });
  if (label === 'student') { let attempts=0; await page.routeWebSocket(/\/stream/, ws => { attempts+=1; out.wsAttempts=attempts; if (attempts<=2) ws.close(); else ws.connectToServer(); }); }
  await login(page, email);
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  return page;
}
const teacherPage = await openCounted('teacher', teacher.email, `/classroom/teacher?schoolId=${schoolId}&sessionId=${sess.id}`);
const studentPage = await openCounted('student', stu1.email, `/classroom/${sess.id}`);
const projectorPage = await openCounted('projector', teacher.email, `/classroom/${sess.id}/projector`);
await sleep(5000); // settle: initial loads + presence events
const studentBody0 = await studentPage.evaluate(() => document.body.innerText);
step('student page shows first batch', studentBody0.includes(`سؤال استطلاع ${stamp} رقم 1`), studentBody0.slice(0, 200));
for (const c of Object.values(counters)) { c.total = 0; c.byPath = {}; c.counting = true; }
const IDLE_MS = 21000;
await sleep(IDLE_MS);
for (const c of Object.values(counters)) c.counting = false;
out.counts.idle21s = JSON.parse(JSON.stringify(counters));
const idleTotal = Object.values(counters).reduce((a, c) => a + c.total, 0);
step(`idle ${IDLE_MS / 1000}s classroom GETs counted`, true, `teacher=${counters.teacher.total} student=${counters.student.total} projector=${counters.projector.total} total=${idleTotal} byPath=${JSON.stringify(Object.fromEntries(Object.entries(counters).map(([k, v]) => [k, v.byPath])))}`);

// ---- push a new batch: must reach the student instantly over the socket ----
const t0 = Date.now();
const batch = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/batches`, { label: 'دفعة ثانية', questionIds: qs.slice(3, 5).map(q => q.id) }, teaS.csrf);
step('append batch via API', batch.status < 300, batch.status);
let pushMs = -1;
for (let i = 0; i < 100; i++) { const body = await studentPage.evaluate(() => document.body.innerText); if (body.includes(`سؤال استطلاع ${stamp} رقم 4`)) { pushMs = Date.now() - t0; break; } await sleep(100); }
step(BLOCK_WS ? 'pushed batch reaches socket-blocked student via 5s fallback poll (<8s)' : 'pushed batch visible to student instantly (<3s, no poll wait)', pushMs >= 0 && pushMs < (BLOCK_WS ? 8000 : 3000), `${pushMs}ms`);
out.pushMs = pushMs;

const conf0 = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/competition/configure`, { durationSeconds: 300 }, teaS.csrf);
step('configure competition on active batch', conf0.status < 300, conf0.status);
await sleep(1200);
// ---- student answers in UI: teacher aggregate must reflect instantly ----
const t1 = Date.now();
await studentPage.getByTestId('classroom-answer-3-1').click();
let answerMs = -1;
for (let i = 0; i < 60; i++) { const body = await teacherPage.evaluate(() => document.body.innerText); if (/1\s*إجابة/.test(body)) { answerMs = Date.now() - t1; break; } await sleep(100); }
step('teacher sees answer count instantly (<3s)', answerMs >= 0 && answerMs < 3000, `${answerMs}ms`);
out.answerMs = answerMs;

// ---- burst: 10 rapid answer updates -> teacher refresh requests ----
for (const c of Object.values(counters)) { c.total = 0; c.byPath = {}; c.counting = true; }
for (let i = 0; i < 10; i++) { const s = i % 2 ? s1 : s2; await s.call('PUT', `/api/v1/classroom/sessions/${sess.id}/answers/3`, { selectedOptionIndex: i % 3 }, s.csrf); }
await sleep(3000);
for (const c of Object.values(counters)) c.counting = false;
out.counts.burst10 = JSON.parse(JSON.stringify(counters));
step('burst of 10 answer events: teacher GETs counted', true, `teacher=${counters.teacher.total} student=${counters.student.total} projector=${counters.projector.total}`);

// ---- competition leaderboard locked while solving ----
await s2.call('PUT', `/api/v1/classroom/sessions/${sess.id}/answers/3`, { selectedOptionIndex: 0 }, s2.csrf);
await sleep(500);
const compLocked = await teaS.call('GET', `/api/v1/classroom/sessions/${sess.id}/competition`);
const comp = compLocked.json?.competition;
step('leaderboard locked while running (no names)', comp?.resultsRevealed === false && (comp?.leaderboard || []).length === 0 && !/استطلاع student/.test(JSON.stringify(compLocked.json || {})), JSON.stringify({ revealed: comp?.resultsRevealed, board: (comp?.leaderboard || []).length, count: comp?.participantCount }));
const podiumBtn = projectorPage.getByRole('button', { name: /الصدارة/ }).first();
if (await podiumBtn.count()) { await podiumBtn.click(); await sleep(1500); }
const projBody = await projectorPage.evaluate(() => document.body.innerText);
step('projector podium locked without names', projBody.includes('الصدارة مقفلة أثناء الحل') && !/استطلاع student/.test(projBody), projBody.slice(0, 300));
const endComp = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/competition/end`, {}, teaS.csrf);
await sleep(1500);
const compAfter = await teaS.call('GET', `/api/v1/classroom/sessions/${sess.id}/competition`);
step('leaderboard revealed after teacher ends', endComp.status < 300 && compAfter.json?.competition?.resultsRevealed === true && (compAfter.json?.competition?.leaderboard || []).length >= 1, JSON.stringify({ revealed: compAfter.json?.competition?.resultsRevealed, board: (compAfter.json?.competition?.leaderboard || []).length }));
const projBody2 = await projectorPage.evaluate(() => document.body.innerText);
step('projector reflects reveal over socket', /استطلاع student/.test(projBody2), projBody2.slice(0, 300));
await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/end`, {}, teaS.csrf);
await browser.close();
out.finishedAt = new Date().toISOString();
fs.writeFileSync(`/home/hatch/workspace/tools/almeaa-stack/journey/polling-reduction-${mode}-2026-12-14.json`, JSON.stringify(out, null, 2));
console.log('SUMMARY', mode, out.steps.filter(s => s.ok).length, '/', out.steps.length, JSON.stringify(out.counts));
