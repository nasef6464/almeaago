// Candidate acceptance harness for PR #390. Run in apps/web/tests/e2e/.
// No product API mocks; only disposable local synthetic fixtures.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`BLOCKED: ${name} is required`);
  return value;
}
function localUrl(name, protocols) {
  const url = new URL(required(name));
  assert.ok(protocols.includes(url.protocol), `BLOCKED: ${name} protocol`);
  assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname), `BLOCKED: ${name} must be loopback`);
  return url;
}
assert.equal(process.env.E2E_ISOLATED_STACK, '1', 'BLOCKED: isolated synthetic stack confirmation required');
const mode = required('CH390_MODE');
assert.ok(['legacy','modern'].includes(mode), 'BLOCKED: CH390_MODE must be legacy or modern');
const web = localUrl('REAL_STACK_URL', ['http:','https:']);
const api = localUrl('REAL_STACK_API_URL', ['http:','https:']);
const db = localUrl('REAL_STACK_DB_URL', ['postgres:','postgresql:']);
const dbName = decodeURIComponent(db.pathname.slice(1));
assert.match(dbName, /^[a-zA-Z0-9_]+_(test|e2e)$/i, 'BLOCKED: disposable database name required');
assert.ok(!/prod|neon/i.test(dbName), 'BLOCKED: production-like database');
assert.equal(db.searchParams.get('sslmode'), 'disable', 'BLOCKED: explicit local sslmode=disable required');
assert.ok([...db.searchParams.keys()].every(k => k === 'sslmode'), 'BLOCKED: unexpected DB connection parameters');
assert.ok(!web.username && !web.password && !api.username && !api.password, 'BLOCKED: credentials in HTTP URL');
const email = required('E2E_ADMIN_EMAIL');
const password = required('E2E_ADMIN_PASSWORD');
const frontendSha = required('CH390_FRONTEND_SHA');
const backendSha = required('CH390_BACKEND_SHA');
assert.match(frontendSha, /^[a-f0-9]{40}$/);
assert.match(backendSha, /^[a-f0-9]{40}$/);
if (mode === 'legacy') assert.equal(backendSha, 'a0a5359e4de9614e70f5e719ca353f0b4fb8dabd', 'BLOCKED: legacy baseline must match deployed reference');
const pathLabel = process.env.CH390_PATH_LABEL || 'مسار القدرات العامة';
const subjectLabel = process.env.CH390_SUBJECT_LABEL || 'الكمي';
const prefix = `CH390-${randomUUID().slice(0,12)}`;
const owns = (object, key) => Object.hasOwn(object, key);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function query(sql) {
  // Do not inherit libpq service/fallback variables; credentials are never CLI arguments.
  const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT || '',
    PGHOST: db.hostname.replace(/^\[|\]$/g,''), PGPORT: db.port || '5432',
    PGDATABASE: dbName, PGUSER: decodeURIComponent(db.username), PGPASSWORD: decodeURIComponent(db.password),
    PGSSLMODE: 'disable', PGCONNECT_TIMEOUT: '5', PGOPTIONS: '-c default_transaction_read_only=on -c statement_timeout=5000' };
  try {
    return execFileSync('psql', ['-X','-A','-t','-q','-v','ON_ERROR_STOP=1','-c',sql], {env, encoding:'utf8', timeout:10000, stdio:['ignore','pipe','pipe']}).trim();
  } catch { throw new Error('BLOCKED: read-only local psql query failed'); }
}
const actualDatabase = query('SELECT current_database()');
assert.equal(actualDatabase, dbName, 'BLOCKED: database identity mismatch');
const hasLibrary = query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='question_collections' AND column_name='show_library')") === 't';
assert.equal(hasLibrary, mode === 'modern', 'BLOCKED: database schema does not match mode');

const { chromium } = await import('@playwright/test');
const browser = await chromium.launch({headless:true});
const report = {mode, frontendSha, backendSha, dbName, prefix, cases:[], unexpected5xx:0, pageErrors:0, blockedExternal:0};
const width = Number(process.env.CH390_WIDTH || 1440);
assert.ok([390,820,1440].includes(width));
report.width = width;
const ctx = await browser.newContext({viewport:{width,height:900},locale:'ar-SA',serviceWorkers:'block'});
// Permit local HTTP only. No mocking or rewriting any application response.
await ctx.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.origin === web.origin || url.origin === api.origin || ['data:','blob:','about:'].includes(url.protocol)) return route.continue();
  report.blockedExternal++;
  return route.abort('blockedbyclient');
});
const page = await ctx.newPage();
page.on('pageerror',()=>report.pageErrors++);
page.on('response',r=>{ if(r.status()>=500) report.unexpected5xx++; });
let scope;
const endpoint = '/api/v1/questions/collections';
async function login() {
  await page.goto(new URL('/login',web).href,{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').first().fill(email);
  await page.locator('input[type=password], input[name=password]').first().fill(password);
  await Promise.all([page.waitForURL(u=>!u.pathname.includes('/login'),{timeout:20000}),page.locator('button[type=submit]').first().click()]);
  const res = await page.request.get(new URL('/api/v1/auth/me',web).href);
  assert.equal(res.status(),200);
  assert.ok((await res.json()).user?.roles?.includes('admin'),'admin role required');
}
async function openBanks() {
  await page.goto(new URL('/admin-dashboard/questions',web).href,{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'إدارة البنوك',exact:true}).click();
  const prompt = page.getByTestId('collections-scope-prompt');
  const p = prompt.getByLabel('اختر المسار لإدارة البنوك');
  const s = prompt.getByLabel('اختر المادة لإدارة البنوك');
  const pathId = await p.selectOption({label:pathLabel}).then(x=>x[0]);
  const subjectId = await s.selectOption({label:subjectLabel}).then(x=>x[0]);
  assert.match(pathId,uuid); assert.match(subjectId,uuid);
  scope = {pathId,subjectId};
  await page.getByLabel('إدارة بنوك المادة').waitFor();
}
async function readBanks() {
  const url = new URL(endpoint,web); url.search = new URLSearchParams(scope).toString();
  const response = await page.request.get(url.href);
  assert.equal(response.status(),200);
  const {items} = await response.json();
  assert.ok(Array.isArray(items)); return items;
}
function dbBank(id) {
  assert.match(id,uuid);
  const result = query(`SELECT row_to_json(t)::text FROM (SELECT id::text,path_id::text,subject_id::text,name,color,show_practice,show_exams${hasLibrary?',show_library':''} FROM public.question_collections WHERE id='${id}'::uuid) t`);
  assert.ok(result,'bank missing from local database'); return JSON.parse(result);
}
async function save(expectedMethod, expectedStatus, expectation) {
  const responsePromise = page.waitForResponse(r=>{
    const path = new URL(r.url()).pathname;
    return (path===endpoint || path.startsWith(endpoint+'/')) && r.request().method()===expectedMethod;
  });
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  const response = await responsePromise;
  const payload = response.request().postDataJSON();
  assert.equal(payload.pathId,scope.pathId); assert.equal(payload.subjectId,scope.subjectId);
  assert.ok(response.request().headers()['x-csrf-token'],'missing CSRF header');
  expectation(payload);
  assert.equal(response.status(),expectedStatus);
  if(expectedStatus===200) {
    const {item}=await response.json(); assert.match(item.id,uuid);
    await page.getByText('تم حفظ البنك وإعدادات ظهوره.',{exact:true}).waitFor();
    return item;
  }
  await page.getByText(/تعذر حفظ البنك/).waitFor();
}
async function create(suffix,color) {
  await page.getByLabel('إدارة بنوك المادة').selectOption('');
  const name = `${prefix}-${suffix}`;
  await page.getByLabel('اسم البنك').fill(name);
  await page.getByLabel('لون الوسم').selectOption(color);
  await page.getByRole('checkbox',{name:'التدريبات',exact:true}).check();
  await page.getByRole('checkbox',{name:'الاختبارات',exact:true}).check();
  await page.getByRole('checkbox',{name:'المكتبة',exact:true}).uncheck();
  const item=await save('POST',200,p=>assert.ok(!owns(p,'showLibrary'),'redundant create false must be omitted'));
  assert.equal(item.name,name);
  const row=dbBank(item.id); assert.equal(row.name,name); assert.equal(row.color,color); assert.equal(row.path_id,scope.pathId); assert.equal(row.subject_id,scope.subjectId); assert.ok(row.show_practice && row.show_exams);
  if(hasLibrary) assert.equal(row.show_library,false);
  report.cases.push(`create-${suffix}-persisted`);
  return item;
}
try {
  await login(); await openBanks();
  const blue=await create('blue','blue');
  await create('red','red'); await create('repeated','green');
  await openBanks();
  const items=await readBanks(); assert.equal(items.filter(b=>b.name.startsWith(prefix)).length,3);
  await page.getByLabel('إدارة بنوك المادة').selectOption(blue.id);
  assert.equal(await page.getByLabel('اسم البنك').inputValue(),blue.name);
  await page.getByLabel('اسم البنك').fill(`${prefix}-renamed`);
  await save('PUT',200,p=>mode==='legacy'?assert.ok(!owns(p,'showLibrary')):assert.equal(p.showLibrary,false));
  assert.equal(dbBank(blue.id).name,`${prefix}-renamed`); report.cases.push('rename-and-readback');
  await page.getByRole('checkbox',{name:'المكتبة',exact:true}).check();
  await save('PUT',mode==='legacy'?400:200,p=>assert.equal(p.showLibrary,true));
  if(mode==='legacy') {
    assert.equal(dbBank(blue.id).name,`${prefix}-renamed`);
    report.cases.push('explicit-enable-rejected-without-silent-downgrade');
  } else {
    assert.equal(dbBank(blue.id).show_library,true);
    await openBanks(); await page.getByLabel('إدارة بنوك المادة').selectOption(blue.id);
    assert.equal(await page.getByRole('checkbox',{name:'المكتبة',exact:true}).isChecked(),true);
    await page.getByRole('checkbox',{name:'المكتبة',exact:true}).uncheck();
    await save('PUT',200,p=>assert.equal(p.showLibrary,false));
    assert.equal(dbBank(blue.id).show_library,false); report.cases.push('explicit-enable-disable-persisted');
  }
  await openBanks(); await page.getByLabel('إدارة بنوك المادة').selectOption(blue.id);
  assert.equal(await page.getByLabel('اسم البنك').inputValue(),`${prefix}-renamed`);
  assert.equal(await page.getByRole('checkbox',{name:'المكتبة',exact:true}).isChecked(),false);
  assert.equal((await readBanks()).filter(b=>b.name.startsWith(prefix)).length,3);
  assert.equal(report.pageErrors,0); assert.equal(report.unexpected5xx,0);
  report.cases.push('reload-final'); report.status='PASS';
  console.log(JSON.stringify(report,null,2));
} finally { await ctx.close(); await browser.close(); }
