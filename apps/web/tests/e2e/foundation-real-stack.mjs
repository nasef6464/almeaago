import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_DIR = path.resolve(__dirname, '../..');
const REPO_ROOT = path.resolve(WEB_DIR, '../..');

if (process.env.E2E_ISOLATED_STACK !== '1') {
  throw new Error('foundation-real-stack.mjs requires E2E_ISOLATED_STACK=1 against an isolated local stack');
}

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:18087';
const WEB_URL = process.env.E2E_WEB_URL || 'http://127.0.0.1:14180';
const DB_URL = process.env.E2E_DATABASE_URL || '';
const API_BIN = process.env.E2E_API_BIN || '';
const PSQL_BIN = process.env.E2E_PSQL_BIN || 'psql';
const REDIS_PORT = Number(process.env.E2E_REDIS_PORT || '16386');

function assertLoopbackUrl(raw, label) {
  const parsed = new URL(raw);
  if (!['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
    throw new Error(`${label} must target loopback only, got ${parsed.hostname}`);
  }
  return parsed;
}

assertLoopbackUrl(API_URL, 'E2E_API_URL');
assertLoopbackUrl(WEB_URL, 'E2E_WEB_URL');
const dbParsed = assertLoopbackUrl(DB_URL, 'E2E_DATABASE_URL');
const dbName = dbParsed.pathname.replace(/^\//, '');
if (!dbName || /prod|neon/i.test(dbName)) {
  throw new Error(`Refusing to run against non-disposable database "${dbName}"`);
}
if (!API_BIN) {
  throw new Error('E2E_API_BIN is required');
}

const require = createRequire(path.join(WEB_DIR, 'package.json'));
const { chromium } = require('@playwright/test');

const redisKv = new Map();
const redisServer = net.createServer((sock) => {
  sock.on('error', () => {});
  let buf = '';
  sock.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    while (buf.length > 0) {
      if (!buf.startsWith('*')) {
        const nl = buf.indexOf('\r\n');
        if (nl < 0) break;
        buf = buf.slice(nl + 2);
        sock.write('+OK\r\n');
        continue;
      }
      const lines = buf.split('\r\n');
      const count = Number(lines[0].slice(1));
      if (!Number.isFinite(count) || lines.length < 1 + count * 2 + 1) break;
      const args = [];
      let idx = 1;
      for (let i = 0; i < count; i++) { idx++; args.push(lines[idx++]); }
      buf = buf.slice(lines.slice(0, idx).join('\r\n').length + 2);
      const cmd = (args[0] || '').toUpperCase();
      if (cmd === 'PING') sock.write('+PONG\r\n');
      else if (cmd === 'HELLO') sock.write('%1\r\n$5\r\nproto\r\n:2\r\n');
      else if (cmd === 'GET') {
        const val = redisKv.get(args[1]);
        sock.write(val === undefined ? '$-1\r\n' : `$${Buffer.byteLength(val)}\r\n${val}\r\n`);
      } else if (cmd === 'SET') { redisKv.set(args[1], args[2] ?? ''); sock.write('+OK\r\n'); }
      else if (cmd === 'DEL') { let d = 0; for (const k of args.slice(1)) if (redisKv.delete(k)) d++; sock.write(`:${d}\r\n`); }
      else if (cmd === 'INCR') { const n = (Number(redisKv.get(args[1]) || '0') || 0) + 1; redisKv.set(args[1], String(n)); sock.write(`:${n}\r\n`); }
      else if (cmd === 'EXISTS') sock.write(`:${redisKv.has(args[1]) ? 1 : 0}\r\n`);
      else if (cmd === 'PUBLISH') sock.write(':0\r\n');
      else sock.write('+OK\r\n');
    }
  });
});
await new Promise((resolve) => redisServer.listen(REDIS_PORT, '127.0.0.1', resolve));

async function waitForOk(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await delay(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const apiParsed = new URL(API_URL);
const webParsed = new URL(WEB_URL);

const apiProc = spawn(API_BIN, [], {
  cwd: REPO_ROOT,
  env: {
    ...process.env,
    DATABASE_URL: DB_URL,
    REDIS_URL: `redis://127.0.0.1:${REDIS_PORT}/0`,
    CLASSROOM_PIN_SECRET: 'foundation-local-pin-secret-32c',
    HTTP_ADDR: apiParsed.host,
    WEB_ORIGIN: WEB_URL,
    AUTH_COOKIE_SECURE: 'false',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
apiProc.stdout.on('data', (d) => process.stdout.write(`[API] ${d}`));
apiProc.stderr.on('data', (d) => process.stderr.write(`[API] ${d}`));

const viteProc = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', webParsed.hostname, '--port', webParsed.port, '--strictPort'],
  { cwd: WEB_DIR, env: { ...process.env, E2E_API_TARGET: API_URL }, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function freshCsrf(page) {
  return (await (await page.request.get(`${WEB_URL}/api/v1/auth/csrf`)).json()).csrfToken;
}

async function registerAndLogin(page, name, email, roleToGrant) {
  await page.goto(`${WEB_URL}/login`, { waitUntil: 'domcontentloaded' });
  const reg = await page.request.post(`${WEB_URL}/api/v1/auth/register`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { name, email, password: 'Password123!' },
  });
  if (!reg.ok()) throw new Error(`Register ${email} failed: ${reg.status()}`);
  const body = await reg.json();
  if (roleToGrant) {
    execFileSync(PSQL_BIN, [
      DB_URL, '-c',
      `INSERT INTO user_roles(user_id, role) SELECT id, '${roleToGrant}' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING;`,
    ], { stdio: 'inherit' });
  }
  const login = await page.request.post(`${WEB_URL}/api/v1/auth/login`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data: { email, password: 'Password123!' },
  });
  if (!login.ok()) throw new Error(`Login ${email} failed: ${login.status()}`);
  return body.user.id;
}

async function apiPost(page, pathSuffix, data) {
  const res = await page.request.post(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`POST ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
  return res.json();
}

async function apiPatch(page, pathSuffix, data) {
  const res = await page.request.patch(`${WEB_URL}${pathSuffix}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(page) },
    data,
  });
  if (!res.ok()) throw new Error(`PATCH ${pathSuffix} failed: ${res.status()} ${await res.text()}`);
  return res.json();
}

let browser;
try {
  await waitForOk(`${API_URL}/health/live`, 30000);
  await waitForOk(`${WEB_URL}/`, 30000);

  browser = await chromium.launch();
  const makePage = async () => (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ar-SA' })).newPage();
  const adminPage = await makePage();
  const studentPage = await makePage();

  await registerAndLogin(adminPage, 'مدير التأسيس', 'admin@foundation.local', 'admin');
  await registerAndLogin(studentPage, 'طالب التأسيس', 'student@foundation.local', null);

  // 1. Seed taxonomy, approved lesson, approved library item, approved question + assessment, and two topics (free + locked)
  const pathId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/paths', { code: 'FND-PATH', name: 'القدرات التأسيسية' })).path.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/paths/${pathId}`, { status: 'active' });
  const subjectId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/subjects', { pathId, code: 'FND-SUBJ', name: 'الكمي التأسيسي' })).subject.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/subjects/${subjectId}`, { status: 'active' });
  const skillId = (await apiPost(adminPage, '/api/v1/taxonomy/admin/skills', { subjectId, code: 'FND-SKL', name: 'الجبر الأساسي', kind: 'main' })).skill.id;
  await apiPatch(adminPage, `/api/v1/taxonomy/admin/skills/${skillId}`, { status: 'active' });

  const lesson = (await apiPost(adminPage, '/api/v1/lessons', {
    pathId, subjectId, title: 'درس المعادلات التأسيسي', description: 'شرح خطوة بخطوة',
    type: 'text', contentText: 'محتوى الدرس التأسيسي: س + ٢ = ٥ إذن س = ٣.', durationSeconds: 180,
    ownerType: 'platform', isVisible: true, isLocked: false, skillIds: [skillId],
  })).lesson;
  const lessonInReview = (await apiPatch(adminPage, `/api/v1/lessons/${lesson.id}/workflow`, { status: 'pending_review', expectedRevision: lesson.revision, reviewerNotes: 'للمراجعة' })).lesson;
  await apiPatch(adminPage, `/api/v1/lessons/${lesson.id}/workflow`, { status: 'approved', expectedRevision: lessonInReview.revision, reviewerNotes: 'معتمد' });

  const libItem = (await apiPost(adminPage, '/api/v1/library', {
    pathId, subjectId, title: 'ملخص المعادلات PDF', description: 'ملف داعم للتأسيس',
    type: 'pdf', externalUrl: 'https://example.com/algebra-summary.pdf',
    ownerType: 'platform', isVisible: true, isLocked: false, skillIds: [skillId],
  })).item;
  const libInReview = (await apiPatch(adminPage, `/api/v1/library/${libItem.id}/workflow`, { status: 'pending_review', expectedRevision: libItem.revision, reviewerNotes: 'للمراجعة' })).item;
  await apiPatch(adminPage, `/api/v1/library/${libItem.id}/workflow`, { status: 'approved', expectedRevision: libInReview.revision, reviewerNotes: 'معتمد' });

  const question = (await apiPost(adminPage, '/api/v1/questions', {
    questionCode: 'FND-Q-1',
    ownerType: 'platform',
    version: {
      pathId,
      subjectId,
      type: 'mcq',
      text: 'ما قيمة س إذا كان س + ٢ = ٥؟',
      options: [{ text: '٣' }, { text: '٢' }, { text: '٥' }, { text: '١' }],
      correctOptionIndex: 0,
      explanation: 'بطرح ٢ من الطرفين: س = ٣',
      skillLinks: [{ skillId, relationType: 'main' }],
    },
  })).question;
  await apiPatch(adminPage, `/api/v1/questions/${question.id}/workflow`, { status: 'pending_review', expectedCurrentVersion: question.currentVersion || 1, reviewerNotes: 'للمراجعة' });
  await apiPatch(adminPage, `/api/v1/questions/${question.id}/workflow`, { status: 'approved', expectedCurrentVersion: question.currentVersion || 1, reviewerNotes: 'معتمد' });

  const assessment = (await apiPost(adminPage, '/api/v1/assessments', {
    code: 'FND-PRAC-1', ownerType: 'platform', isVisible: true,
    version: {
      version: 1, accessType: 'free', title: 'تدريب المعادلات القصير', description: 'تدريب تأسيسي قصير',
      pathId, subjectId, kind: 'normal', normalMode: 'practice',
      showExplanations: true, showAnswers: true, showResultsReport: true, returnToSourceOnFinish: false,
      maxAttempts: 3, passingScore: 50, timeLimitSeconds: null,
      randomizeQuestions: false, randomizeOptions: false, showProgressBar: true,
      requireAnswerBeforeNext: false, allowQuestionReview: true, optionLayout: 'auto',
      mockCategory: '', mockTargetScore: null, mockStrictSectionLock: null, mockPresentationMode: '',
      presentation: {}, revisionNote: 'تأسيس',
    },
    sections: [{ title: 'القسم الأول', subjectId, sortOrder: 1, timeLimitSeconds: null, domain: 'foundation', strictLock: false }],
    questions: [{ questionId: question.id, questionVersion: 1, sectionId: '', sortOrder: 1, points: 1 }],
  })).assessment;
  const assessInReview = (await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/workflow`, { status: 'pending_review', expectedRevision: assessment.revision, reviewerNotes: 'للمراجعة' })).assessment;
  const assessApproved = (await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/workflow`, { status: 'approved', expectedRevision: assessInReview.revision, reviewerNotes: 'معتمد' })).assessment;
  await apiPost(adminPage, `/api/v1/assessments/${assessment.id}/publication`, { published: true, expectedRevision: assessApproved.revision });

  const freeTopic = (await apiPost(adminPage, '/api/v1/foundation/topics', {
    pathId, subjectId, code: 'FND-FREE-1', title: 'أساسيات المعادلات', description: 'فهم المعادلات من الدرجة الأولى',
    sortOrder: 1, status: 'active', isVisible: true, isLocked: false, skillIds: [skillId],
  })).topic;
  const lockedTopic = (await apiPost(adminPage, '/api/v1/foundation/topics', {
    pathId, subjectId, code: 'FND-LOCK-1', title: 'موضوع باقة متقدم', description: 'يتطلب اشتراك التأسيس',
    sortOrder: 2, status: 'active', isVisible: true, isLocked: true, skillIds: [skillId],
  })).topic;
  const lockLinkRes = await adminPage.request.put(`${WEB_URL}/api/v1/foundation/topics/${lockedTopic.id}/lessons/${lesson.id}`, {
    headers: { 'X-CSRF-Token': await freshCsrf(adminPage) },
    data: { expectedRevision: lockedTopic.revision || 1, sortOrder: 1 },
  });
  if (!lockLinkRes.ok()) throw new Error(`PUT locked topic lesson failed: ${lockLinkRes.status()} ${await lockLinkRes.text()}`);

  // 2. Admin UI: open /admin-dashboard/content?tab=foundation, link lesson + short practice + library, open Student Preview
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content?tab=foundation`, { waitUntil: 'domcontentloaded' });
  await adminPage.locator('tr', { hasText: 'أساسيات المعادلات' }).getByRole('button', { name: 'تعديل / روابط' }).click();
  await adminPage.getByRole('heading', { name: 'تعديل موضوع التأسيس' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByLabel('اختر درسًا للربط').selectOption(lesson.id);
  await adminPage.getByRole('button', { name: 'ربط الدرس' }).click();
  await adminPage.getByRole('button', { name: 'إزالة الدرس: درس المعادلات التأسيسي' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByLabel('اختر تدريبًا للربط').selectOption(assessment.id);
  await adminPage.getByRole('button', { name: 'ربط التدريب' }).click();
  await adminPage.getByRole('button', { name: 'إزالة التدريب: تدريب المعادلات القصير' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByLabel('اختر عنصر مكتبة للربط').selectOption(libItem.id);
  await adminPage.getByRole('button', { name: 'ربط عنصر المكتبة' }).click();
  await adminPage.getByRole('button', { name: 'إزالة المكتبة: ملخص المعادلات PDF' }).waitFor({ state: 'visible', timeout: 10000 });

  await adminPage.getByTestId('foundation-student-preview-btn').click();
  const preview = adminPage.getByTestId('foundation-student-preview');
  await preview.waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('أساسيات المعادلات').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByText('درس المعادلات التأسيسي').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByRole('button', { name: /التدريبات القصيرة \(1\)/ }).click();
  await preview.getByText('تدريب المعادلات القصير').waitFor({ state: 'visible', timeout: 5000 });
  await preview.getByRole('button', { name: /ملف الدعم \(1\)/ }).click();
  await preview.getByText('ملخص المعادلات PDF').waitFor({ state: 'visible', timeout: 5000 });

  // Reload persistence check
  await adminPage.goto(`${WEB_URL}/admin-dashboard/content`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: 'التأسيس' }).click();
  await adminPage.locator('tr', { hasText: 'أساسيات المعادلات' }).getByRole('button', { name: 'تعديل / روابط' }).click();
  await adminPage.getByRole('button', { name: 'إزالة الدرس: درس المعادلات التأسيسي' }).waitFor({ state: 'visible', timeout: 10000 });

  // 3. Locked topic authorization (UI + Go 403)
  await studentPage.goto(`${WEB_URL}/learning?pathId=${pathId}&subjectId=${subjectId}&tab=foundation&topic=${lockedTopic.id}`, { waitUntil: 'domcontentloaded' });
  await studentPage.getByText('هذا الموضوع ضمن باقة التأسيس').waitFor({ state: 'visible', timeout: 10000 });
  const lockedApiRes = await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/foundation/${lockedTopic.id}/lessons/${lesson.id}`);
  if (lockedApiRes.status() !== 403) throw new Error(`Expected 403 for locked foundation lesson, got ${lockedApiRes.status()}`);

  // 4. Student full journey on free topic at 390px and 1440px RTL + return to same topic after lesson & practice
  for (const width of [390, 1440]) {
    await studentPage.setViewportSize({ width, height: 900 });
    await studentPage.goto(`${WEB_URL}/learning?pathId=${pathId}&subjectId=${subjectId}&tab=foundation&topic=${freeTopic.id}`, { waitUntil: 'domcontentloaded' });
    await studentPage.getByTestId('foundation-topic-dialog').waitFor({ state: 'visible', timeout: 10000 });
    const overflow = await studentPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 2) throw new Error(`Horizontal overflow on foundation dialog at ${width}px: ${overflow}px`);
  }

  // Open lesson and return to same topic
  await studentPage.getByRole('button', { name: /فتح الدرس: درس المعادلات التأسيسي/ }).click();
  await studentPage.getByText(/محتوى الدرس التأسيسي/).waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('button', { name: 'إغلاق مشغل الفيديو' }).click();
  await studentPage.getByTestId('foundation-topic-dialog').waitFor({ state: 'visible', timeout: 5000 });

  // Switch to library support tab
  await studentPage.getByRole('button', { name: 'ملف الدعم' }).click();
  await studentPage.getByText('ملخص المعادلات PDF').waitFor({ state: 'visible', timeout: 5000 });

  // Switch to short practice -> start -> submit -> return to same foundation topic
  await studentPage.getByRole('button', { name: 'التدريبات القصيرة' }).click();
  await studentPage.getByRole('button', { name: /بدء التدريب: تدريب المعادلات القصير/ }).click();
  await studentPage.waitForURL(/\/assessment-attempts\//, { timeout: 15000 });
  await studentPage.getByText('ما قيمة س إذا كان س + ٢ = ٥؟').waitFor({ state: 'visible', timeout: 10000 });
  await studentPage.getByRole('button', { name: /٣/ }).first().click();
  await studentPage.getByRole('button', { name: /إنهاء وتسليم|تسليم/ }).click();
  await studentPage.waitForURL(/\/assessment-results\//, { timeout: 15000 });
  const attemptIdMatch = new URL(studentPage.url()).pathname.match(/\/assessment-results\/([^/]+)/);
  const attemptId = attemptIdMatch ? decodeURIComponent(attemptIdMatch[1]) : '';
  if (!attemptId) throw new Error(`Failed to extract attemptId from ${studentPage.url()}`);
  await studentPage.getByRole('link', { name: 'العودة لموضوع التأسيس' }).click();
  await studentPage.waitForURL(new RegExp(`topic=${freeTopic.id}`), { timeout: 10000 });
  await studentPage.getByTestId('foundation-topic-dialog').waitFor({ state: 'visible', timeout: 10000 });

  // 5. Unlinking from foundation removes/hides links across reload & learner view while preserving underlying assets and prior attempt
  await adminPage.getByRole('button', { name: 'إزالة التدريب: تدريب المعادلات القصير' }).click();
  await adminPage.getByText('غير ظاهر للمتعلم').waitFor({ state: 'visible', timeout: 10000 });
  await adminPage.getByRole('button', { name: 'إزالة الدرس: درس المعادلات التأسيسي' }).click();
  await adminPage.getByRole('button', { name: 'إزالة الدرس: درس المعادلات التأسيسي' }).waitFor({ state: 'detached', timeout: 10000 });
  await adminPage.getByRole('button', { name: 'إزالة المكتبة: ملخص المعادلات PDF' }).click();
  await adminPage.getByRole('button', { name: 'إزالة المكتبة: ملخص المعادلات PDF' }).waitFor({ state: 'detached', timeout: 10000 });

  await adminPage.goto(`${WEB_URL}/admin-dashboard/content`, { waitUntil: 'domcontentloaded' });
  await adminPage.getByRole('button', { name: 'التأسيس' }).click();
  await adminPage.locator('tr', { hasText: 'أساسيات المعادلات' }).getByRole('button', { name: 'تعديل / روابط' }).click();
  await adminPage.getByRole('heading', { name: 'تعديل موضوع التأسيس' }).waitFor({ state: 'visible', timeout: 10000 });
  if (await adminPage.getByRole('button', { name: /^إزالة الدرس|^إزالة المكتبة/ }).count() !== 0) {
    throw new Error('Expected unlinked lesson and library items to remain removed after reload');
  }
  await adminPage.getByText('غير ظاهر للمتعلم').waitFor({ state: 'visible', timeout: 10000 });

  const learnerTopicAfterUnlink = await (await studentPage.request.get(`${WEB_URL}/api/v1/learning-spaces/foundation/${freeTopic.id}`)).json();
  const learnerAvailAfterUnlink = await (await studentPage.request.get(`${WEB_URL}/api/v1/assessment-placements/available?slot=foundation&pathId=${pathId}&subjectId=${subjectId}&topicId=${freeTopic.id}`)).json();
  if ((learnerTopicAfterUnlink.topic?.lessons?.length || 0) !== 0 || (learnerTopicAfterUnlink.topic?.libraryItems?.length || 0) !== 0 || (learnerAvailAfterUnlink.items?.length || 0) !== 0) {
    throw new Error('Expected unlinked items to be absent from learner foundation endpoints');
  }

  const lessonCheck = await adminPage.request.get(`${WEB_URL}/api/v1/lessons/${lesson.id}`);
  const libCheck = await adminPage.request.get(`${WEB_URL}/api/v1/library/${libItem.id}`);
  const assessCheck = await adminPage.request.get(`${WEB_URL}/api/v1/assessments/${assessment.id}`);
  const attemptReviewCheck = await studentPage.request.get(`${WEB_URL}/api/v1/assessment-attempts/${encodeURIComponent(attemptId)}/review`);
  if (!lessonCheck.ok() || !libCheck.ok() || !assessCheck.ok() || !attemptReviewCheck.ok()) {
    throw new Error(`Expected historical assets & prior attempt intact: lesson=${lessonCheck.status()} lib=${libCheck.status()} assess=${assessCheck.status()} attempt=${attemptReviewCheck.status()}`);
  }

  console.log(JSON.stringify({
    ok: true,
    previewVerified: true,
    lockedApiStatus: lockedApiRes.status(),
    returnedToSameTopic: true,
    unlinkedPersistedAndLearnerAbsent: true,
    historicalAssetsAndAttemptPreserved: true,
  }, null, 2));
} finally {
  if (browser) await browser.close();
  apiProc.kill();
  viteProc.kill();
  redisServer.close();
}
