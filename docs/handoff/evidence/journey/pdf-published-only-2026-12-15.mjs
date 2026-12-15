import fs from 'node:fs';
import { launch, newPage, BASE, sleep, events } from './lib.mjs';

// Published-only distribution printing (owner decision 2026-12-15):
// draft refused for distribution, explicit labelled staff preview,
// published sheet/key pinned to the same version after a republish.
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
const admin = await session('<redacted-email>');
const sup = await session(part1.emails.supervisor);
const student = await session(part1.emails.stuTarget);
step('login admin/supervisor/student', admin.loginStatus === 200 && sup.loginStatus === 200 && student.loginStatus === 200,
  `${admin.loginStatus}/${sup.loginStatus}/${student.loginStatus}`);

const versionPayload = (version, title) => ({
  version, accessType: 'private', title, description: '', pathId: ids.path, subjectId: ids.subject,
  kind: 'normal', normalMode: 'exam', showExplanations: true, showAnswers: true, showResultsReport: true,
  returnToSourceOnFinish: true, maxAttempts: 2, passingScore: 50, timeLimitSeconds: 600,
  randomizeQuestions: false, randomizeOptions: false, showProgressBar: true, requireAnswerBeforeNext: false,
  allowQuestionReview: true, optionLayout: 'auto', presentation: {}, revisionNote: 'pdf published-only',
});
const questions = ids.questions.map((qid, i) => ({ questionId: qid, questionVersion: 1, sectionId: '', sortOrder: i, points: 1 }));

const title = `طباعة منشور فقط ${stamp}`;
const created = await sup.call('POST', '/api/v1/assessments', {
  code: `PUBONLY-${stamp.toUpperCase()}`, ownerType: 'school', ownerSchoolId: ids.school1,
  ownerUserId: '', assignedTeacherId: '', isVisible: true,
  version: versionPayload(1, title), sections: [], questions,
}, sup.csrf);
const exam = created.json?.assessment;
step('setup create draft exam', created.status < 300 && exam?.id, `${created.status} ${created.text}`);

// API: never-published draft distribution refused, preview labelled.
const distDraft = await sup.call('GET', `/api/v1/assessments/${exam.id}/print?variant=student`);
step('API distribution of draft refused 409', distDraft.status === 409 && distDraft.text.includes('المنشورة فقط'),
  `${distDraft.status} ${distDraft.text}`);
const prevDraft = await sup.call('GET', `/api/v1/assessments/${exam.id}/print?variant=student&mode=preview`);
const prevDoc = prevDraft.json?.document;
step('API staff preview labelled draft', prevDraft.status === 200 && prevDoc?.isDraft === true && prevDoc?.mode === 'preview',
  `${prevDraft.status} isDraft=${prevDoc?.isDraft}`);
step('API draft preview student copy has no key material',
  !JSON.stringify(prevDraft.json || {}).includes('correctOptionIndex') &&
  !JSON.stringify(prevDraft.json || {}).includes('explanation'), '');
const studentPreview = await student.call('GET', `/api/v1/assessments/${exam.id}/print?variant=student&mode=preview`);
step('API student preview refused', studentPreview.status === 403 || studentPreview.status === 404, studentPreview.status);
const badMode = await sup.call('GET', `/api/v1/assessments/${exam.id}/print?variant=student&mode=draft`);
step('API invalid mode refused 400', badMode.status === 400, badMode.status);

const browser = await launch();
try {
  const { page } = await newPage(browser, 'pdf-published-only');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.supervisor);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3000);
  const openPrint = async () => {
    await page.goto(BASE + '/supervisor-dashboard?tab=tests', { waitUntil: 'domcontentloaded' });
    await sleep(3500);
    const testsBtn = page.locator('button', { hasText: 'الاختبارات والتحليل' }).first();
    if (await testsBtn.count()) { await testsBtn.click({ force: true }); await sleep(3500); }
    const search = page.locator('input[placeholder*="بحث"]').first();
    if (await search.count()) { await search.fill(title); await sleep(2500); }
    const btn = page.getByRole('button', { name: /نسخة الطالب PDF/ }).first();
    step('UI print button present', await btn.count() > 0, await btn.count());
    await btn.click({ force: true });
    await sleep(2500);
  };

  // Draft in UI: distribution refusal + explicit preview button.
  await openPrint();
  let body = await page.locator('body').innerText();
  step('UI draft distribution refusal shown', body.includes('المنشورة فقط'), body.slice(0, 200).replace(/\s+/g, ' '));
  const previewBtn = page.getByRole('button', { name: 'معاينة مسودة للطاقم' });
  step('UI draft preview button offered', await previewBtn.count() > 0, await previewBtn.count());
  await previewBtn.first().click({ force: true });
  await sleep(2500);
  let sheet = page.getByTestId('assessment-print-sheet');
  let sheetText = await sheet.count() ? await sheet.first().innerText() : '';
  step('UI draft preview sheet labelled مسودة', sheetText.includes('مسودة — معاينة طاقم فقط'), sheetText.slice(0, 200).replace(/\s+/g, ' '));
  step('UI draft preview student sheet has no key', !sheetText.includes('مفتاح الإجابة'), '');
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/pdf-published-only-draft-preview.png' });
  const draftPdf = await page.pdf({ format: 'A4', printBackground: true });
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/shots/pdf-published-only-draft-preview.pdf', draftPdf);
  step('UI draft preview PDF saved', draftPdf.length > 5000 && draftPdf.subarray(0, 4).toString() === '%PDF', `bytes=${draftPdf.length}`);
  await page.getByRole('button', { name: 'إغلاق الطباعة' }).click({ force: true });
  await sleep(1000);

  // Publish v1, open distribution sheet.
  for (const status of ['pending_review', 'approved']) {
    const cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
    const r = await sup.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
      { expectedRevision: cur.json.assessment.revision, status, reviewerNotes: '' }, sup.csrf);
    step(`setup workflow ${status}`, r.status < 300, r.status);
  }
  let cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
  const pub1 = await sup.call('POST', `/api/v1/assessments/${exam.id}/publication`,
    { expectedRevision: cur.json.assessment.revision, published: true }, sup.csrf);
  step('setup publish v1', pub1.status < 300, `${pub1.status} ${pub1.text}`);

  await openPrint();
  sheet = page.getByTestId('assessment-print-sheet');
  sheetText = await sheet.count() ? await sheet.first().innerText() : '';
  step('UI published sheet v1 without draft label',
    sheetText.includes('الإصدار 1') && !sheetText.includes('مسودة'), sheetText.slice(0, 200).replace(/\s+/g, ' '));
  const sheetPdf = await page.pdf({ format: 'A4', printBackground: true });
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/shots/pdf-published-only-sheet-v1.pdf', sheetPdf);
  step('UI published sheet PDF saved', sheetPdf.length > 5000, `bytes=${sheetPdf.length}`);

  // Publish v2 while the v1 sheet is open, then switch to the key:
  // it must stay pinned to v1.
  cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
  const backDraft = await admin.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
    { expectedRevision: cur.json.assessment.revision, status: 'draft', reviewerNotes: '' }, admin.csrf);
  step('setup approved back to draft for edit', backDraft.status < 300, `${backDraft.status} ${backDraft.text}`);
  cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
  const upd = await sup.call('PATCH', `/api/v1/assessments/${exam.id}`, {
    expectedRevision: cur.json.assessment.revision,
    code: exam.code, ownerType: 'school', ownerSchoolId: ids.school1, ownerUserId: '', assignedTeacherId: '',
    isVisible: true, version: versionPayload(2, `${title} محدث`), sections: [], questions,
  }, sup.csrf);
  step('setup edit creates v2', upd.status < 300, `${upd.status} ${upd.text}`);
  for (const status of ['pending_review', 'approved']) {
    cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
    const r = await sup.call('POST', `/api/v1/assessments/${exam.id}/workflow`,
      { expectedRevision: cur.json.assessment.revision, status, reviewerNotes: '' }, sup.csrf);
    step(`setup v2 workflow ${status}`, r.status < 300, `${r.status} ${r.text}`);
  }
  cur = await admin.call('GET', `/api/v1/assessments/${exam.id}`);
  const pub2 = await sup.call('POST', `/api/v1/assessments/${exam.id}/publication`,
    { expectedRevision: cur.json.assessment.revision, published: true }, sup.csrf);
  step('setup publish v2', pub2.status < 300, `${pub2.status} ${pub2.text}`);

  const printResponses = [];
  page.on('response', (r) => { if (r.url().includes('/print?')) printResponses.push(`${r.request().method()} ${r.url().split('/print?')[1]} ${r.status()}`); });
  const switchBtn = page.getByRole('button', { name: /مفتاح الإجابة — نفس الإصدار 1/ });
  step('UI switch-to-key pins v1', await switchBtn.count() > 0, await switchBtn.count());
  await page.evaluate(() => { document.querySelector('.assessment-print-overlay')?.scrollTo(0, 0); });
  await sleep(500);
  await switchBtn.first().click();
  await sleep(3500);
  step('UI key request pinned v1', printResponses.some((x) => x.includes('variant=answer-key') && x.includes('version=1')),
    printResponses.join(' | '));
  sheet = page.getByTestId('assessment-print-sheet');
  sheetText = await sheet.count() ? await sheet.first().innerText() : '';
  step('UI key after republish still v1', sheetText.includes('مفتاح الإجابة') && sheetText.includes('الإصدار 1') && !sheetText.includes('محدث'),
    sheetText.slice(0, 250).replace(/\s+/g, ' '));
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/pdf-published-only-key-v1.png' });
  const keyPdf = await page.pdf({ format: 'A4', printBackground: true });
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/shots/pdf-published-only-key-v1.pdf', keyPdf);
  step('UI key PDF saved', keyPdf.length > 5000, `bytes=${keyPdf.length}`);

  const pageErrors = events.filter((e) => e.type === 'pageerror');
  step('no page errors', pageErrors.length === 0, JSON.stringify(pageErrors).slice(0, 300));
} finally {
  await browser.close();
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/pdf-published-only-2026-12-15.json',
    JSON.stringify(out, null, 2));
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
