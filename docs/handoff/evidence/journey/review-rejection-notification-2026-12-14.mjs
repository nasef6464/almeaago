// Local-only journey: in-app author notification on assessment review
// rejection. Synthetic accounts/data on the isolated local stack only.
import fs from 'node:fs';
import { launch, newPage, sleep, events, shot } from './lib.mjs';
const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const BASE = 'http://127.0.0.1:5174';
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
const author = await session(part1.emails.supervisor);
const other = await session('<redacted-email>');
step('logins', admin.loginStatus === 200 && author.loginStatus === 200 && other.loginStatus === 200,
  `${admin.loginStatus}/${author.loginStatus}/${other.loginStatus}`);
const title = `اختبار إشعار رفض ${stamp}`;
const created = await author.call('POST', '/api/v1/assessments', {
  code: `REJNOTIFY-${stamp.toUpperCase()}`, ownerType: 'school', ownerUserId: '', ownerSchoolId: ids.school1, assignedTeacherId: '', isVisible: true,
  version: { version: 1, accessType: 'private', title, description: '', pathId: ids.path, subjectId: ids.subject, kind: 'normal', normalMode: 'exam', showExplanations: true, showAnswers: true, showResultsReport: true, returnToSourceOnFinish: true, maxAttempts: 2, passingScore: 50, timeLimitSeconds: 600, randomizeQuestions: false, randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false, allowQuestionReview: true, optionLayout: 'auto', presentation: {}, revisionNote: 'rejection notification slice' },
  sections: [], questions: ids.questions.slice(0, 2).map((qid, i) => ({ questionId: qid, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 })),
}, author.csrf);
const exam = created.json?.assessment;
step('author creates exam', created.status < 300 && exam?.id, `${created.status} ${created.text}`);
const inbox = async (s) => {
  const r = await s.call('GET', '/api/v1/notifications/me?page=1&limit=50');
  const items = r.json?.items || r.json?.notifications || [];
  return items.filter((n) => (n.body || '').includes(title));
};
const wf = async (status, notes, revision) => {
  let rev = revision;
  if (rev === undefined) {
    const cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
    rev = cur.json.assessment.revision;
  }
  return { rev, res: await admin.call('POST', `/api/v1/assessments/${exam.id}/workflow`, { expectedRevision: rev, status, reviewerNotes: notes }, admin.csrf) };
};
let r = await wf('pending_review', '');
step('submit for review', r.res.status < 300, r.res.status);
step('no notification before rejection', (await inbox(author)).length === 0);
const notes = `أصلح صياغة السؤال الأول ${stamp}`;
r = await wf('rejected', notes);
step('reject with notes reports authorNotified', r.res.status === 200 && r.res.json.authorNotified === true,
  `${r.res.status} authorNotified=${r.res.json?.authorNotified}`);
const authorInbox = await inbox(author);
step('author inbox has exactly one rejection notification with notes',
  authorInbox.length === 1 && authorInbox[0].body.includes(notes) && /رُفض اختبارك/.test(authorInbox[0].title),
  JSON.stringify(authorInbox.map((n) => n.title)));
step('other teacher inbox has none', (await inbox(other)).length === 0);
step('reviewer admin inbox has none', (await inbox(admin)).length === 0);
// Repeating the identical rejection request must not duplicate.
const repeat = await wf('rejected', notes, r.rev);
step('repeated identical rejection refused (stale revision)', repeat.res.status === 409, repeat.res.status);
step('still exactly one author notification after repeat', (await inbox(author)).length === 1);
// Resubmit and reject again: a new rejection is a new notification.
r = await wf('pending_review', '');
step('resubmit', r.res.status < 300, r.res.status);
const notes2 = `وحّد درجات الأسئلة ${stamp}`;
r = await wf('rejected', notes2);
step('second rejection notifies again', r.res.status === 200 && r.res.json.authorNotified === true, r.res.status);
const authorInbox2 = await inbox(author);
step('author now has two notifications, newest carries new notes',
  authorInbox2.length === 2 && authorInbox2.some((n) => n.body.includes(notes2)), authorInbox2.length);
const unread = await author.call('GET', '/api/v1/notifications/me/unread-count');
step('author unread count at least 2', (unread.json?.unreadCount ?? 0) >= 2, unread.json?.unreadCount);

// UI: resubmit, admin rejects in the editor and sees the honest notice;
// author opens the notifications page and sees the rejection.
r = await wf('pending_review', '');
step('resubmit for ui rejection', r.res.status < 300, r.res.status);
const browser = await launch();
try {
  const { page } = await newPage(browser, 'admin-rejection-notification');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }); await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click(); await sleep(3000);
  await page.goto(BASE + '/admin-dashboard/assessments', { waitUntil: 'domcontentloaded' }); await sleep(2500);
  const search = page.locator('input[placeholder*="بحث"]').first();
  if (await search.count()) { await search.fill(title); await sleep(1500); }
  await page.getByRole('button', { name: 'فتح / تعديل' }).first().click(); await sleep(2500);
  await page.locator('#assessment-review-notes').fill(`ملاحظة واجهة للإشعار ${stamp}`);
  await sleep(400);
  await page.getByRole('button', { name: 'رفض بملاحظات' }).click(); await sleep(2500);
  const body = await page.locator('body').innerText();
  step('ui success notice claims sent notification', /أُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات/.test(body));
  await shot(page, 'rejection-notification-admin');

  const { page: authorPage } = await newPage(browser, 'author-rejection-notification');
  await authorPage.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }); await sleep(1500);
  await authorPage.locator('input[placeholder*="example.com"]').first().fill(part1.emails.supervisor);
  await authorPage.locator('input[type=password]').first().fill(PASS);
  await authorPage.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click(); await sleep(3000);
  await authorPage.goto(BASE + '/notifications', { waitUntil: 'domcontentloaded' }); await sleep(3000);
  const authorBody = await authorPage.locator('body').innerText();
  step('author notifications page shows rejection with notes',
    /رُفض اختبارك في المراجعة/.test(authorBody) && authorBody.includes(`ملاحظة واجهة للإشعار ${stamp}`));
  await shot(authorPage, 'rejection-notification-author');
  const bad = events.filter((e) => e.type === 'pageerror' || (e.type === 'http' && e.status >= 500));
  step('ui no page errors or 5xx', bad.length === 0, JSON.stringify(bad).slice(0, 300));
} finally { await browser.close(); }
step('author has three notifications after ui rejection', (await inbox(author)).length === 3);
step('other teacher still has none at end', (await inbox(other)).length === 0);
out.passed = out.steps.filter((s) => s.ok).length; out.total = out.steps.length;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/review-rejection-notification-2026-12-14.json', JSON.stringify(out, null, 2));
console.log(`RESULT ${out.passed}/${out.total}`);
process.exit(out.passed === out.total ? 0 : 1);
