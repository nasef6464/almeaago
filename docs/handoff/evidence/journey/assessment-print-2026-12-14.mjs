import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';

const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36);
const out = { stamp, steps: [] };
const step = (name, ok, detail = '') => {
  out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 220)}`);
};

async function session(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf) => {
    const r = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const x of r.headers.getSetCookie?.() || []) {
      const [kv] = x.split(';'); const i = kv.indexOf('=');
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const login = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: csrfRes.json?.csrfToken || login.json?.csrfToken, loginStatus: login.status };
}

const ids = part1.ids;
const S = {};
for (const [key, email] of Object.entries({
  admin: '<redacted-email>', supervisor: part1.emails.supervisor,
  supervisorWhole: part1.emails.supervisorWhole, director: part1.emails.director,
  director2: part1.emails.director2, teacher: part1.emails.teacher,
  student: part1.emails.stuTarget, parent: part1.emails.parent,
})) {
  S[key] = await session(email);
  step(`login ${key}`, S[key].loginStatus === 200, S[key].loginStatus);
}

const title = `اختبار طباعة ${stamp}`;
const created = await S.supervisor.call('POST', '/api/v1/assessments', {
  code: `PRINT-${stamp.toUpperCase()}`, ownerType: 'school', ownerSchoolId: ids.school1,
  ownerUserId: '', assignedTeacherId: '', isVisible: true,
  version: {
    version: 1, accessType: 'private', title, description: '', pathId: ids.path, subjectId: ids.subject,
    kind: 'normal', normalMode: 'exam', showExplanations: true, showAnswers: true, showResultsReport: true,
    returnToSourceOnFinish: true, maxAttempts: 2, passingScore: 50, timeLimitSeconds: 600,
    randomizeQuestions: false, randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false,
    allowQuestionReview: true, optionLayout: 'auto', presentation: {}, revisionNote: 'print slice',
  },
  sections: [],
  questions: ids.questions.map((qid, i) => ({ questionId: qid, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 })),
}, S.supervisor.csrf);
const exam = created.json?.assessment;
step('setup create school exam', created.status < 300 && exam?.id, `${created.status} ${created.text}`);
for (const status of ['pending_review', 'approved']) {
  const cur = await S.admin.call('GET', `/api/v1/assessments/${exam.id}`);
  const r = await S.supervisor.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
    { expectedRevision: cur.json.assessment.revision, status, reviewerNotes: '' }, S.supervisor.csrf);
  step(`setup workflow ${status}`, r.status < 300, r.status);
}
const cur = await S.admin.call('GET', `/api/v1/assessments/${exam.id}`);
const pub = await S.supervisor.call('POST', `/api/v1/assessments/${exam.id}/publication`,
  { expectedRevision: cur.json.assessment.revision, published: true }, S.supervisor.csrf);
step('setup publish', pub.status < 300, pub.status);
const assign = await S.supervisorWhole.call('POST', `/api/v1/assessments/${exam.id}/assignments`, {
  schoolId: ids.school1, userIds: [], classIds: [ids.classA], supervisorMessage: `print-${stamp}`,
  opensAt: new Date(Date.now() - 60000).toISOString(), closesAt: null, maxAttemptsOverride: 2,
}, S.supervisorWhole.csrf);
step('setup assign classA', assign.status < 300, `${assign.status} ${assign.text}`);
const printTeacherEmail = `print-teacher-${stamp}@example.test`;
const printTeacherRes = await S.admin.call('POST', '/api/v1/auth/admin/users',
  { name: 'معلم طباعة', email: printTeacherEmail, password: PASS, role: 'teacher', schoolId: ids.school1 }, S.admin.csrf);
const printTeacher = printTeacherRes.json?.user;
S.teacher = await session(printTeacherEmail);
const teachAssign = await S.admin.call('PUT', `/api/v1/schools/${ids.school1}/assignments`,
  { teacherId: printTeacher?.id, classId: ids.classA, subjectId: ids.subject, status: 'active' }, S.admin.csrf);
step('setup teacher teaching assignment', teachAssign.status < 300, `${teachAssign.status} ${teachAssign.text}`);

const studentCopy = await S.supervisor.call('GET', `/api/v1/assessments/${exam.id}/print?variant=student`);
const doc = studentCopy.json?.document;
step('supervisor student copy', studentCopy.status === 200 && doc?.questions?.length === ids.questions.length,
  `${studentCopy.status} questions=${doc?.questions?.length}`);
const rawStudent = JSON.stringify(studentCopy.json || {});
step('student copy carries no key or explanation',
  !rawStudent.includes('correctOptionIndex') && !rawStudent.includes('explanation'), `bytes=${rawStudent.length}`);
const keyCopy = await S.supervisor.call('GET', `/api/v1/assessments/${exam.id}/print?variant=answer-key`);
const keyDoc = keyCopy.json?.document;
step('supervisor answer key separate',
  keyCopy.status === 200 && keyDoc?.variant === 'answer-key' &&
  keyDoc.questions.every((q) => q.correctOptionIndex != null || q.type === 'essay'),
  `${keyCopy.status} variant=${keyDoc?.variant}`);
for (const [key, label] of [['admin', 'platform admin'], ['director', 'school director'], ['teacher', 'assigned teacher']]) {
  const r = await S[key].call('GET', `/api/v1/assessments/${exam.id}/print?variant=answer-key`);
  step(`${label} key allowed`, r.status === 200, r.status);
}
for (const [key, label] of [['student', 'student'], ['parent', 'parent'], ['director2', 'other school director']]) {
  for (const variant of ['student', 'answer-key']) {
    const r = await S[key].call('GET', `/api/v1/assessments/${exam.id}/print?variant=${variant}`);
    step(`${label} ${variant} refused`, r.status === 403 || r.status === 404, r.status);
  }
}
const guest = await fetch(`${API}/api/v1/assessments/${exam.id}/print?variant=answer-key`);
step('guest key refused', guest.status === 401, guest.status);
const badVariant = await S.supervisor.call('GET', `/api/v1/assessments/${exam.id}/print?variant=full`);
step('invalid variant refused', badVariant.status === 400, badVariant.status);

const browser = await launch();
try {
  const { page } = await newPage(browser, 'assessment-print');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.supervisor);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3000);
  await page.goto(BASE + '/supervisor-dashboard?tab=tests', { waitUntil: 'domcontentloaded' });
  await sleep(4000);
  const testsBtn = page.locator('button', { hasText: 'الاختبارات والتحليل' }).first();
  if (await testsBtn.count()) { await testsBtn.click({ force: true }); await sleep(4000); }
  const body = await page.locator('body').innerText();
  step('UI supervisor sees exam', body.includes(title), body.slice(0, 200).replace(/\s+/g, ' '));
  const printButtons = page.getByRole('button', { name: /نسخة الطالب PDF/ });
  step('UI student print button present', await printButtons.count() > 0, await printButtons.count());
  if (await printButtons.count() > 0) {
    // Click the button on this exam's card: first matching after title search fallback.
    await printButtons.first().click({ force: true });
    await sleep(2500);
    const sheet = page.getByTestId('assessment-print-sheet');
    const sheetText = await sheet.count() ? await sheet.first().innerText() : '';
    step('UI print sheet header name class date',
      sheetText.includes('الاسم') && sheetText.includes('الفصل') && sheetText.includes('التاريخ'),
      sheetText.slice(0, 300).replace(/\s+/g, ' '));
    step('UI student sheet has no key label', !sheetText.includes('مفتاح الإجابة'), '');
    await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/assessment-print-student.png' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true });
    fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/shots/assessment-print-student.pdf', pdf);
    step('browser PDF saved non-empty', pdf.length > 5000 && pdf.subarray(0, 4).toString() === '%PDF', `bytes=${pdf.length}`);
  }
} finally {
  await browser.close();
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/assessment-print-2026-12-14.json',
    JSON.stringify(out, null, 2));
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
