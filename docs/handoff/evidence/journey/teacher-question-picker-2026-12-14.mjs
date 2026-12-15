import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';

const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36).toUpperCase();
const prefix = `TPICK-${stamp}`;
const out = { stamp, prefix, steps: [] };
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
      const [kv] = x.split(';');
      const i = kv.indexOf('=');
      jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 700) };
  };
  const login = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: csrfRes.json?.csrfToken || login.json?.csrfToken, loginStatus: login.status };
}

const ids = part1.ids;
const admin = await session('<redacted-email>');
let teacher = await session(part1.emails.teacher);
step('login admin and teacher', admin.loginStatus === 200 && teacher.loginStatus === 200,
  `admin=${admin.loginStatus} teacher=${teacher.loginStatus}`);

const mainEmail = `tpick-main-${stamp.toLowerCase()}@example.test`;
let mainUserRes = await admin.call('POST', '/api/v1/auth/admin/users',
  { name: 'معلم منتقي رئيسي', email: mainEmail, password: PASS, role: 'teacher', schoolId: ids.school1 }, admin.csrf);
let mainTeacher = mainUserRes.json?.user;
if (!mainTeacher) {
  const found = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(mainEmail)}&limit=5`);
  mainTeacher = found.json?.users?.[0];
}
step('setup main teacher', !!mainTeacher?.id, `${mainUserRes.status}`);
ids.teacher = mainTeacher?.id;
teacher = await session(mainEmail);
const assignTeacher = await admin.call('PUT', `/api/v1/schools/${ids.school1}/assignments`,
  { teacherId: ids.teacher, classId: ids.classA, subjectId: ids.subject, status: 'active' }, admin.csrf);
step('setup teacher assignment exact subject', assignTeacher.status < 300, `${assignTeacher.status} ${assignTeacher.text}`);
const otherEmail = `tpick-other-${stamp.toLowerCase()}@example.test`;
let otherUserRes = await admin.call('POST', '/api/v1/auth/admin/users',
  { name: 'معلم منتقي آخر', email: otherEmail, password: PASS, role: 'teacher', schoolId: ids.school1 }, admin.csrf);
let otherTeacher = otherUserRes.json?.user;
if (!otherTeacher) {
  const found = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(otherEmail)}&limit=5`);
  otherTeacher = found.json?.users?.[0];
}
step('setup other teacher', !!otherTeacher?.id, `${otherUserRes.status}`);
const assignOther = await admin.call('PUT', `/api/v1/schools/${ids.school1}/assignments`,
  { teacherId: otherTeacher?.id, classId: ids.classB, subjectId: ids.subject, status: 'active' }, admin.csrf);
step('setup other teacher assignment exact subject', assignOther.status < 300, `${assignOther.status} ${assignOther.text}`);

const defs = [
  ['PLAT', 'platform', '', true],
  ['SCH1', 'school', ids.school1, true],
  ['SCH2', 'school', ids.school2, true],
  ['DRAFT1', 'school', ids.school1, false],
  ['OWN', 'teacher', ids.teacher, true],
  ['OTHER', 'teacher', otherTeacher?.id, true],
];
const qids = {};
for (const [suffix, ownerType, ownerId, approve] of defs) {
  const code = `${prefix}-${suffix}`;
  const created = await admin.call('POST', '/api/v1/questions', {
    questionCode: code, ownerType, ownerId,
    version: {
      pathId: ids.path, subjectId: ids.subject, type: 'mcq',
      text: `سؤال منتقي المعلم ${suffix} ${stamp}`, correctOptionIndex: 1,
      explanation: `شرح سري ${prefix}-${suffix}`, difficulty: 'easy',
      options: [{ text: '١' }, { text: '٢' }, { text: '٣' }],
      skillLinks: ids.skill ? [{ skillId: ids.skill, relationType: 'main' }] : [],
    },
  }, admin.csrf);
  const q = created.json?.question || created.json;
  qids[suffix] = q?.id;
  step(`setup create ${suffix}`, created.status < 300 && q?.id, `${created.status}`);
  if (!q?.id || !approve) continue;
  for (const status of ['pending_review', 'approved']) {
    const cur = await admin.call('GET', `/api/v1/questions/${q.id}`);
    const ver = cur.json?.question?.currentVersion || cur.json?.currentVersion || 1;
    const wr = await admin.call('PATCH', `/api/v1/questions/${q.id}/workflow`,
      { expectedCurrentVersion: ver, status, reviewerNotes: 'picker journey' }, admin.csrf);
    step(`setup approve ${suffix} ${status}`, wr.status < 300, `${wr.status}`);
  }
}

const pickerPath = (extra = '') =>
  `/api/v1/questions?picker=true&page=1&limit=500&pathId=${ids.path}&subjectId=${ids.subject}&workflowStatus=draft&search=${prefix}${extra}`;
const picker = await teacher.call('GET', pickerPath());
const codes = (picker.json?.items || []).map((x) => x.questionCode);
step('picker returns platform school1 own approved',
  picker.status === 200 && [`${prefix}-PLAT`, `${prefix}-SCH1`, `${prefix}-OWN`].every((c) => codes.includes(c)),
  `${picker.status} codes=${codes.join(',')}`);
step('picker hides school2 draft other-teacher',
  ![`${prefix}-SCH2`, `${prefix}-DRAFT1`, `${prefix}-OTHER`].some((c) => codes.includes(c)),
  `codes=${codes.join(',')}`);
step('picker bounded at 50 and forced approved',
  picker.json?.limit === 50 && (picker.json?.items || []).every((x) => x.workflowStatus === 'approved'),
  `limit=${picker.json?.limit}`);
const raw = JSON.stringify(picker.json || {});
step('picker carries no answer or explanation',
  !raw.includes('correctOptionIndex') && !raw.includes('explanation') && !raw.includes('شرح سري'),
  `bytes=${raw.length}`);
const bySkill = await teacher.call('GET', pickerPath(`&skillId=${ids.skill}`));
const skillCodes = (bySkill.json?.items || []).map((x) => x.questionCode);
step('picker skill filter keeps scoped approved',
  bySkill.status === 200 && skillCodes.includes(`${prefix}-SCH1`) && !skillCodes.includes(`${prefix}-SCH2`),
  `${bySkill.status} codes=${skillCodes.join(',')}`);
const noScope = await teacher.call('GET', '/api/v1/questions?picker=true&page=1&limit=50');
step('picker without path subject forbidden', noScope.status === 403, `${noScope.status}`);
const schoolParam = await teacher.call('GET', pickerPath(`&schoolId=${ids.school2}`));
step('picker schoolId override forbidden', schoolParam.status === 403, `${schoolParam.status}`);

function assessmentPayload(code, questionIds) {
  return {
    code, ownerType: 'teacher', ownerUserId: ids.teacher, ownerSchoolId: '', assignedTeacherId: '',
    isVisible: true,
    version: {
      version: 1, accessType: 'private', title: `منتقي المعلم ${stamp}`, description: '',
      pathId: ids.path, subjectId: ids.subject, kind: 'normal', normalMode: 'exam',
      showExplanations: true, showAnswers: true, showResultsReport: true,
      returnToSourceOnFinish: true, maxAttempts: 1, passingScore: 50, timeLimitSeconds: 600,
      randomizeQuestions: false, randomizeOptions: false, showProgressBar: true,
      requireAnswerBeforeNext: false, allowQuestionReview: true, optionLayout: 'auto',
      presentation: {}, revisionNote: 'teacher picker journey',
    },
    sections: [],
    questions: questionIds.map((questionId, i) => ({ questionId, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 })),
  };
}
const saved = await teacher.call('POST', '/api/v1/assessments',
  assessmentPayload(`${prefix}-EXAM`, [qids.PLAT, qids.SCH1, qids.OWN]), teacher.csrf);
step('teacher saves assessment with platform school own questions',
  saved.status < 300 && saved.json?.assessment?.id, `${saved.status} ${saved.text}`);
const cross = await teacher.call('POST', '/api/v1/assessments',
  assessmentPayload(`${prefix}-CROSS`, [qids.SCH2]), teacher.csrf);
step('teacher save with school2 question rejected', cross.status === 409, `${cross.status}`);
const draftSave = await teacher.call('POST', '/api/v1/assessments',
  assessmentPayload(`${prefix}-DRAFTEXAM`, [qids.DRAFT1]), teacher.csrf);
step('teacher save with draft school question rejected', draftSave.status === 409, `${draftSave.status}`);

const browser = await launch();
try {
  const { page } = await newPage(browser, 'teacher-picker');
  const pickerRequests = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/questions?')) pickerRequests.push({ status: r.status(), url: r.url() });
  });
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(mainEmail);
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
  await page.getByRole('button', { name: 'الأسئلة', exact: true }).first().click({ force: true });
  await sleep(2000);
  await page.getByLabel('بحث بنك الأسئلة').fill(prefix);
  await sleep(2500);
  const body = await page.locator('body').innerText();
  step('UI picker shows platform and school badges',
    body.includes(`${prefix}-PLAT`) && body.includes(`${prefix}-SCH1`) &&
    body.includes('بنك المنصة') && body.includes('بنك المدرسة'),
    body.slice(0, 300).replace(/\s+/g, ' '));
  step('UI picker hides school2 and draft',
    !body.includes(`${prefix}-SCH2`) && !body.includes(`${prefix}-DRAFT1`), '');
  step('UI picker request bounded picker mode',
    pickerRequests.some((r) => r.status === 200 && r.url.includes('picker=true') && r.url.includes('limit=50')),
    JSON.stringify(pickerRequests.slice(-3)));
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/teacher-question-picker.png' });
} finally {
  await browser.close();
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/teacher-question-picker-2026-12-14.json',
    JSON.stringify(out, null, 2));
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
