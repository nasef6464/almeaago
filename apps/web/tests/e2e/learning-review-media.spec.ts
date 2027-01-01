import { expect, test, type Page, type Route } from '@playwright/test';

const student = {
  id: 'student-1', email: 'student@example.com', name: 'طالب', status: 'active',
  avatarUrl: '', emailVerified: true, role: 'student', roles: ['student'],
};
const question = {
  id: 'q-image', version: 2, type: 'mcq', text: 'اختر الشكل الصحيح',
  imageAssetId: 'img-question', imageAlt: 'صورة السؤال', optionsEmbeddedInImage: false,
  videoUrl: '', difficulty: 'easy',
  options: [{ index: 0, text: 'الخيار الأول', assetId: 'img-option' }, { index: 1, text: 'الخيار الثاني', assetId: '' }],
  correctOptionIndex: 0, explanation: 'شرح السؤال', hint: '', solvingStrategy: '',
};
const card = {
  cardId: 'card-image', questionId: 'q-image', questionVersion: 2, pathId: 'path-1',
  subjectId: 'subject-1', reviewType: 'saved_review', savedForReview: true,
  savedAt: '2026-10-28T00:00:00Z', hasMistake: false, nextReviewAt: '2026-10-28T00:00:00Z',
  skillIds: ['skill-1'], updatedAt: '2026-10-28T00:00:00Z',
};
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkmBbAwMDAxMDAwMDAAAAKogDqW4cpSgAAAABJRU5ErkJggg==', 'base64');

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}
async function mockStudent(page: Page) {
  await page.route('**/api/v1/auth/me', route => json(route, { user: student }));
  await page.route('**/api/v1/auth/csrf', route => json(route, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=core', route => json(route, {
    paths: [{ id: 'path-1', name: 'القدرات', code: 'QDR', sortOrder: 1 }],
    subjects: [{ id: 'subject-1', pathId: 'path-1', name: 'الكمي', code: 'QNT', sortOrder: 1 }],
  }));
  await page.route('**/api/v1/mastery/progress?**', route => json(route, { items: [], page: 1, limit: 8, hasMore: false }));
  await page.route('**/api/v1/mastery/next-action?**', route => json(route, { item: null }));
  await page.route('**/api/v1/mastery/readiness?**', route => json(route, { readiness: null }));
  await page.route('**/api/v1/mastery/goals?**', route => json(route, { items: [], page: 1, limit: 20, hasMore: false }));
  await page.route('https://cdn.example.test/**', route => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
}
async function mockMedia(page: Page, startUnavailable = false) {
  let attempts = 0;
  let unavailable = startUnavailable;
  await page.route('**/api/v1/media/assets/*', route => {
    attempts += 1;
    const id = route.request().url().split('/').pop() || '';
    // StrictMode may mount and abort a request twice. Keep the failure active
    // until the test explicitly recovers the provider, not for N requests.
    if (unavailable && id === 'img-question') {
      return json(route, { message: 'Media temporarily unavailable' }, 503);
    }
    return json(route, { asset: { id, publicUrl: `https://cdn.example.test/${id}.png`, status: 'active', mimeType: 'image/png' } });
  });
  return { calls: () => attempts, recover: () => { unavailable = false; } };
}

for (const width of [390, 820, 1440]) {
  test(`saved review renders canonical question and option media at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await mockStudent(page);
    const calls = await mockMedia(page);
    await page.route('**/api/v1/review/library?**', route => json(route, {
      items: [{ card, question }], page: 1, limit: 20, hasMore: false,
    }));
    await page.goto('/review?pathId=path-1&subjectId=subject-1&tab=saved');
    await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'صورة الخيار أ' })).toBeVisible();
    await expect(page.getByText('اختر الشكل الصحيح')).toBeVisible();
    await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
    expect(calls.calls()).toBeGreaterThanOrEqual(2);
    await page.getByRole('img', { name: 'صورة السؤال' }).scrollIntoViewIfNeeded();
    await expect.poll(() => page.getByRole('img', { name: 'صورة السؤال' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.getByRole('img', { name: 'صورة الخيار أ' }).scrollIntoViewIfNeeded();
    await expect.poll(() => page.getByRole('img', { name: 'صورة الخيار أ' }).evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/review-media-${width}.png`, fullPage: true });
  });
}

test('review practice displays embedded-option question image before answering', async ({ page }) => {
  await mockStudent(page);
  await mockMedia(page);
  await page.route('**/api/v1/review/practice?**', route => json(route, {
    items: [{ card, question: { ...question, optionsEmbeddedInImage: true } }],
    page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'أ', exact: true })).toBeVisible();
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
});

test('failed media lookup preserves review and retries without losing the question', async ({ page }) => {
  await mockStudent(page);
  const media = await mockMedia(page, true);
  await page.route('**/api/v1/review/library?**', route => json(route, {
    items: [{ card, question: { ...question, options: question.options.map(option => ({ ...option, assetId: '' })) } }],
    page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/review?pathId=path-1&subjectId=subject-1');
  await expect(page.getByText('تعذر تحميل صورة السؤال')).toBeVisible();
  await expect(page.getByText('اختر الشكل الصحيح')).toBeVisible();
  media.recover();
  await page.getByRole('button', { name: 'إعادة تحميل الصورة' }).click();
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
});


test('embedded-option review cards keep option labels when showOptionLabels is false', async ({ page }) => {
  await mockStudent(page);
  await mockMedia(page);
  const clippedQuestion = {
    ...question,
    optionsEmbeddedInImage: true,
    learnerPresentation: { showOptionLabels: false, showOptionText: false, optionLabelStyle: 'arabic', mathDirection: 'ltr' },
    options: ['أ', 'ب', 'ج', 'د'].map((label, index) => ({ index, text: 'نص مخفي ' + label, assetId: '' })),
  };
  await page.route('**/api/v1/review/library?**', route => json(route, {
    items: [{ card, question: clippedQuestion }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/review?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  for (const label of ['أ', 'ب', 'ج', 'د']) await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('نص مخفي أ')).toHaveCount(0);

  await page.route('**/api/v1/review/practice?**', route => json(route, {
    items: [{ card, question: clippedQuestion }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  for (const label of ['أ', 'ب', 'ج', 'د']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
  await expect(page.getByText('نص مخفي أ')).toHaveCount(0);
});


test('legacy embedded-option review cards keep their original Latin labels', async ({ page }) => {
  await mockStudent(page);
  await mockMedia(page);
  const legacyQuestion = {
    ...question,
    optionsEmbeddedInImage: true,
    learnerPresentation: undefined,
    options: ['a', 'b', 'c', 'd'].map((label, index) => ({ index, text: label, assetId: '' })),
  };
  await page.route('**/api/v1/review/library?**', route => json(route, {
    items: [{ card, question: legacyQuestion }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/dashboard?pathId=path-1&subjectId=subject-1&tab=review&mode=saved');
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  for (const label of ['A', 'B', 'C', 'D']) await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('a', { exact: true })).toHaveCount(0);

  await page.route('**/api/v1/review/practice?**', route => json(route, {
    items: [{ card, question: legacyQuestion }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  for (const label of ['A', 'B', 'C', 'D']) await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
  await expect(page.getByText('a', { exact: true })).toHaveCount(0);
});

test('flashcards render rich passage, question image and RTL math from learner presentation', async ({ page }) => {
  await mockStudent(page);
  await mockMedia(page);
  const richQuestion = {
    ...question,
    text: 'احسب $\\frac{1}{2} + \\sqrt{4}$ ثم اختر',
    passage: 'اقرأ القطعة: $x^2 + 1$',
    learnerPresentation: { optionLabelStyle: 'arabic' as const, mathDirection: 'rtl' as const },
    explanation: 'الشرح: $y^2$',
    options: [
      { index: 0, text: '$\\frac{1}{2}$', assetId: '' },
      { index: 1, text: '$\\sqrt{9}$', assetId: '' },
    ],
  };
  await page.route('**/api/v1/review/library?**', route => json(route, {
    items: [{ card, question: richQuestion }], page: 1, limit: 20, hasMore: false,
  }));
  await page.goto('/dashboard?tab=flashcards');
  await expect(page.getByRole('heading', { name: 'بطاقات التذكر الذكية' })).toBeVisible();
  const front = page.getByTestId('flashcard-question');
  await expect(front.getByRole('img', { name: 'صورة السؤال' })).toBeVisible();
  await expect(front.locator('.almeaa-rtl-math').first()).toBeVisible();
  await expect(front).toContainText('اقرأ القطعة');
  await expect(front).toContainText('احسب');
  await page.getByText('انقر للقلب', { exact: true }).click();
  const back = page.getByTestId('flashcard-answer');
  await expect(back).toBeVisible();
  await expect(back).toContainText('الشرح:');
  await expect(back.locator('.almeaa-rtl-math').first()).toBeVisible();
  await expect(back.getByText('أ', { exact: true })).toBeVisible();
});

const sparseReviewQuestion = {
  ...question, passage: 'قطعة الاختبار', correctOptionIndex: 3, explanation: 'شرح مؤجل',
  options: [{ index: 3, text: '$\\frac{١}{٢}$', assetId: 'img-option' }, { index: 1, text: 'البديل', assetId: '' }],
};
const sparseCard = {...card, pathCode:'QDR'};

test('saved review labels sparse stored indices by visible order and reveals only on request', async ({page})=>{
  await mockStudent(page); await mockMedia(page);
  await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:sparseCard,question:sparseReviewQuestion}],page:1,limit:20,hasMore:false}));
  await page.goto('/review?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByRole('img',{name:'صورة الخيار أ'})).toBeVisible();
  await expect(page.getByText('قطعة الاختبار')).toBeVisible();
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
  await page.getByRole('button',{name:'إظهار الحل'}).click();
  await expect(page.getByText('الإجابة الصحيحة')).toBeVisible();
  await expect(page.getByText('شرح مؤجل')).toBeVisible();
});

test('practice uses displayed labels but submits original index and reveals server result', async ({page})=>{
  await mockStudent(page); await mockMedia(page);
  const {correctOptionIndex: _key, explanation: _ex, hint: _hint, solvingStrategy: _strategy,...publicQuestion}=sparseReviewQuestion;
  let submitted:number|undefined;
  await page.route('**/api/v1/review/practice?**',route=>json(route,{items:[{card:sparseCard,question:publicQuestion}],page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/review/cards/*/answer',route=>{
    submitted=route.request().postDataJSON().selectedOptionIndex;
    return json(route,{result:{submissionId:'sub1',cardId:sparseCard.cardId,questionId:question.id,questionVersion:question.version,selectedOptionIndex:3,correct:true,evidenceType:'remediation',quality:4,correctOptionIndex:3,explanation:'شرح مؤجل',hint:'',solvingStrategy:'',reviewTypeAfter:'mastery_review',nextReviewAt:'2026-12-31T00:00:00Z'}});
  });
  await page.goto('/review/practice?pathId=path-1&subjectId=subject-1&tab=saved');
  await expect(page.getByText('الإجابة الصحيحة')).toHaveCount(0);
  await page.getByRole('button',{name:/صورة الخيار أ/}).click();
  await page.getByRole('button',{name:'تحقق وسجّل المراجعة'}).click();
  await expect(page.getByText('الإجابة الصحيحة')).toBeVisible();
  expect(submitted).toBe(3);
});

test('flashcard keyboard flip hides authored text and reveals artwork only on back',async({page})=>{
  await mockStudent(page); await mockMedia(page);
  let submitted:number|undefined;
  await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:sparseCard,question:{...sparseReviewQuestion,learnerPresentation:{showOptionText:false,showOptionLabels:false,mathDirection:'rtl'},options:[{index:3,text:'نص لا يظهر',assetId:'img-option'},{index:1,text:'بديل مخفي',assetId:''}]}}],page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/review/cards/*/answer',route=>{
    submitted=route.request().postDataJSON().selectedOptionIndex;
    return json(route,{result:{correct:true,correctOptionIndex:3}});
  });
  await page.goto('/dashboard?tab=flashcards');
  await expect(page.getByTestId('flashcard-question')).toBeVisible();
  await expect(page.getByRole('img',{name:'صورة الخيار أ'})).toHaveCount(0);
  const flip=page.getByRole('button',{name:'انقر للقلب'});
  await flip.focus(); await page.keyboard.press('Enter');
  await expect(flip).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Space');
  await expect(flip).toHaveAttribute('aria-pressed','false');
  await expect(page.getByTestId('flashcard-question')).toBeVisible();
  await page.keyboard.press('Enter');
  const back=page.getByTestId('flashcard-answer');
  await expect(back.getByRole('img',{name:'صورة الخيار أ'})).toBeVisible();
  await expect(back).toContainText('شرح مؤجل');
  await expect(back).not.toContainText('نص لا يظهر');
  await page.getByRole('button',{name:'أعرفها تماماً'}).click();
  await expect(page.getByText('أحسنت! أنهيت جلسة التذكر')).toBeVisible();
  expect(submitted).toBe(3);
});

for(const policy of [
  {pathCode:'NAFES',learnerPresentation:{optionLabels:['L0','L1','L2','L3'],showOptionText:false},labels:['L3','L1']},
  {pathCode:'TAH',learnerPresentation:{optionLabelStyle:'arabic'},labels:['D','B']},
]){
  test(`review retains original option identity for ${policy.pathCode} labels`,async({page})=>{
    await mockStudent(page);await mockMedia(page);
    await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:{...card,pathCode:policy.pathCode},question:{...sparseReviewQuestion,learnerPresentation:policy.learnerPresentation}}],page:1,limit:20,hasMore:false}));
    await page.goto('/review?pathId=path-1&subjectId=subject-1&tab=saved');
    await expect(page.getByRole('img',{name:`صورة الخيار ${policy.labels[0]}`})).toBeVisible();
    await expect(page.getByText(policy.labels[1],{exact:true})).toBeVisible();
    if(policy.pathCode==='NAFES') await expect(page.getByText('البديل',{exact:true})).toHaveCount(0);
  });
}

test('flashcard missing answer never fabricates a submission and can be skipped',async({page})=>{
  await mockStudent(page);await mockMedia(page);
  let submits=0;
  await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:sparseCard,question:{...sparseReviewQuestion,correctOptionIndex:9}}],page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/review/cards/*/answer',route=>{submits++;return json(route,{message:'unexpected'},400);});
  await page.goto('/dashboard?tab=flashcards');
  await expect(page.getByRole('button',{name:'أعرفها تماماً'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'أحتاج مراجعتها لاحقاً'})).toBeDisabled();
  await page.getByRole('button',{name:'انقر للقلب'}).click();
  await expect(page.getByTestId('flashcard-answer')).toContainText('تعذر عرض الإجابة');
  await expect(page.getByTestId('flashcard-answer').getByRole('img',{name:/صورة الخيار/})).toHaveCount(0);
  await page.getByRole('button',{name:'تجاوز البطاقة غير المكتملة'}).click();
  await expect(page.getByText('تجاوزت 1 بطاقة غير مكتملة دون تسجيل إجابة.')).toBeVisible();
  expect(submits).toBe(0);
});

test('flashcard failed save stays on same card and retries same submission key',async({page})=>{
  await mockStudent(page);await mockMedia(page);
  const keys:string[]=[];
  await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:sparseCard,question:sparseReviewQuestion}],page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/review/cards/*/answer',route=>{
    keys.push(route.request().postDataJSON().submissionKey);
    return keys.length===1 ? json(route,{message:'unavailable'},503) : json(route,{result:{correct:true,correctOptionIndex:3}});
  });
  await page.goto('/dashboard?tab=flashcards');
  await page.getByRole('button',{name:'أعرفها تماماً'}).click();
  await expect(page.getByRole('alert')).toContainText('تعذر تسجيل نتيجة البطاقة');
  await expect(page.getByTestId('flashcard-question')).toBeVisible();
  await expect(page.getByRole('button',{name:'أحتاج مراجعتها لاحقاً'})).toBeDisabled();
  await page.getByRole('button',{name:'أعرفها تماماً'}).click();
  await expect(page.getByText('أحسنت! أنهيت جلسة التذكر')).toBeVisible();
  expect(keys.length).toBe(2);expect(keys[0]).toBe(keys[1]);
});

test('flashcards refresh server due status before replay and do not submit future cards',async({page})=>{
  await mockStudent(page);await mockMedia(page);
  let saved=false, submissions=0;
  await page.route('**/api/v1/review/library?**',route=>json(route,{items:[{card:{...sparseCard,...(saved?{updatedAt:'2026-12-30T00:00:00Z',nextReviewAt:'2099-01-01T00:00:00Z'}:{})},question:sparseReviewQuestion}],page:1,limit:20,hasMore:false}));
  await page.route('**/api/v1/review/cards/*/answer',route=>{saved=true;submissions++;return json(route,{result:{correct:true,correctOptionIndex:3}});});
  await page.goto('/dashboard?tab=flashcards');
  await page.getByRole('button',{name:'أعرفها تماماً'}).click();
  await expect(page.getByText('أحسنت! أنهيت جلسة التذكر')).toBeVisible();
  await page.getByRole('button',{name:'إعادة الجلسة'}).click();
  await expect(page.getByText('هذه البطاقة ليست مستحقة الآن؛ يمكنك مراجعتها دون تسجيل نتيجة.')).toBeVisible();
  await page.getByRole('button',{name:'أعرفها تماماً'}).click();
  await expect(page.getByText('راجعت 1 بطاقة غير مستحقة دون تسجيل نتيجة.')).toBeVisible();
  expect(submissions).toBe(1);
});

test('flashcards distinguish failed load from empty and retry safely', async({page})=>{
  await mockStudent(page);await mockMedia(page);
  let available=false;
  await page.route('**/api/v1/review/library?**',route=>available?json(route,{items:[{card:sparseCard,question:sparseReviewQuestion}],page:1,limit:20,hasMore:false}):json(route,{message:'unavailable'},503));
  await page.goto('/dashboard?tab=flashcards');
  await expect(page.getByRole('alert')).toContainText('لا يمكن تأكيد أنها فارغة');
  await expect(page.getByText('لا توجد بطاقات تذكر حالياً')).toHaveCount(0);
  available=true;
  await page.getByRole('button',{name:'إعادة تحميل البطاقات'}).click();
  await expect(page.getByTestId('flashcard-question')).toBeVisible();
});

test('due flashcard without answer key grades server-side and reveals explanation only after submit', async ({ page }) => {
  await mockStudent(page); await mockMedia(page);
  const withheldQuestion = { ...sparseReviewQuestion, correctOptionIndex: undefined, explanation: '', hint: '', solvingStrategy: '', videoUrl: '' };
  let submittedOption: number | null = null;
  await page.route('**/api/v1/review/library?**', route => json(route, { items: [{ card: sparseCard, question: withheldQuestion }], page: 1, limit: 20, hasMore: false }));
  await page.route('**/api/v1/review/cards/*/answer', route => {
    submittedOption = route.request().postDataJSON().selectedOptionIndex;
    return json(route, { result: { correct: true, correctOptionIndex: 3, explanation: 'الشرح بعد التصحيح الخادمي' } });
  });
  await page.goto('/dashboard?tab=flashcards');
  await expect(page.getByText('الشرح بعد التصحيح الخادمي')).toHaveCount(0);
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'تحقق من إجابتي' }).click();
  await expect(page.getByTestId('flashcard-answer')).toContainText('إجابة صحيحة!');
  await expect(page.getByTestId('flashcard-answer')).toContainText('الشرح بعد التصحيح الخادمي');
  expect(submittedOption).toBe(3);
});
