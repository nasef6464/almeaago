import { expect, test, type Page, type Route } from '@playwright/test';

const teacher = { id: 'teacher-1', name: 'معلم الدورة', email: 'teacher@example.com', role: 'teacher', roles: ['teacher'], status: 'active', emailVerified: true };
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const course = { id: 'course-1', pathId: 'path-1', subjectId: 'subject-1', title: 'دورة المعاينة قبل النشر', description: 'وصف الدورة', instructorName: 'معلم الدورة', durationMinutes: 60, level: 'beginner', ownerType: 'teacher', ownerUserId: 'teacher-1', ownerSchoolId: '', assignedTeacherId: '', workflowStatus: 'draft', isVisible: false, isPublished: false, revision: 1, updatedAt: '2026-12-17T00:00:00Z', presentation: { fakeStudentsCount: 987, fakeRating: 4.8 } };
const videoLesson = { id: 'lesson-video', pathId: 'path-1', subjectId: 'subject-1', title: 'درس فيديو تجريبي', description: 'وصف الدرس', type: 'video', durationSeconds: 300, workflowStatus: 'draft', isVisible: false, isLocked: false, ownerType: 'teacher', ownerUserId: 'teacher-1', ownerSchoolId: '', assignedTeacherId: '', revision: 1, updatedAt: '2026-12-17T00:00:00Z', contentText: JSON.stringify({ text: '<p>محتوى نصي للمعاينة</p>', interactiveQuestions: [{ id: 'q-1', timestamp: 45, rewatchTimestamp: 30, actionOnFail: 'continue', mustPass: false, inlineQuestion: { text: 'ما هو ناتج 2 + 2؟', imageAssetId: 'stem-fixture', imageAlt: 'رسم المعاينة', options: ['3', '4', 'C)', 'B)'], optionAssetIds: ['', 'choice-fixture', 'choice-fixture', 'choice-fixture'], correctOptionIndex: 1, learnerPresentation: { mathDirection: 'ltr', optionLabelStyle: 'latin', showOptionText: true } } }] }), videoUrl: 'https://youtu.be/dQw4w9WgXcQ', videoSource: 'youtube', meetingUrl: '', meetingAt: null, recordingUrl: '', joinInstructions: '', showRecording: false, createdBy: 'teacher-1', approvedBy: '', approvedAt: null, reviewerNotes: '', revenueSharePercentage: null, skillIds: ['skill-1'], assetIds: [], createdAt: '2026-12-17T00:00:00Z' };

async function setup(page: Page, status = 200) {
  await page.route('**/api/v1/media/assets/stem-fixture',route=>json(route,{asset:{id:'stem-fixture',publicUrl:'https://example.invalid/stem.svg',status:'active',mimeType:'image/svg+xml'}}));
  await page.route('https://example.invalid/stem.svg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><rect width="220" height="140" fill="white" stroke="black"/></svg>'}));
  await page.route('**/api/v1/media/assets/choice-fixture', route=>json(route,{asset:{id:'choice-fixture',publicUrl:'https://example.invalid/choice.svg',status:'active',mimeType:'image/svg+xml'}}));
  await page.route('https://example.invalid/choice.svg', route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><rect width="100" height="80" fill="white" stroke="black"/></svg>'}));
  await page.route('https://www.youtube.com/**',route=>route.abort());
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
  await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
  await expect.poll(()=>page.getByRole('img',{name:'رسم المعاينة'}).evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBe(240);
  await expect(page.getByRole('radio',{name:'C'}).locator('..').locator('.choice-fit-text')).toHaveCount(0);
  await expect(page.getByRole('radio',{name:'D'}).locator('..').locator('.choice-fit-text')).toHaveText('B)');
  const optionArt=page.getByRole('img',{name:'صورة الخيار B'});
  await expect(optionArt).toBeVisible();
  await expect.poll(()=>optionArt.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBe(120);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:844});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
    await expect(page.locator('.learner-stem-layout')).toHaveCSS('flex-direction',width===390?'column':'row');
  }
  await optionArt.click();
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
  await expect(page.getByRole('radio',{name:'B'})).toBeDisabled();
  expect(mutations).toEqual([]);
});

test('non-owner teacher preview is denied without preview content', async ({ page }) => {
  await setup(page, 403);
  await page.goto('/course-preview/course-1');
  await expect(page.getByRole('alert')).toContainText('هذا الإجراء غير متاح لحسابك حاليًا.');
  await expect(page.getByTestId('course-owner-preview-banner')).toHaveCount(0);
  await expect(page.getByTestId('course-owner-demo-stats')).toHaveCount(0);
});

test('owner preview keeps zero-time optional and projected required checkpoints read-only and reports malformed collection',async({page})=>{
  await setup(page);
  const mutations:string[]=[];
  page.on('request',request=>{if(new URL(request.url()).origin===new URL(page.url()).origin&&['POST','PUT','PATCH','DELETE'].includes(request.method()))mutations.push(request.url());});
  let malformed=false;
  await page.route(url=>url.pathname==='/api/v1/lessons/lesson-video',route=>json(route,{lesson:{...videoLesson,videoUrl:'',contentText:JSON.stringify({text:'شرح آمن',interactiveQuestions:malformed?[{id:'duplicate'},{id:'duplicate'}]:[{id:'optional'},{id:'required',timestamp:5,mustPass:true,inlineQuestion:{text:'معادلة $x^2$',options:['1','2'],pathCode:'TAH'}}]})}}));
  await page.goto('/course-preview/course-1');
  await expect(page.getByText('سؤال 1 — عند 0 ثانية (معاينة قراءة فقط)',{exact:true})).toBeVisible();
  await expect(page.getByText('سؤال 2 — عند 5 ثانية (معاينة قراءة فقط)',{exact:true})).toBeVisible();
  await expect(page.getByRole('radio',{name:'A'})).toBeDisabled();
  await expect(page.getByRole('radio',{name:'B'})).toBeDisabled();
  expect(mutations).toEqual([]);
  malformed=true;
  await page.reload();
  await expect(page.getByRole('alert').filter({hasText:'تعذر قراءة الأسئلة التفاعلية لهذا الدرس'})).toBeVisible();
  await expect(page.getByText('شرح آمن',{exact:true})).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(mutations).toEqual([]);
});
