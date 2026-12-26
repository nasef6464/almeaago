import {expect, test, type Page} from '@playwright/test';

const user={id:'image-student',name:'طالب',email:'student@example.invalid',role:'student',roles:['student'],status:'active'};
const imageQuestion={id:'q1',version:1,sectionId:'',sortOrder:0,points:1,type:'mcq',text:'نص مخصص للذكاء الاصطناعي',passage:'قطعة مخصصة للذكاء الاصطناعي',imageAssetId:'',imageUrl:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="80"/%3E',imageAlt:'صورة السؤال',optionsEmbeddedInImage:true,learnerPresentation:{optionLabelStyle:'latin',showOptionText:true,showOptionLabels:false},options:[{index:0,text:'نص اختيار سري',assetId:''},{index:1,text:'نص اختيار آخر',assetId:''}]};
const customLabelQuestion={...imageQuestion,text:'سؤال تسميات مخصصة',passage:'',imageAssetId:'',imageUrl:'',imageAlt:'',optionsEmbeddedInImage:false,learnerPresentation:{optionLabelStyle:'latin',showOptionText:true,showOptionLabels:true,optionLabels:['تسمية-صفر','تسمية-واحد','تسمية-اثنان'],mathDirection:'ltr'},options:[{index:2,text:'نص الخيار ج',assetId:''},{index:0,text:'نص الخيار أ',assetId:''},{index:1,text:'نص الخيار ب',assetId:''}]};
const result={attemptId:'attempt-1',score:100,totalQuestions:1,correctAnswers:1,wrongAnswers:0,unanswered:0,passed:true,timeSpentSeconds:1,finalizedAt:'2026-11-13T00:00:00Z'};
async function auth(page:Page){
  await page.route('**/api/v1/auth/me',r=>r.fulfill({json:{user}}));
  await page.route('**/api/v1/auth/csrf',r=>r.fulfill({json:{csrfToken:'test-csrf'}}));
}
async function noHiddenText(page:Page){
  await expect(page.getByText('نص مخصص للذكاء الاصطناعي')).toHaveCount(0);
  await expect(page.getByText('قطعة مخصصة للذكاء الاصطناعي')).toHaveCount(0);
  await expect(page.getByText('نص اختيار سري')).toHaveCount(0);
  await expect(page.getByRole('img',{name:'صورة السؤال'})).toBeVisible();
}

test('image attempt displays image and labels only',async({page})=>{
  await auth(page);
  await page.route('**/api/v1/assessments/a1/attempts',r=>r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,questions:[imageQuestion],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  await noHiddenText(page);
  await expect(page.getByRole('button',{name:'A',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'B',exact:true})).toBeVisible();
});

test('image review displays image and labels only',async({page})=>{
  await auth(page);
  await page.route('**/api/v1/assessment-attempts/attempt-1/review',r=>r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions:[{...imageQuestion,questionId:'q1',questionVersion:1,selectedOptionIndex:0,correctOptionIndex:0,answered:true,correct:true,markedForReview:false,timeSpentSeconds:1}]}}}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await noHiddenText(page);
  await expect(page.getByText('A',{exact:true})).toBeVisible();
  await expect(page.getByText('B',{exact:true})).toBeVisible();
});

test('public barcode displays image and labels only',async({page})=>{
  await page.route('**/api/v1/public-assessments/testcode/start',r=>r.fulfill({json:{attempt:{id:'public-1',title:'اختبار',attemptNumber:1,status:'in_progress',questions:[imageQuestion],optionLayout:'auto'}},status:201}));
  await page.goto('/barcode-test/testcode',{waitUntil:'domcontentloaded'});
  await noHiddenText(page);
  await expect(page.getByRole('button',{name:'A',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'B',exact:true})).toBeVisible();
});

test('public barcode respects question numbering and legacy image labels',async({page})=>{
  const hidden={...imageQuestion,id:'hidden',learnerPresentation:{...imageQuestion.learnerPresentation,showQuestionNumber:false,questionNumber:'999'}};
  const numbered={...imageQuestion,id:'numbered',learnerPresentation:{...imageQuestion.learnerPresentation,showQuestionNumber:true,questionNumber:'42'}};
  const legacy={...imageQuestion,id:'legacy',learnerPresentation:undefined,options:[{index:0,text:'A',assetId:''},{index:1,text:'',assetId:''}]};
  await page.route('**/api/v1/public-assessments/numbered/start',r=>r.fulfill({json:{attempt:{id:'public-1',title:'اختبار',attemptNumber:1,status:'in_progress',questions:[hidden,numbered,legacy],optionLayout:'auto'}},status:201}));
  await page.goto('/barcode-test/numbered',{waitUntil:'domcontentloaded'});
  const cards=page.locator('article');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0).locator('h2')).toHaveCount(0);
  await expect(cards.nth(0).getByText('999',{exact:true})).toHaveCount(0);
  await expect(cards.nth(1).locator('h2')).toHaveText('42.');
  await expect(cards.nth(2).getByRole('button',{name:'A',exact:true})).toBeVisible();
  await expect(cards.nth(2).getByRole('button',{name:'B',exact:true})).toBeVisible();
  await expect(page.getByText('نص مخصص للذكاء الاصطناعي')).toHaveCount(0);
  await expect(page.getByText('نص اختيار سري')).toHaveCount(0);
  await expect(page.getByRole('img',{name:'صورة السؤال'})).toHaveCount(3);
});

test('review labels follow shuffled display order while answer identity stays unchanged',async({page})=>{
  await auth(page);
  const question={...imageQuestion,optionsEmbeddedInImage:false,imageUrl:'',imageAssetId:'',text:'سؤال نصي',passage:'',learnerPresentation:{optionLabelStyle:'latin',showOptionText:true,showOptionLabels:true},options:[{index:1,text:'الخيار الثاني',assetId:''},{index:0,text:'الخيار الأول',assetId:''}],questionId:'q1',questionVersion:1,selectedOptionIndex:1,correctOptionIndex:0,answered:true,correct:false,markedForReview:false,timeSpentSeconds:1};
  await page.route('**/api/v1/assessment-attempts/attempt-1/review',r=>r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions:[question]}}}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.locator('div').filter({hasText:/^A\s*الخيار الثاني\s*اختيارك$/}).last()).toBeVisible();
  await expect(page.locator('div').filter({hasText:/^B\s*الخيار الأول\s*الإجابة الصحيحة$/}).last()).toBeVisible();
});

test('attempt keeps bank source numbering outside the learner card',async({page})=>{
  await auth(page);
  const question={...imageQuestion,optionsEmbeddedInImage:false,imageUrl:'',text:'سؤال خاص',learnerPresentation:{showQuestionNumber:true,questionNumber:'42'}};
  await page.route('**/api/v1/assessments/a1/attempts',r=>r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,questions:[question],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  await expect(page.getByText('السؤال 1 من 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('رقم السؤال في المصدر: 42', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'سؤال خاص'})).toBeVisible();
  await expect(page.getByText('السؤال 42 من 1', { exact: true })).toHaveCount(0);
});

test('filtered review preserves displayed order after question shuffling',async({page})=>{
  await auth(page);
  const q=(id:string,sortOrder:number,correct:boolean,presentation?:object)=>({...imageQuestion,optionsEmbeddedInImage:false,id,questionId:id,questionVersion:1,imageUrl:'',text:`نص ${id}`,passage:'',sortOrder,learnerPresentation:presentation,selectedOptionIndex:0,correctOptionIndex:0,explanation:'ملاحظات '+id,answered:true,correct,markedForReview:false,timeSpentSeconds:1});
  const questions=[q('first',8,true),q('second',1,false),q('third',0,false,{showQuestionNumber:false})];
  await page.route('**/api/v1/assessment-attempts/attempt-1/review',r=>r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions}}}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  const boardToggle = page.getByRole('button', { name: /لوحة الأسئلة/ });
  if (await boardToggle.isVisible()) await boardToggle.click();
  await page.getByRole('button',{name:/الأخطاء فقط/}).click();
  const second=page.getByText('نص second').locator('xpath=ancestor::article');
  await expect(second).not.toContainText('سؤال 2');
  await expect(page.getByRole('button', { name: 'سؤال 2' })).toBeVisible();
  await expect(page.getByText('نص third')).toHaveCount(0);
  await expect(page.getByText('ملاحظات second')).toHaveCount(0);
  await page.getByRole('button', { name: 'إظهار الملاحظات' }).click();
  await expect(page.getByText('ملاحظات second')).toBeVisible();
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({ width, height: 915 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('region', { name: 'السؤال الحالي' }).screenshot({ path: `test-results/assessment-review-notes-${width}.png` });
  }
  await page.getByRole('button', { name: 'التالي', exact: true }).click();
  await expect(page.getByText('ملاحظات third')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'إظهار الملاحظات' })).toBeVisible();
  await expect(second).toHaveCount(0);
  const third=page.getByText('نص third').locator('xpath=ancestor::article');
  await expect(third).toBeVisible();
  await expect(third).not.toContainText('سؤال 3');
  await page.getByRole('button', { name: 'سؤال 2' }).click();
  await expect(second).toBeVisible();
  await page.getByRole('button', { name: 'التالي', exact: true }).click();
  await page.getByRole('button', { name: 'إنهاء المراجعة', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'نتيجة الاختبار', exact: true })).toBeVisible();
});

for (const width of [390, 820, 1440]) {
  test(`question bank badges follow the active question at ${width}px RTL`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await auth(page);
    const attempt = {
      id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',
      title:'تدريب القدرات',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,
      questions:[
        {...imageQuestion, banks:[
          {id:'one',name:'البنك الأزرق',color:'blue',subjectId:'quant'},
          {id:'two',name:'الأكثر تكرارًا',color:'green',subjectId:'quant'},
        ]},
        {...imageQuestion,optionsEmbeddedInImage:false,id:'q2',sortOrder:1,text:'سؤال دون وسم',imageUrl:'',passage:''},
      ],answers:[],
    };
    const respond = (r: import('@playwright/test').Route) => r.fulfill({json:{attempt}});
    await page.route('**/api/v1/assessments/a1/attempts',respond);
    await page.route('**/api/v1/assessment-attempts/attempt-1',respond);
    await page.route('**/api/v1/assessment-attempts/attempt-1/questions/*/time',r=>r.fulfill({json:{timeSpentSeconds:1}}));
    await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
    const badges=page.getByRole('group',{name:'بنوك هذا السؤال'});
    await expect(badges.getByText('البنك الأزرق',{exact:true})).toBeVisible();
    await expect(badges.getByText('الأكثر تكرارًا',{exact:true})).toBeVisible();
    await noHiddenText(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.getByRole('button',{name:'التالي',exact:true}).click();
    await expect(page.getByText('سؤال دون وسم',{exact:true})).toBeVisible();
    await expect(badges).toHaveCount(0);
    await page.getByRole('button',{name:'السابق',exact:true}).click();
    await expect(badges.getByText('البنك الأزرق',{exact:true})).toBeVisible();
    await page.reload();
    await expect(badges.getByText('البنك الأزرق',{exact:true})).toBeVisible();
  });
}

test('written question with a figure keeps text, passage and options in attempt and review', async ({page}) => {
  await auth(page);
  const written = {...imageQuestion, optionsEmbeddedInImage:false};
  await page.route('**/api/v1/assessments/a1/attempts',r=>r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,questions:[written],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('img',{name:'صورة السؤال'})).toBeVisible();
  await expect(page.getByText('نص مخصص للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('قطعة مخصصة للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('نص اختيار سري')).toBeVisible();
  await expect(page.getByText('نص اختيار آخر')).toBeVisible();

  await page.route('**/api/v1/assessment-attempts/attempt-1/review',r=>r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions:[{...written,questionId:'q1',questionVersion:1,selectedOptionIndex:0,correctOptionIndex:0,answered:true,correct:true,markedForReview:false,timeSpentSeconds:1}]}}}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.getByRole('img',{name:'صورة السؤال'})).toBeVisible();
  await expect(page.getByText('نص مخصص للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('قطعة مخصصة للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('نص اختيار سري')).toBeVisible();
  await expect(page.getByText('نص اختيار آخر')).toBeVisible();
});

test('written public barcode question with a figure keeps text, passage and options', async ({page}) => {
  const written = {...imageQuestion, optionsEmbeddedInImage:false};
  await page.route('**/api/v1/public-assessments/testcode/start',r=>r.fulfill({json:{attempt:{id:'public-1',title:'اختبار',attemptNumber:1,status:'in_progress',questions:[written],optionLayout:'auto'}},status:201}));
  await page.goto('/barcode-test/testcode',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('img',{name:'صورة السؤال'})).toBeVisible();
  await expect(page.getByText('نص مخصص للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('قطعة مخصصة للذكاء الاصطناعي')).toBeVisible();
  await expect(page.getByText('نص اختيار سري')).toBeVisible();
  await expect(page.getByText('نص اختيار آخر')).toBeVisible();
});

test('math renders in the student attempt, result review and public barcode screens', async ({page}) => {
  await auth(page);
  const mathQuestion = {
    ...imageQuestion,
    optionsEmbeddedInImage: false,
    imageUrl: '',
    imageAlt: '',
    text: 'احسب $\\frac{1}{2}$',
    passage: 'اقرأ \\(x^2\\)',
    options: [{index: 0, text: '$\\sqrt{3}$', assetId: ''}, {index: 1, text: 'خيار عادي', assetId: ''}],
    explanation: 'الشرح $y^2$',
    hint: 'تلميح $x$',
    solvingStrategy: '\\[z^2\\]',
    learnerPresentation: {optionLabelStyle: 'latin', showOptionText: true, showOptionLabels: true},
  };
  await page.route('**/api/v1/assessments/a1/attempts', r => r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,questions:[mathQuestion],answers:[]}}}));
  await page.goto('/assessments/a1/start', {waitUntil: 'domcontentloaded' });
  await expect(page.locator('h2 .katex')).toHaveCount(1);
  await expect(page.locator('h2 .katex annotation')).toHaveText('\\frac{1}{2}');
  await expect(page.locator('.katex')).toHaveCount(3);

  await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions:[{...mathQuestion,questionId:'q1',questionVersion:1,selectedOptionIndex:0,correctOptionIndex:0,answered:true,correct:true,markedForReview:false,timeSpentSeconds:1}]}}}));
  await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  const review = page.getByRole('region', { name: 'السؤال الحالي' });
  await expect(review.locator('h3 .katex')).toHaveCount(1);
  await expect(review.locator('.katex')).toHaveCount(3);
  await page.getByRole('button', { name: 'إظهار الملاحظات' }).click();
  await expect(review.locator('.katex')).toHaveCount(6);
  await expect(review.locator('.katex-display')).toHaveCount(1);

  await page.route('**/api/v1/public-assessments/mathcode/start', r => r.fulfill({json:{attempt:{id:'public-1',title:'اختبار',attemptNumber:1,status:'in_progress',questions:[mathQuestion],optionLayout:'auto'}},status:201}));
  await page.goto('/barcode-test/mathcode', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('article .katex')).toHaveCount(3);
});

test('shuffled [2,0,1] attempt maps custom labels to the original option index',async({page})=>{
  await auth(page);
  await page.route('**/api/v1/assessments/a1/attempts',r=>r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,questions:[customLabelQuestion],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  const options=page.locator('button').filter({hasText:'نص الخيار'});
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText('تسمية-اثنان');
  await expect(options.nth(1)).toContainText('تسمية-صفر');
  await expect(options.nth(2)).toContainText('تسمية-واحد');
});

test('shuffled [2,0,1] review maps custom labels to the original option index',async({page})=>{
  await auth(page);
  const question={...customLabelQuestion,questionId:'q1',questionVersion:1,selectedOptionIndex:2,correctOptionIndex:2,answered:true,correct:true,markedForReview:false,timeSpentSeconds:1};
  await page.route('**/api/v1/assessment-attempts/attempt-1/review',r=>r.fulfill({json:{detail:{result,assessmentId:'a1',assessmentVersion:1,title:'اختبار',attemptNumber:1,allowQuestionReview:true,showAnswers:true,showExplanations:true,showResultsReport:true,questions:[question]}}}));
  await page.goto('/assessment-results/attempt-1',{waitUntil:'domcontentloaded'});
  await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
  await expect(page.locator('div').filter({hasText:/^تسمية-اثنان\s*نص الخيار ج/}).last()).toBeVisible();
  await expect(page.locator('div').filter({hasText:/^تسمية-صفر\s*نص الخيار أ/}).last()).toBeVisible();
  await expect(page.locator('div').filter({hasText:/^تسمية-واحد\s*نص الخيار ب/}).last()).toBeVisible();
});

test('shuffled [2,0,1] public barcode maps custom labels to the original option index',async({page})=>{
  await page.route('**/api/v1/public-assessments/testcode/start',r=>r.fulfill({json:{attempt:{id:'public-1',title:'اختبار',attemptNumber:1,status:'in_progress',questions:[customLabelQuestion],optionLayout:'auto'}},status:201}));
  await page.goto('/barcode-test/testcode',{waitUntil:'domcontentloaded'});
  const options=page.locator('article button').filter({hasText:'نص الخيار'});
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText('تسمية-اثنان');
  await expect(options.nth(1)).toContainText('تسمية-صفر');
  await expect(options.nth(2)).toContainText('تسمية-واحد');
});
