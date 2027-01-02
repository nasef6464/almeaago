import { parseBankDraftCommand } from '../../src/features/assessment/bankDraftCommand';
import { expect, test, type Page, type Route } from '@playwright/test';

const admin = {
  id: 'admin-1',
  email: 'admin@example.com',
  name: 'مدير المنصة',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'admin',
  roles: ['admin'],
};

const student = {
  id: 'student-1',
  email: 'student@example.com',
  name: 'طالب',
  status: 'active',
  avatarUrl: '',
  emailVerified: true,
  role: 'student',
  roles: ['student'],
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}

async function auth(page: Page, user: typeof admin | typeof student) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user }));
  await page.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-token' }));
}

const gemini = {
  provider: 'gemini',
  enabled: true,
  model: 'gemini-2.5-flash',
  baseUrl: 'https://generativelanguage.googleapis.com',
  priority: 10,
  maxOutputTokens: 800,
  revision: 2,
  secretConfigured: true,
  health: {
    consecutiveFailures: 0,
    openUntil: null,
    lastError: '',
    lastSuccessAt: '2026-09-27T06:00:00Z',
    lastFailureAt: null,
    updatedAt: '2026-09-27T06:00:00Z',
  },
  createdAt: '2026-09-27T05:00:00Z',
  updatedAt: '2026-09-27T06:00:00Z',
};

test('AI admin edits non-secret routing policy and runs a provider health test', async ({ page }) => {
  await auth(page, admin);

  let updateBody: Record<string, unknown> | null = null;
  let updateCSRF = '';
  let testCSRF = '';

  await page.route('**/api/v1/ai/admin/providers', (route) =>
    json(route, { items: [gemini] }),
  );
  await page.route('**/api/v1/ai/admin/school-quotas?**', (route) =>
    json(route, { items: [], page: 1, limit: 100, hasMore: false }),
  );
  await page.route('**/api/v1/ai/admin/copilot/tools', (route) =>
    json(route, { tools: [] }),
  );
  await page.route('**/api/v1/ai/admin/interactions?**', (route) =>
    json(route, {
      items: [
        {
          id: 'interaction-1',
          userId: 'student-1',
          audience: 'student',
          endpoint: '/ai/question-assistant',
          capability: 'question_tutor',
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          status: 'success',
          usedFallback: false,
          cacheHit: false,
          questionId: 'question-1',
          questionVersion: 3,
          reviewCardId: 'card-1',
          promptVersion: 'question_tutor.v1',
          latencyMs: 140,
          inputTokens: 100,
          outputTokens: 20,
          totalTokens: 120,
          usageEstimated: false,
          responseLength: 80,
          errorCategory: '',
          metadata: { helpLevel: 'hint' },
          retentionUntil: '2026-10-27T06:00:00Z',
          createdAt: '2026-09-27T06:00:00Z',
        },
      ],
      page: 1,
      limit: 50,
      hasMore: false,
    }),
  );
  await page.route('**/api/v1/ai/admin/providers/gemini', async (route) => {
    expect(route.request().method()).toBe('PATCH');
    updateCSRF = route.request().headers()['x-csrf-token'] || '';
    updateBody = route.request().postDataJSON();
    return json(route, {
      provider: {
        ...gemini,
        ...(updateBody || {}),
        revision: 3,
      },
    });
  });
  await page.route('**/api/v1/ai/admin/providers/gemini/test', (route) => {
    expect(route.request().method()).toBe('POST');
    testCSRF = route.request().headers()['x-csrf-token'] || '';
    return json(route, {
      result: {
        text: 'OK',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        usage: { inputTokens: 4, outputTokens: 1, totalTokens: 5, cachedTokens: 0, estimated: false },
      },
    });
  });
  await page.route('**/api/v1/ai/admin/usage', (route) =>
    json(route, {
      usage: {
        today: { dayKey: '2026-09-28T00:00:00Z', scopeType: 'global', scopeId: '*', requestCount: 4, inputTokens: 80, outputTokens: 20, totalTokens: 100, cachedTokens: 10, fallbackCount: 0, errorCount: 0, updatedAt: '2026-09-28T08:00:00Z' },
        last24h: 4, fallback24h: 0, error24h: 0, cacheHit24h: 1, inputTokens24h: 80, outputTokens24h: 20, totalTokens24h: 100, cachedTokens24h: 10, byProvider: [],
      },
    }),
  );
  await page.route('**/api/v1/ai/admin/readiness', (route) =>
    json(route, {
      readiness: {
        checkedAt: '2026-09-28T08:00:00Z', status: 'ready', enabledProviders: 1, configuredProviders: 1, openCircuits: [],
        todayRequests: 4, globalDailyLimit: 800, userDailyLimit: 80, fallback24h: 0, error24h: 0,
        notes: ['Runtime configured لا يساوي live-provider certification؛ الدليل الحي يبقى deployment evidence منفصلًا.'],
      },
    }),
  );

  await page.goto('/admin-dashboard/ai');
  await expect(page.getByRole('heading', { name: 'إدارة المساعد الذكي' })).toBeVisible();
  await expect(page.getByText('Runtime configured',{exact:true})).toBeVisible();
  await expect(page.getByText('question_tutor')).toBeVisible();

  await page.getByLabel('حد إخراج Gemini').fill('900');
  await page.getByRole('button', { name: 'حفظ' }).click();

  await expect.poll(() => updateCSRF).toBe('csrf-token');
  expect(updateBody).toMatchObject({
    enabled: true,
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com',
    priority: 10,
    maxOutputTokens: 900,
    expectedRevision: 2,
  });
  expect(updateBody).not.toHaveProperty('apiKey');
  expect(updateBody).not.toHaveProperty('secret');

  await page.getByRole('button', { name: 'اختبار المزود' }).click();
  await expect.poll(() => testCSRF).toBe('csrf-token');
  await expect(page.getByText(/اختبار Gemini نجح/)).toBeVisible();
});

test('student question assistant sends only review-card help intent and displays AI response', async ({ page }) => {
  await auth(page, student);
  await page.setViewportSize({ width: 390, height: 844 });

  await page.route('**/api/v1/review/practice?**', (route) =>
    json(route, {
      items: [
        {
          card: {
            cardId: 'card-1',
            questionId: 'question-1',
            questionVersion: 3,
            pathId: 'path-1',
            subjectId: 'subject-1',
            reviewType: 'error_recovery',
            savedForReview: false,
            savedAt: null,
            hasMistake: true,
            nextReviewAt: '2026-09-27T03:10:00Z',
            skillIds: ['skill-1'],
            updatedAt: '2026-09-26T03:10:00Z',
          },
          question: {
            id: 'question-1',
            version: 3,
            type: 'mcq',
            text: 'ما ناتج ٢ + ٢؟',
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            videoUrl: '',
            difficulty: 'easy',
            options: [
              { index: 0, text: '٣', assetId: '' },
              { index: 1, text: '٤', assetId: '' },
            ],
          },
        },
      ],
      page: 1,
      limit: 20,
      hasMore: false,
    }),
  );

  let assistBody: Record<string, unknown> | null = null;
  let assistCSRF = '';
  await page.route('**/api/v1/ai/question-assistant', (route) => {
    expect(route.request().method()).toBe('POST');
    assistCSRF = route.request().headers()['x-csrf-token'] || '';
    assistBody = route.request().postDataJSON();
    return json(route, {
      result: {
        text: 'فكر في معنى الجمع قبل اختيار الإجابة.',
        helpLevel: 'hint',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        usedFallback: false,
        cacheHit: false,
        promptVersion: 'question_tutor.v1',
      },
    });
  });

  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=mistakes');

  await expect(page.getByText('السؤال 1 من 1')).toBeVisible();
  await expect(page.getByTestId('question-assistant')).toBeVisible();
  await page.getByRole('button', { name: 'تلميح', exact: true }).click();

  await expect.poll(() => assistCSRF).toBe('csrf-token');
  expect(assistBody).toEqual({
    reviewCardId: 'card-1',
    helpLevel: 'hint',
    message: '',
  });
  expect(assistBody).not.toHaveProperty('questionText');
  expect(assistBody).not.toHaveProperty('correctOptionIndex');
  expect(assistBody).not.toHaveProperty('studentHistory');

  await expect(page.getByText('AI · gemini')).toBeVisible();
  await expect(page.getByText('فكر في معنى الجمع قبل اختيار الإجابة.')).toBeVisible();
  await page.screenshot({ path: 'test-results/ai-question-assistant-mobile.png', fullPage: true });
});

test('admin bank command prepares distinct scoped drafts with no publish and no AI call',async({page})=>{
  await auth(page,admin);
  const pathId='test-path',subjectId='test-subject';
  await page.route('**/api/v1/taxonomy/bootstrap**',r=>json(r,{paths:[{id:pathId,code:'T',name:'قدرات'}],subjects:[{id:subjectId,pathId,code:'Q',name:'كمي'}]}));
  const bank={id:'blue',name:'البنك الأزرق',color:'blue',pathId,subjectId};
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[bank,{...bank,id:'similar',name:'بنك الازرق',color:'gray'}]}));
  let inBank=2;
  await page.route('**/api/v1/questions?**',r=>{
    const url=new URL(r.request().url());
    const useBank=url.searchParams.get('collectionId')===bank.id;
    return json(r,{items:useBank?[
      ...Array.from({length:inBank},(_,i)=>({id:`q-${i}`,questionCode:`Q-${i}`,currentVersion:1,pathId,subjectId,workflowStatus:'approved',ownerType:'platform',type:'mcq',text:`سؤال ${i}`})),
      {id:'outside',questionCode:'OUT',currentVersion:1,pathId,subjectId:'other',workflowStatus:'approved',ownerType:'platform',type:'mcq',text:'سؤال خارج النطاق'},
    ]:[],page:1,limit:100,hasMore:false});
  });
  let aiCalls=0, publish=0;
  const writes:Array<{code:string; ids:string[]}>= [];
  await page.route('**/api/v1/ai/chat',r=>{aiCalls++;return json(r,{text:'unexpected'});});
  await page.route('**/api/v1/assessments/*/{workflow,publication}',r=>{publish++;return json(r,{},500);});
  await page.route('**/api/v1/assessments**',r=>{
    const req=r.request(), path=new URL(req.url()).pathname;
    if(req.method()==='GET') return json(r,{items:[]});
    if(path!=='/api/v1/assessments' || req.method()!=='POST') {publish++;return json(r,{},500);}
    expect(req.headers()['x-csrf-token']).toBe('csrf-token');
    const data=req.postDataJSON();
    expect(data.version.presentation.questionBankCollectionIds).toEqual([bank.id]);
    writes.push({code:data.code,ids:data.questions.map((q:{questionId:string})=>q.questionId)});
    return json(r,{assessment:{...data,id:`saved-${writes.length}`,workflowStatus:'draft',currentVersion:1,revision:1,isPublished:false}},201);
  });
  await page.goto('/');
  await page.getByRole('button',{name:'فتح المساعد الذكي'}).click();
  const input=page.getByPlaceholder('اكتب سؤالك أو انطق بالميكروفون...');
  await input.fill('اعمل اختبارين من البنك الأزرق، كل اختبار ٣ أسئلة');
  await input.press('Enter');
  await page.getByRole('link',{name:'افتح مسودة من بنك الأسئلة'}).click();
  await expect(page.getByRole('heading',{name:'مسودة من بنك الأسئلة'})).toBeVisible();
  await expect(page.getByText('اختباران، 3 أسئلة لكل اختبار.')).toBeVisible();
  await page.getByLabel('مسار الاختبار').selectOption(pathId);
  await page.getByLabel('مادة الاختبار').selectOption(subjectId);
  await expect(page.getByText('يوجد أكثر من بنك بالاسم نفسه؛ اختر البنك المقصود.')).toBeVisible();
  const prepare=page.getByRole('button',{name:'جهّز المسودات للمراجعة'});
  await expect(prepare).toBeDisabled();
  await page.getByLabel('بنك مسودة المساعد').selectOption(bank.id);
  await prepare.click();
  await expect(page.getByText('البنك فيه 2 سؤال مؤهل من 6 مطلوب. لم تُجهّز أي مسودة.')).toBeVisible();
  expect(writes).toHaveLength(0);
  inBank=6;
  await prepare.click();
  await expect(page.getByText(/راجع المسودة 1 من 2/)).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByRole('button',{name:'حفظ المسودة الحالية',exact:true}).click();
  await expect(page.getByText(/راجع المسودة 2 من 2/)).toBeVisible();
  expect(writes).toHaveLength(1);
  await page.getByRole('button',{name:'حفظ المسودة الحالية',exact:true}).click();
  await expect(page.getByRole('heading',{name:'مركز الاختبارات'})).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0].code).not.toBe(writes[1].code);
  expect(new Set(writes.flatMap(w=>w.ids)).size).toBe(6);
  expect(writes.flatMap(w=>w.ids)).not.toContain('outside');
  expect(aiCalls).toBe(0);
  expect(publish).toBe(0);
});


test('bank command accepts named informal groups and rejects a wider or unclear request',()=>{
  expect(parseBankDraftCommand('جهّز لي اختبارين من «البنك الأزرق»، كل اختبار ١٢ سؤالًا')).toEqual({
    bankName:'الازرق',forms:2,count:12,usesDefaultCount:false,
  });
  expect(parseBankDraftCommand('اعمل لي اختبار من الأكثر تكرارًا')).toMatchObject({
    bankName:'الاكثر تكرارا',forms:1,count:10,usesDefaultCount:true,
  });
  expect(parseBankDraftCommand('اعمل ١٠ اختبارات من البنك الأزرق')).toBeNull();
  expect(parseBankDraftCommand('انشر اختبار من البنك الأزرق')).toBeNull();
  expect(parseBankDraftCommand('اعمل اختبارات من البنك الأزرق')).toBeNull();
});

test('student chat cannot prepare a draft from a bank command',async({page})=>{
  await auth(page,student);
  await page.route('**/api/v1/ai/chat',r=>json(r,{text:'رد الطالب العادي'}));
  await page.goto('/');
  await page.getByRole('button',{name:'فتح المساعد الذكي'}).click();
  const input=page.getByPlaceholder('اكتب سؤالك أو انطق بالميكروفون...');
  await input.fill('اعمل اختبار من البنك الأزرق');
  await input.press('Enter');
  await expect(page.getByText('رد الطالب العادي')).toBeVisible();
  await expect(page.getByRole('link',{name:'افتح مسودة من بنك الأسئلة'})).toHaveCount(0);
});

test('later tutor request does not forward the internal bank command',async({page})=>{
  await auth(page,admin);
  await page.route('**/api/v1/ai/chat',r=>{
    const data=r.request().postDataJSON();
    expect(data.message).toBe('اشرح الكسور');
    expect(JSON.stringify(data.history)).not.toContain('بنك خاص');
    return json(r,{text:'شرح الكسور'});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'فتح المساعد الذكي'}).click();
  const input=page.getByPlaceholder('اكتب سؤالك أو انطق بالميكروفون...');
  await input.fill('اعمل اختبار من بنك خاص');
  await input.press('Enter');
  await expect(page.getByRole('link',{name:'افتح مسودة من بنك الأسئلة'})).toBeVisible();
  await input.fill('اشرح الكسور');
  await input.press('Enter');
  await expect(page.getByText('شرح الكسور',{exact:true})).toBeVisible();
});

test('AI admin runs deterministic read and dry-run copilot tools with zero AI cost', async ({ page }) => {
  await auth(page, admin);
  let lastCopilotBody: Record<string, unknown> | null = null;
  await page.route('**/api/v1/ai/admin/providers', (route) => json(route, { items: [gemini] }));
  await page.route('**/api/v1/ai/admin/school-quotas?**', (route) => json(route, { items: [], page: 1, limit: 100, hasMore: false }));
  await page.route('**/api/v1/ai/admin/interactions?**', (route) => json(route, { items: [], total: 0, page: 1, limit: 50, hasMore: false }));
  await page.route('**/api/v1/ai/admin/usage', (route) => json(route, { usage: { today: { requestCount: 0, totalTokens: 0 }, last24h: 0, fallback24h: 0, error24h: 0, cacheHit24h: 0, byProvider: [] } }));
  await page.route('**/api/v1/ai/admin/readiness', (route) => json(route, { readiness: { status: 'ready', enabledProviders: 1, configuredProviders: 1, openCircuits: [], todayRequests: 0, globalDailyLimit: 200, userDailyLimit: 20, fallback24h: 0, error24h: 0, notes: [] } }));
  await page.route('**/api/v1/ai/admin/copilot/tools', (route) =>
    json(route, {
      tools: [
        { name: 'ops.readiness', mode: 'read', title: 'جاهزية التشغيل والتكاملات', description: 'فحص سريع', requiresApproval: false, zeroAiCost: true },
        { name: 'ai.circuit_breakers.dry_run_reset', mode: 'dry_run', title: 'معاينة إعادة ضبط قواطع الدوائر', description: 'معاينة بدون تنفيذ', requiresApproval: true, zeroAiCost: true },
      ],
    }),
  );
  await page.route('**/api/v1/ai/admin/copilot', (route) => {
    lastCopilotBody = route.request().postDataJSON() as Record<string, unknown>;
    return json(route, {
      result: {
        text: 'معاينة Dry-Run (دون تعديل): سيتم إعادة ضبط 1 مزودًا عند التأكيد الصريح.',
        provider: 'none',
        model: 'deterministic-tool',
        usedFallback: false,
        promptVersion: 'admin_copilot.v1',
        tool: 'ai.circuit_breakers.dry_run_reset',
        mode: 'dry_run',
        dryRun: true,
        toolData: { dryRun: true, mutatesState: false, affectedCount: 1 },
        readiness: { status: 'ready', enabledProviders: 1, configuredProviders: 1, openCircuits: [], todayRequests: 0, globalDailyLimit: 200, userDailyLimit: 20, fallback24h: 0, error24h: 0, notes: [] },
      },
    });
  });

  await page.goto('/admin-dashboard/ai');
  await expect(page.getByTestId('ai-copilot-tools')).toBeVisible();
  await page.getByRole('button', { name: /معاينة إعادة ضبط قواطع الدوائر/ }).click();

  await expect.poll(() => lastCopilotBody?.tool).toBe('ai.circuit_breakers.dry_run_reset');
  expect(lastCopilotBody?.dryRun).toBe(true);
  await expect(page.getByText('ai.circuit_breakers.dry_run_reset · Dry-Run (تكلفة AI = 0)')).toBeVisible();
  await expect(page.getByTestId('ai-copilot-tool-summary')).toContainText('mutatesState');
  await expect(page.getByTestId('ai-copilot-tool-summary')).toContainText('false');
});
