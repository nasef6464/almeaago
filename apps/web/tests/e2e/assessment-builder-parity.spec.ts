import { expect, test } from '@playwright/test';

// A hermetic component check; the live Go/PostgreSQL publication journey is
// covered separately by prepared-quiz-live.spec.ts. Screenshots are evidence,
// not a pixel comparison with the legacy application.
test('mock assessment builder exposes sections, question selection and policies', async ({ page }, testInfo) => {
  await page.route('**/api/v1/questions?**', route => route.fulfill({json:{items:[],page:1,limit:100,hasMore:false}}));
  await page.goto('/tests/e2e/fixtures/assessment-save-workflow.html', {waitUntil:'domcontentloaded'});
  const nav=page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'});
  await page.getByRole('button',{name:'محاكاة تدريبية (أقسام ومؤقت)'}).click();
  await page.screenshot({path:testInfo.outputPath('builder-mode.png'),fullPage:true});
  await nav.getByRole('button',{name:'الأقسام والمؤقت',exact:true}).click();
  await expect(page.getByRole('button',{name:'محاكاة زمنية كاملة للقدرات (120 سؤالًا)',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'توليد أقسام محاكي التحصيلي (4 أقسام)'}).click();
  await expect(page.getByPlaceholder('عنوان القسم...')).toHaveCount(4);
  const titles=['القسم الأول — الرياضيات','القسم الثاني — الفيزياء','القسم الثالث — الكيمياء','القسم الرابع — الأحياء'];
  for (let i=0;i<titles.length;i++) await expect(page.getByPlaceholder('عنوان القسم...').nth(i)).toHaveValue(titles[i]);
  await page.screenshot({path:testInfo.outputPath('builder-sections.png'),fullPage:true});
  await nav.getByRole('button',{name:'الأسئلة',exact:true}).click();
  await page.getByRole('button',{name:'التوليد التلقائي للأسئلة من البنك'}).click();
  await expect(page.getByText('عدد الأسئلة المطلوب')).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('builder-questions.png'),fullPage:true});
  await nav.getByRole('button',{name:'الإعدادات',exact:true}).click();
  for(const text of ['ترتيب عشوائي للأسئلة في كل محاولة','ترتيب عشوائي للخيارات','إظهار التفسيرات والشروحات','إظهار تقرير النتيجة والتفاصيل للطالب']) await expect(page.getByText(text,{exact:false})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('builder-settings.png'),fullPage:true});
});

test('builder fills bank percentages without counting a shared question twice', async ({page})=>{
  const banks=[
    {id:'blue',name:'الأزرق',color:'blue'},
    {id:'green',name:'الأخضر',color:'green'},
    {id:'common',name:'الأكثر تكرارًا',color:'red'},
  ];
  await page.route('**/api/v1/questions/collections?**',r=>r.fulfill({json:{items:banks.map(b=>({...b,pathId:'path-1',subjectId:'subject-1'}))}}));
  let shortage=true;
  await page.route('**/api/v1/questions?**',r=>{
    const bank=new URL(r.request().url()).searchParams.get('collectionId');
    const itemsForBank:Record<string,string[]>=shortage
      ? {blue:['x1'],green:['x1'],common:['x1']}
      : {blue:['shared','b1','b2','b3','b4','b5'],green:['shared','g1','g2'],common:['c1','c2']};
    return r.fulfill({json:{items:(itemsForBank[bank||'']||[]).map(id=>({id,questionCode:id,currentVersion:1,ownerType:'platform',text:`سؤال ${id}`,type:'mcq',pathId:'path-1',subjectId:'subject-1'})),page:1,limit:100,hasMore:false}});
  });
  await page.route('**/api/v1/assessments',async r=>{
    const request=r.request();
    expect(request.method()).toBe('POST');
    expect(request.headers()['x-csrf-token']).toBe('csrf');
    const value=request.postDataJSON();
    expect(value.version.presentation.questionBankMix).toEqual({count:10,weights:[
      {bankId:'blue',percent:50},{bankId:'green',percent:30},{bankId:'common',percent:20},
    ]});
    const selected=value.questions.map((q:{questionId:string})=>q.questionId);
    expect(new Set(selected).size).toBe(10);
    expect(selected).toContain('shared');
    await r.fulfill({json:{assessment:{...value,id:'new-mixture',workflowStatus:'draft',currentVersion:1,revision:1}},status:201});
  });
  await page.goto('/tests/e2e/fixtures/assessment-save-workflow.html',{waitUntil:'domcontentloaded'});
  await page.getByPlaceholder('مثال: EXAM-TAH-PHYS-01 أو MOCK-QUD-01').fill('MIX-1');
  await page.getByPlaceholder('مثال: الاختبار المحاكي الشامل للقدرات العامة — النموذج التجريبي 1').fill('اختبار توزيع البنوك');

  await page.getByRole('navigation',{name:'أقسام منشئ الاختبارات'}).getByRole('button',{name:'الأسئلة',exact:true}).click();
  await page.getByRole('button',{name:'التوليد التلقائي للأسئلة من البنك'}).click();
  await page.getByLabel('نسبة بنك الأزرق').fill('50');
  await page.getByLabel('نسبة بنك الأخضر').fill('30');
  await page.getByLabel('نسبة بنك الأكثر تكرارًا').fill('20');
  await page.getByLabel('عدد الأسئلة المطلوب').selectOption('10');
  await page.getByRole('button',{name:'بدء التوليد والإضافة الآن'}).click();
  await expect(page.getByText('الأسئلة المؤهلة لا تكفي لتوزيع النسب من غير تكرار. لم تُضف أي أسئلة.')).toBeVisible();
  await expect(page.getByText('إجمالي الأسئلة في الاختبار حالياً: 0 سؤال')).toBeVisible();
  shortage=false;
  await page.getByRole('button',{name:'بدء التوليد والإضافة الآن'}).click();
  await expect(page.getByText('الأزرق: 5 أسئلة', {exact:true})).toBeVisible();
  await expect(page.getByText('الأخضر: 3 أسئلة', {exact:true})).toBeVisible();
  await expect(page.getByText('الأكثر تكرارًا: 2 سؤال', {exact:true})).toBeVisible();
  await expect(page.getByText('إجمالي الأسئلة في الاختبار حالياً: 10 سؤال')).toBeVisible();
  await page.getByRole('button',{name:'حفظ الاختبار',exact:true}).click();
  await expect(page.getByText('تم التسليم للقائمة')).toBeVisible();
});
