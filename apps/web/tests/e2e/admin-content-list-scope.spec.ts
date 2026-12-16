import { expect, test, type Page, type Route } from '@playwright/test';

const admin = {
  id: 'admin-scope', email: 'admin@example.com', name: 'مدير المنصة',
  status: 'active', avatarUrl: '', emailVerified: true, role: 'admin', roles: ['admin'],
};

const course = {
  id: 'course-a', pathId: 'path-a', subjectId: 'subject-a', title: 'دورة المسار الأول',
  instructorName: 'فريق المنصة', durationMinutes: 60, level: 'beginner',
  ownerType: 'platform', ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '',
  workflowStatus: 'draft', isVisible: true, isPublished: false, revision: 1,
  updatedAt: '2026-10-29T10:00:00Z',
};
const lesson = {
  id: 'lesson-b', pathId: 'path-b', subjectId: 'subject-b', title: 'درس المسار الثاني',
  type: 'video', durationSeconds: 300, ownerType: 'platform', ownerUserId: '',
  ownerSchoolId: '', assignedTeacherId: '', workflowStatus: 'draft',
  isVisible: true, isLocked: false, revision: 1, updatedAt: '2026-10-29T10:00:00Z',
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function setup(page: Page) {
  await page.route('**/api/v1/auth/me', route => json(route, { user: admin }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf-admin' }));
  await page.route('**/api/v1/taxonomy/bootstrap**', route => json(route, {
    paths: [
      { id: 'path-a', code: 'A', name: 'المسار الأول', description: '', sortOrder: 1 },
      { id: 'path-b', code: 'B', name: 'المسار الثاني', description: '', sortOrder: 2 },
    ],
    subjects: [
      { id: 'subject-a', pathId: 'path-a', code: 'A1', name: 'المادة الأولى', sortOrder: 1 },
      { id: 'subject-b', pathId: 'path-b', code: 'B1', name: 'المادة الثانية', sortOrder: 1 },
    ],
  }));
  await page.route('**/api/v1/courses?**', route => json(route, {
    items: [course], page: 1, limit: 50, hasMore: false,
  }));
}

function visibleContentRows(page: Page) {
  return page.locator('tbody tr');
}

for (const width of [390, 820, 1440]) {
  test(`admin content does not count previous tab while new scope is pending at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    let requested!: () => void;
    const lessonRequested = new Promise<void>(resolve => { requested = resolve; });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/lessons?**', async route => {
      requested();
      await gate;
      await json(route, { items: [lesson], page: 1, limit: 50, hasMore: false }).catch(() => {});
    });

    await page.goto('/admin-dashboard/content');
    await expect(page.getByText(course.title)).toBeVisible();
    await expect(visibleContentRows(page)).toHaveCount(1);
    // Same mocked admin actor/data at each RTL viewport; Go-side evidence only.
    await page.screenshot({ path: `test-results/admin-content-courses-${width}.png`, fullPage: true });

    await page.getByRole('button', { name: 'الدروس', exact: true }).click();
    await lessonRequested;
    // A slow list request must not make a previous course look like a lesson.
    await expect(visibleContentRows(page)).toHaveCount(0);
    await expect(page.getByText(course.title)).toHaveCount(0);
    release();
    await expect(page.getByText(lesson.title)).toBeVisible();
    await expect(visibleContentRows(page)).toHaveCount(1);
    await page.screenshot({ path: `test-results/admin-content-lessons-${width}.png`, fullPage: true });
  });

  test(`admin content clears previous scope when the next list fails at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.route('**/api/v1/library?**', route => json(route, { message: 'تعذر تحميل المكتبة' }, 503));
    await page.goto('/admin-dashboard/content');
    await expect(page.getByText(course.title)).toBeVisible();

    await page.getByRole('button', { name: 'المكتبة', exact: true }).click();
    await expect(page.getByText('تعذر تحميل المكتبة')).toBeVisible();
    await expect(visibleContentRows(page)).toHaveCount(0);
    await expect(page.getByText(course.title)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'تعديل / المنهج' })).toHaveCount(0);
  });
}

for (const width of [390, 820, 1440]) {
  test(`admin content path change does not retain prior path counts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.unroute('**/api/v1/courses?**');

    let requested!: () => void;
    const pathBRequested = new Promise<void>(resolve => { requested = resolve; });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/v1/courses?**', async route => {
      const path = new URL(route.request().url()).searchParams.get('pathId');
      if (path === 'path-b') {
        requested();
        await gate;
        await json(route, {
          items: [{ ...course, id: 'course-b', pathId: 'path-b', subjectId: 'subject-b', title: 'دورة المسار الثاني' }],
          page: 1, limit: 50, hasMore: false,
        }).catch(() => {});
        return;
      }
      await json(route, { items: [course], page: 1, limit: 50, hasMore: false });
    });

    await page.goto('/admin-dashboard/content');
    await expect(page.getByText(course.title)).toBeVisible();
    await page.locator('select').first().selectOption('path-b');
    await pathBRequested;
    await expect(visibleContentRows(page)).toHaveCount(0);
    await expect(page.getByText(course.title)).toHaveCount(0);
    release();
    await expect(page.getByText('دورة المسار الثاني')).toBeVisible();
    await expect(page.getByText(course.title)).toHaveCount(0);
    await expect(visibleContentRows(page)).toHaveCount(1);
  });
}

for (const width of [390, 820, 1440]) {
  test(`failed course mutation keeps its error in the originating tab at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.route('**/api/v1/courses/course-a/workflow', route =>
      json(route, { message: 'تعارض تعديل الدورة' }, 409));
    await page.route('**/api/v1/lessons?**', route =>
      json(route, { items: [lesson], page: 1, limit: 50, hasMore: false }));

    await page.goto('/admin-dashboard/content');
    await expect(page.getByText(course.title)).toBeVisible();
    await page.getByRole('button', { name: 'إرسال للمراجعة' }).click();
    await expect(page.getByText('تعارض تعديل الدورة')).toBeVisible();
    // Failed writes must not remove the draft or show their error in another list.
    await expect(page.getByText(course.title)).toBeVisible();
    await page.getByRole('button', { name: 'الدروس', exact: true }).click();
    await expect(page.getByText(lesson.title)).toBeVisible();
    await expect(page.getByText('تعارض تعديل الدورة')).toHaveCount(0);
  });
}


for (const width of [390, 820, 1440]) {
  test(`typing a new search immediately hides stale course actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setup(page);
    await page.unroute('**/api/v1/courses?**');

    await page.route('**/api/v1/courses?**', async route => {
      const search = new URL(route.request().url()).searchParams.get('search');
      if (search === 'ثاني') {
        await json(route, {
          items: [{ ...course, id: 'course-new', title: 'دورة بحث جديدة' }],
          page: 1, limit: 50, hasMore: false,
        }).catch(() => {});
        return;
      }
      await json(route, { items: [course], page: 1, limit: 50, hasMore: false });
    });

    await page.goto('/admin-dashboard/content');
    await expect(page.getByText(course.title)).toBeVisible();
    await expect(visibleContentRows(page)).toHaveCount(1);

    // Freeze timers so the 280ms debounce cannot mask a stale-row regression.
    await page.clock.pauseAt(new Date('2026-10-30T09:20:00Z'));
    await page.getByPlaceholder('ابحث في الدورات...').fill('ثاني');
    expect(await visibleContentRows(page).count()).toBe(0);
    expect(await page.getByRole('button', { name: 'تعديل / المنهج' }).count()).toBe(0);

    await page.clock.resume();
    await expect(page.getByText('دورة بحث جديدة')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(course.title)).toHaveCount(0);
  });
}


test('admin review advances each content source and reports partial failures', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 900 });
  await setup(page);
  await page.unroute('**/api/v1/courses?**');
  const seen: Record<string, number[]> = { courses: [], lessons: [], library: [] };
  let failLibrary = false;
  const courseRows = Array.from({ length: 51 }, (_, i) => ({
    ...course, id: `review-course-${i + 1}`, title: `دورة مراجعة ${i + 1}`,
    workflowStatus: 'pending_review',
  }));
  const lessonRows = [{ ...lesson, id: 'review-lesson-1', title: 'درس مراجعة واحد', workflowStatus: 'pending_review' }];
  const libraryRows = Array.from({ length: 51 }, (_, i) => ({
    id: `review-library-${i + 1}`, title: `مكتبة مراجعة ${i + 1}`,
    pathId: 'path-a', subjectId: 'subject-a', itemType: 'document',
    workflowStatus: 'pending_review', isVisible: true, isLocked: false,
    ownerType: 'platform', revision: 1, updatedAt: '2026-12-09T10:00:00Z',
  }));
  const fixtures = { courses: courseRows, lessons: lessonRows, library: libraryRows };
  for (const kind of ['courses', 'lessons', 'library'] as const) {
    await page.route(url => url.pathname === `/api/v1/${kind}`, async route => {
      const params = new URL(route.request().url()).searchParams;
      const number = Number(params.get('page') || '1');
      const limit = Number(params.get('limit') || '50');
      expect(params.get('workflowStatus')).toBe('pending_review');
      seen[kind].push(number);
      if (kind === 'library' && failLibrary) return json(route, { message: 'تعذر تحميل المكتبة للمراجعة' }, 503);
      const rows = fixtures[kind];
      return json(route, { items: rows.slice((number - 1) * limit, number * limit), page: number, limit, hasMore: number * limit < rows.length });
    });
  }
  await page.route('**/api/v1/questions?**', route => json(route, { items: [], page: 1, limit: 50, hasMore: false }));
  await page.goto('/admin-dashboard/content?tab=review');
  await expect(page.getByText('دورة مراجعة 1', { exact: true })).toBeVisible();
  await expect(page.getByText('درس مراجعة واحد', { exact: true })).toBeVisible();
  await expect(page.getByText('مكتبة مراجعة 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'التالي' }).click();
  await expect(page.getByText('دورة مراجعة 51', { exact: true })).toBeVisible();
  await expect(page.getByText('مكتبة مراجعة 51', { exact: true })).toBeVisible();
  await expect(page.getByText('دورة مراجعة 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('درس مراجعة واحد', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'التالي' })).toBeDisabled();
  for (const kind of ['courses', 'lessons', 'library'] as const) expect(seen[kind]).toContain(2);
  await page.getByRole('button', { name: 'السابق' }).click();
  await expect(page.getByText('دورة مراجعة 1', { exact: true })).toBeVisible();
  failLibrary = true;
  await page.getByRole('button', { name: 'تحديث' }).click();
  await expect(page.getByText('تعذر تحميل المكتبة للمراجعة', { exact: true })).toBeVisible();
  await expect(page.getByText('لا توجد عناصر بانتظار المراجعة.', { exact: true })).toHaveCount(0);
  await expect(page.getByText('دورة مراجعة 1', { exact: true })).toHaveCount(0);
  failLibrary = false;
  await page.getByRole('button', { name: 'تحديث' }).click();
  await expect(page.getByText('دورة مراجعة 1', { exact: true })).toBeVisible();
});

test('browser history restores courses when the admin content URL has no tab', async ({ page }) => {
  await setup(page);
  const pendingCourse = {
    ...course, id: 'review-history-course', title: 'دورة بانتظار الاعتماد', workflowStatus: 'pending_review',
  };
  const list = (items: unknown[]) => ({ items, page: 1, limit: 50, hasMore: false });
  await page.route('**/api/v1/courses?**', route => {
    const workflow = new URL(route.request().url()).searchParams.get('workflowStatus');
    return json(route, list(workflow === 'pending_review' ? [pendingCourse] : [course]));
  });
  await page.route('**/api/v1/lessons?**', route => json(route, list([])));
  await page.route('**/api/v1/library?**', route => json(route, list([])));
  await page.route('**/api/v1/questions?**', route => json(route, list([])));

  await page.goto('/admin-dashboard/content');
  await expect(page.getByText(course.title, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'اعتماد المحتوى', exact: true }).click();
  await expect(page).toHaveURL(/\/admin-dashboard\/content\?tab=review$/);
  await expect(page.getByText(pendingCourse.title, { exact: true })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/\/admin-dashboard\/content$/);
  await expect(page.getByText(course.title, { exact: true })).toBeVisible();
  await expect(page.getByText(pendingCourse.title, { exact: true })).toHaveCount(0);

  await page.goForward();
  await expect(page).toHaveURL(/\/admin-dashboard\/content\?tab=review$/);
  await expect(page.getByText(pendingCourse.title, { exact: true })).toBeVisible();
});
