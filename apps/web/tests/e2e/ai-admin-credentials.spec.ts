import { expect, test, type Route } from '@playwright/test';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('AI admin manages provider keys with masked keyHint and never retains plaintext key', async ({ page }) => {
  let creds: Array<Record<string, unknown>> = [];
  let lastPatch: Record<string, unknown> | null = null;
  let lastPatchCsrf = '';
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
  await page.route('**/api/v1/ai/admin/school-quotas', (r) => json(r, { items: [] }));
  await page.route('**/api/v1/ai/admin/copilot/tools', (r) => json(r, { tools: [] }));

  await page.route('**/api/v1/ai/admin/providers/gemini/credentials', async (r) => {
    if (r.request().method() === 'GET') return json(r, { items: creds });
    const body = r.request().postDataJSON() as { label: string; apiKey: string; priority: number };
    const created = {
      id: '11111111-1111-1111-1111-111111111111',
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
    creds = [created];
    return json(r, { credential: created }, 201);
  });
  await page.route('**/api/v1/ai/admin/providers/gemini/credentials/11111111-1111-1111-1111-111111111111', async (r) => {
    if (r.request().method() === 'DELETE') {
      creds = [];
      return json(r, { deleted: true });
    }
    const patch = r.request().postDataJSON() as { label: string; priority: number; enabled: boolean; resetFailures?: boolean; expectedUpdatedAt?: string };
    lastPatch = patch;
    lastPatchCsrf = r.request().headers()['x-csrf-token'] || '';
    creds = creds.map((row) => ({
      ...row,
      label: patch.label,
      priority: patch.priority,
      enabled: patch.enabled,
      ...(patch.resetFailures ? { failureCount: 0, lastError: '', cooldownUntil: null } : {}),
    }));
    return json(r, { credential: creds[0] });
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

  await page.getByLabel('اسم مفتاح جديد Gemini').fill('أساسي');
  await page.getByLabel('مفتاح API جديد Gemini').fill(secret);
  await page.getByLabel('أولوية مفتاح جديد Gemini').fill('10');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();

  await expect(page.getByText('…9876', { exact: true })).toBeVisible();
  await expect(page.getByText('فترة تهدئة', { exact: true })).toBeVisible();
  await expect(page.getByLabel('مفتاح API جديد Gemini')).toHaveValue('');
  expect(await page.content()).not.toContain(secret);

  // Dirty draft edits must NOT be sent when clicking "تصفير الأعطال".
  await page.getByLabel('تعديل اسم …9876').fill('مسودة غير محفوظة');
  await page.getByRole('button', { name: 'تصفير الأعطال', exact: true }).click();
  await expect(page.getByText('أخطاء: 0', { exact: true })).toBeVisible();
  await expect(page.getByText('فترة تهدئة', { exact: true })).toBeHidden();
  expect(lastPatchCsrf).toBe('csrf-test');
  expect(lastPatch).toMatchObject({ label: 'أساسي', priority: 10, enabled: true, resetFailures: true, expectedUpdatedAt: '2026-12-26T00:00:00Z' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'حذف', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد الحذف', exact: true }).click();
  await expect(page.getByText('…9876')).toHaveCount(0);
});
