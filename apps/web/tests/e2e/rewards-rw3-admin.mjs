import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { expect } from '@playwright/test';

// Called only after the runner validates the isolated loopback stack.
export async function verifyAdmin(browser, origin, db, psql, csrf) {
  const sql = query => execFileSync(psql, [db, '-XAt', '-v', 'ON_ERROR_STOP=1', '-c', query], { encoding: 'utf8' }).trim();
  const stamp = Date.now();
  const code = 'RW3-' + stamp;
  const route = origin + '/admin-dashboard/rewards';
  const api = origin + '/api/v1/rewards/admin/';
  async function login(role) {
    const page = await browser.newPage({ locale: 'ar-SA', viewport: { width: 1440, height: 950 } });
    const email = 'rw3_' + role + stamp + '@test.local';
    const password = 'Local!Rw3' + stamp;
    async function post(path, data) {
      const res = await page.request.post(origin + '/api/v1/auth/' + path, {
        headers: { 'X-CSRF-Token': await csrf(page) }, data,
      });
      assert.ok(res.ok(), path + ' ' + res.status());
    }
    await post('register', { name: 'تجربة المكافآت', email, password });
    if (role === 'admin') sql(`INSERT INTO user_roles(user_id, role) SELECT id, 'admin' FROM users WHERE email='${email}' ON CONFLICT DO NOTHING`);
    await post('login', { email, password });
    return { page, email };
  }
  const guest = await browser.newPage();
  assert.equal((await guest.request.get(api + 'campaigns?activity=recent')).status(), 401);
  await guest.close();
  const { page } = await login('admin');
  const student = await login('student');
  const grants = () => sql("SELECT bool_value FROM reward_runtime_settings WHERE key='new_grants_enabled'");
  assert.equal(grants(), 'f');
  const title = 'حملة التميز ' + stamp;
  const panel = page.getByTestId('rw3-admin');
  const button = name => panel.getByRole('button', { name, exact: true });
  const visible = text => expect(panel.getByText(text).first()).toBeVisible({ timeout: 45000 });
  await page.goto(origin + '/admin-dashboard');
  await page.locator('a[href="/admin-dashboard/rewards"]:visible').first().click({ timeout: 45000 });
  await expect(page).toHaveURL(route);
  await visible('منح النقاط الجديدة متوقف');
  await expect(page.locator('a[href="/admin-dashboard/rewards"]').first()).toBeVisible();
  const review = panel.getByRole('region', { name: 'مراجعة قواعد المكافآت' });
  await expect(review).toContainText('الإيقاف العام يسري');
  const rule = review.locator('details').filter({ hasText: 'attempt_finalized_90' }).first();
  await rule.locator('summary').click();
  await expect(rule.getByText('الحد الأدنى للدقة 90٪')).toBeVisible();
  await expect(rule.getByText('50 XP')).toBeVisible();
  await expect(rule.getByText('0 AP', { exact: true })).toBeVisible();
  await rule.locator('summary').click();
  await expect(rule.getByText('50 XP')).toBeHidden();
  const before = sql('SELECT count(*) FROM reward_ledger_entries');
  if (before === '0') await visible('لا توجد حركات مسجلة');
  await panel.getByLabel('اسم الحملة').fill('   ');
  await panel.getByLabel('رمز الحملة').fill(code);
  await panel.getByLabel('سقف الميزانية AP').fill('0');
  await button('معاينة المسودة').click();
  await visible('أدخل اسمًا');
  await panel.getByLabel('اسم الحملة').fill(title);
  await button('معاينة المسودة').click();
  await button('تعديل قبل الحفظ').click();
  await panel.getByLabel('سقف الميزانية AP').fill('٧٣١');
  await button('معاينة المسودة').click();
  const estimate = panel.locator('details').filter({ hasText: 'تقدير كفاية الميزانية' });
  await estimate.locator('summary').click();
  const people = estimate.getByLabel('عدد المشاركين المتوقع');
  const awards = estimate.getByLabel('أقصى مرات المنح للفرد');
  const points = estimate.getByLabel('نقاط AP لكل مرة');
  await people.fill('١٧');
  await awards.fill('١');
  await points.fill('٤٣');
  await expect(estimate).toContainText('المتبقي المتوقع 0 AP');
  await people.fill('18');
  await expect(estimate).toContainText('العجز المتوقع 43 AP');
  await points.fill('1.5');
  await expect(estimate).not.toContainText('العجز المتوقع');
  await expect(estimate).toContainText('أعدادًا صحيحة');
  await points.fill('0');
  await expect(estimate).toContainText('المتبقي المتوقع 731 AP');
  await awards.fill('3');
  await points.fill('7');
  await expect(estimate).toContainText('المتبقي المتوقع 353 AP');
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect(estimate).toHaveCSS('direction', 'rtl');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    if (process.env.RW3_SCREENSHOTS) {
      await estimate.screenshot({ path: path.join(process.env.RW3_SCREENSHOTS, 'estimate-' + width + '.png') });
    }
  }
  await estimate.locator('summary').click();
  console.log('PASS RW3 estimate Arabic input, exact cap, shortfall, invalid fraction, zero, repeats, RTL');
  const persisted = () => sql(`SELECT status, ap_cap FROM reward_campaigns c JOIN reward_budgets b ON b.campaign_id=c.id WHERE c.code='${code}'`);
  assert.equal(persisted(), '');
  await page.route('**/admin/campaigns', r => r.fulfill({ status: 503 }), { times: 1 });
  await button('حفظ المسودة').click();
  await visible('تعذر تأكيد الحفظ');
  assert.equal(persisted(), '');
  await button('حفظ المسودة').click();
  await visible('حُفظت المسودة');
  assert.equal(persisted(), 'draft|731');
  assert.equal(sql(`SELECT count(*) FROM audit_logs WHERE action='rewards.campaign.create' AND status='success' AND metadata->>'code'='${code}'`), '1');
  assert.equal(sql('SELECT count(*) FROM reward_ledger_entries'), before);
  // Two historical versions in draft state only. The latest references the saved campaign.
  sql(`INSERT INTO reward_rules(code,version,campaign_id,event_type,xp_amount,ap_amount,per_user_limit,status)
    SELECT '${code}',v.n,c.id,'FixtureEvent',0,7,3,'draft' FROM reward_campaigns c
    CROSS JOIN (VALUES (1),(2)) v(n) WHERE c.code='${code}'`);
  await page.reload();
  const versions = review.locator('details').filter({ hasText: code });
  await expect(versions).toHaveCount(2, { timeout: 30000 });
  await expect(versions.first().locator('summary')).toContainText('الإصدار 2 · مسودة');
  await versions.first().locator('summary').click();
  await expect(versions.first()).toContainText(title);
  await expect(versions.first()).toContainText('حد المستخدم · 3');
  await expect(versions.first().getByText('7 AP')).toBeVisible();
  assert.equal(sql('SELECT count(*) FROM reward_ledger_entries'), before);
  const campaign = panel.locator('article').filter({ hasText: title });
  await expect(campaign).toContainText('مسودة', { timeout: 30000 });
  await expect(campaign).toContainText('731');
  await page.route('**/admin/reconcile-budget/*', r => r.fulfill({ status: 503 }), { times: 1 });
  await campaign.getByRole('button').click();
  await expect(campaign).toContainText('تعذر فحص التسوية');
  await campaign.getByRole('button').click();
  await expect(campaign).toContainText('متطابقة');
  await expect(campaign).toContainText('المتبقي 731 AP');
  const bulk = button('فحص كل الميزانيات');
  await bulk.click();
  await visible('تحتاج مراجعة 0');
  await page.route('**/admin/reconcile-budgets', r => r.fulfill({ status: 503 }), { times: 1 });
  await bulk.click();
  await visible('تعذر فحص الميزانيات');
  await expect(panel.getByText(/آخر فحص/)).toHaveCount(0);
  // Disposable discrepancy: committed plus reserved equals the cap, with no AP grants.
  const testBudget = sql(`SELECT b.id FROM reward_budgets b JOIN reward_campaigns c ON c.id=b.campaign_id WHERE c.code='${code}'`);
  sql(`UPDATE reward_budgets SET ap_reserved=730,ap_spent=1 WHERE id='${testBudget}'`);
  await bulk.click();
  await visible('تحتاج مراجعة 1');
  await visible('فرق المصروف عن السجل 1 AP');
  await visible('المتبقي 0 AP');
  const single = (await (await page.request.get(api + 'reconcile-budget/' + testBudget)).json()).budgetReconciliation;
  const snapshot = await page.request.get(api + 'reconcile-budgets');
  assert.equal(snapshot.headers()['cache-control'], 'private, no-store');
  assert.deepEqual((await snapshot.json()).budgets.find(b => b.budgetId === testBudget), single);
  assert.equal(single.withinCap, true);
  assert.equal(single.consistent, false);
  assert.equal(single.budgetApReserved, 730);
  assert.equal(sql(`SELECT ap_reserved,ap_spent FROM reward_budgets WHERE id='${testBudget}'`), '730|1');
  sql(`UPDATE reward_budgets SET ap_reserved=0,ap_spent=0 WHERE id='${testBudget}'`);
  await bulk.click();
  await visible('تحتاج مراجعة 0');
  await panel.getByLabel('اسم الحملة').fill(title);
  await panel.getByLabel('رمز الحملة').fill(code);
  await panel.getByLabel('سقف الميزانية AP').fill('0');
  await button('معاينة المسودة').click();
  await visible('مستخدم بالفعل');
  await page.route('**/admin/campaigns?activity=recent', r => r.fulfill({ status: 503 }), { times: 1 });
  await button('تحديث القائمة').click();
  await visible('تعذر تحميل');
  await expect(campaign).toHaveCount(0);

  // Disposable historical rows only. No reward producer or grant is enabled.
  sql(`WITH a AS (
    INSERT INTO reward_accounts(subject_type,user_id,xp_balance,ap_available)
    SELECT 'user',id,31,9 FROM users WHERE email='${student.email}' RETURNING id
  ) INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key)
    SELECT a.id,v.currency,'adjustment',v.n,v.n,'fixture','${code}',v.currency||'${code}' FROM a CROSS JOIN (VALUES ('xp',31),('ap',9)) v(currency,n)`);
  await button('تحديث القائمة').click();
  await visible('31 XP');
  await visible('9 AP');
  const testAccount = sql(`SELECT a.id FROM reward_accounts a JOIN users u ON a.user_id=u.id WHERE u.email='${student.email}'`);
  const xp = panel.locator('article').filter({ hasText: '31 XP' }).filter({ hasText: testAccount }).first();
  await xp.getByRole('button', {name:'فحص تسوية الحساب',exact:true}).click();
  await expect(xp).toContainText('متطابقة');
  sql(`UPDATE reward_accounts SET ap_reserved=2,ap_spent=3,ap_reversed=4 WHERE id='${testAccount}'`);
  await xp.getByRole('button', {name:'فحص تسوية الحساب',exact:true}).click();
  await expect(xp).toContainText('AP المحجوز في الحساب 2 وفي السجل 0');
  await expect(xp).toContainText('AP المستبدل في الحساب 3 وفي السجل 0');
  await expect(xp).toContainText('AP المعكوس في الحساب 4 وفي السجل 0');
  sql(`UPDATE reward_accounts SET ap_reserved=0,ap_spent=0,ap_reversed=0 WHERE id='${testAccount}'`);
  await xp.getByRole('button', {name:'فحص تسوية الحساب',exact:true}).click();
  await expect(xp).toContainText('متطابقة');
  console.log('PASS RW3 single/bulk parity, exact cap, discrepancy details, retry, no writes');
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect(panel).toHaveCSS('direction', 'rtl');
    await expect(campaign).toBeVisible();
    const latest = review.locator('details').filter({ hasText: code }).first();
    if (!(await latest.evaluate(el => el.open))) await latest.locator('summary').click();
    await expect(latest.getByText('7 AP')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    if (process.env.RW3_SCREENSHOTS) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: path.join(process.env.RW3_SCREENSHOTS, 'admin-' + width + '.png') });
    }
    await button('معاينة المسودة').scrollIntoViewIfNeeded();
    await expect(button('معاينة المسودة')).toBeInViewport();
  }
  const forbidden = student.page;
  await forbidden.goto(route);
  await expect(forbidden.getByText('هذه اللوحة لمدير المنصة فقط.')).toBeVisible({ timeout: 30000 });
  await expect(forbidden.getByText('attempt_finalized_90', { exact: false })).toHaveCount(0);
  await expect(forbidden.locator('a[href="/admin-dashboard/rewards"]')).toHaveCount(0);
  await expect(forbidden.getByText(title, { exact: false })).toHaveCount(0);
  const account = sql(`SELECT a.id FROM reward_accounts a JOIN users u ON a.user_id=u.id WHERE u.email='${student.email}'`);
  const budget = sql(`SELECT b.id FROM reward_budgets b JOIN reward_campaigns c ON c.id=b.campaign_id WHERE c.code='${code}'`);
  for (const path of ['campaigns?activity=recent', 'settings/kill-switch', 'reconcile-budgets', 'reconcile/' + account, 'reconcile-budget/' + budget]) {
    assert.equal((await forbidden.request.get(api + path)).status(), 403);
  }
  assert.equal((await forbidden.request.post(api + 'campaigns', {
    headers: { 'X-CSRF-Token': await csrf(forbidden) }, data: { code: code + '-denied', title, status: 'draft', apCap: 0 },
  })).status(), 403);
  assert.equal((await page.request.post(api + 'campaigns', { data: {} })).status(), 403);
  assert.equal(grants(), 'f');
  await verifyAppeals(page, forbidden, await login('other'), origin, csrf, sql, account, code);
  const { verifyBudgetApproval } = await import('./rewards-rw3-budget-approval.mjs');
  await verifyBudgetApproval({ admin: page, student: forbidden, reviewer: await login('reviewer'), sql, csrf, origin, budget, code });
  console.log('PASS RW3 rule versions and conditions, admin draft, persisted budget, read-only reconciliation, errors, RTL 390/820/1440, student denial, CSRF');
}

async function verifyAppeals(admin, student, other, origin, csrf, sql, account, code) {
  const api = origin + '/api/v1/rewards/';
  const entry = currency => sql(`SELECT id FROM reward_ledger_entries WHERE account_id='${account}' AND currency='${currency}'`);
  const xp = entry('xp');
  const ap = entry('ap');
  const balances = () => sql(`SELECT xp_balance,ap_available,(SELECT count(*) FROM reward_ledger_entries WHERE account_id='${account}')
    FROM reward_accounts WHERE id='${account}'`);
  const before = balances();
  const studentBox = student.getByRole('region', { name: 'اعتراضاتي على الحركات' });
  const queue = admin.getByRole('region', { name: 'الاعتراضات بانتظار الرد' });
  const openHistory = async () => {
    await studentBox.getByRole('button', { name: /اعتراضاتي/ }).click({ timeout: 45000 });
    await expect(studentBox.getByRole('button', { name: 'تحديث الاعتراضات' })).toBeEnabled({ timeout: 15000 });
  };
  await student.goto(origin + '/achievements');
  await openHistory();
  await expect(student.getByTestId('rewards-ledger-card')).toContainText('يتبقى 969 XP');
  await studentBox.getByRole('combobox').selectOption(xp);
  await studentBox.getByLabel('سبب الاعتراض').fill(' ');
  await expect(studentBox.getByRole('button', { name: 'إرسال الاعتراض' })).toBeDisabled();
  await studentBox.getByRole('button', { name: 'إلغاء' }).click();
  await studentBox.getByRole('combobox').selectOption(xp);
  const reason = 'مراجعة حركة الخبرة ' + code;
  const reply = 'تمت مراجعة الحركة دون تغيير الرصيد';
  await studentBox.getByLabel('سبب الاعتراض').fill(reason);
  await student.route('**/rewards/appeals/' + xp, r => r.fulfill({ status: 503 }), { times: 1 });
  await studentBox.getByRole('button', { name: 'إرسال الاعتراض' }).click();
  await expect(studentBox.getByRole('alert')).toContainText('تعذر تأكيد الإرسال');
  await expect(studentBox.getByLabel('سبب الاعتراض')).toHaveValue(reason);
  await studentBox.getByRole('button', { name: 'إرسال الاعتراض' }).click();
  await expect(studentBox.getByText('بانتظار المراجعة')).toBeVisible({ timeout: 15000 });
  const id = sql(`SELECT id FROM reward_entry_appeals WHERE entry_id='${xp}'`);
  assert.ok(id);
  const post = async (page, route, text) => page.request.post(api + route, {
    headers: { 'X-CSRF-Token': await csrf(page) }, data: { text },
  });
  assert.equal((await post(student, 'appeals/' + xp, reason)).status(), 409);
  assert.equal((await post(other.page, 'appeals/' + xp, reason)).status(), 404);
  assert.deepEqual((await (await other.page.request.get(api + 'appeals')).json()).appeals, []);
  assert.equal((await student.request.get(api + 'admin/appeals')).status(), 403);
  assert.equal((await post(student, 'admin/appeals/' + id + '/reply', reply)).status(), 403);
  assert.equal((await student.request.post(api + 'appeals/' + ap, { data: { text: reason } })).status(), 403);
  assert.equal((await post(student, 'appeals/' + ap, 'x'.repeat(501))).status(), 400);
  await admin.reload();
  await queue.getByRole('button', { name: /بانتظار الرد/ }).click();
  const request = queue.locator('article').filter({ hasText: reason });
  await request.getByRole('button', { name: 'كتابة رد' }).click();
  await request.getByLabel('الرد على الطالب').fill(reply);
  for (const width of [390, 820, 1440]) {
    await admin.setViewportSize({ width, height: 900 });
    await expect(queue).toHaveCSS('direction', 'rtl');
    await expect.poll(() => admin.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await request.getByRole('button', { name: 'إرسال الرد' }).click();
  await expect(queue.getByText('تم إرسال الرد دون تعديل الرصيد.')).toBeVisible();
  await expect(request).toHaveCount(0);
  await queue.getByRole('button', { name: 'تحديث الاعتراضات' }).click();
  await student.reload();
  await openHistory();
  await expect(studentBox.getByText(reply, { exact: false })).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await student.setViewportSize({ width, height: 900 });
    await expect(studentBox).toHaveCSS('direction', 'rtl');
    await expect.poll(() => student.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  assert.equal((await post(student, 'appeals/' + ap, 'مراجعة الرصيد')).status(), 204);
  const second = sql(`SELECT id FROM reward_entry_appeals WHERE entry_id='${ap}'`);
  // The CSRF endpoint rotates the session token. Race the writes, not two token rotations.
  const replyToken = await csrf(admin);
  const results = await Promise.all(['رد أول', 'رد ثان'].map(text =>
    admin.request.post(api + 'admin/appeals/' + second + '/reply', {
      headers: { 'X-CSRF-Token': replyToken }, data: { text },
    })));
  assert.deepEqual(results.map(r => r.status()).sort(), [204, 404]);
  assert.equal(sql(`SELECT count(*) FROM audit_logs WHERE resource_type='reward_appeal' AND resource_id IN ('${id}','${second}') AND status='success'`), '4');
  assert.equal(balances(), before);
  assert.equal(sql("SELECT bool_value FROM reward_runtime_settings WHERE key='new_grants_enabled'"), 'f');
  console.log('PASS RW3 appeals owner isolation, CSRF, validation, duplicate, reload, concurrent reply, 4 audit events, unchanged balances');
}
