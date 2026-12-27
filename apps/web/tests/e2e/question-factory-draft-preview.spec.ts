import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],
  skills:[{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}],
};
const summary={id:'question-1',questionCode:'Q-001',currentVersion:1,workflowStatus:'draft',ownerType:'platform',ownerId:'',pathId:'path-1',subjectId:'subject-1',assignedTeacherId:'',type:'mcq',difficulty:'medium',examType:'',source:'manual',year:null,hasImage:false,hasVideo:false,hasExplanation:false,mainSkillId:'skill-main',skillIds:['skill-main'],updatedAt:'2026-09-27T10:00:00Z'};
async function mockBase(page:Page){
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-qf6c'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[]}));
}
async function openDraft(page:Page){
  await mockBase(page);
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('مسار السؤال الجديد').selectOption('path-1');
  await page.getByLabel('مادة السؤال الجديد').selectOption('subject-1');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-main');
  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٣ + ٤؟');
  await page.getByLabel('نص الخيار 1').fill('٦');
  await page.getByLabel('نص الخيار 2').fill('٧');
  await page.getByLabel('نص الخيار 3').fill('٨');
  await page.getByLabel('نص الخيار 4').fill('٩');
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByLabel('شرح السؤال الجديد').fill('نجمع ٣ و٤ فنحصل على ٧.');
}
test.setTimeout(90000);

test('admin gets a live student-safe draft preview and a reviewer key mode', async ({page})=>{
  await openDraft(page);
  const preview=page.getByTestId('question-draft-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toHaveAttribute('data-preview-mode','student');
  await expect(preview).toContainText('ما ناتج ٣ + ٤؟');
  await expect(preview).toContainText('٦');
  await expect(preview).toContainText('٧');
  await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
  await expect(preview).not.toContainText('الإجابة الصحيحة');
  await expect(preview).not.toContainText('نجمع ٣ و٤ فنحصل على ٧.');

  const modeGroup=preview.getByRole('group',{name:'وضع المعاينة'});
  await modeGroup.getByRole('button',{name:/مراجع/}).click();
  await expect(preview).toHaveAttribute('data-preview-mode','reviewer');
  await expect(preview.locator('[data-correct-option="true"]')).toContainText('٧');
  await expect(preview).toContainText('الإجابة الصحيحة');
  await expect(preview).toContainText('نجمع ٣ و٤ فنحصل على ٧.');
  await modeGroup.getByRole('button',{name:/طالب/}).click();
  await expect(preview).toHaveAttribute('data-preview-mode','student');
  await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
  await expect(preview).not.toContainText('الإجابة الصحيحة');

  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٤ + ٤؟');
  await expect(preview).toContainText('ما ناتج ٤ + ٤؟');
});

test('draft preview sits beside the editor on desktop and below it at 390/820 with no overflow', async ({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:900});
  await openDraft(page);
  const preview=page.getByTestId('question-draft-preview');
  await expect(preview).toBeVisible();
  const rects=await page.evaluate(()=>{
    const panel=document.querySelector('[data-testid="question-authoring-panel"]')!;
    const previewEl=document.querySelector('[data-testid="question-draft-preview"]')!;
    const a=panel.getBoundingClientRect(), b=previewEl.getBoundingClientRect();
    return {panelTop:a.top,panelBottom:a.bottom,previewTop:b.top,width:window.innerWidth,scrollWidth:document.documentElement.scrollWidth};
  });
  expect(Math.abs(rects.previewTop-rects.panelTop)).toBeLessThan(40);
  expect(rects.scrollWidth).toBeLessThanOrEqual(rects.width+1);
  await page.screenshot({path:testInfo.outputPath('qf6c-draft-preview-1440.png'),fullPage:true});

  for(const [width,height] of [[820,1180],[390,844]] as const){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>window.scrollTo(0,0));
    await expect(preview).toBeVisible();
    const below=await page.evaluate(()=>{
      const panel=document.querySelector('[data-testid="question-authoring-panel"]')!;
      const previewEl=document.querySelector('[data-testid="question-draft-preview"]')!;
      const a=panel.getBoundingClientRect(), b=previewEl.getBoundingClientRect();
      return {panelBottom:a.bottom,previewTop:b.top,width:window.innerWidth,scrollWidth:document.documentElement.scrollWidth};
    });
    expect(below.previewTop).toBeGreaterThanOrEqual(below.panelBottom);
    expect(below.scrollWidth).toBeLessThanOrEqual(below.width+1);
    await page.screenshot({path:testInfo.outputPath(`qf6c-draft-preview-${width}.png`),fullPage:true});
  }
});

for (const [width, height] of [[390, 844], [1280, 900]]) {
  test(`author preview and learner attempt share the plain notation output at ${width}px`, async ({ browser, page, baseURL }) => {
    await page.setViewportSize({ width, height });
    await openDraft(page);
    const text = 'أوجد ٥/٣ ثم √س، واترك ٥2/3 و٥/3 و√١/٢ كما هي.';
    const option = 'A → C → E → G';
    await page.getByLabel('نص السؤال الجديد').fill(text);
    await page.getByLabel('نص الخيار 1').fill(option);
    await page.getByLabel('اتجاه الرياضيات الافتراضي').selectOption('rtl');
    const preview = page.getByTestId('question-draft-preview');
    const authorStem = preview.locator('article .question-rich-content').first();
    const authorOption = preview.locator('li .question-rich-content').first();
    await expect(authorStem.locator('.almeaa-rtl-frac-num')).toHaveText('٥');
    await expect(authorStem.locator('.almeaa-rtl-sqrt-body')).toHaveText('س');
    await expect(authorStem).toContainText('٥2/3 و٥/3 و√١/٢');
    await expect(authorStem.locator('.almeaa-rtl-sqrt')).toHaveCount(1);
    await expect(authorStem.locator('.almeaa-rtl-frac')).toHaveCount(1);
    await expect(authorOption.locator('bdi[dir="ltr"]')).toHaveText(option);
    await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);

    const learner = await browser.newPage({ baseURL, viewport: { width, height } });
    try {
      await learner.route('**/api/v1/auth/me', (route) => json(route, { user: {
        ...admin, id: 'student-math', email: 'student@example.invalid', name: 'طالب', role: 'student', roles: ['student'],
      } }));
      await learner.route('**/api/v1/auth/csrf', (route) => json(route, { csrfToken: 'csrf-math' }));
      await learner.route('**/api/v1/assessments/plain-math/attempts', (route) => json(route, { attempt: {
        id: 'attempt-math', assessmentId: 'plain-math', assessmentVersion: 1, attemptNumber: 1,
        status: 'in_progress', title: 'عرض الصيغ', startedAt: new Date().toISOString(), expiresAt: null,
        showProgressBar: true, allowQuestionReview: true, answers: [], questions: [{
          id: 'q-plain', version: 1, sectionId: '', sortOrder: 0, points: 1, type: 'mcq', text,
          imageAssetId: '', imageAlt: '', optionsEmbeddedInImage: false,
          learnerPresentation: { mathDirection: 'rtl', optionLabelStyle: 'latin' },
          options: [{ index: 0, text: option, assetId: '' }, { index: 1, text: 'خيار آخر', assetId: '' }],
        }],
      } }));
      await learner.goto('/assessments/plain-math/start', { waitUntil: 'domcontentloaded' });
      const learnerStem = learner.locator('main h2 .question-rich-content');
      const learnerOption = learner.locator('main .attempt-choice-text').first();
      await expect(learnerStem.locator('.almeaa-rtl-frac-num')).toHaveText('٥');
      await expect(learnerOption.locator('bdi[dir="ltr"]')).toHaveText(option);
      expect(await learnerStem.innerHTML()).toBe(await authorStem.innerHTML());
      expect(await learnerOption.innerHTML()).toBe(await authorOption.innerHTML());
    } finally {
      await learner.close();
    }
  });
}

test('manual authoring checks exact stem once per save intent and duplicate cancellation writes nothing',async({page})=>{
  const checked:string[]=[];
  let created=0;
  await page.route('**/api/v1/questions/duplicate-stem-preflight',r=>{
    const body=r.request().postDataJSON() as {items:Array<{pathId:string;subjectId:string;text:string}>};
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({pathId:'path-1',subjectId:'subject-1'});
    checked.push(body.items[0].text);
    return json(r,{warnings:checked.length===1?[{index:0,existing:true,withinBatch:false}]:[]});
  });
  await page.route('**/api/v1/questions',r=>{
    if(r.request().method()!=='POST')return r.fallback();
    created++;
    const body=r.request().postDataJSON() as {version:{text:string;options:Array<{text:string;assetId:string}>;skillLinks:unknown[]}};
    return json(r,{question:{...summary,version:{...body.version,version:1,aiContext:{},sourceMeta:{},imageAssetId:'',imageUrl:'',optionsEmbeddedInImage:false,correctOptionIndex:1},options:body.version.options.map((o,index)=>({...o,index})),skillLinks:body.version.skillLinks}},201);
  });
  await openDraft(page);
  await page.getByLabel('كود السؤال الجديد').fill('Q-PREFLIGHT');
  expect(checked).toEqual([]);
  const save=page.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true});
  page.once('dialog',dialog=>{expect(dialog.message()).toContain('متكرر');return dialog.dismiss();});
  await save.click();
  await expect.poll(()=>checked.length).toBe(1);
  expect(created).toBe(0);
  await expect(save).toBeEnabled();
  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٣ + ٥؟');
  await save.click();
  await expect.poll(()=>created).toBe(1);
  expect(checked).toEqual(['ما ناتج ٣ + ٤؟','ما ناتج ٣ + ٥؟']);
});
