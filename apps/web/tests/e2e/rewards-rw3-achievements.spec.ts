import { expect, test } from '@playwright/test';

test.describe('Rewards RW3 ledger & badges on Achievements page', () => {
  test('renders server XP/AP balances, ledger movements, and badges across 390px and 1440px RTL', async ({ page }) => {
    await page.route('**/api/v1/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'student-rw3-1',
            name: 'سلمان العتيبي',
            email: 'salman@example.invalid',
            roles: ['student'],
          },
          csrfToken: 'csrf-rw3',
        }),
      }),
    );

    await page.route('**/api/v1/learning-progress/achievements', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          summary: {
            completedLessons: 2,
            completedQuizzes: 1,
            perfectQuizzes: 1,
            masteredSkills: 1,
            enrolledCourses: 1,
            activityCount: 4,
            streakDays: 3,
            certificatesCount: 0,
            points: 120,
            level: 1,
            timeline: [],
          },
        }),
      }),
    );

    await page.route('**/api/v1/rewards/me*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          account: {
            id: 'acct-rw3-1',
            subjectType: 'user',
            userId: 'student-rw3-1',
            xpBalance: 120,
            apAvailable: 30,
            apPending: 10,
            apReserved: 0,
            apSpent: 20,
            apExpired: 0,
            apReversed: 0,
            levelCode: 'bronze',
            createdAt: '2026-12-09T06:00:00Z',
            updatedAt: '2026-12-09T06:00:00Z',
          },
          entries: [
            {
              id: 'entry-1',
              accountId: 'acct-rw3-1',
              currency: 'xp',
              entryType: 'grant',
              amount: 100,
              signedDelta: 100,
              fundingSource: 'education',
              sourceEventType: 'SkillMasteryChanged',
              sourceEventId: 'sk-1',
              reason: 'إتقان مهارة التناسب',
              createdAt: '2026-12-09T06:00:00Z',
            },
          ],
        }),
      }),
    );

    await page.route('**/api/v1/rewards/achievements', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          achievements: [
            {
              id: 'ach-1',
              code: 'first_milestone',
              title: 'بداية التميز',
              description: 'إكمال أول نشاط تعليمي مؤهل في نظام المكافآت.',
              badgeIcon: '🚀',
              minXp: 20,
              unlocked: true,
              unlockedAt: '2026-12-09T06:00:00Z',
            },
          ],
        }),
      }),
    );

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/achievements');
      const card = page.getByTestId('rewards-ledger-card');
      await expect(card).toBeVisible();
      await expect(card).toContainText('120');
      await expect(card).toContainText('30');
      await expect(card).toContainText('إتقان مهارة التناسب');
      await expect(card).toContainText('بداية التميز');

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflow).toBe(false);
    }
  });
});
