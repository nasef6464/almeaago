import { expect, test, type Page, type Route } from '@playwright/test';

const teacher = { id: 'teacher-1', name: 'معلم الدورة', email: 'teacher@example.com', role: 'teacher', roles: ['teacher'], status: 'active', emailVerified: true };
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const course = { id: 'course-1', pathId: 'path-1', subjectId: 'subject-1', title: 'دورة المعاينة قبل النشر', description: 'وصف الدورة', instructorName: 'معلم الدورة', durationMinutes: 60, level: 'beginner', ownerType: 'teacher', ownerUserId: 'teacher-1', ownerSchoolId: '', assignedTeacherId: '', workflowStatus: 'draft', isVisible: false, isPublished: false, revision: 1, updatedAt: '2026-12-17T00:00:00Z', presentation: { fakeStudentsCount: 987, fakeRating: 4.8 } };
const videoLesson = { id: 'lesson-video', pathId: 'path-1', subjectId: 'subject-1', title: 'درس فيديو تجريبي', description: 'وصف الدرس', type: 'video', durationSeconds: 300, workflowStatus: 'draft', isVisible: false, isLocked: false, ownerType: 'teacher', ownerUserId: 'teacher-1', ownerSchoolId: '', assignedTeacherId: '', revision: 1, updatedAt: '2026-12-17T00:00:00Z', contentText: JSON.stringify({ text: '<p>محتوى نصي للمعاينة</p>', interactiveQuestions: [{ id: 'q-1', timestamp: 45, rewatchTimestamp: 30, actionOnFail: 'continue', mustPass: false, inlineQuestion: { text: 'ما هو ناتج 2 + 2؟', options: ['3', '4'], correctOptionIndex: 1 } }] }), videoUrl: 'https://youtu.be/dQw4w9WgXcQ', videoSource: 'youtube', meetingUrl: '', meetingAt: null, recordingUrl: '', joinInstructions: '', showRecording: false, createdBy: 'teacher-1', approvedBy: '', approvedAt: null, reviewerNotes: '', revenueSharePercentage: null, skillIds: ['skill-1'], assetIds: [], createdAt: '2026-12-17T00:00:00Z' };

async function setup(page: Page, status = 200) {
  await page.route('**/api/v1/auth/me', route => json(route, { user: teacher }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf-preview' }));
  await page.route(url => url.pathname === '/api/v1/courses/course-1', route => status === 200 ? json(route, { course }) : json(route, { message: 'Forbidden' }, status));
  await page.route(url => url.pathname === '/api/v1/courses/course-1/modules', route => json(route, { modules: [{ id: 'module-1', courseId: 'course-1', title: 'الوحدة الأولى', description: '', sortOrder: 1, status: 'active', lessons: [{ lessonId: 'lesson-video', sortOrder: 1, isPreview: false }], createdAt: '2026-12-17T00:00:00Z', updatedAt: '2026-12-17T00:00:00Z' }] }));
  await page.route(url => url.pathname === '/api/v1/lessons/lesson-video', route => json(route, { lesson: videoLesson }));
}

test('teacher previews own draft course read-only with real lesson content and no writes', async ({ page }) => {
  await setup(page);
  const mutations: string[] = [];
  page.on('request', request => {
    // Product writes only: embedded YouTube players also POST their own stats to youtube.com.
    if (new URL(request.url()).origin === new URL(page.url()).origin && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
      mutations.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.goto('/course-preview/course-1');
  await expect(page.getByTestId('course-owner-preview-banner')).toContainText('معاينة للقراءة فقط');
  await expect(page.getByTestId('course-owner-demo-stats')).toContainText('بيانات تجريبية للمعاينة فقط');
  await expect(page.getByTestId('course-owner-demo-stats')).toContainText('987');
  await expect(page.getByRole('heading', { name: 'دورة المعاينة قبل النشر', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /درس فيديو تجريبي/ })).toBeVisible();
  await expect(page.getByText('ما هو ناتج 2 + 2؟')).toBeVisible();
  await expect(page.getByText('محتوى نصي للمعاينة')).toBeVisible();
  expect(mutations).toEqual([]);
});

test('non-owner teacher preview is denied without preview content', async ({ page }) => {
  await setup(page, 403);
  await page.goto('/course-preview/course-1');
  await expect(page.getByRole('alert')).toContainText('هذا الإجراء غير متاح لحسابك حاليًا.');
  await expect(page.getByTestId('course-owner-preview-banner')).toHaveCount(0);
  await expect(page.getByTestId('course-owner-demo-stats')).toHaveCount(0);
});
