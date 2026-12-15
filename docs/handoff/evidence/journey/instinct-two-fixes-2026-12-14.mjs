import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';

const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36);
const out = { stamp, steps: [], cases: [] };
const step = (name, ok, detail = '') => {
  out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 220)}`);
};

async function session(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf, headers = {}) => {
    const r = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
        ...headers,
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
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const login = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: csrfRes.json?.csrfToken || login.json?.csrfToken, loginStatus: login.status, user: login.json?.user };
}

const ids = part1.ids;
const S = {};
for (const [key, email] of Object.entries({ admin: '<redacted-email>', supervisor: part1.emails.supervisor, supervisorWhole: part1.emails.supervisorWhole, director: part1.emails.director, student: part1.emails.stuTarget })) {
  S[key] = await session(email);
  step(`login ${key}`, S[key].loginStatus === 200, S[key].loginStatus);
}

function writePayload(title) {
  return {
    code: `INS-${stamp.toUpperCase()}-${Math.floor(Math.random() * 9999)}`,
    ownerType: 'school', ownerSchoolId: ids.school1, ownerUserId: '', assignedTeacherId: '', isVisible: true,
    version: {
      version: 1, accessType: 'private', title, description: '', pathId: ids.path, subjectId: ids.subject,
      kind: 'normal', normalMode: 'exam', showExplanations: true, showAnswers: true, showResultsReport: true,
      returnToSourceOnFinish: true, maxAttempts: 2, passingScore: 50, timeLimitSeconds: 600,
      randomizeQuestions: false, randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false,
      allowQuestionReview: true, optionLayout: 'auto', presentation: {}, revisionNote: 'instinct two fixes',
    },
    sections: [],
    questions: ids.questions.map((qid, i) => ({ questionId: qid, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 })),
  };
}

async function createDirected(title, audience) {
  const created = await S.supervisor.call('POST', '/api/v1/assessments', writePayload(title), S.supervisor.csrf);
  const assessment = created.json?.assessment;
  step(`create ${title}`, created.status < 300 && assessment?.id, `${created.status} ${created.text}`);
  if (!assessment?.id) return null;
  for (const status of ['pending_review', 'approved']) {
    const cur = await S.admin.call('GET', `/api/v1/assessments/${assessment.id}`);
    const r = await S.supervisor.call('POST', `/api/v1/assessments/${assessment.id}/workflow`, { expectedRevision: cur.json.assessment.revision, status, reviewerNotes: '' }, S.supervisor.csrf);
    step(`workflow ${title} ${status}`, r.status < 300, `${r.status} ${r.text}`);
  }
  const cur = await S.admin.call('GET', `/api/v1/assessments/${assessment.id}`);
  const pub = await S.supervisor.call('POST', `/api/v1/assessments/${assessment.id}/publication`, { expectedRevision: cur.json.assessment.revision, published: true }, S.supervisor.csrf);
  step(`publish ${title}`, pub.status < 300, `${pub.status} ${pub.text}`);
  const assign = await S.supervisorWhole.call('POST', `/api/v1/assessments/${assessment.id}/assignments`, {
    schoolId: ids.school1, userIds: [], classIds: [], supervisorMessage: `instinct-${stamp}`,
    opensAt: new Date(Date.now() - 60000).toISOString(), closesAt: null, maxAttemptsOverride: 2, ...audience,
  }, S.supervisorWhole.csrf);
  step(`assign ${title}`, assign.status < 300, `${assign.status} ${assign.text}`);
  return { id: assessment.id, title };
}

async function createWholeSchool(title) {
  const r = await S.director.call('POST', `/api/school-access/director/schools/${ids.school1}/academic/assessments`, {
    title, targetScope: 'school', classId: '', classIds: [], studentIds: [], pathId: ids.path, subjectId: ids.subject,
    questionIds: ids.questions,
    settings: {
      maxAttempts: 2, passingScore: 50, timeLimitMinutes: 10, optionLayout: 'auto', randomizeQuestions: false,
      randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false, allowQuestionReview: true,
      showAnswers: true, showResultsReport: true, showExplanations: true,
    },
  }, S.director.csrf, { 'Idempotency-Key': crypto.randomUUID() });
  const id = r.json?.assessment?.assessmentId || r.json?.assessment?.id;
  step(`create whole-school ${title}`, r.status < 300 && id, `${r.status} ${r.text}`);
  return id ? { id, title } : null;
}

const cases = [];
const studentCase = await createDirected(`حالة طالب تجريبي ${stamp}`, { userIds: [ids.stuTarget] });
if (studentCase) cases.push({ kind: 'student', ...studentCase });
const classCase = await createDirected(`حالة فصل تجريبي ${stamp}`, { classIds: [ids.classA] });
if (classCase) cases.push({ kind: 'class', ...classCase });
const schoolCase = await createWholeSchool(`حالة مدرسة تجريبي ${stamp}`);
if (schoolCase) cases.push({ kind: 'school', ...schoolCase });

for (const c of cases) {
  const mine = await S.student.call('GET', '/api/v1/assessment-assignments/mine?page=1&limit=50');
  const card = (mine.json?.items || []).find((x) => x.assessmentId === c.id);
  const cardCount = (mine.json?.items || []).filter((x) => x.assessmentId === c.id).length;
  step(`${c.kind} one student card`, !!card && cardCount === 1, `count=${cardCount}`);
  if (!card) continue;
  const start = await S.student.call('POST', `/api/v1/assessment-assignments/${card.assignmentId || card.id}/start`, { startKey: `ins-${stamp}-${c.kind}` }, S.student.csrf);
  const attempt = start.json?.attempt;
  step(`${c.kind} student start`, start.status < 300 && attempt?.id, `${start.status} ${start.text}`);
  if (!attempt?.id) continue;
  for (const q of attempt.questions || []) {
    await S.student.call('PUT', `/api/v1/assessment-attempts/${attempt.id}/answers/${q.questionId || q.id}`, { selectedOptionIndex: 1, textAnswer: '', timeSpentSeconds: 3, markedForReview: false }, S.student.csrf);
  }
  const submit = await S.student.call('POST', `/api/v1/assessment-attempts/${attempt.id}/submit`, { submissionKey: `ins-sub-${stamp}-${c.kind}` }, S.student.csrf);
  const result = await S.student.call('GET', `/api/v1/assessment-attempts/${attempt.id}/result`);
  const score = result.json?.result?.score ?? result.json?.score ?? submit.json?.result?.score;
  c.expectedScore = score;
  step(`${c.kind} student submit and score`, submit.status < 300 && typeof score === 'number', `submit=${submit.status} score=${score}`);
  const rowsRes = await S.supervisorWhole.call('GET', `/api/v1/assessments/${c.id}/result-students?page=1&limit=100`);
  const rows = (rowsRes.json?.items || []).filter((x) => x.studentId === ids.stuTarget);
  c.apiRows = rows.length;
  c.apiScore = rows[0]?.score;
  step(`${c.kind} supervisor API one row correct score`, rowsRes.status === 200 && rows.length === 1 && rows[0].score === score && rows[0].status === 'submitted',
    `${rowsRes.status} rows=${rows.length} score=${rows[0]?.score} expected=${score} total=${rowsRes.json?.total}`);
}
out.cases = cases;

const browser = await launch();
try {
  // Supervisor screen: search each case, open results, count the trial student row.
  const { page } = await newPage(browser, 'instinct-supervisor-results');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.supervisorWhole);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3000);
  await page.goto(BASE + '/supervisor-dashboard?tab=tests', { waitUntil: 'domcontentloaded' });
  await sleep(5000);
  for (const c of cases) {
    const search = page.locator('input[placeholder*="بحث سريع"]').first();
    await search.fill(c.title);
    await sleep(1200);
    const analysis = page.locator('button', { hasText: 'تحليل النتائج' }).first();
    step(`${c.kind} supervisor analysis button`, await analysis.count() > 0, c.title);
    await analysis.click({ force: true });
    await sleep(2500);
    const dialog = page.getByRole('dialog', { name: `نتائج ${c.title}` });
    const rows = dialog.locator('tbody tr');
    const rowTexts = await rows.allInnerTexts();
    const trialRows = rowTexts.filter((t) => t.includes('موجه target'));
    c.uiRows = trialRows.length;
    c.uiRowText = trialRows[0]?.replace(/\s+/g, ' ').slice(0, 200);
    step(`${c.kind} supervisor UI one trial row correct score`,
      trialRows.length === 1 && trialRows[0].includes(`${c.expectedScore}%`) && trialRows[0].includes('سلّم'),
      c.uiRowText || rowTexts.join(' | ').slice(0, 300));
    await page.screenshot({ path: `/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-results-${c.kind}.png` });
    await dialog.getByRole('button', { name: 'إغلاق النتائج' }).click();
    await sleep(600);
  }

  // Admin users guard: fail the scope lists on purpose, then try to save.
  const { page: adminPage } = await newPage(browser, 'instinct-admin-guard');
  let updateRequests = 0;
  adminPage.on('request', (req) => {
    if (req.method() === 'PATCH' && req.url().includes('/api/v1/auth/admin/users/')) updateRequests += 1;
  });
  await adminPage.route('**/api/v1/schools/*/classes**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"forced classes failure"}' }));
  await adminPage.route('**/api/v1/schools/*/roster**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"forced roster failure"}' }));
  await adminPage.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await adminPage.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
  await adminPage.locator('input[type=password]').first().fill(PASS);
  await adminPage.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3000);

  async function guardCase(email, kind, statusTestId, saveLabel) {
    await adminPage.goto(BASE + '/admin-dashboard/users', { waitUntil: 'domcontentloaded' });
    await sleep(3500);
    const searchInput = adminPage.locator('input[placeholder*="ابحث"]').first();
    await searchInput.fill(email);
    await sleep(2500);
    const editButtons = adminPage.locator('button[title="تعديل المستخدم"]');
    step(`${kind} admin edit button found`, await editButtons.count() > 0, `count=${await editButtons.count()}`);
    await editButtons.first().click({ force: true });
    await sleep(2500);
    const status = adminPage.getByTestId(statusTestId);
    step(`${kind} failed list is shown as error`, await status.count() > 0, statusTestId);
    const save = adminPage.getByRole('button', { name: saveLabel, exact: true });
    step(`${kind} save disabled on failed list`, await save.isDisabled(), saveLabel);
    const before = updateRequests;
    // Even a forced form submit must be stopped by the handler guard.
    await adminPage.evaluate(() => {
      const form = document.querySelector('form');
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await sleep(1200);
    step(`${kind} forced submit sends no update`, updateRequests === before, `updates=${updateRequests - before}`);
    await adminPage.screenshot({ path: `/home/hatch/workspace/tools/almeaa-stack/journey/shots/instinct-guard-${kind}.png` });
  }

  await guardCase(part1.emails.supervisor, 'supervisor', 'school-scope-classes-error', 'حفظ التعديلات');
  await guardCase(part1.emails.parent, 'parent', 'school-scope-students-error', 'حفظ التعديلات');
} finally {
  await browser.close();
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/instinct-two-fixes-2026-12-14.json', JSON.stringify(out, null, 2));
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
