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

for (const mode of ['text', 'mixed', 'diagrams', 'dual-art'] as const) {
  test(`one automatic choice grid for ${mode} in attempt, review and barcode`, async ({ page }) => {
    test.setTimeout(75_000);
    const resizeErrors:string[]=[];
    page.on('pageerror',error=>{if(/ResizeObserver/i.test(error.message))resizeErrors.push(error.message);});
    page.on('console',message=>{if(/ResizeObserver loop/i.test(message.text()))resizeErrors.push(message.text());});
    await auth(page);
    const art = (angle: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="70" viewBox="0 0 120 70"><path d="M8 61h104M12 64V6" fill="none" stroke="#64748b"/><path d="M14 56L106 ${angle}" fill="none" stroke="#4f46e5" stroke-width="3"/><circle cx="106" cy="${angle}" r="3" fill="#4338ca"/></svg>`)}`;
    const dual = mode === 'dual-art';
    const raster = dual ? await page.evaluate(async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas.toDataURL('image/png');
    }, art(48)) : '';
    const question = {
      ...imageQuestion, text: dual ? 'مثال تجريبي: أي رسم يطابق الحركة المعطاة؟' : 'اختر التمثيل المناسب للحركة', passage: '',
      imageUrl: raster, imageAlt: dual ? 'الرسم المعطى في السؤال' : '', optionsEmbeddedInImage: false,
      learnerPresentation: dual ? { optionLabelStyle: 'latin' } : undefined,
      options: ['صفر', 'خمسة', 'عشرة', 'يتغير اتجاه الجسم عند بداية القياس'].map((text, index) => ({
        index,
        text: dual ? ['أسرع', 'أبطأ', 'ثابت', 'يتراجع'][index] : mode === 'diagrams' ? '' : index === 3 && mode === 'mixed' ? 'اتجاه القياس ثابت' : text,
        assetId: dual || mode === 'diagrams' || (mode === 'mixed' && index % 2 === 0) ? art(9 + 13 * index) : '',
      })),
    };
    await page.route('**/api/v1/assessments/a1/attempts', r => r.fulfill({ json: { attempt: {
      id: 'attempt-1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1, status: 'in_progress', title: 'اختبار', startedAt: new Date().toISOString(), optionLayout: 'horizontal', questions: [question], answers: [],
    } } }));
    await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({ json: { detail: {
      result, assessmentId: 'a1', assessmentVersion: 1, title: 'اختبار', attemptNumber: 1, allowQuestionReview: true, showAnswers: true, showExplanations: true, showResultsReport: true,
      questions: [{ ...question, questionId: 'q1', questionVersion: 1, selectedOptionIndex: 0, correctOptionIndex: 0, answered: true, correct: true, markedForReview: false, timeSpentSeconds: 1 }],
    } } }));
    await page.route('**/api/v1/public-assessments/gridproof/start', r => r.fulfill({ json: { attempt: {
      id: 'public-1', title: 'اختبار', attemptNumber: 1, status: 'in_progress', questions: [question], optionLayout: 'vertical',
    } }, status: 201 }));

    for (const [surface, url] of [['attempt', '/assessments/a1/start'], ['review', '/assessment-results/attempt-1'], ['barcode', '/barcode-test/gridproof']]) {
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (surface === 'review') await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
      const grid = page.getByRole('group', { name: 'الاختيارات' });
      await expect(grid).toBeVisible();
      await grid.scrollIntoViewIfNeeded();
      if (mode !== 'text') {
        await expect(grid.getByRole('img')).toHaveCount(dual || mode === 'diagrams' ? 4 : 2);
        await expect.poll(() => grid.getByRole('img').evaluateAll(images => images.every(image => (image as HTMLImageElement).naturalWidth === 120))).toBe(true);
      }
      if (mode !== 'text') {
        const first = grid.getByRole('img').first();
        // The image still zooms without also selecting the enclosing choice.
        await first.click();
        const zoom = page.getByRole('dialog', { name: 'تكبير صورة السؤال' });
        await expect(zoom).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(zoom).toHaveCount(0);
        await first.evaluate(image => (image as HTMLElement).blur());
        if (surface !== 'review') await expect(grid.getByRole('button', { pressed: true })).toHaveCount(0);
      }
      if (surface === 'barcode') {
        const answer = grid.getByRole('button', { pressed: false }).first();
        await answer.click();
        await expect(grid.getByRole('button', { pressed: true })).toHaveCount(1);
      }
      const counts: number[] = [];
      for (const width of dual ? [390, 820, 1440] : [390, 650, 820, 1023, 1140, 1440, 1780]) {
        await page.setViewportSize({ width, height: dual ? (width === 390 ? 844 : width === 820 ? 1180 : 900) : 1050 });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        });
        const geometry = await grid.evaluate(node => {
          const style = getComputedStyle(node);
          const box = node.getBoundingClientRect();
          const tiles = [...node.children].map(child => {
            const {x, y, width, height} = child.getBoundingClientRect();
            return { x, y, width, height };
          });
          return { direction: style.direction, columns: style.gridTemplateColumns.split(' ').length, width: box.width, tiles };
        });
        if (dual) {
          const stem = page.getByRole('img', { name: 'الرسم المعطى في السؤال', exact: true });
          await expect(stem).toHaveCount(1);
          const card = grid.locator('xpath=..');
          await expect(card.locator('.learner-choices-heading')).toHaveText('الاختيارات');
          await expect.poll(() => stem.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBe(120);
          const given = (await stem.boundingBox())!;
          const firstView = await grid.evaluate(node => {
            window.scrollTo(0, 0);
            return { bottom: Math.round(node.getBoundingClientRect().bottom), height: window.innerHeight };
          });
          if (surface !== 'barcode') {
            // Bigger stem figure wins over first-view fit; choices stay one
            // short scroll away.
            expect(firstView.bottom, `${surface} choices reachable at ${width}px`).toBeLessThanOrEqual(firstView.height * 1.8);
            if (process.env.PREPARED_CHOICE_GRID_PROOF) {
              await page.screenshot({ path: `${process.env.PREPARED_CHOICE_GRID_PROOF}/${surface}-first-view-${width}.png`, animations: 'disabled' });
            }
          }
          const options = await grid.locator('img').evaluateAll(images => images.map(node => {
            const box = node.getBoundingClientRect();
            return { width: box.width, height: box.height, y: box.y, alt: (node as HTMLImageElement).alt };
          }));
          expect(options.map(figure => figure.alt.match(/[ABCD]$/)?.[0])).toEqual(['A', 'B', 'C', 'D']);
          for (const option of options) {
            // Stem figure is larger than a choice figure (owner rule 2026-12-27).
            expect(given.width).toBeGreaterThan(option.width);
            expect(option.y).toBeGreaterThan(given.y);
          }
        }
        if (mode !== 'text') {
          const illustrations = grid.locator('.automatic-choice-artwork img');
          const artworkChecks = await illustrations.evaluateAll(images => images.map(image => {
            const art = image.closest('.automatic-choice-artwork')!;
            const content = art.previousElementSibling!;
            // The bordered tile sits between the artwork and the grid-cell
            // wrapper at a surface-dependent depth; measure that tile.
            const cell = art.closest('.automatic-choice-grid > *')!;
            let tile: Element = cell;
            for (let node: Element | null = art.parentElement; node && node !== cell.parentElement; node = node.parentElement) {
              if (parseFloat(getComputedStyle(node).borderTopWidth) > 0) { tile = node; break; }
            }
            const box = tile.getBoundingClientRect();
            const figure = art.getBoundingClientRect();
            const label = content.getBoundingClientRect();
            return {
              figureLeftInsideTile: figure.left >= box.left,
              figureRightInsideTile: figure.right <= box.right,
              labelAboveFigure: label.bottom <= figure.top + 1,
              figureWideEnough: figure.width >= Math.min(120,box.width - 24),
              tileHasBorder: parseFloat(getComputedStyle(tile).borderTopWidth) > 0,
              artworkHasNoBorder: getComputedStyle(art).borderTopWidth === '0px',
            };
          }));
          expect(artworkChecks.length, `${surface}/${mode}/${width}px artwork count`).toBeGreaterThan(0);
          artworkChecks.forEach((checks, index) => {
            for (const [check, passed] of Object.entries(checks)) {
              expect(passed, `${surface}/${mode}/${width}px artwork[${index}] ${check}`).toBe(true);
            }
          });
        }
        // Declared choice labels, not Arabic stem prose, control tile order.
        expect(geometry.direction).toBe(dual ? 'ltr' : 'rtl');
        if (geometry.columns > 1) {
          expect(geometry.tiles[0].y).toBeCloseTo(geometry.tiles[1].y, 0);
          if (dual) expect(geometry.tiles[0].x).toBeLessThan(geometry.tiles[1].x);
          else expect(geometry.tiles[0].x).toBeGreaterThan(geometry.tiles[1].x);
        }
        expect(geometry.tiles).toHaveLength(4);
        for (const tile of geometry.tiles) {
          expect(Math.abs(tile.width - geometry.tiles[0].width)).toBeLessThan(1);
          expect(tile.height).toBeGreaterThan(0);
        }
        // Owner display system: short four in a row, medium 2x2, long one
        // per row, adapting to the container — never a fixed column count.
        expect(geometry.columns).toBeLessThanOrEqual(width <= 390 ? 2 : 4);
        if ((mode === 'diagrams' || dual) && width === 390) expect(geometry.columns, `${surface}/${mode}/${width}px`).toBe(2);
        if (mode === 'text' && width === 390) expect(geometry.columns).toBe(1);
        if (width === 820 && (mode === 'diagrams' || dual)) expect(geometry.columns, `${surface}/${mode}/${geometry.width}px actual`).toBeGreaterThanOrEqual(2);
        if (width >= 1440 && (mode === 'diagrams' || dual)) expect(geometry.columns, `${surface}/${mode}/${width}px`).toBe(4);
        counts.push(geometry.columns);
        if (process.env.PREPARED_CHOICE_GRID_PROOF && [390, 820, 1440].includes(width)) {
          await (dual ? grid.locator('xpath=..') : grid).screenshot({ path: `${process.env.PREPARED_CHOICE_GRID_PROOF}/${surface}-${mode}-${width}.png`, animations: 'disabled' });
        }
      }
      if (dual) {
        await page.setViewportSize({ width: 390, height: 440 });
        await page.evaluate(() => { document.documentElement.style.fontSize = '125%'; });
        const last = grid.locator('img').last();
        await last.scrollIntoViewIfNeeded();
        await expect(last).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
        await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
      }
    }
    expect(resizeErrors).toEqual([]);
  });
}

const physicsSubject = { subjectId: '06150973-f7eb-58d6-8449-16c368c498c2', subjectName: 'الفيزياء' };
const mathSubject = { subjectId: 'math', subjectName: 'الرياضيات' };
const quantitativeSubject = { subjectId: 'fc35589b-c0c7-4f9d-a0f5-af968f097831', subjectName: 'الكمي' };
const subjectRow = (subject: typeof physicsSubject, total: number) => ({ ...subject, total, correct: 0, wrong: 0, unanswered: total, score: 0 });
// Independent visible-text expectations for the same source option indices
// [2, 0, 3, 1]. Canonical path context localizes Arabic prose numerals;
// legacy or other pinned paths preserve their authored Western digits.
const preservedChoiceText = ['قيمة الاختيار 12', 'قيمة الاختيار 10', 'قيمة الاختيار 13', 'قيمة الاختيار 11'];
const contextualChoiceText = ['قيمة الاختيار ١٢', 'قيمة الاختيار ١٠', 'قيمة الاختيار ١٣', 'قيمة الاختيار ١١'];

for (const { name, title, learnerPresentation, expected, expectedText, pathCode, subjects } of [
  { name: 'Tahsili fallback', title: 'تدريب تحصيلي', learnerPresentation: undefined, pathCode: undefined, expected: ['C', 'A', 'D', 'B'], expectedText: preservedChoiceText, subjects: [subjectRow(mathSubject, 1)] },
  { name: 'Tahsili generic title', title: 'تدريب الرياضيات', learnerPresentation: { mathDirection: 'ltr' }, pathCode: 'P_TAHSILI', expected: ['C', 'A', 'D', 'B'], expectedText: contextualChoiceText, subjects: [subjectRow(mathSubject, 1)] },
  { name: 'Generic science authoritative path', title: 'تدريب تحصيلي', learnerPresentation: undefined, pathCode: 'science', expected: ['أ', 'ب', 'ج', 'د'], expectedText: preservedChoiceText, subjects: [subjectRow(physicsSubject, 1)] },
  { name: 'Generic science legacy title', title: 'اختبار الفيزياء المدرسي', learnerPresentation: undefined, pathCode: undefined, expected: ['أ', 'ب', 'ج', 'د'], expectedText: preservedChoiceText, subjects: [subjectRow(physicsSubject, 1)] },
  { name: 'explicit Arabic in Tahsili', title: 'تدريب تحصيلي', learnerPresentation: { optionLabelStyle: 'arabic' }, pathCode: 'tahsili', expected: ['C', 'A', 'D', 'B'], expectedText: contextualChoiceText, subjects: [subjectRow(physicsSubject, 1)] },
  { name: 'Qudurat fallback', title: 'تدريب قدرات', learnerPresentation: undefined, pathCode: 'qudrat', expected: ['أ', 'ب', 'ج', 'د'], expectedText: contextualChoiceText, subjects: [subjectRow(quantitativeSubject, 1)] },
]) {
  test(`${name} matches in attempt and review for the same shuffled question version`, async ({ page }, testInfo) => {
    await auth(page);
    const question = {
      ...customLabelQuestion,
      learnerPresentation, pathCode,
      options: [2, 0, 3, 1].map(index => ({ index, text: `قيمة الاختيار ${index + 10}`, assetId: '' })),
    };
    let savedIndex: number | null = null;
    const reviewed = { ...question, questionId: question.id, questionVersion: question.version, selectedOptionIndex: 2, correctOptionIndex: 2, answered: true, correct: true, markedForReview: false, timeSpentSeconds: 1 };
    await page.route('**/api/v1/assessments/a1/attempts', r => r.fulfill({ json: { attempt: {
      id: 'attempt-1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1, status: 'in_progress', title,
      startedAt: new Date().toISOString(), expiresAt: null, showProgressBar: true, allowQuestionReview: true,
      randomizeOptions: true, questions: [question], answers: [],
    } } }));
    await page.route('**/api/v1/assessment-attempts/attempt-1/answers/*', r => {
      savedIndex = r.request().postDataJSON().selectedOptionIndex;
      return r.fulfill({ json: { attempt: { id: 'attempt-1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1, status: 'in_progress', title, startedAt: new Date().toISOString(), expiresAt: null, questions: [question], answers: [{questionId: question.id, selectedOptionIndex: savedIndex, markedForReview: false, textAnswer: '', timeSpentSeconds: 1}] } } });
    });
    await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({ json: { detail: {
      result, assessmentId: 'a1', assessmentVersion: 1, title, attemptNumber: 1, allowQuestionReview: true,
      showAnswers: true, showExplanations: true, showResultsReport: true, questions: [{ ...reviewed, selectedOptionIndex: savedIndex, correct: savedIndex === 2 }],
      subjectResults: subjects,
    } } }));
    const choices = page.getByRole('group', { name: 'الاختيارات' });
    const verifyChoices = async (surface: 'attempt' | 'review') => {
      const rows = choices.locator(':scope > div');
      await expect(rows).toHaveCount(4);
      for (const [i, label] of expected.entries()) {
        await expect(rows.nth(i).getByText(label, { exact: true })).toBeVisible();
        await expect(rows.nth(i).getByText(expectedText[i], { exact: true })).toBeVisible();
      }
      if (name === 'Tahsili fallback') {
        for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
          await page.setViewportSize({ width, height });
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          await choices.screenshot({ path: testInfo.outputPath(`${surface}-${width}.png`) });
        }
      }
    };
    await page.goto('/assessments/a1/start', { waitUntil: 'domcontentloaded' });
    await verifyChoices('attempt');
    await choices.getByRole('button').first().click();
    await expect.poll(() => savedIndex).toBe(2);
    await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
    await verifyChoices('review');
    await expect(choices.locator(':scope > div').first().getByText('الإجابة الصحيحة', { exact: true })).toBeVisible();
  });
}

for (const { name, subjects, expected, pathCode } of [
  { name: 'complete Physics pinned Tahsili', subjects: [subjectRow(physicsSubject, 60)], pathCode: 'tahsili', expected: ['A', 'B', 'C', 'D'] },
  { name: 'complete Physics legacy omitted scope', subjects: [subjectRow(physicsSubject, 60)], pathCode: undefined, expected: ['أ', 'ب', 'ج', 'د'] },
  { name: 'incomplete Physics', subjects: [subjectRow(physicsSubject, 59)], expected: ['أ', 'ب', 'ج', 'د'] },
  { name: 'mixed Physics and Qudurat', subjects: [subjectRow(physicsSubject, 59), subjectRow(quantitativeSubject, 1)], expected: ['أ', 'ب', 'ج', 'د'] },
  { name: 'complete Qudurat', subjects: [subjectRow(quantitativeSubject, 60)], expected: ['أ', 'ب', 'ج', 'د'] },
]) {
  test(`frozen self-quiz review uses option labels for ${name}`, async ({ page }) => {
    await auth(page);
    const imageUrl = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><text x="10" y="30">A   B   C   D</text></svg>')}`;
    const imageAlt = 'رسم من النسخة الأولى للسؤال';
    const options = [18, 27, 36, 45].map((value, index) => ({ index, text: String(value), assetId: '' }));
    const questions = Array.from({ length: 60 }, (_, sortOrder) => ({
      questionId: `12234d5a-6ebc-4a8d-864a-${String(sortOrder + 1).padStart(12, '0')}`,
      questionVersion: 1, sortOrder, points: 1, type: 'mcq', text: 'احسب القيمة',
      imageUrl, imageAlt, optionsEmbeddedInImage: false, options, pathCode,
      selectedOptionIndex: 2, correctOptionIndex: 1, answered: true, correct: false, markedForReview: false, timeSpentSeconds: 1,
    }));
    await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({ json: { detail: {
      result: { ...result, totalQuestions: 60, correctAnswers: 0, wrongAnswers: 60, score: 0, passed: false },
      title: 'اختبار ذاتي', attemptNumber: 1, allowQuestionReview: true, showAnswers: true,
      showExplanations: true, showResultsReport: true, questions, subjectResults: subjects,
    } } }));
    await page.goto('/assessment-results/attempt-1', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
    await expect(page.getByRole('img', { name: imageAlt })).toBeVisible();
    const rows = page.getByRole('group', { name: 'الاختيارات' }).locator(':scope > div');
    await expect(rows).toHaveCount(4);
    for (const [index, label] of expected.entries()) {
      await expect(rows.nth(index).getByText(label, { exact: true })).toBeVisible({ timeout: 3000 });
      await expect(rows.nth(index).getByText(options[index].text, { exact: true })).toBeVisible();
    }
    await expect(rows.nth(2).getByText('اختيارك', { exact: true })).toBeVisible();
    await expect(rows.nth(1).getByText('الإجابة الصحيحة', { exact: true })).toBeVisible();
    if (name === 'complete Physics pinned Tahsili' && process.env.TAHSILI_REVIEW_PROOF) {
      await page.setViewportSize({ width: 390, height: 844 });
      await rows.first().locator('xpath=../..').screenshot({ path: process.env.TAHSILI_REVIEW_PROOF });
    }
  });
}

test('mixed self quiz keeps each pinned path choice style across attempt and review', async ({ page }) => {
  await auth(page);
  const options = [0, 1, 2].map(index => ({ index, text: `قيمة الخيار ${index + 10}`, assetId: '' }));
  const questions = ['P_TAHSILI','science'].map((pathCode, index) => ({
    ...customLabelQuestion, id: `q-${index}`, sortOrder: index, pathCode, learnerPresentation: undefined,
    text: `سؤال ${index}`, options,
  }));
  const title = 'اختبار ذاتي';
  const attempt = { id: 'attempt-1', assessmentId: '', assessmentVersion: 0, attemptNumber: 1, status: 'in_progress',
    title, startedAt: new Date().toISOString(), expiresAt: null, allowQuestionReview: true, questions, answers: [],
  };
  await page.route('**/api/v1/assessment-attempts/attempt-1', r => r.fulfill({ json: { attempt } }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({ json: { detail: {
    result: { ...result, totalQuestions: 2, correctAnswers: 2 }, title, attemptNumber: 1, allowQuestionReview: true,
    showAnswers: true, showExplanations: true, showResultsReport: true,
    subjectResults: [subjectRow(mathSubject, 1), subjectRow(physicsSubject, 1)],
    questions: questions.map(question => ({ ...question, questionId: question.id, questionVersion: question.version, selectedOptionIndex: 1, correctOptionIndex: 1, answered: true, correct: true, markedForReview: false, timeSpentSeconds: 1 })),
  } } }));
  for (const [surface, url] of [['attempt','/assessment-attempts/attempt-1'],['review','/assessment-results/attempt-1']]) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (surface === 'review') await page.getByRole('button', { name: /^مراجعة الأسئلة/ }).click();
    const rows = page.getByRole('group', { name: 'الاختيارات' }).locator(':scope > div');
    for (const [questionIndex, labels] of [['A','B','C'],['أ','ب','ج']].entries()) {
      for (const [index,label] of labels.entries()) await expect(rows.nth(index).getByText(label,{exact:true})).toBeVisible();
      if (surface === 'review') await expect(rows.nth(1).getByText('الإجابة الصحيحة',{exact:true})).toBeVisible();
      if (questionIndex === 0) await page.getByRole('button',{name:'التالي',exact:true}).click();
    }
  }
});

test('full Tahsili mock with generic title retains per-version labels across four subjects', async ({ page }) => {
  await auth(page);
  const subjects = [mathSubject, physicsSubject, { subjectId: 'chem', subjectName: 'الكيمياء' }, { subjectId: 'bio', subjectName: 'الأحياء' }];
  const title = 'المحاكي الكامل';
  const questions = subjects.map((subject, index) => ({
    ...customLabelQuestion, id: `q-${index}`, sortOrder: index, sectionId: `sec-${index}`, pathCode: 'tahsili',
    learnerPresentation: index === 1 ? { optionLabelStyle: 'arabic' } : index === 3 ? customLabelQuestion.learnerPresentation : undefined,
    text: `سؤال ${subject.subjectName}`, options: [2,0,1].map(option => ({ index: option, text: `قيمة الخيار ${option+10}`, assetId: '' })),
  }));
  const expected = [['C','A','B'],['C','A','B'],['C','A','B'],['C','A','B']];
  const expectedText = ['قيمة الخيار ١٢', 'قيمة الخيار ١٠', 'قيمة الخيار ١١'];
  const attempt = {
    id: 'attempt-1', assessmentId: 'a1', assessmentVersion: 1, attemptNumber: 1, status: 'in_progress', title,
    kind: 'mock', mockPresentationMode: 'flexible', mockStrictSectionLock: false,
    startedAt: new Date().toISOString(), expiresAt: null, allowQuestionReview: true, questions, answers: [],
    sections: subjects.map((subject,index) => ({ id: `sec-${index}`, title: subject.subjectName, subjectId: subject.subjectId, sortOrder: index, timeLimitSeconds: null, domain: '', strictLock: false })),
  };
  await page.route('**/api/v1/assessments/a1/attempts', r => r.fulfill({ json: { attempt } }));
  await page.route('**/api/v1/assessment-attempts/attempt-1/review', r => r.fulfill({ json: { detail: {
    result: { ...result, totalQuestions: 4, correctAnswers: 4 }, title, attemptNumber: 1, allowQuestionReview: true,
    showAnswers: true, showExplanations: true, showResultsReport: true, subjectResults: subjects.map(subject => subjectRow(subject,1)),
    questions: questions.map(question => ({ ...question, questionId: question.id, questionVersion: question.version, selectedOptionIndex: 2, correctOptionIndex: 2, answered: true, correct: true, markedForReview: false, timeSpentSeconds: 1 })),
  } } }));
  for (const [surface,url] of [['attempt','/assessments/a1/start'],['review','/assessment-results/attempt-1']]) {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    if (surface === 'review') await page.getByRole('button',{name:/^مراجعة الأسئلة/}).click();
    const rows = page.getByRole('group',{name:'الاختيارات'}).locator(':scope > div');
    for (const [questionIndex,labels] of expected.entries()) {
      for (const [index,label] of labels.entries()) {
        await expect(rows.nth(index).getByText(label,{exact:true})).toBeVisible();
        await expect(rows.nth(index).getByText(expectedText[index],{exact:true})).toBeVisible();
      }
      if (surface === 'review') await expect(rows.first().getByText('الإجابة الصحيحة',{exact:true})).toBeVisible();
      if (questionIndex < expected.length - 1) await page.getByRole('button',{name:'التالي',exact:true}).click();
    }
  }
});

test('authenticated learner wide table remains full card, separate and contained in both themes',async({page},testInfo)=>{
  await auth(page);
  const stem='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="240"><rect width="1320" height="240" fill="#fff"/><path d="M2 2H1318V238H2ZM330 2V238M660 2V238M990 2V238M2 120H1318" stroke="#243045" stroke-width="4" fill="none"/><text x="100" y="85" font-size="44">120</text><text x="760" y="205" font-size="44">360</text></svg>');
  const question={...imageQuestion,optionsEmbeddedInImage:false,text:'اقرأ الجدول وحدد الإجابة الصحيحة.',passage:'',imageUrl:stem,learnerPresentation:{optionLabelStyle:'arabic',showOptionText:true,showOptionLabels:true},options:['١٢٠','٢٤٠','٣٦٠','٤٨٠'].map((text,index)=>({index,text,assetId:''}))};
  await page.route('**/api/v1/assessments/a1/attempts',r=>r.fulfill({json:{attempt:{id:'attempt-1',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,questions:[question],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  const layout=page.locator('.learner-stem-layout');
  const image=layout.getByRole('img',{name:'صورة السؤال'});
  await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(1320);
  for(const theme of ['light','dark']){
    if(theme==='dark')await page.getByTitle('تبديل الوضع الليلي / النهاري').click();
    for(const width of [390,820,1440]){
      await page.setViewportSize({width,height:900});
      await expect(layout).toHaveCSS('flex-direction','column');
      const size=await image.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,container:el.closest('.learner-stem-container')!.getBoundingClientRect().width,scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
      expect(size.width).toBeGreaterThan(size.container*0.85);
      expect(size.width/size.height).toBeCloseTo(1320/240,1);
      expect(size.scroll).toBeLessThanOrEqual(size.viewport+1);
      await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
      await layout.screenshot({path:testInfo.outputPath(`wide-table-${theme}-${width}.png`)});
    }
  }
  await image.click();
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
});
