import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-nafes',code:'NAFES',name:'نافس',description:'',sortOrder:3},{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1},{id:'path-2',code:'TAH',name:'التحصيلي',description:'',sortOrder:2}],
  subjects:[{id:'subject-nafes',pathId:'path-nafes',code:'MATH3M',name:'رياضيات ثالث متوسط',sortOrder:1},{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1},{id:'subject-chem',pathId:'path-2',code:'CHEM',name:'الكيمياء',sortOrder:1},{id:'subject-phy',pathId:'path-2',code:'PHY',name:'الفيزياء',sortOrder:2}],
  skills:[{id:'skill-nafes',subjectId:'subject-nafes',code:'NAF-NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1},{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}],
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

test('draft preview measures choices with the shared responsive grid', async ({page})=>{
  await page.setViewportSize({width:820,height:1180});
  await openDraft(page);
  const preview=page.getByTestId('question-draft-preview');
  const grid=preview.getByRole('list',{name:'خيارات السؤال'});
  await expect(grid).toHaveClass(/automatic-choice-grid/);
  await expect(grid.getByRole('listitem')).toHaveCount(4);
  const columns=()=>grid.evaluate(el=>el.style.getPropertyValue('--automatic-choice-columns'));
  await expect.poll(columns).toBe('4');
  await page.getByLabel('نص الخيار 1').fill('x'.repeat(30));
  await expect.poll(columns).toBe('2');
  await page.getByLabel('نص الخيار 1').fill('x'.repeat(120));
  await expect.poll(columns).toBe('1');
  await page.getByLabel('نص الخيار 1').fill('٦');
  await expect.poll(columns).toBe('4');
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:900});
    await expect.poll(columns).toMatch(/^[124]$/);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
  }
  await preview.getByRole('button',{name:/مراجع/}).click();
  await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(1);
  await expect(preview.locator('[data-correct-option="true"]')).toContainText('٧');
  const before=await preview.evaluate(el=>getComputedStyle(el).backgroundColor);
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await expect.poll(()=>preview.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(before);
  await expect(preview.locator('[data-correct-option="true"]')).toContainText('٧');
});

test('draft preview shares the stem figure layout without merging the prompt', async ({page})=>{
  await page.setViewportSize({width:820,height:1180});
  await openDraft(page);
  const preview=page.getByTestId('question-draft-preview');
  await page.getByLabel('وصف صورة السؤال').fill('رسم تجريبي');
  await page.getByLabel('ملف صورة السؤال').setInputFiles({name:'figure.webp',mimeType:'image/webp',buffer:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')});
  await expect(preview.getByRole('img',{name:'رسم تجريبي'})).toBeVisible();
  const stem=preview.locator('.learner-stem-layout');
  await expect(stem.locator('.learner-stem-text')).toContainText('ما ناتج ٣ + ٤؟');
  await expect(stem.locator('.learner-stem-figure img')).toBeVisible();
  await expect.poll(()=>stem.locator('.learner-stem-figure img').evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect.poll(()=>stem.evaluate(el=>getComputedStyle(el).flexDirection)).toBe(
    await stem.evaluate(el=>(el.parentElement?.clientWidth ?? 0)>=640?'row':'column')
  );
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>stem.evaluate(el=>getComputedStyle(el).flexDirection)).toBe('column');
  await expect(preview.getByRole('list',{name:'خيارات السؤال'}).getByRole('listitem')).toHaveCount(4);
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
  await save.click();
  await expect(page.getByTestId('confirm-dialog')).toContainText('متكرر');
  await page.getByTestId('confirm-dialog-cancel').click();
  await expect.poll(()=>checked.length).toBe(1);
  expect(created).toBe(0);
  await expect(save).toBeEnabled();
  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٣ + ٥؟');
  await save.click();
  await expect.poll(()=>created).toBe(1);
  expect(checked).toEqual(['ما ناتج ٣ + ٤؟','ما ناتج ٣ + ٥؟']);
});

for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
  test(`native formula composer targets independent fields and shares RTL preview at ${width}`,async({page},testInfo)=>{
    await page.setViewportSize({width,height});await openDraft(page);
    await expect(page.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('rtl');
    await expect(page.getByLabel('حروف الاختيارات الافتراضية')).toHaveValue('arabic');
    const first=page.getByLabel('نص الخيار 1'),second=page.getByLabel('نص الخيار 2'),hint=page.getByLabel('تلميح السؤال الجديد');
    await first.fill('');await hint.fill('تلميح محفوظ');
    await page.getByRole('button',{name:'إدراج معادلة في الخيار 1',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'محرر المعادلات البصري'});
    await expect(dialog).toBeVisible();await expect(dialog).toContainText('الخيار 1');
    await dialog.getByRole('button',{name:'كسر',exact:true}).click();
    await dialog.getByLabel('البسط').fill('٢');await dialog.getByLabel('المقام').fill('٣');
    await expect(dialog.locator('.almeaa-rtl-frac-num')).toHaveText('٢');
    await expect(dialog.locator('.almeaa-rtl-frac-den')).toHaveText('٣');
    await page.screenshot({path:testInfo.outputPath('native-formula-'+width+'.png'),fullPage:true});
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(first).toHaveValue('$\\frac{٢}{٣}$');await expect(first).toBeFocused();
    await expect(second).toHaveValue('٧');await expect(hint).toHaveValue('تلميح محفوظ');
    await expect(page.getByLabel('الإجابة الصحيحة 2')).toBeChecked();
    await first.evaluate(el=>{(el as HTMLInputElement).setSelectionRange(8,8);});
    await page.getByRole('button',{name:'إدراج معادلة في الخيار 1',exact:true}).click();
    await expect(dialog.getByLabel('صيغة LaTeX')).toHaveValue('\\frac{٢}{٣}');
    await dialog.getByRole('button',{name:'تحرير القالب بصريًا',exact:true}).click();
    await expect(dialog.getByLabel('البسط')).toHaveValue('٢');
    await expect(dialog.getByLabel('المقام')).toHaveValue('٣');
    await dialog.getByRole('button',{name:'جذر تربيعي',exact:true}).click();
    await dialog.getByLabel('ما تحت الجذر').fill('٤');
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(first).toHaveValue('$\\sqrt{٤}$');
    await page.getByRole('button',{name:'إدراج معادلة في الخيار 2',exact:true}).click();
    await dialog.getByRole('button',{name:'جذر تربيعي'}).click();await dialog.getByLabel('ما تحت الجذر').fill('س');
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(second).toHaveValue('٧');
    await expect(second).toBeFocused();
    await page.getByRole('button',{name:'إدراج معادلة في التلميح',exact:true}).click();
    await dialog.getByRole('button',{name:'صيغة LaTeX',exact:true}).click();
    await dialog.getByLabel('صيغة LaTeX').fill('س^{٢}');
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(hint).toHaveValue('تلميح محفوظ$س^{٢}$');
    const preview=page.getByTestId('question-draft-preview');
    await expect(preview.locator('.almeaa-rtl-sqrt-body')).toHaveText('٤');
    await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
    await page.getByLabel('مسار السؤال الجديد').selectOption('path-2');
    await page.getByLabel('مادة السؤال الجديد').selectOption('subject-chem');
    await expect(page.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('ltr');
    await expect(page.getByLabel('حروف الاختيارات الافتراضية')).toHaveValue('latin');
    const stem=page.getByLabel('نص السؤال الجديد');
    await stem.fill('الصيغة الكيميائية: ');
    await page.getByRole('button',{name:'إدراج معادلة في نص السؤال',exact:true}).click();
    await dialog.getByRole('button',{name:'دليل سفلي',exact:true}).click();
    await dialog.getByLabel('الأساس').fill('H');await dialog.getByLabel('الدليل').fill('2');
    await dialog.getByRole('button',{name:'إضافة جزء للمعادلة',exact:true}).click();
    await dialog.getByLabel('الأساس').fill('SO');await dialog.getByLabel('الدليل').fill('4');
    await expect(dialog.locator('.katex')).toBeVisible();
    // Preserve compound scientific symbols and ASCII numerals.
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(stem).toHaveValue('الصيغة الكيميائية: $H_{2}SO_{4}$');
    await expect(preview.locator('.katex').first()).toBeVisible();
    await expect(preview.getByRole('list',{name:'خيارات السؤال'})).toContainText('A');
    await page.getByLabel('مادة السؤال الجديد').selectOption('subject-phy');
    await expect(page.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('ltr');
    await expect(page.getByLabel('حروف الاختيارات الافتراضية')).toHaveValue('latin');
    const explanation=page.getByLabel('شرح السؤال الجديد');
    await explanation.fill('قانون نيوتن: ');
    await page.getByRole('button',{name:'إدراج معادلة في الشرح',exact:true}).click();
    await dialog.getByRole('button',{name:'تعبير',exact:true}).click();
    await dialog.getByLabel('التعبير').fill('F=ma');
    await expect(dialog.locator('.katex')).toBeVisible();
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(explanation).toHaveValue('قانون نيوتن: $F=ma$');
    await stem.fill('<b>$x</b>$ rest');
    await stem.evaluate(node=>(node as HTMLTextAreaElement).setSelectionRange(4,4));
    await page.getByRole('button',{name:'إدراج معادلة في نص السؤال',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('اختر موضعًا داخل نص الحقل، بعيدًا عن علامات التنسيق.',{exact:true})).toBeVisible();
    await expect(stem).toHaveValue('<b>$x</b>$ rest');
    await stem.fill('<b>$a&lt;b$</b>');
    await stem.evaluate(node=>(node as HTMLTextAreaElement).setSelectionRange(4,4));
    await page.getByRole('button',{name:'إدراج معادلة في نص السؤال',exact:true}).click();
    await expect(dialog.getByLabel('صيغة LaTeX')).toHaveValue('a&lt;b');
    await expect(dialog.locator('.katex')).toBeVisible();
    await dialog.getByRole('button',{name:'إدراج المعادلة',exact:true}).click();
    await expect(stem).toHaveValue('<b>$a&lt;b$</b>');
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  });
}

for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
  test(`NAFES author and learner share LTR comparisons and repeating decimals at ${width}px`, async ({browser,page,baseURL},testInfo) => {
    await page.setViewportSize({width,height});
    await openDraft(page);
    await page.getByLabel('مسار السؤال الجديد').selectOption('path-nafes');
    await page.getByLabel('مادة السؤال الجديد').selectOption('subject-nafes');
    await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-nafes');
    await expect(page.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('rtl');
    await page.getByLabel('اتجاه الرياضيات الافتراضي').selectOption('ltr');
    await expect(page.getByLabel('حروف الاختيارات الافتراضية')).toHaveValue('arabic');
    const text = 'إذا كان س < −٦ أو ٦ > س > −٤';
    const option = '٠,٠٥̅';
    await page.getByLabel('نص السؤال الجديد').fill(text);
    await page.getByLabel('نص الخيار 1').fill(option);
    await expect(page.getByLabel('نص السؤال الجديد')).toHaveValue(text);
    await expect(page.getByLabel('نص الخيار 1')).toHaveValue(option);
    const preview = page.getByTestId('question-draft-preview');
    const authorStem = preview.locator('article .question-rich-content').first();
    const authorOption = preview.locator('li .question-rich-content').first();
    await expect(authorStem.locator('.question-ltr-notation')).toHaveText(['س < −٦','٦ > س > −٤']);
    await expect(authorOption.locator('.question-repeating-digits')).toHaveText('٥');
    await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
    await preview.screenshot({path:testInfo.outputPath('nafes-preview.png')});

    const learner = await browser.newPage({baseURL,viewport:{width,height}});
    try {
      await learner.route('**/api/v1/auth/me', route => json(route,{user:{...admin,id:'student-nafes',email:'student@example.invalid',name:'طالب',role:'student',roles:['student']}}));
      await learner.route('**/api/v1/auth/csrf', route => json(route,{csrfToken:'csrf-nafes'}));
      await learner.route('**/api/v1/assessments/nafes-math/attempts', route => json(route,{attempt:{
        id:'attempt-nafes',assessmentId:'nafes-math',assessmentVersion:1,attemptNumber:1,status:'in_progress',
        title:'نافس',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,answers:[],
        questions:[{id:'q-nafes',version:1,sectionId:'',sortOrder:0,points:1,type:'mcq',text,pathCode:'NAFES',
          imageAssetId:'',imageAlt:'',optionsEmbeddedInImage:false,learnerPresentation:{mathDirection:'ltr',optionLabelStyle:'arabic'},
          options:[{index:0,text:option,assetId:''},{index:1,text:'خيار آخر',assetId:''}]}],
      }}));
      await learner.goto('/assessments/nafes-math/start',{waitUntil:'domcontentloaded'});
      const learnerStem=learner.locator('main h2 .question-rich-content');
      const learnerOption=learner.locator('main .attempt-choice-text').first();
      await expect(learnerStem.locator('.question-ltr-notation')).toHaveText(['س < −٦','٦ > س > −٤']);
      await expect(learnerOption.locator('.question-repeating-digits')).toHaveText('٥');
      expect(await learnerStem.innerHTML()).toBe(await authorStem.innerHTML());
      expect(await learnerOption.innerHTML()).toBe(await authorOption.innerHTML());
      expect(await learner.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await learner.screenshot({path:testInfo.outputPath('nafes-learner.png')});
    } finally { await learner.close(); }
  });
}

test('generated question is editable in the canonical factory and invalid key is not silently set or saved',async({page})=>{
  await mockBase(page);
  await page.route('**/api/v1/ai/generate-assessment/access',r=>json(r,{allowed:true}));
  await page.route('**/api/v1/ai/generate-assessment',r=>json(r,{provider:'local',model:'synthetic-fixture',latencyMs:1,questions:[{text:'ما ناتج ١+٢؟',options:['١','٣','٤','٥'],correctAnswer:-1,explanation:'نجمع العددين',difficulty:'medium',skills:['الأعداد']}]}));
  const writes: Array<{version:{correctOptionIndex:number;sourceMeta:Record<string,unknown>;explanation:string;options:Array<{text:string;assetId:string}>;skillLinks:unknown[]}}>=[];
  await page.route("**/api/v1/questions/duplicate-stem-preflight",r=>json(r,{warnings:[]}));
  await page.route('**/api/v1/questions',async r=>{
    if(r.request().method()==='POST'){const body=r.request().postDataJSON();writes.push(body);return json(r,{question:{...summary,version:{...body.version,version:1},options:body.version.options.map((o:{text:string;assetId:string},index:number)=>({...o,index})),skillLinks:body.version.skillLinks}},201);}
    return json(r,{items:[],page:1,limit:50,hasMore:false});
  });
  await page.goto('/admin/quiz-gen',{waitUntil:'domcontentloaded'});
  await page.locator('#qgen-path').selectOption('path-1');
  await page.locator('#qgen-subject').selectOption('subject-1');
  await page.locator('#qgen-skill').selectOption('skill-main');
  await page.locator('#qgen-prompt').fill('سؤال تركيبي لا يستدعي مزودًا حقيقيًا');
  await page.getByRole('button',{name:'توليد الأسئلة'}).click();
  await page.getByRole('button',{name:/حفظ في بنك الأسئلة|مراجعة في مصنع الأسئلة/}).click();
  expect(writes).toHaveLength(0);
  await expect(page.getByLabel('نص السؤال الجديد')).toHaveValue('ما ناتج ١+٢؟');
  await expect(page.getByLabel('نص الخيار 2')).toHaveValue('٣');
  await expect(page.getByLabel('المهارة الرئيسية للسؤال')).toHaveValue('skill-main');
  for(let i=1;i<=4;i++)await expect(page.getByLabel('الإجابة الصحيحة '+i)).not.toBeChecked();
  await expect(page.getByTestId('question-draft-preview')).toBeVisible();
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByLabel('شرح السؤال الجديد').fill('١+٢=٣، إجابة تمت مراجعتها');
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0].version.correctOptionIndex).toBe(1);
  expect(writes[0].version.sourceMeta.generatedBy).toBe('local');
  expect(writes[0].version.sourceMeta.model).toBe('synthetic-fixture');
  expect(writes[0].version.explanation).toContain('تمت مراجعتها');
  await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.',{exact:false})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button',{name:'مراجعة في مصنع الأسئلة'})).toBeVisible();
});

test('leaving AI generator during pending CSRF never dispatches the stale generation request',async({page})=>{
 await mockBase(page);
 await page.route('**/api/v1/ai/generate-assessment/access',r=>json(r,{allowed:true}));
 let releaseCsrf:()=>void=()=>{};
 let csrfStarted=false, generationCalls=0, targetRequested=false;
 let releaseTarget:()=>void=()=>{};
 const targetGate=new Promise<void>(resolve=>{releaseTarget=resolve;});
 await page.route('**/src/features/questionbank/pages/QuestionBankAdminPage.tsx*',async r=>{
   targetRequested=true;
   await targetGate;
   await r.continue().catch(()=>{});
 });
 await page.route('**/api/v1/auth/csrf',async r=>{
   csrfStarted=true;
   await new Promise<void>(resolve=>{releaseCsrf=resolve;});
   await json(r,{csrfToken:'synthetic-csrf'}).catch(()=>{});
 });
 await page.route('**/api/v1/ai/generate-assessment',r=>{generationCalls++;return json(r,{provider:'local',model:'synth',latencyMs:1,questions:[]});});
 await page.goto('/admin/quiz-gen',{waitUntil:'domcontentloaded'});
 await page.locator('#qgen-path').selectOption('path-1');
 await page.locator('#qgen-subject').selectOption('subject-1');
 await page.locator('#qgen-prompt').fill('مسودة تركيبية لم يتم إرسالها');
 await page.getByRole('button',{name:'توليد الأسئلة'}).click();
 await expect.poll(()=>csrfStarted).toBe(true);
 try {
   await page.getByRole('link',{name:'العودة لبنك الأسئلة'}).click();
   await expect(page).toHaveURL(/\/admin-dashboard\/questions$/);
   await expect.poll(()=>targetRequested).toBe(true);
   releaseCsrf();
   // Keep the lazy target pending while the CSRF promise resolves.
   await page.waitForTimeout(500);
   expect(generationCalls).toBe(0);
 } finally {
   releaseTarget();
   releaseCsrf();
 }
 await expect(page.getByRole('button',{name:'سؤال جديد'})).toBeVisible();
 expect(generationCalls).toBe(0);
});
