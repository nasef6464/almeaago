// Local-only journey: assessment review rejection with notes. Synthetic data.
import fs from 'node:fs';
import { launch, newPage, login, BASE, sleep, events, shot } from './lib.mjs';
const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36);
const out = { stamp, steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 220)}`); };
async function session(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf) => {
    const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const x of r.headers.getSetCookie?.() || []) { const [kv] = x.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const cr = await call('GET', '/api/v1/auth/csrf');
  return { call, csrf: cr.json?.csrfToken || lr.json?.csrfToken, loginStatus: lr.status };
}
const ids = part1.ids;
const admin = await session('<redacted-email>');
const supervisor = await session(part1.emails.supervisor);
step('admin login', admin.loginStatus === 200, admin.loginStatus);
const title = `اختبار رفض مراجعة ${stamp}`;
const created = await supervisor.call('POST', '/api/v1/assessments', {
  code: `REJECT-${stamp.toUpperCase()}`, ownerType: 'school', ownerUserId: '', ownerSchoolId: ids.school1, assignedTeacherId: '', isVisible: true,
  version: { version: 1, accessType: 'private', title, description: '', pathId: ids.path, subjectId: ids.subject, kind: 'normal', normalMode: 'exam', showExplanations: true, showAnswers: true, showResultsReport: true, returnToSourceOnFinish: true, maxAttempts: 2, passingScore: 50, timeLimitSeconds: 600, randomizeQuestions: false, randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false, allowQuestionReview: true, optionLayout: 'auto', presentation: {}, revisionNote: 'review rejection slice' },
  sections: [], questions: ids.questions.slice(0, 2).map((qid, i) => ({ questionId: qid, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 })),
}, supervisor.csrf);
const exam = created.json?.assessment;
step('setup create exam', created.status < 300 && exam?.id, `${created.status} ${created.text}`);
const wf = async (status, notes) => {
  const cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
  return admin.call('POST', `/api/v1/assessments/${exam.id}/workflow`, { expectedRevision: cur.json.assessment.revision, status, reviewerNotes: notes }, admin.csrf);
};
let r = await wf('pending_review', '');
step('submit for review', r.status < 300, r.status);
r = await wf('rejected', '');
step('reject without notes refused 400 arabic', r.status === 400 && /ملاحظات المراجعة/.test(r.text), `${r.status} ${r.text}`);
r = await wf('rejected', '   ');
step('reject blank notes refused', r.status === 400, r.status);
let cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
step('still pending after refused rejects', cur.json.assessment.workflowStatus === 'pending_review', cur.json.assessment.workflowStatus);
const notes = 'راجع صياغة السؤال الأول ووحّد الدرجات';
r = await wf('rejected', notes);
step('reject with notes succeeds', r.status < 300 && r.json.assessment.workflowStatus === 'rejected', r.status);
cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
step('notes persisted and readable', cur.json.assessment.reviewerNotes === notes, cur.json.assessment.reviewerNotes);
r = await wf('pending_review', '');
step('resubmit succeeds', r.status < 300, r.status);
cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
step('notes preserved after resubmit', cur.json.assessment.reviewerNotes === notes, cur.json.assessment.reviewerNotes);

// UI: admin opens editor, reject button disabled until notes typed, then rejects.
const browser = await launch();
try {
  const { page } = await newPage(browser, 'admin-review-rejection');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }); await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click(); await sleep(3000);
  await page.goto(BASE + '/admin-dashboard/assessments', { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  const search = page.locator('input[placeholder*="بحث"]').first();
  if (await search.count()) { await search.fill(title); await sleep(1500); }
  const openBtn = page.getByRole('button', { name: 'فتح / تعديل' }).first();
  await openBtn.click(); await sleep(2500);
  const rejectBtn = page.getByRole('button', { name: 'رفض بملاحظات' });
  step('ui reject button visible', await rejectBtn.count() > 0, page.url());
  step('ui reject disabled without notes', await rejectBtn.isDisabled().catch(() => false));
  await page.locator('#assessment-review-notes').fill('ملاحظة واجهة: أصلح ترتيب الخيارات');
  await sleep(400);
  step('ui reject enabled with notes', !(await rejectBtn.isDisabled().catch(() => true)));
  await shot(page, 'review-rejection-before');
  await rejectBtn.click(); await sleep(2500);
  const body = await page.locator('body').innerText();
  step('ui rejected banner with notes', /رُفض هذا الاختبار في المراجعة/.test(body) && /أصلح ترتيب الخيارات/.test(body));
  await shot(page, 'review-rejection-after');
  const bad = events.filter(e => e.type === 'pageerror' || (e.type === 'http' && e.status >= 500));
  step('ui no page errors or 5xx', bad.length === 0, JSON.stringify(bad).slice(0, 300));
} finally { await browser.close(); }
cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
step('final state rejected with ui notes', cur.json.assessment.workflowStatus === 'rejected' && /أصلح ترتيب الخيارات/.test(cur.json.assessment.reviewerNotes), cur.json.assessment.reviewerNotes);
out.passed = out.steps.filter(s => s.ok).length; out.total = out.steps.length;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/review-rejection-2026-12-14.json', JSON.stringify(out, null, 2));
console.log(`RESULT ${out.passed}/${out.total}`);
process.exit(out.passed === out.total ? 0 : 1);
