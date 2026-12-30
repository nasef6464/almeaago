import { expect, test } from '@playwright/test';

test.describe('Rewards RW3 ledger & badges on Achievements page', () => {
  test('renders server XP/AP balances, handles error retry, isolates account switch, and passes RTL 390/820/1440', async ({ page }) => {
    let activeUser = 'student-rw3-1';
    let rewardsAttempt = 0;
    let allowRewardsSuccess = false;
    let allowLearningSuccess = false;
    let learningReads = 0;
    let malformedLearning=false;

    await page.route('**/api/v1/auth/me', (route) => {
      if (activeUser === 'logged-out') {
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthorized' } }) });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: activeUser,
            name: activeUser === 'student-rw3-1' ? 'سلمان العتيبي' : 'طالب آخر',
            email: `${activeUser}@example.invalid`,
            roles: ['student'],
          },
          csrfToken: 'csrf-rw3',
        }),
      });
    });

    await page.route('**/api/v1/learning-progress/achievements', (route) => {
      learningReads++;
      if(!allowLearningSuccess)return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'summary unavailable'})});
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          summary: {
            completedLessons: activeUser === 'student-rw3-1' ? 2 : 0,
            completedQuizzes: 0,
            perfectQuizzes: 0,
            masteredSkills: 0,
            enrolledCourses: 0,
            activityCount: activeUser === 'student-rw3-1' ? 4 : 0,
            streakDays: 0,
            certificatesCount: 0,
            points: malformedLearning ? -1 : activeUser === 'student-rw3-1' ? 9999 : 0,
            level: 99,
            timeline: [],
          },
        }),
      });
    });

    await page.route('**/api/v1/rewards/me*', async (route) => {
      rewardsAttempt += 1;
      // Keep the outage active until the error is observed. Remounts and aborted
      // requests must not consume the only failing response before the assertion.
      if (!allowRewardsSuccess) {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'تعذر الاتصال بسجل المكافآت مؤقتاً' } }),
        });
      }
      if (activeUser === 'student-rw3-1') {
        return route.fulfill({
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
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          account: {
            id: 'acct-rw3-2',
            subjectType: 'user',
            userId: 'student-rw3-2',
            xpBalance: 0,
            apAvailable: 0,
            apPending: 0,
            apReserved: 0,
            apSpent: 0,
            apExpired: 0,
            apReversed: 0,
            levelCode: 'bronze',
            createdAt: '2026-12-09T06:00:00Z',
            updatedAt: '2026-12-09T06:00:00Z',
          },
          entries: [],
        }),
      });
    });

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
              ruleCode: 'lesson_qualified',
              minXp: 20,
              unlocked: activeUser === 'student-rw3-1',
            },
            {
              id: 'ach-2', code: 'xp_only', title: 'وسام الخبرة', badgeIcon: '⭐',
              description: 'حد الخبرة', minXp: 160, unlocked: false,
            },
          ],
        }),
      }),
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/achievements');

    // 1. Error & Retry state
    const card = page.getByTestId('rewards-ledger-card');
    const learningStatus=page.getByTestId('learning-progress-status');
    await expect(learningStatus.getByRole('alert')).toBeVisible();
    await expect(page.locator('[data-testid^="badge-card-"]')).toHaveCount(0);
    await expect(page.getByTestId('learning-progress-summary')).toContainText('غير متاح');
    for(const width of [390,820,1440]){
      await page.setViewportSize({width,height:900});
      await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    }
    await expect(card.getByRole('alert')).toContainText('تعذر الاتصال بسجل المكافآت مؤقتاً');
    const attemptsBeforeRetry = rewardsAttempt;
    expect(attemptsBeforeRetry).toBeGreaterThan(0);
    allowRewardsSuccess = true;
    await card.getByRole('button', { name: 'إعادة المحاولة' }).click();
    await expect.poll(() => rewardsAttempt).toBeGreaterThan(attemptsBeforeRetry);

    // 2. Loaded Student 1 state: new rewards ledger is isolated from legacy 9999 learning points,
    // while legacy royal_hundred progress badge retains its approved 1000-point threshold.
    await expect(card).toContainText('120');
    await expect(card).toContainText('يتبقى 40 XP');
    await expect(card).toContainText('30');
    await expect(card).toContainText('إتقان مهارة التناسب');
    await expect(card).toContainText('بداية التميز');
    await expect(card).not.toContainText('9999');
    await expect(page.locator('[data-testid^="badge-card-"]')).toHaveCount(0);
    expect(learningReads).toBe(1);
    allowLearningSuccess=true;
    await learningStatus.getByRole('button',{name:'إعادة المحاولة'}).click();
    await expect(page.locator('main')).toContainText('مؤشر التميز المتقدم (1000 نقطة تعلم)');
    await expect(page.locator('main')).toContainText('ليست أوسمة التميز المعتمدة');
    expect(learningReads).toBe(2);
    await expect(page.locator('main')).toContainText('9999 / 1000 نقطة');

    // 3. Responsive RTL check at 1440, 820, 390
    for (const width of [1440, 820, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflow).toBe(false);
    }

    // 4. Switch to Student 2 -> old Student 1 ledger/XP cleared, empty state shown
    activeUser = 'student-rw3-2';
    await page.goto('/achievements');
    await expect(card).not.toContainText('إتقان مهارة التناسب');
    await expect(card).toContainText('يتبقى 160 XP');
    await expect(card).toContainText('لا توجد حركات مسجلة بعد في سجل المكافآت');
    await expect(page.locator('main')).not.toContainText('9999');
    await expect(page.getByTestId('badge-card-royal_hundred')).toContainText('0 / 1000 نقطة تعلم');
    malformedLearning=true;
    await page.reload();
    await expect(learningStatus.getByRole('alert')).toBeVisible();
    await expect(page.locator('[data-testid^="badge-card-"]')).toHaveCount(0);
    await expect(card).toContainText('لا توجد حركات مسجلة بعد في سجل المكافآت');
    malformedLearning=false;
    await learningStatus.getByRole('button',{name:'إعادة المحاولة'}).click();
    await expect(page.getByTestId('badge-card-royal_hundred')).toContainText('0 / 1000 نقطة تعلم');
  });
});
