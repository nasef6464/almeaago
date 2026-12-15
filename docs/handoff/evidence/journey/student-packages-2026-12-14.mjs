import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';
const part1 = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json', 'utf8'));
const API = 'http://127.0.0.1:8080';
const PASS = 'Almeaa@2026';
const stamp = Date.now().toString(36).toUpperCase();
const out = { stamp, steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 200)}`); };
async function session(email) {
  const jar = new Map();
  const call = async (method, path, body, csrf) => {
    const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}), ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const x of r.headers.getSetCookie?.() || []) { const [kv] = x.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text: text.slice(0, 500) };
  };
  const login = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  const csrfRes = await call('GET', '/api/v1/auth/csrf');
  return { email, call, csrf: csrfRes.json?.csrfToken || login.json?.csrfToken, loginStatus: login.status };
}
const ids = part1.ids;
const admin = await session('<redacted-email>');
step('login admin', admin.loginStatus === 200, admin.loginStatus);
// Individual package product (visible, priced, scoped to subject banks)
const prod = await admin.call('POST', '/api/v1/commerce/products', {
  code: `STPKG-${stamp}`, productType: 'package', name: `باقة طالب ${stamp}`, description: 'باقة تدريب تجريبية',
  status: 'active', accessMode: 'paid', priceMinor: 4900, currency: 'SAR', isVisible: true,
  package: { packageKind: 'bundle', validityDays: 30, items: [{ scopeType: 'subject', subjectId: ids.subject, contentType: 'banks' }] },
}, admin.csrf);
const productId = prod.json?.product?.id;
step('setup individual package', !!productId, `${prod.status} ${prod.text}`);
const catalog = await admin.call('GET', `/api/v1/commerce/catalog/products?page=1&limit=50&pathId=${ids.path}`);
const row = (catalog.json?.items || []).find(x => x.id === productId);
step('catalog shows package price scope validity', !!row && row.priceMinor === 4900 && row.validityDays === 30 && (row.contentTypes || []).includes('banks'), JSON.stringify(row || {}));
step('catalog page bounded', (catalog.json?.items || []).length <= 50, `items=${(catalog.json?.items || []).length}`);
const expiresAt = new Date(Date.now() + 30 * 864e5).toISOString();
for (const n of [1, 2]) {
  const c = await admin.call('POST', '/api/v1/commerce/admin/access-codes', { code: `STPKG-${stamp}-${n}`, productId, schoolId: '', maxUses: 5, expiresAt }, admin.csrf);
  step(`setup code ${n}`, c.status < 300, `${c.status} ${c.text}`);
}
const student = await session(part1.emails.independent);
const other = await session(part1.emails.stuOther);
const redeem1 = await student.call('POST', '/api/v1/commerce/access-codes/redeem', { code: `STPKG-${stamp}-1` }, student.csrf);
step('student redeems code', redeem1.status < 300 && !!redeem1.json?.entitlement?.id, `${redeem1.status} ${redeem1.text}`);
const redeemReplay = await student.call('POST', '/api/v1/commerce/access-codes/redeem', { code: `STPKG-${stamp}-1` }, student.csrf);
step('same code replay same entitlement', redeemReplay.json?.entitlement?.id === redeem1.json?.entitlement?.id, `${redeemReplay.status}`);
const redeem2 = await student.call('POST', '/api/v1/commerce/access-codes/redeem', { code: `STPKG-${stamp}-2` }, student.csrf);
step('second code rejected duplicate 409', redeem2.status === 409, `${redeem2.status} ${redeem2.text}`);
// School route: uncapped school package for path, grant to school1
const schProd = await admin.call('POST', '/api/v1/commerce/products', {
  code: `SCHPKG-${stamp}`, productType: 'package', name: `باقة مسار مدرسة ${stamp}`, description: '',
  status: 'active', accessMode: 'paid', priceMinor: 19900, currency: 'SAR', isVisible: false,
  package: { packageKind: 'school', validityDays: 90, items: [{ scopeType: 'path', pathId: ids.path }] },
}, admin.csrf);
const schProductId = schProd.json?.product?.id;
step('setup school package', !!schProductId, `${schProd.status} ${schProd.text}`);
const grant = await admin.call('POST', '/api/v1/commerce/entitlements', { subjectType: 'school', userId: '', schoolId: ids.school1, productId: schProductId, expiresAt: null, idempotencyKey: `schpkg-${stamp}` }, admin.csrf);
step('grant school package', grant.status < 300, `${grant.status} ${grant.text}`);
const member = await session(part1.emails.stuTarget);
const summaryMember = await member.call('GET', '/api/v1/commerce/access/summary');
step('school member summary has opened path', (summaryMember.json?.summary?.schoolAllowedPaths || []).includes(ids.path), JSON.stringify(summaryMember.json?.summary || {}));
const summaryOther = await other.call('GET', '/api/v1/commerce/access/summary');
step('other school summary lacks opened path', !(summaryOther.json?.summary?.schoolAllowedPaths || []).includes(ids.path), JSON.stringify(summaryOther.json?.summary || {}));
const summaryInd = await student.call('GET', '/api/v1/commerce/access/summary');
step('individual summary lacks school path', !(summaryInd.json?.summary?.schoolAllowedPaths || []).includes(ids.path), JSON.stringify(summaryInd.json?.summary || {}));
// School-bound code
const schCode = await admin.call('POST', '/api/v1/commerce/admin/access-codes', { code: `SCHOOL-${stamp}`, productId: schProductId, schoolId: ids.school1, maxUses: 10, expiresAt }, admin.csrf);
step('setup school code', schCode.status < 300, `${schCode.status} ${schCode.text}`);
const otherRedeem = await other.call('POST', '/api/v1/commerce/access-codes/redeem', { code: `SCHOOL-${stamp}` }, other.csrf);
step('other school cannot redeem school code', otherRedeem.status >= 400, `${otherRedeem.status}`);
const memberRedeem = await member.call('POST', '/api/v1/commerce/access-codes/redeem', { code: `SCHOOL-${stamp}` }, member.csrf);
step('school member redeems school code', memberRedeem.status < 300, `${memberRedeem.status} ${memberRedeem.text}`);
// UI: packages page for path shows card, one catalog request bounded
const browser = await launch();
try {
  const { page } = await newPage(browser, 'packages');
  const catalogReqs = [];
  page.on('request', r => { if (r.url().includes('/commerce/catalog/products')) catalogReqs.push(r.url()); });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/category/${ids.path}?tab=packages`, { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  const text = await page.locator('body').innerText();
  step('UI packages page shows package and validity', text.includes(`باقة طالب ${stamp}`) && text.includes('30'), text.slice(0, 300).replace(/\n/g, ' '));
  step('UI catalog requests bounded one page', catalogReqs.length <= 2 && catalogReqs.every(u => u.includes('limit=50')), catalogReqs.join(' | '));
  step('UI no page errors', errors.length === 0, errors.join(';'));
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/student-packages-2026-12-14.png' });
} finally { await browser.close(); }
out.passed = out.steps.filter(s => s.ok).length; out.total = out.steps.length;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/student-packages-2026-12-14.json', JSON.stringify(out, null, 2));
console.log(`TOTAL ${out.passed}/${out.total}`);
if (out.passed !== out.total) process.exit(1);
