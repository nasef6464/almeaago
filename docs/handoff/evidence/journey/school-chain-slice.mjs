// School-chain slice acceptance on the isolated local stack (synthetic data only).
// Setup via local API (school/classes/teacher assignment), the slice itself via
// the real UsersAdminPage UI, then per-role scope checks via API + guest denial.
import { launch, newPage, login, save, events, BASE, sleep } from './lib.mjs';

const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36);
const out = { stamp, steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

async function apiSession(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf) => {
    const r = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 300) };
  };
  const loginRes = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { call, csrf: csrfRes.json?.csrfToken || loginRes.json?.csrfToken, loginStatus: loginRes.status, user: loginRes.json?.user };
}

const admin = await apiSession('<redacted-email>');
step('admin API login', admin.loginStatus === 200, `status=${admin.loginStatus}`);

// --- Setup: school + two classes via API ---
const schoolRes = await admin.call('POST', '/api/v1/schools', { name: `مدرسة سلسلة ${stamp}`, code: `CHAIN-${stamp}` }, admin.csrf);
const schoolId = schoolRes.json?.school?.id;
step('create school', !!schoolId, `status=${schoolRes.status}`);
const classA = (await admin.call('POST', `/api/v1/schools/${schoolId}/classes`, { name: 'فصل أ' }, admin.csrf)).json?.class;
const classB = (await admin.call('POST', `/api/v1/schools/${schoolId}/classes`, { name: 'فصل ب' }, admin.csrf)).json?.class;
step('create two classes', !!(classA?.id && classB?.id));
// Contract (active) so school contexts/modules resolve like a real school.
const contract = await admin.call('PUT', `/api/v1/schools/${schoolId}/contract`, { status: 'active', modules: ['SCHOOL_CORE', 'SCHOOL_ASSESSMENTS', 'SMART_CLASSROOM'] }, admin.csrf);
step('activate school contract', contract.status < 300, `status=${contract.status} ${contract.text}`);

// --- Slice UI: create users through UsersAdminPage ---
const browser = await launch();
const { page } = await newPage(browser, 'admin-ui');
await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
await sleep(2000);
await page.locator('input[placeholder*="example.com"]').first().fill('<redacted-email>');
await page.locator('input[type=password]').first().fill(PASS);
await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
await sleep(3000);
await page.goto(BASE + '/admin-dashboard/users', { waitUntil: 'domcontentloaded' });
await sleep(2500);

async function createViaUi({ name, email, role, school = true, checkLabels = [] }) {
  await page.getByRole('button', { name: /إضافة مستخدم جديد/ }).click();
  await sleep(600);
  await page.getByPlaceholder('محمد أحمد...').fill(name);
  await page.getByPlaceholder('<redacted-email>').fill(email);
  await page.getByPlaceholder('لا تقل عن 6 أحرف').fill(PASS);
  // role select is the one containing the supervisor option
  const roleSelect = page.locator('form select').first();
  await roleSelect.selectOption(role);
  await sleep(400);
  if (school) {
    const schoolSelect = page.getByTestId('school-role-school-select');
    await schoolSelect.selectOption(schoolId);
    await sleep(1200); // classes/students load
  }
  for (const label of checkLabels) {
    try { await page.locator('label', { hasText: label }).locator('input[type=checkbox]').first().check({ timeout: 8000 }); }
    catch (e) { console.log('MODAL DUMP:', (await page.locator('body').innerText()).slice(0, 1500)); throw e; }
  }
  await page.getByRole('button', { name: 'إنشاء المستخدم' }).click();
  await sleep(2000);
  const body = await page.locator('body').innerText();
  return body.includes('تم إنشاء المستخدم بنجاح');
}

const emails = {
  director: `chain-director-${stamp}@example.test`,
  teacher: `chain-teacher-${stamp}@example.test`,
  student: `chain-student-${stamp}@example.test`,
  student2: `chain-student2-${stamp}@example.test`,
  supervisor: `chain-supervisor-${stamp}@example.test`,
  parent: `chain-parent-${stamp}@example.test`,
};

step('UI create school_admin with school', await createViaUi({ name: 'مدير سلسلة', email: emails.director, role: 'school_admin' }));
step('UI create student with school', await createViaUi({ name: 'طالب أول سلسلة', email: emails.student, role: 'student' }));
step('UI create second student with school', await createViaUi({ name: 'طالب ثانٍ سلسلة', email: emails.student2, role: 'student' }));
const probeClasses = await admin.call('GET', `/api/v1/schools/${schoolId}/classes?page=1&limit=100&status=active`);
step('API classes list for picker', (probeClasses.json?.classes||[]).length === 2, `status=${probeClasses.status} ${probeClasses.text}`);
step('UI create supervisor scoped to class A only', await createViaUi({ name: 'مشرف سلسلة', email: emails.supervisor, role: 'supervisor', checkLabels: ['فصل أ'] }));
const probeRoster = await admin.call('GET', `/api/v1/schools/${schoolId}/roster?page=1&limit=100&role=student&isActive=true`);
step('API roster students for parent picker', (probeRoster.json?.members||[]).length >= 2, `status=${probeRoster.status} ${probeRoster.text}`);
step('UI create parent linked to first student', await createViaUi({ name: 'ولي سلسلة', email: emails.parent, role: 'parent', checkLabels: ['طالب أول سلسلة'] }));

// Teacher via UI (school teacher radio) — existing flow, regression check.
{
  await page.getByRole('button', { name: /إضافة مستخدم جديد/ }).click();
  await sleep(600);
  await page.getByPlaceholder('محمد أحمد...').fill('معلم سلسلة');
  await page.getByPlaceholder('<redacted-email>').fill(emails.teacher);
  await page.getByPlaceholder('لا تقل عن 6 أحرف').fill(PASS);
  const roleSelect = page.locator('form select').first();
  await roleSelect.selectOption('teacher');
  await sleep(400);
  await page.locator('label', { hasText: 'معلم مدرسة' }).locator('input[type=radio]').check();
  await sleep(400);
  // school select inside teacher block (no testid): last select with our school option
  const selects = page.locator('form select').filter({ has: page.locator(`option[value="${schoolId}"]`) });
  await selects.last().selectOption(schoolId);
  await page.getByRole('button', { name: 'إنشاء المستخدم' }).click();
  await sleep(2000);
  step('UI create school teacher with school', (await page.locator('body').innerText()).includes('تم إنشاء المستخدم بنجاح'));
}

// Verify persisted links via admin list API.
async function findUser(email) {
  const r = await admin.call('GET', `/api/v1/auth/admin/users?search=${encodeURIComponent(email)}&limit=5`);
  return r.json?.users?.[0];
}
const sup = await findUser(emails.supervisor);
step('supervisor persisted schoolId+groupIds=[classA]', sup?.schoolId === schoolId && JSON.stringify(sup?.groupIds) === JSON.stringify([classA.id]), JSON.stringify({ schoolId: sup?.schoolId, groupIds: sup?.groupIds }));
const par = await findUser(emails.parent);
const stu = await findUser(emails.student);
step('parent persisted schoolId+linkedStudentIds=[student]', par?.schoolId === schoolId && JSON.stringify(par?.linkedStudentIds) === JSON.stringify([stu?.id]), JSON.stringify({ linked: par?.linkedStudentIds, student: stu?.id }));
const dir = await findUser(emails.director);
step('director persisted schoolId', dir?.schoolId === schoolId);
step('student persisted schoolId', stu?.schoolId === schoolId);
const tea = await findUser(emails.teacher);
step('teacher persisted schoolId', tea?.schoolId === schoolId);

// Put students into classes + teacher assignment (API setup for scope checks).
const grant = await admin.call('PUT', `/api/v1/schools/${schoolId}/directors/${dir.id}`, { status: 'active', permissions: ['SCHOOL_OVERVIEW_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_STUDENTS_ADD','SCHOOL_STUDENTS_MOVE_CLASS','SCHOOL_CLASSES_MANAGE','SCHOOL_TEACHERS_ASSIGN'] }, admin.csrf);
step('grant director record (existing admin step)', grant.status < 300, `status=${grant.status} ${grant.text}`);
const directorSession = await apiSession(emails.director);
const move = await directorSession.call('PUT', `/api/school-access/director/schools/${schoolId}/students/${stu.id}/class`, { classId: classA.id }, directorSession.csrf);
step('place student1 in class A (director API)', move.status < 300, `status=${move.status} ${move.text}`);
const stu2 = await findUser(emails.student2);
const move2 = await directorSession.call('PUT', `/api/school-access/director/schools/${schoolId}/students/${stu2.id}/class`, { classId: classB.id }, directorSession.csrf);
step('place student2 in class B (director API)', move2.status < 300, `status=${move2.status} ${move2.text}`);
const taxonomy = await admin.call('GET', '/api/v1/taxonomy/bootstrap?phase=core');
const subjectId = taxonomy.json?.subjects?.[0]?.id || taxonomy.json?.core?.subjects?.[0]?.id;
const assign = await admin.call('PUT', `/api/v1/schools/${schoolId}/assignments`, { teacherId: tea.id, classId: classA.id, subjectId, status: 'active' }, admin.csrf);
step('teacher assignment subject+class A (API)', assign.status < 300, `status=${assign.status} subject=${!!subjectId} ${assign.text}`);

// --- Edit trap: rename supervisor via UI, links must survive ---
await page.goto(BASE + '/admin-dashboard/users?role=supervisor', { waitUntil: 'domcontentloaded' });
await sleep(2500);
const row = page.locator('tr', { hasText: emails.supervisor });
await row.locator('button[title="تعديل المستخدم"]').click();
await sleep(1500);
const editSchoolValue = await page.getByTestId('edit-school-role-school-select').inputValue().catch(() => 'MISSING');
step('edit form prefills supervisor school', editSchoolValue === schoolId, `value=${editSchoolValue}`);
const checkedClasses = await page.locator('label', { hasText: 'فصل أ' }).locator('input[type=checkbox]').first().isChecked().catch(() => false);
step('edit form prefills supervisor class scope', checkedClasses === true);
await page.locator('form input[type=text]').first().fill('مشرف سلسلة (معدل)');
await page.getByRole('button', { name: 'حفظ التعديلات' }).click();
await sleep(2000);
const supAfter = await findUser(emails.supervisor);
step('name-only edit preserves schoolId+groupIds', supAfter?.name?.includes('معدل') && supAfter?.schoolId === schoolId && JSON.stringify(supAfter?.groupIds) === JSON.stringify([classA.id]), JSON.stringify({ name: supAfter?.name, schoolId: supAfter?.schoolId, groupIds: supAfter?.groupIds }));
await browser.close();

// --- Per-role scope checks ---
async function roleCheck(label, email, fn) {
  const s = await apiSession(email);
  if (s.loginStatus !== 200) { step(`${label} login`, false, `status=${s.loginStatus}`); return; }
  step(`${label} login`, true);
  await fn(s);
}
await roleCheck('director', emails.director, async (s) => {
  const ctx = await s.call('GET', '/api/v1/schools/context');
  step('director sees own school context', JSON.stringify(ctx.json).includes(schoolId), `status=${ctx.status}`);
  const ov = await s.call('GET', `/api/school-access/director/schools/${schoolId}/overview`);
  step('director overview of own school', ov.status === 200, `status=${ov.status} ${ov.text}`);
});
await roleCheck('supervisor', emails.supervisor, async (s) => {
  const roster = await s.call('GET', `/api/v1/schools/${schoolId}/roster?page=1&limit=50&role=student&isActive=true`);
  const ids = (roster.json?.members || []).map((m) => m.userId);
  step('supervisor roster = class A student only', roster.status === 200 && ids.includes(stu.id) && !ids.includes(stu2.id), `status=${roster.status} ids=${ids.length}`);
});
await roleCheck('teacher', emails.teacher, async (s) => {
  const ws = await s.call('GET', '/api/v1/schools/teacher-workspace');
  step('teacher workspace shows assignment class A', ws.status === 200 && JSON.stringify(ws.json).includes(classA.id), `status=${ws.status} ${ws.text}`);
});
await roleCheck('student', emails.student, async (s) => {
  const ctx = await s.call('GET', '/api/v1/schools/context');
  step('student sees own school context', JSON.stringify(ctx.json).includes(schoolId), `status=${ctx.status}`);
  const roster = await s.call('GET', `/api/v1/schools/${schoolId}/roster?page=1&limit=50&role=student`);
  step('student cannot read school roster', roster.status === 403 || roster.status === 401, `status=${roster.status}`);
});
await roleCheck('parent', emails.parent, async (s) => {
  const kids = await s.call('GET', '/api/v1/parents/dashboard');
  const body = JSON.stringify(kids.json);
  step('parent sees linked child only', kids.status === 200 && body.includes(stu.id) && !body.includes(stu2.id), `status=${kids.status} ${kids.text}`);
});
// Guest denial
{
  const r = await fetch(`${API}/api/v1/schools/${schoolId}/roster?page=1&limit=5&role=student`);
  step('guest denied roster', r.status === 401 || r.status === 403, `status=${r.status}`);
  const r2 = await fetch(`${API}/api/v1/auth/admin/users?limit=1`);
  step('guest denied admin users', r2.status === 401 || r2.status === 403, `status=${r2.status}`);
}

out.events = events.filter((e) => e.type === 'pageerror' || (e.type === 'http' && e.status >= 500));
save('school-chain-slice.json', out);
const failed = out.steps.filter((s) => !s.ok);
console.log(`\n${out.steps.length - failed.length}/${out.steps.length} passed; pageerrors/5xx: ${out.events.length}`);
process.exit(failed.length ? 1 : 0);
