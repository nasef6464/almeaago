import { expect, test, type Route } from '@playwright/test';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('AI admin manages provider keys with masked keyHint and never retains plaintext key', async ({ page }) => {
  let creds: Array<Record<string, unknown>> = [];
  let lastPatch: Record<string, unknown> | null = null;
  let lastPatchCsrf = '';
  const createIds: string[] = [];
  let failedBeforeCommit = false;
  let conflictOnce = true;
  const secret = 'AIzaSy-never-leak-this-9876';

  await page.route('**/api/v1/auth/me', (r) => json(r, {
    user: { id: 'admin-1', email: 'admin@example.invalid', name: 'مدير المنصة', role: 'admin', roles: ['admin'], status: 'active', emailVerified: true },
  }));
  await page.route('**/api/v1/auth/csrf', (r) => json(r, { csrfToken: 'csrf-test' }));
  await page.route('**/api/v1/ai/admin/providers', (r) => json(r, {
    items: [{
      provider: 'gemini', enabled: true, model: 'gemini-3.1-flash-lite', baseUrl: 'https://generativelanguage.googleapis.com',
      priority: 1, maxOutputTokens: 500, revision: 1, secretConfigured: creds.length > 0,
      health: { consecutiveFailures: 0, openUntil: null, lastError: '', lastSuccessAt: null, lastFailureAt: null, updatedAt: '2026-12-26T00:00:00Z' },
      createdAt: '2026-12-26T00:00:00Z', updatedAt: '2026-12-26T00:00:00Z',
    }],
  }));
  await page.route('**/api/v1/ai/admin/interactions**', (r) => json(r, { items: [], page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/ai/admin/usage', (r) => json(r, {
    usage: { today: { requestCount: 0, totalTokens: 0 }, last24h: 0, fallback24h: 0, error24h: 0, byProvider: [] },
  }));
  await page.route('**/api/v1/ai/admin/readiness', (r) => json(r, {
    readiness: { checkedAt: '2026-12-26T00:00:00Z', status: 'ready', enabledProviders: 1, configuredProviders: creds.length > 0 ? 1 : 0, openCircuits: [], todayRequests: 0, globalDailyLimit: 800, userDailyLimit: 80, fallback24h: 0, error24h: 0, notes: [] },
  }));
  await page.route('**/api/v1/ai/admin/school-quotas?*', (r) => json(r, { items: [], page: 1, limit: 100, hasMore: false }));
  await page.route('**/api/v1/ai/admin/copilot/tools', (r) => json(r, { tools: [] }));

  await page.route('**/api/v1/ai/admin/providers/gemini/credentials', async (r) => {
    if (r.request().method() === 'GET') return json(r, { items: creds });
    const body = r.request().postDataJSON() as { label: string; apiKey: string; priority: number; requestId: string };
    createIds.push(body.requestId);
    if (!failedBeforeCommit) { failedBeforeCommit = true; return r.abort('failed'); }
    const created = {
      id: body.requestId,
      provider: 'gemini',
      label: body.label,
      keyHint: `…${body.apiKey.slice(-4)}`,
      priority: body.priority,
      enabled: true,
      failureCount: 2,
      lastError: 'provider_http_429',
      cooldownUntil: '2099-01-01T00:00:00Z',
      lastUsedAt: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      createdAt: '2026-12-26T00:00:00Z',
      updatedAt: '2026-12-26T00:00:00Z',
    };
    creds = [created, { ...created, id: '22222222-2222-4222-8222-222222222222', label: 'ثانوي', keyHint: '…2222', failureCount: 0, cooldownUntil: null }];
    return r.abort('failed'); // Committed successfully, response lost.
  });
  await page.route('**/api/v1/ai/admin/providers/gemini/credentials/*', async (r) => {
    const id = r.request().url().split('/').pop();
    if (r.request().method() === 'DELETE') {
      creds = creds.filter(row => row.id !== id);
      return json(r, { deleted: true });
    }
    const patch = r.request().postDataJSON() as { label: string; priority: number; enabled: boolean; resetFailures?: boolean; expectedUpdatedAt?: string };
    lastPatch = patch;
    lastPatchCsrf = r.request().headers()['x-csrf-token'] || '';
    if (!patch.resetFailures && conflictOnce) {
      conflictOnce = false;
      creds = creds.map(row => row.id === id ? { ...row, updatedAt: '2026-12-26T02:00:00Z', priority: 50 } : row);
      return json(r, { message: 'conflict' }, 409);
    }
    if (patch.expectedUpdatedAt !== creds.find(row => row.id === id)?.updatedAt) return json(r, { message: 'conflict' }, 409);
    creds = creds.map((row) => row.id === id ? ({
      ...row,
      label: patch.label,
      priority: patch.priority,
      enabled: patch.enabled,
      ...(patch.resetFailures ? { failureCount: 0, lastError: '', cooldownUntil: null } : {}),
      updatedAt: new Date(Date.parse(String(row.updatedAt)) + 3_600_000).toISOString().replace('.000Z', 'Z'),
    }) : row);
    return json(r, { credential: creds.find(row => row.id === id) });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin-dashboard/ai');
  await page.getByTestId('toggle-keys-gemini').click();
  await expect(page.getByTestId('keys-panel-gemini')).toBeVisible();

  await page.getByLabel('اسم مفتاح جديد Gemini').fill('أساسي');
  await page.getByLabel('مفتاح API جديد Gemini').fill('short');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await expect(page.getByText('يجب ألا يقل المفتاح عن 8 أحرف وألا يحتوي على مسافات.')).toBeVisible();

  // Collapsing panel must clear typed secret from state.
  await page.getByLabel('مفتاح API جديد Gemini').fill(secret);
  await page.getByTestId('toggle-keys-gemini').click();
  await page.getByTestId('toggle-keys-gemini').click();
  await expect(page.getByLabel('مفتاح API جديد Gemini')).toHaveValue('');

  await page.getByLabel('موديل Gemini').fill('unsaved-model');
  await page.getByLabel('اسم مفتاح جديد Gemini').fill('أساسي');
  await page.getByLabel('مفتاح API جديد Gemini').fill(secret);
  await page.getByLabel('أولوية مفتاح جديد Gemini').fill('10');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();

  await expect(page.getByText('تعذر تأكيد الإضافة.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('مفتاح API جديد Gemini')).toHaveValue('');
  await page.getByLabel('مفتاح API جديد Gemini').fill(secret);
  await page.getByRole('button', { name: 'إعادة محاولة الطلب نفسه', exact: true }).click();
  await expect(page.getByText('…9876', { exact: true })).toBeVisible();
  expect(createIds).toHaveLength(2);
  expect(createIds[0]).toBe(createIds[1]);
  await expect(page.getByLabel('موديل Gemini')).toHaveValue('unsaved-model');
  await expect(page.getByText('فترة تهدئة', { exact: true })).toBeVisible();
  await expect(page.getByLabel('مفتاح API جديد Gemini')).toHaveValue('');
  expect(await page.content()).not.toContain(secret);

  // Dirty draft edits must NOT be sent when clicking "تصفير الأعطال".
  await page.getByLabel('تعديل اسم …9876').fill('مسودة غير محفوظة');
  await page.getByLabel('تعديل اسم …2222').fill('مسودة ثانية');
  const first = page.getByTestId('cred-row-' + createIds[0]);
  await first.getByRole('button', { name: 'تصفير الأعطال', exact: true }).click();
  await expect(first.getByText('أخطاء: 0', { exact: true })).toBeVisible();
  await expect(page.getByText('فترة تهدئة', { exact: true })).toBeHidden();
  await expect(page.getByLabel('تعديل اسم …9876')).toHaveValue('مسودة غير محفوظة');
  expect(lastPatchCsrf).toBe('csrf-test');
  expect(lastPatch).toMatchObject({ label: 'أساسي', priority: 10, enabled: true, resetFailures: true, expectedUpdatedAt: '2026-12-26T00:00:00Z' });

  await expect(page.getByLabel('تعديل اسم …2222')).toHaveValue('مسودة ثانية');
  await first.getByRole('button', {name:'حفظ', exact:true}).click();
  await expect(page.getByText('تغيّر المفتاح.', {exact:false})).toBeVisible();
  await expect(page.getByLabel('تعديل اسم …9876')).toHaveValue('مسودة غير محفوظة');
  await expect(page.getByLabel('تعديل أولوية …9876')).toHaveValue('50');
  await first.getByRole('button', {name:'حفظ', exact:true}).click();
  await expect(page.getByText('تم حفظ تعديلات المفتاح.')).toBeVisible();
  expect(lastPatch).toMatchObject({ label: 'مسودة غير محفوظة', priority: 50, expectedUpdatedAt: '2026-12-26T02:00:00Z' });
  await expect(page.getByLabel('تعديل اسم …2222')).toHaveValue('مسودة ثانية');
  // A stale row draft must not gain authority from resetting the freshly loaded persisted row.
  const second = page.getByTestId('cred-row-22222222-2222-4222-8222-222222222222');
  creds = creds.map(row => row.id === '22222222-2222-4222-8222-222222222222'
    ? { ...row, label: 'اسم مدير آخر', priority: 20, failureCount: 5, updatedAt: '2026-12-26T01:00:00Z' } : row);
  await page.getByTestId('toggle-keys-gemini').click();
  await page.getByTestId('toggle-keys-gemini').click();
  await expect(second.getByText('أخطاء: 5', { exact: true })).toBeVisible();
  await second.getByRole('button', { name: 'تصفير الأعطال', exact: true }).click();
  await expect(second.getByText('أخطاء: 0', { exact: true })).toBeVisible();
  expect(lastPatch).toMatchObject({ label: 'اسم مدير آخر', priority: 20, expectedUpdatedAt: '2026-12-26T01:00:00Z', resetFailures: true });
  await expect(page.getByLabel('تعديل اسم …2222')).toHaveValue('مسودة ثانية');
  await second.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByText('تغيّر المفتاح.', { exact: false })).toBeVisible();
  expect(lastPatch).toMatchObject({ expectedUpdatedAt: '2026-12-26T00:00:00Z', resetFailures: false });
  expect(creds.find(row => row.id === '22222222-2222-4222-8222-222222222222')?.label).toBe('اسم مدير آخر');
  await expect(page.getByLabel('تعديل اسم …2222')).toHaveValue('مسودة ثانية');
  await second.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByText('تم حفظ تعديلات المفتاح.')).toBeVisible();
  expect(lastPatch).toMatchObject({ label: 'مسودة ثانية', priority: 20, expectedUpdatedAt: '2026-12-26T02:00:00Z' });

  await page.setViewportSize({ width: 820, height: 1180 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await first.getByRole('button', { name: 'حذف', exact: true }).click();
  await first.getByRole('button', { name: 'تأكيد الحذف', exact: true }).click();
  await expect(page.getByText('…9876')).toHaveCount(0);
});
