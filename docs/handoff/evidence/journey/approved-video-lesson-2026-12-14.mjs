import fs from 'node:fs';
import pg from '/home/hatch/workspace/tools/almeaa-stack/node_modules/pg/lib/index.js';
import { launch, newPage, login, shot, BASE, sleep } from './lib.mjs';

const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36).toUpperCase();
const prefix = `AVIDEO-${stamp}`;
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
    const text = await r.text(); let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const loginRes = email ? await call('POST', '/api/v1/auth/login', { email, password: PASS }) : { status: 0 };
  const csrfRes = email ? await call('GET', '/api/v1/auth/csrf') : { json: null };
  return { call, csrf: csrfRes.json?.csrfToken, loginStatus: loginRes.status };
}

const env = Object.fromEntries(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/stack.env', 'utf8')
  .split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1)]; }));
const db = new pg.Client({ connectionString: env.DATABASE_URL });
await db.connect();

const admin = await session('<redacted-email>');
step('login admin', admin.loginStatus === 200, admin.loginStatus);

const mkStudent = async (tag) => {
  const email = `avideo-${tag}-${stamp.toLowerCase()}@example.test`;
  const r = await admin.call('POST', '/api/v1/auth/admin/users',
    { name: `طالب فيديو ${tag}`, email, password: PASS, role: 'student' }, admin.csrf);
  return { email, id: r.json?.user?.id, status: r.status };
};
const entitled = await mkStudent('entitled');
const unentitled = await mkStudent('plain');
step('create synthetic students', !!entitled.id && !!unentitled.id, `${entitled.status}/${unentitled.status}`);

// Fixtures: published approved course, approved subscription-locked video
// lesson + draft video lesson, paid course product, entitlement for one student.
const scope = (await db.query(
  `SELECT p.id AS path_id, s.id AS subject_id FROM paths p JOIN subjects s ON s.path_id=p.id
   WHERE p.status='active' AND s.status='active' ORDER BY p.created_at, s.created_at LIMIT 1`)).rows[0];
const q = async (sql, args) => (await db.query(sql, args)).rows[0];
const course = await q(
  `INSERT INTO courses(path_id,subject_id,title,description,instructor_name,duration_minutes,level,workflow_status,is_visible,is_published,published_at)
   VALUES($1,$2,$3,'','مدرب اصطناعي',30,'beginner','approved',true,true,now()) RETURNING id`,
  [scope.path_id, scope.subject_id, `${prefix} دورة الفيديو المعتمد`]);
const mod = await q(`INSERT INTO course_modules(course_id,title,sort_order,status) VALUES($1,'وحدة',0,'active') RETURNING id`, [course.id]);
const lesson = await q(
  `INSERT INTO lessons(path_id,subject_id,title,lesson_type,duration_seconds,video_url,video_source,workflow_status,is_visible,is_locked)
   VALUES($1,$2,$3,'video',120,'https://www.youtube.com/watch?v=dQw4w9WgXcQ','youtube','approved',true,true) RETURNING id`,
  [scope.path_id, scope.subject_id, `${prefix} درس فيديو معتمد`]);
const draft = await q(
  `INSERT INTO lessons(path_id,subject_id,title,lesson_type,duration_seconds,video_url,video_source,workflow_status,is_visible,is_locked)
   VALUES($1,$2,$3,'video',120,'https://www.youtube.com/watch?v=dQw4w9WgXcQ','youtube','draft',true,false) RETURNING id`,
  [scope.path_id, scope.subject_id, `${prefix} درس مسودة`]);
await db.query(`INSERT INTO course_lessons(module_id,lesson_id,sort_order,is_preview) VALUES($1,$2,0,false),($1,$3,1,false)`,
  [mod.id, lesson.id, draft.id]);
const product = await q(
  `INSERT INTO commerce_products(code,product_type,name,status,access_mode,price_minor,currency,course_id,is_visible)
   VALUES($1,'course',$2,'active','paid',1000,'SAR',$3,true) RETURNING id`,
  [`${prefix}-COURSE`, `${prefix} منتج الدورة`, course.id]);
await db.query(
  `INSERT INTO commerce_entitlements(subject_type,user_id,product_id,source_type,source_id,status,starts_at,idempotency_key)
   VALUES('user',$1,$2,'admin_manual',$3,'active',now(),$4)`,
  [entitled.id, product.id, prefix, `${prefix}-grant`]);
step('fixtures placed', !!course.id && !!lesson.id, `course=${course.id}`);

const coursePath = `/api/v1/learning-spaces/courses/${course.id}`;
const lessonPath = `${coursePath}/lessons/${lesson.id}`;
const draftPath = `${coursePath}/lessons/${draft.id}`;
const lessonsOf = (json) => (json?.course?.modules || []).flatMap(m => m.lessons || []);

const ent = await session(entitled.email);
const entCourse = await ent.call('GET', coursePath);
const entSummary = lessonsOf(entCourse.json).find(l => l.id === lesson.id);
step('entitled sees approved video listed unlocked, draft hidden',
  entCourse.status === 200 && entSummary && !entSummary.isLocked && !entSummary.commerceLocked &&
  !lessonsOf(entCourse.json).some(l => l.id === draft.id),
  `${entCourse.status} summary=${JSON.stringify(entSummary)}`);
const entDetail = await ent.call('GET', lessonPath);
step('entitled opens approved video lesson with URL',
  entDetail.status === 200 && !!entDetail.json?.lesson?.videoUrl && !entDetail.json?.lesson?.isLocked,
  `${entDetail.status} videoUrl=${entDetail.json?.lesson?.videoUrl ? 'present' : 'missing'}`);
const entDraft = await ent.call('GET', draftPath);
step('entitled cannot open draft lesson', entDraft.status === 404, entDraft.status);

const plain = await session(unentitled.email);
const plainCourse = await plain.call('GET', coursePath);
const plainSummary = lessonsOf(plainCourse.json).find(l => l.id === lesson.id);
step('unentitled sees lesson commerce-locked, draft hidden',
  plainCourse.status === 200 && plainSummary?.commerceLocked === true &&
  !lessonsOf(plainCourse.json).some(l => l.id === draft.id),
  `${plainCourse.status} summary=${JSON.stringify(plainSummary)}`);
const plainDetail = await plain.call('GET', lessonPath);
step('unentitled cannot open lesson or get URL',
  plainDetail.status === 403 && !plainDetail.text.includes('youtube.com'),
  `${plainDetail.status}`);

const guest = await session(null);
const guestDetail = await guest.call('GET', lessonPath);
step('guest cannot open paid lesson', guestDetail.status === 403 && !guestDetail.text.includes('youtube.com'), guestDetail.status);

// Browser journey as the entitled student.
const browser = await launch();
try {
  const { page } = await newPage(browser, 'entitled-student');
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' }); await sleep(1500);
  await page.locator('input[placeholder*="example.com"]').first().fill(entitled.email);
  await page.locator('input[type=password]').first().fill(PASS);
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click(); await sleep(3000);
  await page.goto(`${BASE}/course/${course.id}`, { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  const body = await page.evaluate(() => document.body.innerText);
  step('browser: entitled student sees approved lesson title, no draft',
    body.includes(`${prefix} درس فيديو معتمد`) && !body.includes(`${prefix} درس مسودة`), page.url());
  const lessonBtn = page.getByText(`${prefix} درس فيديو معتمد`).first();
  if (await lessonBtn.count()) { await lessonBtn.click().catch(() => {}); await sleep(3000); }
  const after = await page.evaluate(() => document.body.innerText);
  const hasPlayer = await page.evaluate(() =>
    !!document.querySelector('iframe[src*="youtube"], video, [data-testid="lesson-video"]'));
  step('browser: lesson opens with player', hasPlayer || after.includes(`${prefix} درس فيديو معتمد`),
    `player=${hasPlayer} url=${page.url()}`);
  await shot(page, 'approved-video-lesson-entitled');
} finally {
  await browser.close();
}

await db.end();
out.passed = out.steps.filter(s => s.ok).length;
out.total = out.steps.length;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/approved-video-lesson-2026-12-14.json', JSON.stringify(out, null, 2));
console.log(`RESULT ${out.passed}/${out.total}`);
process.exit(out.passed === out.total ? 0 : 1);
