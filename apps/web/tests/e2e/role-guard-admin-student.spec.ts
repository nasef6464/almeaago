import { expect, test, type Page } from '@playwright/test';

// Route-guard contract for the two panels that previously rendered without
// RequireRole: the platform-admin dashboard (/admin-dashboard/*) and the
// student dashboard (/dashboard). Synthetic auth only; every API response
// is fulfilled locally and no real account or data is touched.
//
// The seven guard personas are student / teacher / supervisor /
// school_admin / parent / trainer / admin. Trainer is a persona of the
// teacher role (scope is resolved server-side), so its session payload is a
// teacher payload; both must be denied by these two panels.
const PERSONAS = [
  { name: 'guest', role: null, home: null },
  { name: 'student', role: 'student', home: '/dashboard' },
  { name: 'teacher', role: 'teacher', home: '/school-teacher-dashboard' },
  { name: 'trainer', role: 'teacher', home: '/school-teacher-dashboard' },
  { name: 'supervisor', role: 'supervisor', home: '/supervisor-dashboard' },
  { name: 'school_admin', role: 'school_admin', home: '/school-director-dashboard' },
  { name: 'parent', role: 'parent', home: '/parent-dashboard' },
  { name: 'admin', role: 'admin', home: '/admin-dashboard' },
] as const;

async function mockSession(page: Page, role: string | null) {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/v1/auth/me') {
      if (!role) {
        return route.fulfill({ status: 401, json: { error: { message: 'unauthenticated' } } });
      }
      return route.fulfill({
        json: {
          user: {
            id: `${role}-1`,
            email: `${role}@example.com`,
            name: 'حساب اختبار',
            status: 'active',
            avatarUrl: '',
            emailVerified: true,
            role,
            roles: [role],
          },
        },
      });
    }
    return route.fulfill({
      json: {
        items: [],
        paths: [],
        subjects: [],
        skills: [],
        levels: [],
        announcements: [],
        ads: [],
        articles: [],
        children: [],
        summary: { streakDays: 0 },
        total: 0,
        page: 1,
        limit: 20,
        hasMore: false,
      },
    });
  });
}

for (const width of [390, 1440]) {
  for (const persona of PERSONAS) {
    test(`admin panel guard: ${persona.name} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await mockSession(page, persona.role);
      await page.goto('/admin-dashboard');
      if (persona.role === 'admin') {
        await expect(page.getByTestId('admin-dashboard-sidebar').first()).toBeAttached();
        await expect(page.getByText('هذه الصفحة مخصصة لمدير المنصة.')).toHaveCount(0);
      } else if (!persona.role) {
        await expect(page).toHaveURL(/\/login\?returnTo=%2Fadmin-dashboard$/);
        await expect(page.getByTestId('admin-dashboard-sidebar')).toHaveCount(0);
      } else {
        await expect(page.getByText('هذه الصفحة مخصصة لمدير المنصة.')).toBeVisible();
        await expect(page.getByTestId('admin-dashboard-sidebar')).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'الذهاب إلى لوحتي' })).toHaveAttribute(
          'href',
          persona.home!,
        );
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
    });

    test(`student panel guard: ${persona.name} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await mockSession(page, persona.role);
      await page.goto('/dashboard');
      if (persona.role === 'student') {
        await expect(page.getByRole('heading', { name: /مرحباً يا بطل/ })).toBeVisible();
        await expect(page.getByText('هذه الصفحة مخصصة للطالب.')).toHaveCount(0);
      } else if (!persona.role) {
        await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard$/);
        await expect(page.getByRole('heading', { name: /مرحباً يا بطل/ })).toHaveCount(0);
      } else {
        await expect(page.getByText('هذه الصفحة مخصصة للطالب.')).toBeVisible();
        await expect(page.getByRole('heading', { name: /مرحباً يا بطل/ })).toHaveCount(0);
        await expect(page.getByRole('link', { name: 'الذهاب إلى لوحتي' })).toHaveAttribute(
          'href',
          persona.home!,
        );
      }
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        .toBe(true);
    });
  }
}
