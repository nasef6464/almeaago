import assert from 'node:assert/strict';
import { expect } from '@playwright/test';

// Invoked only by the isolated RW3 runner with synthetic users and a saved draft.
export async function verifyBudgetApproval({ admin, student, reviewer, sql, csrf, origin, budget, code }) {
  const api = origin + '/api/v1/rewards/';
  const list = api + 'finance/budgets';
  const approve = list + '/' + budget + '/approve';
  const page = reviewer.page;
  const reviewerId = sql(`SELECT id FROM users WHERE email='${reviewer.email}'`);
  const creator = sql(`SELECT created_by FROM reward_campaigns WHERE code='${code}'`);
  const state = () => sql(`SELECT status,ap_reserved,ap_spent FROM reward_budgets b JOIN reward_campaigns c ON c.id=b.campaign_id WHERE b.id='${budget}'`);
  const ledger = () => sql('SELECT count(*) FROM reward_ledger_entries');
  const count = ledger();
  const send = async (actor, data) => actor.request.post(approve, {
    headers: { 'X-CSRF-Token': await csrf(actor) }, data,
  });
  const original = { revision: 1, apCap: 731 };
  for (const actor of [admin, student, page]) {
    assert.equal((await actor.request.get(list)).status(), 403);
    assert.equal((await send(actor, original)).status(), 403);
  }
  const box = page.getByRole('region', { name: 'المراجعة المالية للمكافآت' });
  await page.goto(origin + '/achievements');
  await expect(page.getByTestId('rewards-ledger-card')).toContainText('AP المتاح', { timeout: 30000 });
  await expect(box).toHaveCount(0);
  // Explicit fixture assignments. The creator still cannot approve their own budget.
  sql(`INSERT INTO reward_budget_reviewers(user_id,assigned_by) VALUES
    ('${reviewerId}','${creator}'), ('${creator}','${reviewerId}')`);
  assert.equal((await send(admin, original)).status(), 403);
  assert.ok(!(await (await admin.request.get(list)).json()).budgets.some(b => b.budgetId === budget));
  assert.equal((await page.request.get(api + 'admin/campaigns?activity=recent')).status(), 403);
  assert.equal((await page.request.get(api + 'admin/appeals')).status(), 403);
  assert.equal((await page.request.post(approve, { data: original })).status(), 403);
  assert.equal((await send(page, { ...original, apCap: 999 })).status(), 409);
  assert.equal((await send(page, { ...original, reviewerId: creator })).status(), 400);
  const response = await page.request.get(list);
  assert.equal(response.headers()['cache-control'], 'private, no-store');
  const row = (await response.json()).budgets.find(b => b.budgetId === budget);
  assert.deepEqual(Object.keys(row).sort(), ['apCap', 'budgetId', 'code', 'revision', 'title']);
  await page.reload();
  const load = box.getByRole('button', { name: 'تحميل الميزانيات المعلّقة' });
  await load.click({ timeout: 30000 });
  const item = box.locator('article').filter({ hasText: code });
  const review = item.getByRole('button', { name: 'مراجعة السقف' });
  const confirm = item.getByRole('button', { name: /تأكيد اعتماد/ });
  await review.click();
  await item.getByRole('button', { name: 'إلغاء' }).click();
  await review.click();
  sql(`UPDATE reward_budget_reviewers SET revoked_at=now() WHERE user_id='${reviewerId}'`);
  await confirm.click();
  await expect(box.getByRole('alert')).toContainText('لا يمكن اعتماد');
  await expect(item).toHaveCount(0);
  sql(`UPDATE reward_budget_reviewers SET revoked_at=NULL WHERE user_id='${reviewerId}'`);
  await load.click();
  await review.click();
  sql(`UPDATE reward_budgets SET revision=revision+1 WHERE id='${budget}'`);
  await confirm.click();
  await expect(box.getByRole('alert')).toContainText('تغيّرت الميزانية');
  assert.equal(sql(`SELECT count(*) FROM reward_budget_approvals WHERE budget_id='${budget}'`), '0');
  await load.click();
  await expect(item).toContainText('الإصدار 2');
  await review.click();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 950 });
    await expect(box).toHaveCSS('direction', 'rtl');
    await expect(confirm).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await confirm.click();
  await expect(box.getByRole('status')).toContainText('تم اعتماد سقف الميزانية');
  await page.reload();
  await load.click();
  await expect(load).toBeEnabled();
  await expect(item).toHaveCount(0);
  assert.equal((await send(page, { ...original, revision: 2 })).status(), 409);
  assert.equal(sql(`SELECT revision,ap_cap,reviewer_id FROM reward_budget_approvals WHERE budget_id='${budget}'`), '2|731|' + reviewerId);
  assert.equal(sql(`SELECT count(*) FROM audit_logs WHERE action='rewards.budget.approve' AND resource_id='${budget}' AND status='success'`), '1');
  await admin.reload();
  const campaign = admin.getByTestId('rw3-admin').locator('article').filter({ hasText: code });
  await expect(campaign).toContainText('اعتُمد سقف هذه الميزانية', { timeout: 30000 });
  assert.equal(state(), 'draft|0|0');
  assert.equal(ledger(), count);
  assert.equal(sql("SELECT bool_value FROM reward_runtime_settings WHERE key='new_grants_enabled'"), 'f');
  console.log('PASS RW3 finance opt-in, self denial, revocation, stale revision, CSRF, audit, duplicate, RTL, no activation');
}
