import fs from 'node:fs';
import { launch, newPage, BASE, sleep, events, shot } from './lib.mjs';

const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026'; // synthetic local-stack seed password only
const stamp = Date.now().toString(36);
const out = { stamp, startedAt: new Date().toISOString(), steps: [], ids: {}, ui: {} };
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
async function uiLogin(page, email) {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  await page.locator('input[placeholder*="example.com"],input[type=email]').first().fill(email);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click();
  await sleep(3200);
}

const admin = await session('<redacted-email>');
step('setup admin login', admin.loginStatus === 200, admin.loginStatus);
let r = await admin.call('POST', '/api/v1/schools', { name: `مدرسة سجل الحصص ${stamp}`, code: `MSR-${stamp}` }, admin.csrf);
const schoolId = r.json?.school?.id;
await admin.call('PUT', `/api/v1/schools/${schoolId}/contract`,
  { status: 'active', modules: ['SCHOOL_CORE', 'SCHOOL_ASSESSMENTS', 'SMART_CLASSROOM'] }, admin.csrf);
r = await admin.call('POST', `/api/v1/schools/${schoolId}/classes`, { name: 'فصل سجل الحصص' }, admin.csrf);
const classId = r.json?.class?.id;
r = await admin.call('POST', `/api/v1/schools/${schoolId}/classes`, { name: 'فصل آخر' }, admin.csrf);
const otherClassId = r.json?.class?.id;

async function makeUser(name, role, extra = {}) {
  const email = `msr-${name}-${stamp}@example.test`;
  const rr = await admin.call('POST', '/api/v1/auth/admin/users',
    { name: `سجل ${name}`, email, password: PASS, role, schoolId, ...extra }, admin.csrf);
  let u = rr.json?.user;
  if (!u?.id) {
    const f = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);
    u = f.json?.users?.[0];
  }
  step(`setup create ${name}`, !!u?.id, rr.status);
  return { ...u, email };
}
const director = await makeUser('director', 'school_admin');
const supervisor = await makeUser('supervisor', 'supervisor', { groupIds: [classId] });
const otherSupervisor = await makeUser('othersupervisor', 'supervisor', { groupIds: [otherClassId] });
const teacher = await makeUser('teacher', 'teacher');
const student = await makeUser('student', 'student');
const otherStudent = await makeUser('otherstudent', 'student');
const parent = await makeUser('parent', 'parent', { linkedStudentIds: [student.id] });
await admin.call('PUT', `/api/v1/schools/${schoolId}/directors/${director.id}`, {
  status: 'active',
  permissions: ['SCHOOL_OVERVIEW_VIEW', 'SCHOOL_STUDENTS_VIEW', 'SCHOOL_STUDENTS_ADD',
    'SCHOOL_STUDENTS_MOVE_CLASS', 'SCHOOL_CLASSES_MANAGE', 'SCHOOL_TEACHERS_ASSIGN',
    'SCHOOL_ASSESSMENTS_MANAGE', 'SCHOOL_REPORTS_AGGREGATE_VIEW',
    'SCHOOL_REPORTS_DETAILED_VIEW', 'SCHOOL_SMART_CLASSROOM_VIEW'],
}, admin.csrf);
const dirS = await session(director.email);
for (const stu of [student, otherStudent]) {
  const pr = await dirS.call('PUT',
    `/api/school-access/director/schools/${schoolId}/students/${stu.id}/class`, { classId }, dirS.csrf);
  step(`setup place ${stu.email.split('@')[0]}`, pr.status < 300, pr.status);
}
const tax = await admin.call('GET', '/api/v1/taxonomy/bootstrap?phase=full');
const path = (tax.json.paths || []).find((p) => p.code === 'qudrat') || tax.json.paths?.[0];
const subject = (tax.json.subjects || []).find((s) => s.pathId === path.id) || tax.json.subjects?.[0];
const subjectSkills = (tax.json.skills || []).filter((s) => s.subjectId === subject.id);
const skillA = subjectSkills[0]; const skillB = subjectSkills[1];
Object.assign(out.ids, { schoolId, classId, studentId: student.id, skillA: skillA?.name, skillB: skillB?.name });
step('setup taxonomy two skills', !!skillA && !!skillB, `${subject.name} A=${skillA?.name} B=${skillB?.name}`);
const at = await admin.call('PUT', `/api/v1/schools/${schoolId}/assignments`,
  { teacherId: teacher.id, classId, subjectId: subject.id, status: 'active' }, admin.csrf);
step('setup teacher assignment', at.status < 300, at.status);

const supS = await session(supervisor.email);
async function makeQuestion(i, skill) {
  const payload = { questionCode: `MSRQ-${stamp}-${i}`, ownerType: 'school', ownerId: schoolId,
    version: { pathId: path.id, subjectId: subject.id, type: 'mcq',
      text: `سؤال سجل ${stamp} ${i}`, correctOptionIndex: 1, explanation: `شرح سري ${i}`,
      difficulty: 'easy', options: [{ text: 'أ' }, { text: 'ب' }, { text: 'ج' }],
      skillLinks: [{ skillId: skill.id, relationType: 'main' }] } };
  const cr = await supS.call('POST', '/api/v1/questions', payload, supS.csrf);
  const q = cr.json?.question || cr.json;
  if (q?.id) {
    for (const [sess, to] of [[supS, 'pending_review'], [dirS, 'approved']]) {
      const cur = await admin.call('GET', `/api/v1/questions/${q.id}`);
      const ver = cur.json?.question?.currentVersion || cur.json?.currentVersion || 1;
      await sess.call('PATCH', `/api/v1/questions/${q.id}/workflow`,
        { expectedCurrentVersion: ver, status: to, reviewerNotes: 'monthly record' }, sess.csrf);
    }
  }
  return q;
}
const questions = [];
for (let i = 1; i <= 3; i++) questions.push(await makeQuestion(i, skillA));
for (let i = 4; i <= 5; i++) questions.push(await makeQuestion(i, skillB));
step('setup 5 approved questions', questions.every((q) => q?.id), questions.length);

const teaS = await session(teacher.email);
const stuS = await session(student.email);
const otherStuS = await session(otherStudent.email);
async function runSession(questionIds, answers) {
  const cr = await teaS.call('POST', '/api/v1/classroom/sessions', {
    schoolId, classId, subjectId: subject.id, questionIds,
    day: 'الأحد', period: 1, publishedMode: 'batch',
  }, teaS.csrf);
  const sess = cr.json?.session;
  const started = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/start`,
    { expectedRevision: sess.revision }, teaS.csrf);
  const joined = await stuS.call('POST', `/api/v1/classroom/sessions/${sess.id}/join`, {}, stuS.csrf);
  await otherStuS.call('POST', `/api/v1/classroom/sessions/${sess.id}/join`, {}, otherStuS.csrf);
  let answered = 0;
  for (let ordinal = 0; ordinal < answers.length; ordinal++) {
    const ar = await stuS.call('PUT', `/api/v1/classroom/sessions/${sess.id}/answers/${ordinal}`,
      { selectedOptionIndex: answers[ordinal] }, stuS.csrf);
    if (ar.status < 300) answered++;
  }
  await otherStuS.call('PUT', `/api/v1/classroom/sessions/${sess.id}/answers/0`,
    { selectedOptionIndex: 1 }, otherStuS.csrf);
  const ended = await teaS.call('POST', `/api/v1/classroom/sessions/${sess.id}/end`, {}, teaS.csrf);
  return { created: cr.status, started: started.status, joined: joined.status, answered, ended: ended.status };
}
const first = await runSession(questions.slice(0, 3).map((q) => q.id), [1, 1, 0]);
step('session 1 ended with 3 answers', first.ended === 200 && first.answered === 3, JSON.stringify(first));
const second = await runSession(questions.slice(3).map((q) => q.id), [1, 0]);
step('session 2 ended with 2 answers', second.ended === 200 && second.answered === 2, JSON.stringify(second));

const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit' })
  .format(new Date()).slice(0, 7);
const recordPath = `/api/v1/classroom/students/${student.id}/monthly-record?month=${month}`;
const parentS = await session(parent.email);
const otherSupS = await session(otherSupervisor.email);
for (const [label, sess] of [['student', stuS], ['parent', parentS], ['supervisor', supS], ['director', dirS]]) {
  const rr = await sess.call('GET', recordPath);
  const rec = rr.json?.record;
  step(`${label} monthly record totals`, rr.status === 200 && rec?.source === 'smart_classroom_only' &&
    rec.sessionsAttended === 2 && rec.questionsAnswered === 5 && rec.correctAnswers === 3 &&
    rec.accuracy === 60 && rec.sessions.length === 2 && rec.skills.length === 2,
  `${rr.status} ${JSON.stringify(rec && { s: rec.sessionsAttended, q: rec.questionsAnswered, c: rec.correctAnswers, a: rec.accuracy, skills: rec.skills })}`);
  step(`${label} payload has no other student or key`, !rr.text.includes('سجل otherstudent') &&
    !rr.text.includes('شرح سري') && !rr.text.includes('correctOptionIndex'), rr.text.slice(0, 160));
}
for (const [label, sess] of [['other student', otherStuS], ['other-class supervisor', otherSupS], ['teacher', teaS]]) {
  const rr = await sess.call('GET', recordPath);
  step(`${label} denied without existence leak`, rr.status === 404 || rr.status === 403, rr.status);
}
const guest = await fetch(API + recordPath);
step('guest denied', guest.status === 401, guest.status);
const badMonth = await parentS.call('GET', `/api/v1/classroom/students/${student.id}/monthly-record?month=2026-13`);
step('invalid month rejected', badMonth.status === 400, badMonth.status);
const empty = await parentS.call('GET', `/api/v1/classroom/students/${student.id}/monthly-record?month=2027-02`);
step('empty month is empty record', empty.status === 200 && empty.json?.record?.sessionsAttended === 0 &&
  empty.json.record.accuracy === null, `${empty.status} ${empty.text.slice(0, 160)}`);

let browser;
try {
  browser = await launch();
  const { page: parentPage } = await newPage(browser, 'parent-monthly');
  await uiLogin(parentPage, parent.email);
  await parentPage.getByRole('button', { name: /التقرير/ }).first().click();
  await sleep(2500);
  const parentText = await parentPage.locator('body').innerText();
  out.ui.parentHasPanel = parentText.includes('سجل الحصص الذكية الشهري');
  out.ui.parentHasTotals = parentText.includes('حصص حضرها') && parentText.includes('60%');
  step('parent UI monthly panel', out.ui.parentHasPanel && out.ui.parentHasTotals, parentPage.url());
  await shot(parentPage, 'monthly-record-parent');

  const { page: studentPage } = await newPage(browser, 'student-monthly');
  await uiLogin(studentPage, student.email);
  await studentPage.goto(BASE + '/dashboard?tab=reports', { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const studentText = await studentPage.locator('body').innerText();
  out.ui.studentHasPanel = studentText.includes('سجل الحصص الذكية الشهري');
  step('student UI monthly panel', out.ui.studentHasPanel, studentPage.url());
  await shot(studentPage, 'monthly-record-student');
} catch (error) {
  step('browser journey completed', false, error?.message || error);
} finally {
  if (browser) await browser.close();
}
out.events = events.filter((event) => event.type === 'pageerror' ||
  (event.type === 'http' && event.status >= 500));
step('no page errors or 5xx in browser journey', out.events.length === 0, JSON.stringify(out.events).slice(0, 300));
out.passed = out.steps.filter((s) => s.ok).length;
out.total = out.steps.length;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/monthly-session-record-2026-12-14.json',
  JSON.stringify(out, null, 2));
console.log(`TOTAL ${out.passed}/${out.total}`);
if (out.passed !== out.total) process.exitCode = 1;
