import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
import { expect, test, type Page, type Route } from '@playwright/test';
import type { QuestionCreateWrite, QuestionVersionWrite } from '../../src/features/questionbank/api/questionbank-client';
import type { WrittenQuestionUpdate } from '../../src/features/questionbank/utils/writtenQuestionUpdates';

type WrittenSourceMeta = {
  learnerPresentation: { optionLabels: string[]; optionLabelStyle?: string; showOptionLabels?: boolean; showOptionText?: boolean };
  [key: string]: unknown;
};
type QuestionVersionWritePayload = Omit<QuestionVersionWrite, 'sourceMeta'> & { sourceMeta: WrittenSourceMeta };
type QuestionWritePayload = Omit<Partial<QuestionCreateWrite>, 'version'> & { expectedCurrentVersion?: number; version: QuestionVersionWritePayload };
type WrittenVersionCall = { url: string; csrf?: string; body: QuestionVersionWritePayload & { expectedCurrentVersion?: number } };
type WrittenWorkflowCall = { url: string; csrf?: string; body: { status: string; expectedCurrentVersion?: number } };
type CollectionWritePayload = { name: string; pathId: string; subjectId: string };

const admin={
  id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,
  role:'admin',roles:['admin'],
};
const teacher={...admin,id:'teacher-1',email:'teacher@example.com',name:'معلم',role:'teacher',roles:['teacher']};

function json(route:Route,body:unknown,status=200){
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
}
async function auth(page:Page,user:typeof admin|typeof teacher){
  await page.route('**/api/v1/auth/me',r=>json(r,{user}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-question-bank'}));
}
const taxonomy={
  paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],
  skills:[
    {id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1},
    {id:'skill-sub',subjectId:'subject-1',parentSkillId:'skill-main',code:'NUM-1',name:'النسب',description:'',kind:'sub',sortOrder:1},
  ],
};
function summary(status='draft'){
  return {
    id:'question-1',questionCode:'Q-001',currentVersion:1,workflowStatus:status,ownerType:'platform',ownerId:'',
    pathId:'path-1',pathCode:'QDR',subjectId:'subject-1',assignedTeacherId:'',type:'mcq',difficulty:'medium',examType:'',source:'manual',
    year:null,hasImage:true,hasVideo:false,hasExplanation:true,mainSkillId:'skill-main',skillIds:['skill-main'],updatedAt:'2026-09-27T10:00:00Z',
  };
}
function detail(status='draft'){
  return {
    ...summary(status),approvedBy:'',approvedAt:null,reviewerNotes:'',revenueSharePercentage:null,
    version:{version:1,type:'mcq',text:'ما ناتج ٢ + ٢؟',imageAssetId:'asset-1',imageAlt:'صورة سؤال',optionsEmbeddedInImage:false,
      correctOptionIndex:1,explanation:'الإجابة الصحيحة أربعة',hint:'اجمع العددين',solvingStrategy:'',videoUrl:'',
      sourceMeta:{},aiContext:{},voiceExplanation:{},difficulty:'medium',examType:'',source:'manual',year:null,revisionNote:''},
    options:[{index:0,text:'٣',assetId:''},{index:1,text:'٤',assetId:''}],
    skillLinks:[{skillId:'skill-main',relationType:'main'},{skillId:'skill-sub',relationType:'sub'}],
  };
}
async function mockBase(page:Page){
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,{...taxonomy,snapshot:'TAX-SNAPSHOT-QBANK',levels:[]}));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{
    questionsTotal:1,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:1,subSkillCoverage:0,
    skills:[{skillId:'skill-main',relationType:'main',questionCount:1}],skillPage:1,skillLimit:50,skillsHasMore:false,
  }));
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[summary()],page:1,limit:50,hasMore:false}));
}

for(const failure of ['csrf','conflict','denied','stale','lostReply','wrongSkills','lostAppend','server','appendCsrf','appendDenied','append400','workflow409'] as const){
  test('classification recovery without duplicate writes: '+failure,async({page})=>{
    await auth(page,admin);await mockBase(page);
    const row={...detail(),skillLinks:[]};
    const writes:string[]=[];
    await page.route('**/api/v1/questions?**',r=>json(r,{items:[row],page:1,limit:50,hasMore:false}));
    await page.route('**/api/v1/questions/question-1/*',r=>{
      const op=r.request().url().split('/').pop()!;
      if(op==='staff')return json(r,{question:row});
      const body=r.request().postDataJSON();
      writes.push(op);
      if(op==='versions'){
        if(failure==='appendCsrf')return json(r,{message:'Invalid CSRF token'},403);
        if(failure==='appendDenied')return json(r,{message:'Forbidden'},403);
        if(failure==='append400')return json(r,{message:'Invalid'},400);
        if(failure==='conflict')return json(r,{message:'Question state conflicts with the requested operation'},409);
        if(failure==='server')return json(r,{},500);
        Object.assign(row,{currentVersion:2,version:{...body.version,version:2},skillLinks:body.version.skillLinks});
        if(failure==='lostAppend')return r.abort();
      }else{
        expect(body.expectedCurrentVersion).toBe(2);
        expect(body.status).toBe('pending_review');
        if(writes.length===2&&failure==='workflow409')return json(r,{},409);
        if(writes.length===2&&failure==='csrf')return json(r,{message:'Invalid CSRF token'},403);
        if(writes.length===2&&['denied','stale'].includes(failure))return json(r,{message:'Forbidden'},403);
        row.workflowStatus='pending_review';
        if(failure==='lostReply')return r.abort();
        if(failure==='wrongSkills')return json(r,{question:{...row,skillLinks:[]}});
      }
      return json(r,{question:row});
    });
    await page.goto('/admin-dashboard/questions');
    const open=page.getByRole('button',{name:'تغيير تصنيف Q-001',exact:true});
    await open.click();
    const dialog=page.getByRole('dialog',{name:'تغيير تصنيف المهارات'});
    await dialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption('skill-main');
    await dialog.getByRole('checkbox',{name:'النسب',exact:true}).check();
    const status=dialog.getByRole('status');
    const retry=dialog.getByRole('button',{name:/إرسال الإصدار المحفوظ/});
    await dialog.getByRole('button',{name:/حفظ التصنيف للمراجعة/}).click();
    if(failure==='workflow409'){
      await expect(status).toContainText('رُفض إرسال الإصدار');
      await expect(status).toContainText('تعارض');
      expect(writes).toEqual(['versions','workflow']);
      return;
    }
    if(failure==='conflict'||failure==='server'||failure.startsWith('append')){
      if(failure==='conflict')await expect(status).toContainText('تعارض');
      if(failure==='appendCsrf')await expect(status).toContainText('تعذر التحقق من الجلسة');
      if(failure==='appendDenied')await expect(status).toContainText('العملية غير متاحة لصلاحيات الحساب');
      await expect(status).toContainText(failure!=='server'?'رُفض حفظ الإصدار':'لم يتأكد حفظ الإصدار');
      await expect(status).not.toContainText('المحاولة مجددًا');
      await expect(retry).toHaveCount(0);
      expect(writes).toEqual(['versions']);
      return;
    }
    if(failure==='wrongSkills'){
      await expect(status).toContainText('0 سؤالًا مؤكدًا');
      expect(writes).toEqual(['versions','workflow']);
      return;
    }
    if(failure==='lostAppend'){
      await expect(status).toContainText('لم يتأكد حفظ الإصدار');
      await page.reload();await open.click();
    }else{
      await expect(status).toContainText(failure==='lostReply'?'لم يتأكد إرساله':'رُفض إرسال الإصدار');
    }
    if(failure==='csrf'||failure==='denied'){
      if(failure==="csrf")await expect(status).not.toContainText("حدّث الصفحة");
      await expect(status).toContainText(failure==='csrf'?'تعذر التحقق من الجلسة':'العملية غير متاحة لصلاحيات الحساب');
      await expect(status).not.toContainText(/Invalid CSRF token|Forbidden/);
      expect(writes).toEqual(['versions','workflow']);
    }
    if(failure==='stale')row.currentVersion++;
    await retry.click();
    await expect(status).toContainText(failure==='stale'?'تغيّر':'بانتظار المراجعة');
    expect(writes).toEqual((failure==='denied'||failure==='csrf')?['versions','workflow','workflow']:['versions','workflow']);
    await expect(retry).toHaveCount(0);
  });
}

for(const failure of ['none','append','workflow','preflight','readLost'] as const){
  test('classification progress and no replay: '+failure,async({page})=>{
    await auth(page,admin);await mockBase(page);
    const rows=Array.from({length:13},(_,i)=>({...detail(),id:'q'+i,questionCode:'C-'+i,skillLinks:[]}));
    const writes:string[]=[];
    let saving=false,readFailed=false;
    let release!:()=>void;
    const blocked=new Promise<void>(resolve=>{release=resolve;});
    await page.route('**/api/v1/questions?**',r=>json(r,{items:rows,page:1,limit:50,hasMore:false}));
    await page.route('**/api/v1/questions/q*/*',async r=>{
      const [,id,operation]=new URL(r.request().url()).pathname.split('/').slice(-3);
      const row=rows.find(x=>x.id===id)!;
      if(operation==='staff'){
        if(saving&&id==='q0')await blocked;
        if(saving&&id==='q0'&&failure==='readLost'&&!readFailed){readFailed=true;return r.abort();}
        if(saving&&id==='q12'&&failure==='preflight')return json(r,{question:{...row,currentVersion:3}});
        return json(r,{question:row});
      }
      writes.push(id+':'+operation);
      if(id==='q1'&&((operation==='versions'&&failure==='append')||(operation==='workflow'&&failure==='workflow')))return r.abort();
      if(operation==='versions')Object.assign(row,{currentVersion:2,version:{...r.request().postDataJSON().version,version:2},skillLinks:r.request().postDataJSON().version.skillLinks});
      else row.workflowStatus='pending_review';
      return json(r,{question:row});
    });
    await page.goto('/admin-dashboard/questions');
    await page.getByLabel('تحديد جميع الأسئلة المعروضة',{exact:true}).check();
    await page.getByRole('button',{name:'تغيير تصنيف المحدد (13)'}).click();
    const dialog=page.getByRole('dialog',{name:'تغيير تصنيف المهارات'});
    await dialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption('skill-main');
    await dialog.getByRole('checkbox',{name:'النسب',exact:true}).check();
    const save=dialog.getByRole('button',{name:/حفظ التصنيف للمراجعة/});
    const status=dialog.getByRole('status');
    saving=true;
    await save.click();
    try{
      await expect(status).toContainText('فحص 1 من 13');
      await expect(save).toBeDisabled();
      expect(writes).toEqual([]);
    }finally{release();}
    if(failure==='readLost'){
      await expect(status).toContainText('لم تبدأ الكتابة');
      await expect(save).toBeEnabled();
      await expect(dialog.getByRole('checkbox',{name:'النسب',exact:true})).toBeChecked();
      expect(writes).toEqual([]);
      await save.click();
    }
    if(failure==='none'||failure==='readLost'){
      await expect(status).toContainText('حُفظ 13 سؤالًا');
      expect(writes).toEqual(rows.flatMap(row=>[row.id+':versions',row.id+':workflow']));
    }else if(failure==='preflight'){
      await expect(status).toContainText('لم تبدأ الكتابة');
      expect(writes).toEqual([]);
    }else{
      await expect(status).toContainText('C-1');
      await expect(status).toContainText('1 سؤالًا مؤكدًا');
      await expect(status).toContainText(failure==='append'?'لم يتأكد حفظ الإصدار':'حُفظ الإصدار');
      expect(writes).toEqual(['q0:versions','q0:workflow','q1:versions',...(failure==='workflow'?['q1:workflow']:[])]);
    }
    await expect(save).toBeDisabled();
  });
}

test('question usage cells never claim invented attempts, accuracy or elapsed time', async ({page}) => {
  await auth(page, admin);
  await mockBase(page);
  await page.route('**/api/v1/questions?**', r => json(r, {
    items: [summary('draft'), {...summary('approved'), id: 'question-2', questionCode: 'Q-002'}],
    page: 1, limit: 50, hasMore: false,
  }));
  await page.goto('/admin-dashboard/questions');
  for (const width of [390, 820, 1440]) {
    await page.setViewportSize({width, height: 844});
    const table = page.getByRole('table');
    await expect(table.getByRole('columnheader', {name: 'الاستخدام والأداء'})).toBeVisible();
    for (const code of ['Q-001', 'Q-002']) {
      const row = table.getByRole('row').filter({hasText: code});
      await expect(row).toBeVisible();
      const usage = row.getByRole('cell').nth(4);
      await expect(usage).toHaveText('لا تتوفر بيانات');
      await expect(usage).not.toContainText(/١٠٠٪|المحاولات:|متوسط الوقت:/);
    }
  }
});

async function openAnswerDraft(page:Page){
  await auth(page,admin);await mockBase(page);
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('كود السؤال الجديد').fill('Q-ANSWER-PARITY');
  await page.getByLabel('مسار السؤال الجديد').selectOption('path-1');
  await page.getByLabel('مادة السؤال الجديد').selectOption('subject-1');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-main');
  await page.getByLabel('المهارة الفرعية للسؤال').selectOption('skill-sub');
  await page.getByLabel('نص السؤال الجديد').fill('اختر الإجابة الصحيحة');
}


for (const width of [390,820,1440]) {
  test(`teacher authors a scoped text/math question without private choice upload at ${width}px`, async ({page})=>{
    await page.setViewportSize({width,height:900});
    await auth(page,teacher); await mockBase(page);
    const calls: QuestionWritePayload[]=[];
    await page.route('**/api/v1/questions',r=>{
      calls.push(r.request().postDataJSON());
      return json(r,{question:{...detail('draft'),ownerType:'teacher',ownerId:teacher.id,assignedTeacherId:teacher.id}},201);
    });
    await page.goto('/admin-dashboard/questions');
    await page.getByRole('button',{name:'سؤال جديد'}).click();
    await page.getByLabel('كود السؤال الجديد').fill('TEACHER-MATH');
    await page.getByLabel('مسار السؤال الجديد').selectOption('path-1');
    await page.getByLabel('مادة السؤال الجديد').selectOption('subject-1');
    await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-main');
    await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٣ + ٤؟');
    await page.getByLabel('نص الخيار 1').fill('٦');
    await page.getByLabel('نص الخيار 2').fill('٧');
    await page.getByLabel('الإجابة الصحيحة 2').check();
    await expect(page.getByLabel('ملف صورة الخيار 1')).toHaveCount(0);
    const preview=page.getByTestId('question-draft-preview');
    await expect(preview).toContainText('ما ناتج ٣ + ٤؟');
    await expect(preview.locator('[data-correct-option="true"]')).toHaveCount(0);
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
    await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.')).toBeVisible();
    expect(calls).toHaveLength(1);
    expect(calls[0].version).toMatchObject({pathId:'path-1',subjectId:'subject-1',correctOptionIndex:1,options:[{text:'٦',assetId:''},{text:'٧',assetId:''}]});
  });
}

test('question presentation stores label-only choices separately from their text', async ({page})=>{
  let payload!: QuestionWritePayload;
  await page.route('**/api/v1/questions',r=>{payload=r.request().postDataJSON();return json(r,{question:detail()},201)});
  await openAnswerDraft(page);
  await expect(page.getByLabel('حروف الاختيارات الافتراضية')).toHaveValue('arabic');
  await expect(page.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('rtl');
  await page.getByLabel('رقم السؤال الاختياري').fill('23');
  await page.getByLabel('حروف الاختيارات الافتراضية').selectOption('latin');
  await page.getByLabel('إظهار نص الاختيارات').uncheck();
  await page.getByLabel('رمز الخيار 1').fill('A');
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.')).toBeVisible();
  expect(payload.version.options).toEqual(Array.from({length:4},()=>({text:'',assetId:''})));
  expect(payload.version.correctOptionIndex).toBe(1);
  expect(payload.version.sourceMeta.learnerPresentation).toMatchObject({questionNumber:'23',optionLabelStyle:'latin',showOptionText:false,showOptionLabels:true,optionLabels:['A','','','']});
});

test('editing presentation creates a version without discarding question content', async ({page})=>{
  await auth(page,admin); await mockBase(page);
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question:detail()}));
  let payload!: QuestionWritePayload;
  await page.route('**/api/v1/questions/question-1/versions',r=>{payload=r.request().postDataJSON();return json(r,{question:{...detail(),currentVersion:2}},201)});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  await page.getByRole('button',{name:'تعديل طريقة عرض السؤال'}).click();
  await page.getByLabel('رقم السؤال في الإصدار').fill('17');
  await page.getByLabel('حروف الاختيارات في الإصدار').selectOption('latin');
  await page.getByRole('button',{name:'حفظ إصدار جديد'}).click();
  await expect.poll(()=>payload?.expectedCurrentVersion).toBe(1);
  expect(payload.version.sourceMeta.learnerPresentation).toMatchObject({questionNumber:'17',optionLabelStyle:'latin'});
  expect(payload.version.text).toBe(detail().version.text);
  expect(payload.version.explanation).toBe(detail().version.explanation);
  expect(payload.version.correctOptionIndex).toBe(1);
  expect(payload.version.options).toEqual(detail().options.map(({text,assetId})=>({text,assetId})));
});


test('review preview simulates phone and tablet on a wide screen', async ({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await auth(page,admin); await mockBase(page);
  const stem = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#eef2ff"/><circle cx="150" cy="100" r="60" fill="none" stroke="#3730a3" stroke-width="4"/></svg>');
  const question = {
    ...detail('pending_review'),
    version:{...detail().version, text:'ما ناتج ٢ + ٢؟', imageAssetId:'', imageUrl:stem, correctOptionIndex:1},
    options:['٣٠٠ سم','٤٠٠ سم','٥٠٠ سم','٦٠٠ سم'].map((text,index)=>({index,text,assetId:''})),
  };
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  await expect(page.getByText('معاينة كما يراها الطالب')).toBeVisible();
  const pendingCaption=page.getByText('صورة النسخة الحالية (غير معتمدة):',{exact:true});
  await expect(pendingCaption).toBeVisible();
  await expect(page.getByText('صورة السؤال المعتمدة:',{exact:true})).toHaveCount(0);
  const preview = page.locator('[data-preview-width]');
  await expect(preview.getByText('صورة النسخة الحالية (غير معتمدة):')).toHaveCount(0);
  const stemImage=preview.locator('.learner-stem-figure img');
  await expect(stemImage).toHaveCount(1);
  await expect.poll(()=>stemImage.evaluate(img=>(img as HTMLImageElement).naturalWidth)).toBe(300);
  await stemImage.click();
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
  const stemLayout = preview.locator('.learner-stem-layout');
  const grid = preview.locator('.automatic-choice-grid');
  const columns = () => grid.evaluate(el=>getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim());
  const stemBoxes = () => stemLayout.evaluate(el=>{
    const text = el.querySelector('.learner-stem-text')!.getBoundingClientRect();
    const figure = el.querySelector('.learner-stem-figure')!.getBoundingClientRect();
    return {direction:getComputedStyle(el).flexDirection, textY:text.y, figureY:figure.y, figureWidth:figure.width};
  });
  // Wide preview on the desktop screen: figure beside the text, short text
  // choices in one row of four.
  await expect(preview).toHaveAttribute('data-preview-width','wide');
  await expect.poll(columns).toBe('4');
  const wideWidth = await preview.evaluate(el=>el.getBoundingClientRect().width);
  expect(wideWidth).toBeGreaterThan(820);
  const wide = await stemBoxes();
  expect(wide.direction).toBe('row');
  expect(Math.abs(wide.figureY - wide.textY)).toBeLessThan(40);
  // Phone preview in the same wide viewport must stack like a real phone:
  // figure below the text and text choices by container width (two columns),
  // not by the 1440px viewport.
  await page.getByRole('button',{name:'جوال',exact:true}).click();
  await expect(preview).toHaveAttribute('data-preview-width','phone');
  const frameWidth = await preview.evaluate(el=>el.getBoundingClientRect().width);
  expect(frameWidth).toBeLessThanOrEqual(390);
  await expect.poll(columns).toBe('2');
  const phone = await stemBoxes();
  expect(phone.direction).toBe('column');
  expect(phone.figureY).toBeGreaterThan(phone.textY);
  const tiles = await grid.locator(':scope > div').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y)};}));
  expect(tiles).toHaveLength(4);
  expect(tiles[0].y).toBe(tiles[1].y);
  expect(tiles[2].y).toBeGreaterThan(tiles[0].y);
  expect(tiles[2].y).toBe(tiles[3].y);
  // Tablet is a distinct constrained frame and remains responsive on a wide screen.
  await page.getByRole('button',{name:'تابلت',exact:true}).click();
  await expect(preview).toHaveAttribute('data-preview-width','tablet');
  const tabletWidth = await preview.evaluate(el=>el.getBoundingClientRect().width);
  expect(tabletWidth).toBeGreaterThan(frameWidth);
  expect(tabletWidth).toBeLessThanOrEqual(820);
  expect(tabletWidth).toBeLessThan(wideWidth);
  await expect.poll(columns).toBe('4');
  expect((await stemBoxes()).direction).toBe('row');
  // Back to wide restores the desktop layout.
  await page.getByRole('button',{name:'كمبيوتر',exact:true}).click();
  await expect.poll(columns).toBe('4');
  expect((await stemBoxes()).direction).toBe('row');
});

for(const width of [390,820,1440]){
  test(`authoring answer parity remaps sparse choices at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:width===390?844:1180});
    let payload!: QuestionWritePayload;
    await page.route('**/api/v1/questions',r=>{
      payload=r.request().postDataJSON();return json(r,{question:detail()},201);
    });
    await openAnswerDraft(page);
    await page.getByLabel('نص الخيار 1').fill('  ');
    await page.getByLabel('نص الخيار 2').fill('  الصحيح  ');
    await page.getByLabel('نص الخيار 3').fill('الخاطئ');
    await page.getByLabel('الإجابة الصحيحة 2').check();
    await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
    await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.')).toBeVisible();
    expect(payload.version.options).toEqual([{text:'الصحيح',assetId:''},{text:'الخاطئ',assetId:''}]);
    expect(payload.version.correctOptionIndex).toBe(0);
  });
}

test('authoring answer parity rejects a blank selected answer and preserves draft for retry',async({page})=>{
  const payloads: QuestionWritePayload[]=[];
  await page.route('**/api/v1/questions',r=>{
    payloads.push(r.request().postDataJSON());return json(r,{question:detail()},201);
  });
  await openAnswerDraft(page);
  await page.getByLabel('نص الخيار 1').fill('الخاطئ');
  await page.getByLabel('نص الخيار 2').fill('الصحيح');
  await page.getByLabel('الإجابة الصحيحة 3').check();
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('يرجى اختيار إجابة صحيحة من الاختيارات الموجودة.')).toBeVisible();
  expect(payloads).toHaveLength(0);
  await expect(page.getByLabel('كود السؤال الجديد')).toHaveValue('Q-ANSWER-PARITY');
  await expect(page.getByLabel('نص الخيار 2')).toHaveValue('الصحيح');
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.')).toBeVisible();
  expect(payloads).toHaveLength(1);
  expect(payloads[0].version.correctOptionIndex).toBe(1);
});

for(const type of ['mcq','true_false'] as const){
test(`fresh ${type} manual authoring exposes independent choices, not combined images`,async({page})=>{
  await openAnswerDraft(page);
  await page.getByLabel('نوع السؤال الجديد').selectOption(type);
  await expect(page.getByLabel('الاختيارات وقيمها داخل صورة السؤال')).toHaveCount(0);
  await expect(page.getByLabel('ملف صورة الخيار 1')).toBeVisible();
});
}

test('cloning combined legacy artwork creates only a text draft and never reuses prior image IDs', async ({page}) => {
  await auth(page,admin); await mockBase(page);
  const legacy={...detail('approved'),version:{...detail().version,text:'',optionsEmbeddedInImage:true,imageAssetId:'legacy-image'},options:[{index:0,text:'',assetId:'legacy-option-a'},{index:1,text:'',assetId:'legacy-option-b'}]};
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question:legacy}));
  let creates=0;
  await page.route('**/api/v1/questions',r=>{creates++;return json(r,{},500);});
  await page.goto('/admin-dashboard/questions');
  await page.getByTitle('فتح نسخة في المنشئ الموحد (لنقلها لمادة أخرى)').click();
  await expect(page.getByLabel('الاختيارات وقيمها داخل صورة السؤال')).toHaveCount(0);
  await expect(page.getByTestId('question-image-upload').getByRole('img')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/إزالة صورة الخيار/})).toHaveCount(0);
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('يلزم خياران على الأقل.')).toBeVisible();
  expect(creates).toBe(0);
});

test('admin desktop creates a canonical question with direct media upload and no destructive delete',async({page})=>{
  await auth(page,admin);await mockBase(page);
  let reserveCsrf='',uploadCsrf='',createCsrf='';
  let verified=true;
  const reserved='11111111-2222-4333-8444-555555555555';
  const assetID='22222222-3333-4444-8555-666666666666';
  let uploadedBytes:Buffer|null=null;
  let uploadHash='';
  let publicUploads=0;
  let createBody!: QuestionWritePayload;
  await page.route('**/api/v1/questions/create-reservations',r=>{
    reserveCsrf=r.request().headers()['x-csrf-token']||'';
    expect(r.request().postDataJSON()).toEqual({questionCode:'Q-NEW'});
    return json(r,{reservation:{id:reserved,questionCode:'Q-NEW',expiresAt:'2099-01-01T00:00:00Z'}},201);
  });
  await page.route('**/api/v1/media/uploads/presign',r=>{publicUploads++;return json(r,{message:'public forbidden'},403);});
  await page.route(`**/api/v1/media/question-figures/${reserved}/1`,r=>{
    uploadCsrf=r.request().headers()['x-csrf-token']||'';
    expect(r.request().method()).toBe('PUT');
    uploadedBytes=r.request().postDataBuffer();
    uploadHash=r.request().headers()['x-content-sha256'];
    return json(r,{asset:{id:assetID,publicUrl:`/api/v1/media/question-figures/${assetID}`,mimeType:'image/webp',sizeBytes:uploadedBytes?.length,sha256:uploadHash,status:verified?'active':'pending_upload',verifiedAt:verified?'2026-09-27T10:05:00Z':null}});
  });
  await page.route('**/api/v1/questions',async r=>{
    createCsrf=r.request().headers()['x-csrf-token']||'';
    createBody=r.request().postDataJSON();
    return json(r,{question:{...detail(),id:'question-new',questionCode:'Q-NEW',version:{...detail().version,imageAssetId:assetID}}},201);
  });

  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/admin-dashboard/questions');

  await expect(page.getByRole('heading',{name:'مركز بنك الأسئلة'})).toBeVisible();
  await expect(page.getByText('Q-001')).toBeVisible();
  await expect(page.getByText('إجمالي مطابق')).toBeVisible();
  await expect(page.getByRole('button',{name:/حذف/})).toHaveCount(0);

  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('كود السؤال الجديد').fill('Q-NEW');
  await page.getByLabel('مسار السؤال الجديد').selectOption('path-1');
  await page.getByLabel('مادة السؤال الجديد').selectOption('subject-1');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('skill-main');
  await page.getByLabel('المهارة الفرعية للسؤال').selectOption('skill-sub');
  await page.getByLabel('نص السؤال الجديد').fill('ما ناتج ٥ + ٥؟');
  await page.getByLabel('نص الخيار 1').fill('٩');
  await page.getByLabel('نص الخيار 2').fill('١٠');
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByLabel('شرح السؤال الجديد').fill('الإجابة الصحيحة عشرة');
  await page.getByLabel('وصف صورة السؤال').fill('رسم توضيحي للسؤال');
  const pngBase64=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=4;
    canvas.height=4;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='#1469ad';
    ctx.fillRect(0,0,4,4);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('ملف صورة السؤال').setInputFiles({name:'q.png',mimeType:'image/png',buffer:Buffer.from(pngBase64,'base64')});
  await page.getByRole('button',{name:'رفع وتحقق'}).click();
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  // OCR is intentionally disabled until it uses a dedicated authoring-only multimodal endpoint.
  await expect(page.getByRole('button',{name:/استخراج النص والمعادلات من الصورة/})).toHaveCount(0);
  const webp=Buffer.from(uploadedBytes??[]);
  expect(webp.subarray(0,4).toString('ascii')).toBe('RIFF');
  expect(webp.subarray(8,12).toString('ascii')).toBe('WEBP');
  expect(uploadHash).toBe(createHash('sha256').update(webp).digest('hex'));

  verified=false;
  const save=page.getByRole('button',{name:'حفظ السؤال كمسودة'});
  await page.getByLabel('ملف صورة السؤال').setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:Buffer.from(pngBase64,'base64')});
  await expect(save).toBeDisabled();
  await page.getByRole('button',{name:'رفع وتحقق'}).click();
  await expect(page.getByText('تعذر التحقق من ملف الصورة المرفوع. لم يُحفظ إصدار جديد.')).toBeVisible();
  await expect(save).toBeDisabled();
  verified=true;
  await page.getByRole('button',{name:'رفع وتحقق'}).click();
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  const imagePanel=page.getByTestId('question-image-upload');
  await expect(imagePanel.getByText('replacement.png')).toBeVisible();
  for (const [width,height] of [[390,844],[820,1180],[1440,900]]) {
    await page.setViewportSize({width,height});
    expect(await imagePanel.evaluate(panel => getComputedStyle(panel).direction)).toBe('rtl');
    expect(await imagePanel.evaluate(panel => panel.scrollWidth <= panel.clientWidth)).toBe(true);
    await test.info().attach(`verified-question-image-${width}`, {body:await imagePanel.screenshot(),contentType:'image/png'});
  }

  // Client reservation expiration is fail-closed without posting a new question.
  await page.clock.setFixedTime(new Date('2100-01-01T00:00:00Z'));
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('حجز الصور غير صالح. أعد تجهيز الصور قبل الحفظ.')).toBeVisible();
  expect(createBody).toBeUndefined();
  await page.clock.setFixedTime(new Date());
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  await expect(page.getByText('تم إنشاء السؤال كمسودة بإصدار أول.')).toBeVisible();

  expect(reserveCsrf).toBe('csrf-question-bank');
  expect(uploadCsrf).toBe('csrf-question-bank');
  expect(createCsrf).toBe('csrf-question-bank');
  expect(publicUploads).toBe(0);
  expect(createBody.creationReservationId).toBe(reserved);
  expect(createBody.version.imageAssetId).toBe(assetID);
  expect(createBody.version.skillLinks).toEqual([
    {skillId:'skill-main',relationType:'main'},
    {skillId:'skill-sub',relationType:'sub'},
  ]);

  await page.screenshot({path:'test-results/question-bank-admin-desktop.png',fullPage:true});
});

test('teacher legacy stem uploads media straight to Cloudinary with signed POST form and no secret in browser',async({page})=>{
  await auth(page,teacher);await mockBase(page);
  let uploadMethod='',uploadBody='';
  await page.route('**/api/v1/media/uploads/presign',r=>json(r,{
    asset:{id:'asset-cloudinary',publicUrl:'https://res.cloudinary.com/staging/image/upload/question.webp',mimeType:'image/webp',sizeBytes:4,sha256:'0'.repeat(64),version:1,status:'pending_upload',verifiedAt:null},
    uploadRequired:true,
    upload:{url:'https://api.cloudinary.com/v1_1/staging/image/upload',method:'POST',headers:{},formFields:{api_key:'public-key',timestamp:'1793440800',public_id:'questions/v2/Q-NEW/hash',signature:'fake-signature',context:'sha256=hash'},expiresAt:'2026-10-31T12:00:00Z'},
  }));
  await page.route('https://api.cloudinary.com/v1_1/staging/image/upload',r=>{
    uploadMethod=r.request().method();uploadBody=r.request().postData()||'';
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({secure_url:'https://res.cloudinary.com/staging/image/upload/question.webp'})});
  });
  await page.route('**/api/v1/media/uploads/asset-cloudinary/complete',r=>json(r,{
    asset:{id:'asset-cloudinary',publicUrl:'https://res.cloudinary.com/staging/image/upload/question.webp',mimeType:'image/webp',sizeBytes:4,sha256:'0'.repeat(64),version:1,status:'active',verifiedAt:'2026-10-31T11:00:00Z'},
  }));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('كود السؤال الجديد').fill('Q-NEW');
  await expect(page.getByLabel('ملف صورة الخيار 1')).toHaveCount(0);
  await page.getByLabel('ملف صورة السؤال').setInputFiles({name:'q.webp',mimeType:'image/webp',buffer:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')});
  await page.getByRole('button',{name:'رفع وتحقق'}).click();
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  expect(uploadMethod).toBe('POST');
  for(const value of ['name="file"','name="signature"','fake-signature','name="public_id"','questions/v2/Q-NEW/hash','name="context"','sha256=hash'])expect(uploadBody).toContain(value);
  expect(uploadBody).not.toContain('api_secret');
});

test('admin review workflow stays version-pinned and csrf protected',async({page})=>{
  await auth(page,admin);await mockBase(page);
  let status='draft';
  const csrf:string[]=[];

  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question:detail(status)}));
  await page.route('**/api/v1/questions/question-1/workflow',async r=>{
    csrf.push(r.request().headers()['x-csrf-token']||'');
    const body=r.request().postDataJSON() as {expectedCurrentVersion:number;status:string};
    expect(body.expectedCurrentVersion).toBe(1);
    status=body.status;
    return json(r,{question:detail(status)});
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  const detailCard = page.locator('article').filter({ has: page.getByRole('heading', { name: 'مراجعة وتعديل عرض السؤال' }) });
  await expect(detailCard.getByText('النسخة 1', { exact: true })).toBeVisible();
  const code = detailCard.getByText('Q-001', { exact: true });
  await expect(code).toBeHidden();
  await detailCard.locator('summary[aria-label="عرض كود السؤال"]').click();
  await expect(code).toBeVisible();

  await page.getByRole('button',{name:'إرسال للمراجعة'}).click();
  await expect(page.getByText('تم تحديث حالة السؤال إلى «بانتظار المراجعة».')).toBeVisible();
  await page.getByTestId('question-bank-admin').getByRole('button',{name:'اعتماد',exact:true}).click();
  await expect(page.getByText('تم تحديث حالة السؤال إلى «معتمد».')).toBeVisible();
  expect(csrf).toEqual(['csrf-question-bank','csrf-question-bank']);
});

test('admin import requires a successful dry run before write',async({page})=>{
  await auth(page,admin);await mockBase(page);
  const calls:Array<{dryRun:boolean;csrf:string}>=[];
  await page.route('**/api/v1/questions/import-batches',async r=>{
    const body=r.request().postDataJSON() as {dryRun:boolean;batchId:string;items:unknown[]};
    calls.push({dryRun:body.dryRun,csrf:r.request().headers()['x-csrf-token']||''});
    return json(r,body.dryRun?
      {status:'PASS',mode:'DRY_RUN',batchId:body.batchId,requested:1,prepared:1,inserted:0,questionCodes:['QDR-QNT-DOC-P001-Q01'],issues:[],conflicts:[]}:
      {status:'IMPORTED',mode:'WRITE',batchId:body.batchId,requested:1,prepared:1,inserted:1,questionCodes:['QDR-QNT-DOC-P001-Q01'],issues:[],conflicts:[]},
      body.dryRun?200:201);
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  const commit=page.getByRole('button',{name:'استيراد الدفعة للمراجعة'});
  await expect(commit).toBeDisabled();

  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_2026_001');
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill(JSON.stringify([{questionCode:'QDR-QNT-DOC-P001-Q01',version:{}}]));
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect(page.getByText('الدفعة جاهزة للاستيراد.')).toBeVisible();
  await expect(commit).toBeEnabled();

  await page.getByLabel('معرف دفعة الاستيراد').fill('BATCH_2026_002');
  await expect(commit).toBeDisabled();
  await expect(page.getByText('الدفعة جاهزة للاستيراد.')).toHaveCount(0);
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await commit.click();
  await expect(page.getByText('تم حفظ الدفعة كقيد مراجعة (pending_review).')).toBeVisible();
  await expect(commit).toBeDisabled();
  expect(calls).toEqual([
    {dryRun:true,csrf:'csrf-question-bank'},
    {dryRun:true,csrf:'csrf-question-bank'},
    {dryRun:false,csrf:'csrf-question-bank'},
  ]);
});

test('admin sees all structured import errors and conflicts in Arabic', async ({ page }) => {
  await auth(page, admin);
  await mockBase(page);
  let attempts = 0;
  await page.route('**/api/v1/questions/import-batches', route => {
    const { batchId, dryRun } = route.request().postDataJSON();
    expect(dryRun).toBe(true);
    const summary = { mode: 'DRY_RUN', batchId, requested: 2, prepared: 1, inserted: 0, questionCodes: [] };
    attempts += 1;
    return attempts === 1
      ? json(route, { ...summary, status: 'INVALID', conflicts: [], issues: [
        { index: 0, questionCode: 'Q-001', code: 'INVALID_TAXONOMY', message: 'Invalid taxonomy' },
        { index: 1, questionCode: 'Q-002', code: 'IMAGE_REQUIRED', message: 'Image asset is required' },
        { index: 1, questionCode: 'Q-002', code: 'REVISION_NOTE_TOO_LONG', message: 'revisionNote too long' },
      ] }, 400)
      : json(route, { ...summary, status: 'CONFLICT', prepared: 2, issues: [], conflicts: [
        { ID: 'question-1', QuestionCode: 'Q-001', ImportBatchID: 'LAST_BATCH', SourceItemID: 'doc-1' },
      ] }, 409);
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  const panel = page.getByRole('region', { name: 'استيراد الأسئلة' });
  await panel.getByLabel('معرف دفعة الاستيراد').fill('BATCH_2026_003');
  await panel.getByLabel('عناصر الدفعة بصيغة JSON').fill('[{},{}]');
  const check = panel.getByRole('button', { name: 'فحص الدفعة قبل الاستيراد' });
  const save = panel.getByRole('button', { name: 'استيراد الدفعة للمراجعة' });
  await check.click();
  await expect(panel.getByText('تحتاج الدفعة إلى تصحيح.')).toBeVisible();
  await expect(panel.getByText(/تصنيف السؤال غير صالح/)).toBeVisible();
  await expect(panel.getByText(/ملاحظة التعديل.*1000 بايت/)).toBeVisible();
  await expect(panel.getByText(/أرفق صورة WebP موثقة/)).toBeVisible();
  await expect(save).toBeDisabled();
  await check.click();
  await expect(panel.getByText('بعض الأسئلة تتعارض مع أسئلة موجودة.')).toBeVisible();
  await expect(panel.getByText('LAST_BATCH', { exact: true })).toBeVisible();
  await expect(panel.getByText(/أرفق صورة WebP موثقة/)).toHaveCount(0);
  await expect(save).toBeDisabled();
});


function writtenUpdate(number:number,code:string,figure:boolean){
  return {
    existingQuestionCode:code,number,section:1,stars:3,year:2024,page:5,tagArabic:'الأعداد',
    text:`نص مكتوب نظيف ${number}`,options:['أول','ثانٍ','ثالث','رابع'],correctIndex:2,
    explanation:`شرح ${number}`,hint:`تلميح ${number}`,solvingStrategy:`استراتيجية ${number}`,difficulty:'easy',
    aiContext:{readableText:`نص مكتوب نظيف ${number}`,speechText:`نص مكتوب نظيف ${number}`,visualDescription:figure?'وصف الرسم':'لا يوجد رسم',optionTexts:['أول','ثانٍ','ثالث','رابع'],mathExpressions:[],concepts:['مفهوم'],requiredData:['معطيات']},
    figure:figure?{file:'figures/q01.svg',alt:'رسم نظيف',description:'وصف الرسم'}:null,correctionNote:'',
  };
}
function writtenCurrent(item:WrittenQuestionUpdate,status='approved',already=false){
  return {
    ...summary(status),id:`id-${item.number}`,questionCode:item.existingQuestionCode,currentVersion:3,
    approvedBy:'admin-1',approvedAt:'2026-12-17T00:00:00Z',reviewerNotes:'',revenueSharePercentage:null,
    version:{
      version:3,type:'mcq',text:already?item.text:'نص قديم مشوش',imageAssetId:already?(item.figure?'asset-old':''):'asset-image-old',
      imageAlt:already?(item.figure?.alt||''):'صورة قديمة',optionsEmbeddedInImage:!already,correctOptionIndex:already?item.correctIndex:0,
      explanation:already?item.explanation:'شرح قديم',hint:already?item.hint:'',solvingStrategy:already?item.solvingStrategy:'',
      videoUrl:'',sourceMeta:already?{writtenUpdate:{questionNumber:item.number,section:item.section,stars:item.stars,page:item.page,tagArabic:item.tagArabic,figureDescription:item.figure?.description||'',figureFileStem:item.figure?'q01':'',figureSha256:'',figureAssetSha256:'',correctionNote:''},learnerPresentation:{questionNumber:String(item.number),showQuestionNumber:true,showOptionLabels:true,optionLabelStyle:'latin',showOptionText:true,optionLabels:['A','B','C','D']}}:{},
      aiContext:already?item.aiContext:{},voiceExplanation:{},difficulty:already?item.difficulty:'medium',examType:'tahsili',source:'مصدر محفوظ',year:already?item.year:2020,revisionNote:already?`تحديث مكتوب للسؤال ${item.number} من ملف تحديثات الأسئلة.`:'',
    },
    options:(already?item.options:['أ','ب','ج','د']).map((text:string,index:number)=>({index,text,assetId:''})),
    skillLinks:[{skillId:'skill-main',relationType:'main'},{skillId:'skill-sub',relationType:'sub'}],
  };
}
async function mockWrittenQuestions(page:Page,items:WrittenQuestionUpdate[],alreadyNumbers=new Set<number>(),statuses=new Map<number,string>()){
  await page.route('**/api/v1/questions?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search')||'';
    const matched=items.filter(item=>item.existingQuestionCode===search);
    if(!search)return json(r,{items:[summary()],page:1,limit:50,hasMore:false});
    return json(r,{items:matched.map(item=>({...summary(),id:`id-${item.number}`,questionCode:item.existingQuestionCode,currentVersion:3})),page:1,limit:100,hasMore:false});
  });
  for(const item of items){
    await page.route(`**/api/v1/questions/id-${item.number}/staff`,r=>json(r,{question:writtenCurrent(item,statuses.get(item.number)||'approved',alreadyNumbers.has(item.number))}));
  }
}

test('admin written update dry-run writes nothing then uploads privately, skips approved match and never approves',async({page})=>{
  await auth(page,admin);await mockBase(page);
  const items=[writtenUpdate(1,'Q-OLD-1',true),writtenUpdate(2,'Q-OLD-2',false),{...writtenUpdate(3,'Q-OLD-3',false),year:null}];
  await mockWrittenQuestions(page,items,new Set([2]));
  const appends:WrittenVersionCall[]=[];const workflows:WrittenWorkflowCall[]=[];let uploads=0;
  const asset={id:'asset-written-1',publicUrl:'/api/v1/media/question-figures/asset-written-1',mimeType:'image/webp',version:1,status:'active',verifiedAt:'2026-12-17T00:00:00Z'};
  await page.route('**/api/v1/media/uploads/presign',r=>{throw new Error('public figure upload forbidden');});
  await page.route('**/api/v1/media/question-figures/id-1/4',r=>{
    uploads++;expect(r.request().method()).toBe('PUT');
    expect(r.request().headers()['x-csrf-token']).toBe('csrf-question-bank');
    return json(r,{asset:{...asset,sha256:r.request().headers()['x-content-sha256'],sizeBytes:r.request().postDataBuffer()?.length}});
  });
  await page.route('**/api/v1/questions/id-*/versions',r=>{
    const body=r.request().postDataJSON();appends.push({url:r.request().url(),csrf:r.request().headers()['x-csrf-token'],body});
    const number=Number(r.request().url().match(/id-(\d+)\/versions/)?.[1]);
    return json(r,{question:{...writtenCurrent(items[number-1],'pending_review',true),currentVersion:4}},201);
  });
  await page.route('**/api/v1/questions/id-*/workflow',r=>{
    const body=r.request().postDataJSON();workflows.push({url:r.request().url(),csrf:r.request().headers()['x-csrf-token'],body});
    const number=Number(r.request().url().match(/id-(\d+)\/workflow/)?.[1]);
    return json(r,{question:{...writtenCurrent(items[number-1],'approved',true),currentVersion:4}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
  await panel.getByLabel('ملفات رسوم الأسئلة').setInputFiles({name:'q01.webp',mimeType:'image/webp',buffer:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText(/اكتمل الفحص: 3/)).toBeVisible();
  await expect(panel.getByText('محدث أصلًا')).toBeVisible();
  expect(appends).toHaveLength(0);expect(workflows).toHaveLength(0);expect(uploads).toBe(0);
  await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
  await expect(panel.getByText(/اكتمل تحديث الأسئلة: 3 من 3/)).toBeVisible();
  expect(uploads).toBe(1);expect(appends).toHaveLength(2);expect(workflows).toHaveLength(0);
  expect(appends[0].body.version.imageAssetId).toBe(asset.id);
  expect(appends[0].body.version.optionsEmbeddedInImage).toBe(false);
  expect(appends[0].body.version.sourceMeta.learnerPresentation).toEqual({showOptionLabels:true,showOptionText:true});
  expect(appends[0].body.version.year).toBe(2024);
  expect(appends[1].body.version.imageAssetId).toBe('');
  expect(appends[1].body.version.sourceMeta.learnerPresentation).toEqual({showOptionLabels:true,showOptionText:true});
  expect(appends[1].body.version.year).toBeNull();
  expect(appends.every(call=>call.csrf==='csrf-question-bank')).toBe(true);
  expect(workflows.every(call=>call.body.status==='pending_review')).toBe(true);
});



test('admin written file creates missing code for review only and rerun does not duplicate',async({page})=>{
  await auth(page,admin);await mockBase(page);
  const items=[writtenUpdate(1,'Q-OLD-1',false),writtenUpdate(2,'Q-NEW-2',false)];
  let created=false;const creates:Array<{csrf?: string; body:QuestionWritePayload}>=[];const workflows:WrittenWorkflowCall[]=[];const appends:QuestionVersionWritePayload[]=[];
  await page.route('**/api/v1/questions?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search')||'';
    if(!search)return json(r,{items:[summary()],page:1,limit:50,hasMore:false});
    const matched=items.filter(item=>item.existingQuestionCode===search&&(item.number===1||created));
    return json(r,{items:matched.map(item=>({...summary(),id:`id-${item.number}`,questionCode:item.existingQuestionCode,currentVersion:item.number===1?3:1})),page:1,limit:100,hasMore:false});
  });
  await page.route('**/api/v1/questions/id-1/staff',r=>json(r,{question:writtenCurrent(items[0],'approved',false)}));
  await page.route('**/api/v1/questions/id-2/staff',r=>json(r,{question:{...writtenCurrent(items[1],'pending_review',true),currentVersion:1}}));
  await page.route('**/api/v1/questions/id-1/versions',r=>{appends.push(r.request().postDataJSON());return json(r,{question:{...writtenCurrent(items[0],'pending_review',true),currentVersion:4}},201);});
  await page.route(url=>url.pathname==='/api/v1/questions',r=>{
    if(r.request().method()!=='POST'){
      const search=new URL(r.request().url()).searchParams.get('search')||'';
      if(!search)return json(r,{items:[summary()],page:1,limit:50,hasMore:false});
      const matched=items.filter(item=>item.existingQuestionCode===search&&(item.number===1||created));
      return json(r,{items:matched.map(item=>({...summary(),id:`id-${item.number}`,questionCode:item.existingQuestionCode,currentVersion:item.number===1?3:1})),page:1,limit:100,hasMore:false});
    }
    const body=r.request().postDataJSON();creates.push({csrf:r.request().headers()['x-csrf-token'],body});created=true;
    return json(r,{question:{...writtenCurrent(items[1],'draft',true),currentVersion:1}},201);
  });
  await page.route('**/api/v1/questions/id-*/workflow',r=>{
    const body=r.request().postDataJSON();workflows.push({url:r.request().url(),body});
    const number=Number(r.request().url().match(/id-(\d+)\/workflow/)?.[1]);
    return json(r,{question:{...writtenCurrent(items[number-1],body.status,true),currentVersion:number===1?4:1}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('مسار الأسئلة الجديدة').selectOption('path-1');
  await panel.getByLabel('مادة الأسئلة الجديدة').selectOption('subject-1');
  await panel.getByLabel('المهارة الرئيسية للأسئلة الجديدة').selectOption('skill-main');
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText(/اختر مسار ومادة ومهارة رئيسية وفرعية/)).toBeVisible();
  await expect(panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'})).toBeDisabled();
  await panel.getByLabel('المهارة الفرعية للأسئلة الجديدة').selectOption('skill-sub');
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText('سيُحدّث',{exact:true})).toBeVisible();
  await expect(panel.getByText('سيُنشأ',{exact:true})).toBeVisible();
  expect(creates).toHaveLength(0);expect(appends).toHaveLength(0);expect(workflows).toHaveLength(0);
  await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
  await expect(panel.getByText(/اكتمل تحديث الأسئلة: 2 من 2/)).toBeVisible();
  expect(creates).toHaveLength(1);
  expect(creates[0].csrf).toBe('csrf-question-bank');
  expect(creates[0].body.questionCode).toBe('Q-NEW-2');
  expect(creates[0].body.ownerType).toBe('platform');
  expect(creates[0].body.version.pathId).toBe('path-1');
  expect(creates[0].body.version.subjectId).toBe('subject-1');
  expect(creates[0].body.version.skillLinks).toEqual([{skillId:'skill-main',relationType:'main'},{skillId:'skill-sub',relationType:'sub'}]);
  expect(workflows.filter(w=>w.url.includes('id-2')).map(w=>w.body.status)).toEqual(['pending_review']);
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText('محفوظ للمراجعة')).toBeVisible();
  expect(creates).toHaveLength(1);
});

test('admin written update sends draft only to pending review',async({page})=>{
  await auth(page,admin);await mockBase(page);
  const items=[writtenUpdate(1,'Q-DRAFT-1',false)];
  await mockWrittenQuestions(page,items,new Set(),new Map([[1,'draft']]));
  const workflows:string[]=[];
  await page.route('**/api/v1/questions/id-1/versions',r=>json(r,{question:{...writtenCurrent(items[0],'draft',true),currentVersion:4}},201));
  await page.route('**/api/v1/questions/id-1/workflow',r=>{
    const body=r.request().postDataJSON();workflows.push(body.status);
    return json(r,{question:{...writtenCurrent(items[0],body.status,true),currentVersion:4}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText(/اكتمل الفحص: 1/)).toBeVisible();
  await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
  await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();
  expect(workflows).toEqual(['pending_review']);
});

test('admin written update stops at first failure and marks the rest not started',async({page})=>{
  await auth(page,admin);await mockBase(page);
  const items=[writtenUpdate(1,'Q-FAIL-1',false),writtenUpdate(2,'Q-FAIL-2',false)];
  await mockWrittenQuestions(page,items);
  const appends:string[]=[];
  await page.route('**/api/v1/questions/id-*/versions',r=>{appends.push(r.request().url());return json(r,{message:'تعارض إصدار'},409);});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText(/اكتمل الفحص: 2/)).toBeVisible();
  await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
  await expect(panel.getByText(/توقف التنفيذ عند أول فشل/)).toBeVisible();
  await expect(panel.getByText('لم يبدأ',{exact:true})).toBeVisible();
  expect(appends).toHaveLength(1);
});

test('admin written update rejects invalid JSON before any write',async({page})=>{
  await auth(page,admin);await mockBase(page);
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{bad')});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText('ملف JSON غير صالح.')).toBeVisible();
  await expect(panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'})).toBeDisabled();
});

test('teacher cannot start quick classification of platform questions',async({page})=>{
  await auth(page,teacher);await mockBase(page);
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[detail('approved'),{...detail('draft'),id:'q2',questionCode:'Q-002'}],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await expect(page.getByText('Q-002',{exact:true}).first()).toBeVisible({timeout:15000});
  for(const mode of ['عرض الجدول','عرض المراجعة المتتابعة']){
    await page.getByRole('button',{name:mode,exact:true}).click();
    for(const code of ['Q-001','Q-002']){
      const row=page.getByLabel('تحديد السؤال '+code,{exact:true});
      await row.check();
      await expect(row).toBeChecked();
    }
    await expect(page.getByRole('button',{name:/تغيير تصنيف/})).toHaveCount(0);
    await page.getByLabel('تحديد جميع الأسئلة المعروضة',{exact:true}).uncheck();
  }
});

test('teacher mobile gets bounded authoring workspace without admin import controls',async({page})=>{
  await auth(page,teacher);await mockBase(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/admin-dashboard/questions');

  await expect(page.getByRole('heading',{name:'مركز بنك الأسئلة'})).toBeVisible();
  await expect(page.getByText('Q-001')).toBeVisible();
  await expect(page.getByRole('region',{name:'استيراد الأسئلة'})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'سؤال جديد'})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);

  await page.getByRole('button',{name:'فتح قائمة الإدارة'}).click();
  const drawer=page.getByTestId('admin-mobile-drawer');
  await expect(drawer.getByText('إدارة المحتوى التعليمي')).toBeVisible();
  const planned=drawer.getByRole('button',{name:'أقسام قيد النقل (1)'});
  await expect(planned).toBeVisible();
  // Current behavior: «اعتماد المحتوى» is a direct nav item for teachers.
  // Whether it should stay visible to teachers is a product decision that
  // still needs Nasef's confirmation; do not hide it here unilaterally.
  await expect(drawer.getByText('اعتماد المحتوى')).toBeVisible();
  await planned.click();
  await expect(drawer.getByText('اعتماد المحتوى')).toBeVisible();
  await page.getByRole('button',{name:'فتح قائمة الإدارة'}).click();

  await page.screenshot({path:'test-results/question-bank-teacher-mobile.png',fullPage:true});
});


test('admin tablet keeps dashboard hierarchy readable without horizontal page overflow',async({page})=>{
  await auth(page,admin);await mockBase(page);
  await page.setViewportSize({width:820,height:1180});
  await page.goto('/admin-dashboard/questions');

  await expect(page.getByRole('heading',{name:'مركز بنك الأسئلة'})).toBeVisible();
  await expect(page.getByText('Q-001')).toBeVisible();
  await expect(page.getByText('إجمالي مطابق')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:'test-results/question-bank-admin-tablet.png',fullPage:true});
});

test('admin adds selected questions to an existing bank without deleting or replacing them', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[
    {id:'bank-blue',pathId:'path-1',subjectId:'subject-1',name:'البنك الأزرق',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false},
  ]}));
  let payload:unknown;
  await page.route('**/api/v1/questions/collections/bank-blue/members',r=>{
    payload=r.request().postDataJSON();
    expect(r.request().headers()['x-csrf-token']).toBe('csrf-question-bank');
    return json(r,{changed:1});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await page.getByLabel('تحديد جميع الأسئلة المعروضة').check();
  await page.getByLabel('البنك المستهدف للمحدد').selectOption('bank-blue');
  await page.getByRole('button',{name:'أضف المحدد للبنك'}).click();
  await expect(page.getByText('تم تعديل عضوية 1 سؤال في البنك.')).toBeVisible();
  expect(payload).toEqual({questionIds:['question-1'],operation:'add'});
});

test('admin can save and reopen a source and year rule for an existing bank', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  let bank:Record<string,unknown>={id:'bank-blue',pathId:'path-1',subjectId:'subject-1',name:'البنك الأزرق',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false};
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[bank]}));
  await page.route('**/api/v1/questions/collections/bank-blue',r=>{
    expect(r.request().headers()['x-csrf-token']).toBe('csrf-question-bank');
    bank=r.request().postDataJSON();
    expect(bank.rule).toEqual({source:'تجميع القدرات',year:2020});
    return json(r,{item:bank});
  });
  async function openBank() {
    await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
    await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
    await page.getByRole('button',{name:'إدارة البنوك',exact:true}).click();
    await page.getByLabel('إدارة بنوك المادة').selectOption('bank-blue');
  }
  await page.goto('/admin-dashboard/questions');
  await openBank();
  await page.getByLabel('مصدر السؤال المطابق').fill('تجميع القدرات');
  await page.getByLabel('سنة المصدر المطابقة').fill('2020');
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  await expect(page.getByText('تم حفظ البنك وإعدادات ظهوره.')).toBeVisible();
  await page.reload();
  await openBank();
  await expect(page.getByLabel('مصدر السؤال المطابق')).toHaveValue('تجميع القدرات');
  await expect(page.getByLabel('سنة المصدر المطابقة')).toHaveValue('2020');
});

test('admin previews all filter matches before applying bank membership', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[
    {id:'bank-blue',pathId:'path-1',subjectId:'subject-1',name:'البنك الأزرق',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false},
  ]}));
  let writes=0;
  await page.route('**/api/v1/questions/collections/bank-blue/members/filter?**',r=>{
    const req=r.request(), url=new URL(req.url());
    expect(url.searchParams.get('pathId')).toBe('path-1');
    expect(url.searchParams.get('subjectId')).toBe('subject-1');
    expect(url.searchParams.get('operation')).toBe('add');
    if(req.method()==='GET') return json(r,{matched:137,limit:5000,token:'preview'});
    writes++;
    expect(req.headers()['x-csrf-token']).toBe('csrf-question-bank');
    expect(req.postDataJSON()).toEqual({token:'preview'});
    return json(r,{matched:137,changed:137,limit:5000});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await page.getByLabel('البنك المستهدف لكل النتائج').selectOption('bank-blue');
  await page.getByRole('button',{name:'عاين كل نتائج الفلتر'}).click();
  await expect(page.getByText('عدد الأسئلة المطابقة: 137.')).toBeVisible();
  expect(writes).toBe(0);
  await page.getByLabel('إجراء كل النتائج').selectOption('remove');
  await expect(page.getByRole('button',{name:'أكّد تعديل كل النتائج'})).toHaveCount(0);
  await page.getByLabel('إجراء كل النتائج').selectOption('add');
  await page.getByRole('button',{name:'عاين كل نتائج الفلتر'}).click();
  await expect(page.getByText('عدد الأسئلة المطابقة: 137.')).toBeVisible();
  await page.getByRole('button',{name:'أكّد تعديل كل النتائج'}).click();
  await expect(page.getByText('تم تعديل عضوية 137 سؤالًا.')).toBeVisible();
  await expect(page.getByLabel('البنك المستهدف لكل النتائج')).toBeVisible();
  await expect(page.getByText('تم تعديل عضوية 137 سؤالًا.')).toBeVisible();
  expect(writes).toBe(1);
  await page.getByLabel('بحث بنك الأسئلة').fill('نطاق آخر');
  await expect(page.getByText('تم تعديل عضوية 137 سؤالًا.')).toHaveCount(0);
  await page.getByLabel('بحث بنك الأسئلة').fill('');
  await expect(page.getByLabel('البنك المستهدف لكل النتائج')).toBeVisible();
  await expect(page.getByText('تم تعديل عضوية 137 سؤالًا.')).toHaveCount(0);
  expect(writes).toBe(1);
});

test('admin uploads batch question images to R2 WebP and builds import manifest', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  let presignKind='';
  let presignCode='';
  await page.route('**/api/v1/media/uploads/presign',r=>{
    const body=r.request().postDataJSON() as {kind?:string;mimeType?:string;questionCode?:string};
    presignKind=body.kind||'';
    presignCode=body.questionCode||'';
    expect(body.mimeType).toBe('image/webp');
    return json(r,{asset:{id:'asset-webp-1',publicUrl:'https://cdn.example.test/q1.webp',mimeType:'image/webp',sizeBytes:16,sha256:'a'.repeat(64),version:1,status:'active'},uploadRequired:false});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANK01');
  await factory.getByLabel('صفحة PDF').fill('2');
  await factory.getByLabel('الصفحة المطبوعة').fill('4');
  await factory.getByLabel('أول رقم سؤال').fill('7');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('1');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');
  await factory.locator('input[type="file"]').setInputFiles({
    name:'q1.webp',
    mimeType:'image/webp',
    buffer:Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00'),
  });
  await expect(page.getByText('تم تحويل ورفع 1 صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.')).toBeVisible();
  expect(presignKind).toBe('question_import_image');
  expect(presignCode).toBe('QDR-QNT-BANK01-P004-Q07');
  const manifest=await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue();
  const parsed=JSON.parse(manifest);
  expect(parsed).toHaveLength(1);
  expect(parsed[0].questionCode).toBe('QDR-QNT-BANK01-P004-Q07');
  expect(parsed[0].version.correctOptionIndex).toBe(1);
  expect(parsed[0].version.options).toHaveLength(4);
  expect(parsed[0].version.skillLinks).toEqual([{skillId:'skill-main',relationType:'main'}]);
  expect(parsed[0].version.sourceMeta.sourceItemId).toBe('BANK01-PDF002-P004-N07');
});

test('question import factory fails closed when WebP encoding fails without calling presign', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  let presignCalls=0;
  await page.route('**/api/v1/media/uploads/presign',r=>{
    presignCalls++;
    return json(r,{},500);
  });
  await page.addInitScript(()=>{
    HTMLCanvasElement.prototype.toBlob=function(cb){ cb(null); };
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANK01');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('0');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');
  // 1x1 valid PNG
  const validPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  await factory.locator('input[type="file"]').setInputFiles({
    name:'q1.png',
    mimeType:'image/png',
    buffer:validPng,
  });
  await expect(page.getByRole('alert').filter({hasText:'WebP'})).toContainText('WebP');
  expect(presignCalls).toBe(0);
});

test('admin customizes per-item answer and difficulty and inspects or rolls back an imported batch', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);
  await page.route('**/api/v1/media/uploads/presign',r=>{
    return json(r,{asset:{id:'asset-webp-2',publicUrl:'https://cdn.example.test/q2.webp',mimeType:'image/webp',sizeBytes:16,sha256:'b'.repeat(64),version:1,status:'active'},uploadRequired:false});
  });
  await page.route('**/api/v1/questions/import-batches/BATCH_BANK01_P004',r=>{
    return json(r,{batch:{batchId:'BATCH_BANK01_P004',status:'imported',requestedCount:1,insertedCount:1,createdAt:'2026-12-04T18:00:00Z',questions:[]}});
  });
  await page.route('**/api/v1/questions/import-batches/BATCH_BANK01_P004/rollback',r=>{
    return json(r,{batch:{batchId:'BATCH_BANK01_P004',status:'rolled_back',requestedCount:1,insertedCount:1,createdAt:'2026-12-04T18:00:00Z',questions:[]}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANK01');
  await factory.getByLabel('صفحة PDF').fill('2');
  await factory.getByLabel('الصفحة المطبوعة').fill('4');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('0');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');
  await factory.locator('input[type="file"]').setInputFiles({
    name:'q1.webp',
    mimeType:'image/webp',
    buffer:Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00'),
  });
  await expect(page.getByTestId('question-import-item-review')).toBeVisible();
  await page.getByLabel('إجابة السؤال 1').selectOption('3');
  await page.getByLabel('صعوبة السؤال 1').selectOption('hard');
  const updated=JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  expect(updated[0].version.correctOptionIndex).toBe(3);
  expect(updated[0].version.difficulty).toBe('hard');

  await page.getByRole('button',{name:'فحص حالة الدفعة'}).click();
  await expect(page.getByTestId('question-import-batch-status')).toContainText('imported');
  await page.getByRole('button',{name:'التراجع عن الدفعة'}).click();
  await expect(page.getByTestId('question-import-batch-status')).toContainText('rolled_back');
});

test('admin crops a question from a multi-region page image via pointer drag and PUT/complete/import flow across 390/820/1440 RTL', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);

  // Build real 120x80 multi-region PNG fixture (top region indigo, bottom region emerald)
  const png=new PNG({width:120,height:80});
  for(let y=0;y<80;y++){
    for(let x=0;x<120;x++){
      const idx=(png.width*y+x)<<2;
      const top=y<40;
      png.data[idx]=top?40:16;
      png.data[idx+1]=top?60:140;
      png.data[idx+2]=top?200:80;
      png.data[idx+3]=255;
    }
  }
  const pagePngBuffer=PNG.sync.write(png);
  const expectedPageSha=createHash('sha256').update(pagePngBuffer).digest('hex');

  let putBytes:Buffer|null=null;
  let sourcePutBytes:Buffer|null=null;
  let completedId='';
  let sourceCompletedId='';
  let dryRunCalled=false;
  let writeCalled=false;

  await page.route('**/api/v1/media/uploads/presign',r=>{
    const body=r.request().postDataJSON() as {kind?:string;mimeType?:string;questionCode?:string;sha256?:string;sizeBytes?:number};
    expect(body.sha256).toMatch(/^[a-f0-9]{64}$/);
    const isSource = body.kind === 'question_source_page';
    expect(body.mimeType).toBe(isSource ? 'image/png' : 'image/webp');
    const id = isSource ? 'asset-source-page-1' : 'asset-crop-real-1';
    const file = isSource ? 'source1.png' : 'crop1.webp';
    const publicUrl = isSource ? '' : `https://cdn.example.test/${file}`;
    return json(r,{
      asset:{id,publicUrl,mimeType:body.mimeType,sizeBytes:body.sizeBytes,sha256:body.sha256,version:1,status:'pending_upload'},
      uploadRequired:true,
      upload:{url:`http://127.0.0.1:4173/__mock-r2/${file}`,method:'PUT',headers:{'Content-Type':body.mimeType!}},
    });
  });
  await page.route('**/__mock-r2/source1.png',r=>{
    sourcePutBytes=r.request().postDataBuffer();
    return r.fulfill({status:200,body:''});
  });
  await page.route('**/__mock-r2/crop1.webp',r=>{
    putBytes=r.request().postDataBuffer();
    return r.fulfill({status:200,body:''});
  });
  await page.route('**/api/v1/media/uploads/asset-source-page-1/complete',r=>{
    sourceCompletedId='asset-source-page-1';
    const actualSha=sourcePutBytes?createHash('sha256').update(sourcePutBytes).digest('hex'):'';
    return json(r,{asset:{id:'asset-source-page-1',publicUrl:'',mimeType:'image/png',sizeBytes:sourcePutBytes?.length||0,sha256:actualSha,version:1,status:'active'}});
  });
  await page.route('**/api/v1/media/uploads/asset-crop-real-1/complete',r=>{
    completedId='asset-crop-real-1';
    const actualSha=putBytes?createHash('sha256').update(putBytes).digest('hex'):'';
    return json(r,{asset:{id:'asset-crop-real-1',publicUrl:'https://cdn.example.test/crop1.webp',mimeType:'image/webp',sizeBytes:putBytes?.length||0,sha256:actualSha,version:1,status:'active'}});
  });
  await page.route('**/api/v1/questions/import-batches',r=>{
    const body=r.request().postDataJSON() as {dryRun?:boolean;items?:Array<{questionCode?:string}>};
    if(body.dryRun){
      dryRunCalled=true;
      return json(r,{status:'PASS',mode:'DRY_RUN',batchId:'BATCH_BANK01_P004',requested:1,prepared:1,inserted:0,questionCodes:['QDR-QNT-BANK01-P004-Q12'],issues:[],conflicts:[]});
    }
    writeCalled=true;
    return json(r,{status:'IMPORTED',mode:'WRITE',batchId:'BATCH_BANK01_P004',requested:1,prepared:1,inserted:1,questionCodes:['QDR-QNT-BANK01-P004-Q12'],issues:[],conflicts:[]},201);
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANK01');
  await factory.getByLabel('صفحة PDF').fill('2');
  await factory.getByLabel('الصفحة المطبوعة').fill('4');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('2');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');

  const cropper=page.getByTestId('question-page-cropper');
  // Decode error check on invalid image bytes
  await cropper.locator('input[type="file"]').setInputFiles({
    name:'broken.png',
    mimeType:'image/png',
    buffer:Buffer.from('not-a-valid-png'),
  });
  await expect(cropper.getByRole('alert')).toContainText('تعذر فك تشفير صورة الصفحة');

  // Open valid 120x80 page PNG
  await cropper.locator('input[type="file"]').setInputFiles({
    name:'page-004.png',
    mimeType:'image/png',
    buffer:pagePngBuffer,
  });
  await expect(cropper.getByText('120×80px')).toBeVisible();

  // Negative check: zero width fails validation before presign
  await cropper.getByLabel('رقم السؤال المقصوص').fill('12');
  await cropper.getByLabel('عرض القص').fill('0');
  await cropper.getByRole('button',{name:/قص وإضافة إلى الدفعة/}).click();
  await expect(cropper.getByRole('alert')).toContainText('منطقة قص صحيحة');
  expect(putBytes).toBeNull();

  // Actual pointer drag selection across surface
  const surface=cropper.getByTestId('question-crop-surface');
  await surface.scrollIntoViewIfNeeded();
  const box=await surface.boundingBox();
  expect(box).not.toBeNull();
  if(box){
    await page.mouse.move(box.x+box.width*0.1,box.y+box.height*0.1);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*0.6,box.y+box.height*0.6);
    await page.mouse.up();
  }
  const draggedW=Number(await cropper.getByLabel('عرض القص').inputValue());
  const draggedH=Number(await cropper.getByLabel('ارتفاع القص').inputValue());
  expect(draggedW).toBeGreaterThan(10);
  expect(draggedH).toBeGreaterThan(10);

  // Crop -> Archive source page + WebP -> PUT -> complete -> manifest + auto-increment 12 -> 13
  await cropper.getByRole('button',{name:/قص وإضافة إلى الدفعة/}).click();
  await expect.poll(()=>sourceCompletedId).toBe('asset-source-page-1');
  await expect.poll(()=>completedId).toBe('asset-crop-real-1');
  expect(sourcePutBytes).not.toBeNull();
  expect(putBytes).not.toBeNull();
  expect(putBytes!.subarray(0,4).toString('ascii')).toBe('RIFF');
  expect(putBytes!.subarray(8,12).toString('ascii')).toBe('WEBP');
  await expect(cropper.getByLabel('رقم السؤال المقصوص')).toHaveValue('13');

  const manifest=JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  expect(manifest).toHaveLength(1);
  expect(manifest[0].questionCode).toBe('QDR-QNT-BANK01-P004-Q12');
  expect(manifest[0].version.sourceMeta).toMatchObject({
    sourceItemId:'BANK01-PDF002-P004-N12',
    sourcePageSha256:expectedPageSha,
    sourcePageAssetId:'asset-source-page-1',
    sourcePageArchiveSha256:expectedPageSha,
    sourcePageWidth:120,
    sourcePageHeight:80,
    cropWidth:draggedW,
    cropHeight:draggedH,
    cropRect:{w:draggedW,h:draggedH},
  });
  expect(manifest[0].version.sourceMeta.sourcePagePublicUrl).toBeUndefined();
  expect(manifest[0].version.sourceMeta.cropSha256).toMatch(/^[a-f0-9]{64}$/);
  expect(manifest[0].version.sourceMeta.cropSha256).not.toBe(expectedPageSha);
  expect(['webp_lossless','webp_q100_verified']).toContain(manifest[0].version.sourceMeta.cropEncoding);
  expect(manifest[0].version.skillLinks).toEqual([{skillId:'skill-main',relationType:'main'}]);

  // Execute Dry-Run -> Write
  await page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}).click();
  await expect.poll(()=>dryRunCalled).toBe(true);
  await page.getByRole('button',{name:'استيراد الدفعة للمراجعة'}).click();
  await expect.poll(()=>writeCalled).toBe(true);

  // Interactive & RTL layout verification at 390 / 820 / 1440
  for (const vp of [{width:390,height:844},{width:820,height:1180},{width:1440,height:900}]) {
    await page.setViewportSize(vp);
    await expect(cropper.getByRole('button',{name:/قص وإضافة إلى الدفعة/})).toBeVisible();
    await expect(page.getByTestId('question-import-item-review')).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2);
    expect(overflow).toBe(false);
  }
});

test('clicking إدارة البنوك without subject lets admin select path and subject inline and create collection', async ({page})=>{
  await auth(page,admin); await mockBase(page);
  let createdBody:CollectionWritePayload|null=null;
  await page.route('**/api/v1/questions/collections**', async r=>{
    if(r.request().method()==='POST'){
      createdBody=r.request().postDataJSON();
      return json(r,{item:{id:'col-1',pathId:'path-1',subjectId:'subject-1',slug:'most-repeated',name:createdBody.name,kind:'collection',color:'blue',sortOrder:0,isActive:true,showPractice:true,showSkills:true,showExams:true,showMocks:true}},201);
    }
    return json(r,{items:createdBody?[{id:'col-1',pathId:'path-1',subjectId:'subject-1',slug:'most-repeated',name:createdBody.name,kind:'collection',color:'blue',sortOrder:0,isActive:true,showPractice:true,showSkills:true,showExams:true,showMocks:true}]:[]});
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'إدارة البنوك'}).click();

  const prompt=page.getByTestId('collections-scope-prompt');
  await expect(prompt).toBeVisible();
  await prompt.getByLabel('اختر المسار لإدارة البنوك').selectOption('path-1');
  await prompt.getByLabel('اختر المادة لإدارة البنوك').selectOption('subject-1');

  await expect(page.getByLabel('إدارة بنوك المادة')).toBeVisible();
  await page.getByLabel('اسم البنك').fill('الأكثر تكرارًا');
  await page.getByRole('button',{name:'حفظ البنك'}).click();

  await expect.poll(()=>createdBody?.name).toBe('الأكثر تكرارًا');
  await expect(page.getByText('تم حفظ البنك وإعدادات ظهوره.')).toBeVisible();
  expect(createdBody?.pathId).toBe('path-1');
  expect(createdBody?.subjectId).toBe('subject-1');
});

test('CollectionsManager shows error retry, resets page to 1 on scope change, and fits 390/820/1440 RTL', async ({page})=>{
  await auth(page,admin); await mockBase(page);
  let collectionsCalls=0;
  let lastQuestionPage='';
  await page.route('**/api/v1/questions?**',r=>{
    lastQuestionPage=new URL(r.request().url()).searchParams.get('page')||'1';
    return json(r,{items:[summary()],page:Number(lastQuestionPage),limit:50,hasMore:true});
  });
  await page.route('**/api/v1/questions/collections**',r=>{
    collectionsCalls++;
    if(collectionsCalls===1)return json(r,{message:'db timeout'},500);
    return json(r,{items:[{id:'col-1',pathId:'path-1',subjectId:'subject-1',slug:'blue',name:'الأقسام الزرقاء',kind:'collection',color:'blue',sortOrder:0,isActive:true,showPractice:true,showSkills:false,showExams:false,showMocks:false}]});
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'التالي'}).click();
  await expect.poll(()=>lastQuestionPage).toBe('2');

  await page.getByRole('button',{name:'إدارة البنوك'}).click();
  const prompt=page.getByTestId('collections-scope-prompt');
  await prompt.getByLabel('اختر المسار لإدارة البنوك').selectOption('path-1');
  await prompt.getByLabel('اختر المادة لإدارة البنوك').selectOption('subject-1');

  await expect.poll(()=>lastQuestionPage).toBe('1');
  await expect(page.getByRole('alert').getByText('تعذر تحميل بنوك المادة.')).toBeVisible();
  await page.getByRole('button',{name:'إعادة المحاولة'}).click();
  await expect(page.getByLabel('إدارة بنوك المادة').locator('option',{hasText:'الأقسام الزرقاء'})).toBeAttached();

  for(const vp of [{width:390,height:844},{width:820,height:1180},{width:1440,height:900}]){
    await page.setViewportSize(vp);
    await expect(page.getByLabel('اسم البنك')).toBeVisible();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2);
    expect(overflow).toBe(false);
  }
});

test('admin edits bank lifecycle and sees the distinct count change on archive and restore', async ({page})=>{
  await auth(page,admin); await mockBase(page);
  let bank:Record<string,unknown>={id:'bank-life',pathId:'path-1',subjectId:'subject-1',name:'بنك دورة الحياة',description:'وصف قديم',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false,showLibrary:false,sortOrder:3,isArchived:false,questionCount:7};
  const saved:Array<Record<string,unknown>>=[];
  await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[bank]}));
  await page.route('**/api/v1/questions/collections/bank-life',async r=>{
    const body=r.request().postDataJSON() as Record<string,unknown>; saved.push(body);
    bank={...bank,...body,questionCount:body.isArchived?0:7};
    return json(r,{item:bank});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await page.getByRole('button',{name:'إدارة البنوك',exact:true}).click();
  await page.getByLabel('إدارة بنوك المادة').selectOption('bank-life');
  const summary=page.getByTestId('collection-lifecycle-summary');
  await expect(summary).toContainText('العدد الفريد: 7');
  await expect(summary).toContainText('نشط');
  await expect(page.getByLabel('وصف البنك (اختياري)')).toHaveValue('وصف قديم');
  await page.getByLabel('وصف البنك (اختياري)').fill('وصف محدث للبنك');
  await page.getByLabel('ترتيب البنك').fill('12');
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  await expect.poll(()=>saved.at(-1)?.description).toBe('وصف محدث للبنك');
  expect(saved.at(-1)).toMatchObject({sortOrder:12,isArchived:false});
  await expect(summary).toContainText('العدد الفريد: 7');
  await page.getByRole('checkbox',{name:/أرشفة البنك/}).check();
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  await expect.poll(()=>saved.at(-1)?.isArchived).toBe(true);
  await expect(summary).toContainText('مؤرشف');
  await expect(summary).toContainText('العدد الفريد: 0');
  await page.getByRole('checkbox',{name:/أرشفة البنك/}).uncheck();
  await page.getByRole('button',{name:'حفظ البنك',exact:true}).click();
  await expect.poll(()=>saved.at(-1)?.isArchived).toBe(false);
  await expect(summary).toContainText('العدد الفريد: 7');
});

function buildTwoPagePdf(): Buffer {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 140] /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 140] /Contents 6 0 R >>\nendobj\n',
    '5 0 obj\n<< /Length 44 >>\nstream\n0.1 0.2 0.8 rg\n10 10 180 120 re\nf\nendstream\nendobj\n',
    '6 0 obj\n<< /Length 44 >>\nstream\n0.1 0.6 0.3 rg\n10 10 180 120 re\nf\nendstream\nendobj\n',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

test('admin navigates multi-page PDF, crops page 2 with private PDF archival, and resumes saved draft across reload', async ({page})=>{
  await auth(page,admin);
  await mockBase(page);

  const pdfBuffer=buildTwoPagePdf();
  const expectedPdfSha=createHash('sha256').update(pdfBuffer).digest('hex');

  let sourcePresignMime='';
  let sourceCompletedId='';
  let cropCompletedId='';
  let sourcePutBytes:Buffer|null=null;
  let cropPutBytes:Buffer|null=null;

  await page.route('**/api/v1/media/uploads/presign',r=>{
    const body=r.request().postDataJSON() as {kind?:string;mimeType?:string;sha256?:string;sizeBytes?:number};
    const isSource=body.kind==='question_source_page';
    if(isSource) sourcePresignMime=body.mimeType||'';
    const id=isSource?'asset-pdf-source-1':'asset-pdf-crop-1';
    const file=isSource?'source.pdf':'crop-p2.webp';
    return json(r,{
      asset:{id,publicUrl:isSource?'':`https://cdn.example.test/${file}`,mimeType:body.mimeType,sizeBytes:body.sizeBytes,sha256:body.sha256,version:1,status:'pending_upload'},
      uploadRequired:true,
      upload:{url:`http://127.0.0.1:4173/__mock-r2/${file}`,method:'PUT',headers:{'Content-Type':body.mimeType!}},
    });
  });
  await page.route('**/__mock-r2/source.pdf',r=>{
    sourcePutBytes=r.request().postDataBuffer();
    return r.fulfill({status:200,body:''});
  });
  await page.route('**/__mock-r2/crop-p2.webp',r=>{
    cropPutBytes=r.request().postDataBuffer();
    return r.fulfill({status:200,body:''});
  });
  await page.route('**/api/v1/media/uploads/asset-pdf-source-1/complete',r=>{
    sourceCompletedId='asset-pdf-source-1';
    return json(r,{asset:{id:'asset-pdf-source-1',publicUrl:'',mimeType:'application/pdf',sizeBytes:sourcePutBytes?.length||0,sha256:expectedPdfSha,version:1,status:'active'}});
  });
  await page.route('**/api/v1/media/uploads/asset-pdf-crop-1/complete',r=>{
    cropCompletedId='asset-pdf-crop-1';
    return json(r,{asset:{id:'asset-pdf-crop-1',publicUrl:'https://cdn.example.test/crop-p2.webp',mimeType:'image/webp',sizeBytes:cropPutBytes?.length||0,sha256:'a'.repeat(64),version:1,status:'active'}});
  });

  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');

  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANKPDF');
  await factory.getByLabel('الصفحة المطبوعة').fill('2');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('2');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');

  const cropper=page.getByTestId('question-page-cropper');
  await cropper.locator('input[type="file"]').setInputFiles({
    name:'bank-pages.pdf',
    mimeType:'application/pdf',
    buffer:pdfBuffer,
  });

  const nav=cropper.getByTestId('pdf-page-navigator');
  await expect(nav).toBeVisible();
  await expect(nav).toContainText('فهرس PDF: صفحة 1 من 2');
  await nav.getByRole('button',{name:'الصفحة التالية في PDF'}).click();
  await expect(nav).toContainText('فهرس PDF: صفحة 2 من 2');
  await expect(factory.getByLabel('صفحة PDF')).toHaveValue('2');

  const surface=cropper.getByTestId('question-crop-surface');
  await surface.scrollIntoViewIfNeeded();
  const box=await surface.boundingBox();
  expect(box).not.toBeNull();
  if(box){
    await page.mouse.move(box.x+box.width*0.15,box.y+box.height*0.15);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*0.75,box.y+box.height*0.75);
    await page.mouse.up();
  }

  await cropper.getByRole('button',{name:/قص وإضافة إلى الدفعة/}).click();
  await expect.poll(()=>sourceCompletedId).toBe('asset-pdf-source-1');
  await expect.poll(()=>cropCompletedId).toBe('asset-pdf-crop-1');
  expect(sourcePresignMime).toBe('application/pdf');
  expect(sourcePutBytes).toEqual(pdfBuffer);
  expect(cropPutBytes).not.toBeNull();
  // The mock completion handler can be entered before the browser receives
  // and commits its response. Wait for acknowledged manifest creation.
  await expect(factory.getByText('تم تحويل ورفع 1 صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.',{exact:true})).toBeVisible();
  const manifestInput=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await expect.poll(async()=>JSON.parse(await manifestInput.inputValue()).length).toBe(1);
  const manifest=JSON.parse(await manifestInput.inputValue());
  expect(manifest).toHaveLength(1);
  expect(manifest[0].version.sourceMeta).toMatchObject({
    sourcePageAssetId:'asset-pdf-source-1',
    sourcePdfSha256:expectedPdfSha,
    pdfPageNumber:2,
    pdfPageCount:2,
  });

  // Reload only after the exact scoped draft and PDF archive are persisted.
  await expect.poll(()=>page.evaluate(({sha})=>{
    const saved=JSON.parse(localStorage.getItem('qbank_import_draft_v1:admin-1:path-1:subject-1:all')||'null');
    if(!saved)return false;
    const rows=JSON.parse(saved.text);
    return rows.length===1 && saved.pdfPage===2 && saved.sourcePdfSha256===sha &&
      rows[0].version.sourceMeta.sourcePageAssetId==='asset-pdf-source-1' &&
      rows[0].version.sourceMeta.sourcePdfSha256===sha &&
      saved.archivedSources.some((entry: [string,{id:string;sha256:string}])=>entry[1].id==='asset-pdf-source-1'&&entry[1].sha256===sha);
  },{sha:expectedPdfSha})).toBe(true);
  await page.reload();
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const resumeBanner=page.getByTestId('question-import-resume-banner');
  await expect(resumeBanner).toBeVisible();
  await resumeBanner.getByRole('button',{name:'استئناف المشروع'}).click();

  await expect(factory.getByLabel('صفحة PDF')).toHaveValue('2');
  const resumedManifest=JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  expect(resumedManifest).toHaveLength(1);
  expect(resumedManifest[0].version.sourceMeta.sourcePageAssetId).toBe('asset-pdf-source-1');
  expect(resumedManifest[0].version.sourceMeta.pdfPageNumber).toBe(2);

  for(const vp of [{width:390,height:844},{width:820,height:1180},{width:1440,height:900}]){
    await page.setViewportSize(vp);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+2);
    expect(overflow).toBe(false);
  }
});

test('staff filters form one server query across all pages, including the selected bank', async ({page}) => {
  const paths=[...taxonomy.paths,{id:'path-tah',code:'TAH',name:'التحصيلي',description:'',sortOrder:2}];
  const subjects=[...taxonomy.subjects,{id:'subject-verbal',pathId:'path-1',code:'VRB',name:'اللفظي',sortOrder:2}];
  const queries:URLSearchParams[]=[];
  await auth(page,admin);
  await mockBase(page);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,{...taxonomy,paths,subjects}));
  await page.route('**/api/v1/questions/collections?**',r=>{
    const subjectId=new URL(r.request().url()).searchParams.get('subjectId');
    return json(r,{items:subjectId==='subject-1'?[{id:'bank-blue',pathId:'path-1',subjectId,name:'الأزرق',color:'blue'}]:[]});
  });
  await page.route('**/api/v1/questions?**',r=>{
    const params=new URL(r.request().url()).searchParams;
    queries.push(params);
    const pageNumber=Number(params.get('page'));
    const image=params.get('withImage')==='true';
    return json(r,{items:[{...summary('approved'),questionCode:image?'Q-IMG-'+pageNumber:'Q-TEXT-'+pageNumber,
      text:'نص السؤال',options:[],hasImage:image,imageUrl:image?'https://cdn.example.test/question.webp':''}],page:pageNumber,limit:50,hasMore:pageNumber===1});
  });
  const last=()=>Object.fromEntries(queries.at(-1)??[]);
  await page.goto('/admin-dashboard/questions?skillId=skill-sub');
  await expect.poll(last).toMatchObject({skillId:'skill-sub',page:'1'});
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await page.getByLabel('بنك فلتر الأسئلة').selectOption('bank-blue');
  await page.getByLabel('بحث بنك الأسئلة').fill('اختبار');
  await page.getByLabel('حالة فلتر الأسئلة').selectOption('approved');
  await page.getByLabel('نوع فلتر الأسئلة').selectOption('mcq');
  await page.getByLabel('مهارة رئيسية فلتر الأسئلة').selectOption('skill-main');
  await page.getByLabel('ارتباط مهاري فلتر الأسئلة').selectOption('true');
  await page.getByRole('button',{name:'متوسط',exact:true}).click();
  for (const [label, expected] of [['يحتوي فيديو شرح','true'],['لا يحتوي فيديو','false']] as const) {
    await page.getByRole('button',{name:label,exact:true}).click();
    await expect.poll(last).toMatchObject({withVideo:expected});
  }
  for (const [label, expected] of [['موجود','true'],['بدون شرح','false']] as const) {
    await page.getByRole('button',{name:label,exact:true}).click();
    await expect.poll(last).toMatchObject({withExplanation:expected});
  }
  await page.getByRole('button',{name:'مصور فقط',exact:true}).click();
  await expect.poll(last).toMatchObject({
    page:'1',pathId:'path-1',subjectId:'subject-1',collectionId:'bank-blue',search:'اختبار',
    workflowStatus:'approved',type:'mcq',mainSkillId:'skill-main',linked:'true',
    difficulty:'Medium',withVideo:'false',withExplanation:'false',withImage:'true',
  });
  expect(last()).not.toHaveProperty('skillId');
  await expect(page.getByText('Q-IMG-1',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'الصفحة التالية'}).click();
  await expect(page.getByText('Q-IMG-2',{exact:true})).toBeVisible();
  expect(last()).toMatchObject({page:'2',collectionId:'bank-blue',withImage:'true'});
  await page.getByRole('button',{name:'نصي فقط',exact:true}).click();
  await expect.poll(last).toMatchObject({page:'1',withImage:'false',collectionId:'bank-blue'});
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-verbal');
  await expect.poll(last).toMatchObject({subjectId:'subject-verbal',withImage:'false'});
  expect(last()).not.toHaveProperty('collectionId');
  expect(last()).not.toHaveProperty('mainSkillId');
  await page.getByRole('button',{name:'أسئلة التحصيلي المصورة'}).click();
  await expect.poll(last).toEqual({page:'1',limit:'50',pathId:'path-tah',withImage:'true',includeOptions:'true'});
  await page.getByRole('button',{name:'إعادة ضبط الفلاتر'}).click();
  await expect.poll(last).toEqual({page:'1',limit:'50',includeOptions:'true'});
});

test('stale questions cannot be selected while changed image filters load or fail', async ({page}) => {
  await auth(page,admin);
  await mockBase(page);
  let allowRetry=false;
  let finishFailure!:()=>void;
  const waitForFailure=new Promise<void>(resolve=>{finishFailure=resolve;});
  await page.route('**/api/v1/questions?**',async r=>{
    const image=new URL(r.request().url()).searchParams.get('withImage')==='true';
    if (image && !allowRetry) {
      await waitForFailure;
      return json(r,{message:'تعذر تحميل الفهرس'},500);
    }
    return json(r,{items:[{...summary(),questionCode:image?'IMAGE-NEW':'TEXT-PREVIOUS',
      text:'سؤال اختبار',options:[],hasImage:image}],page:1,limit:50,hasMore:!image});
  });
  await page.goto('/admin-dashboard/questions');
  const selectAll=page.getByRole('checkbox',{name:'تحديد جميع الأسئلة المعروضة'});
  await expect(page.getByText('TEXT-PREVIOUS',{exact:true})).toBeVisible();
  await expect(selectAll).toBeEnabled();
  await selectAll.check();
  await expect(page.getByText('أسئلة تم تحديدها')).toBeVisible();
  await page.getByRole('button',{name:'مصور فقط',exact:true}).click();
  await expect(selectAll).toBeDisabled();
  await expect(page.getByText('أسئلة تم تحديدها')).toHaveCount(0);
  await expect(page.getByText('TEXT-PREVIOUS',{exact:true})).toHaveCount(0);
  finishFailure();
  await expect(page.getByText('تعذر تحميل نتائج هذه الفلاتر.')).toBeVisible();
  await expect(selectAll).toBeDisabled();
  await expect(page.getByRole('button',{name:'الصفحة التالية'})).toBeDisabled();
  await expect(page.getByText('TEXT-PREVIOUS',{exact:true})).toHaveCount(0);
  allowRetry=true;
  await page.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
  await expect(page.getByText('IMAGE-NEW',{exact:true})).toBeVisible();
  await expect(selectAll).toBeEnabled();
  await expect(selectAll).not.toBeChecked();
});

for (const {name, stale, labelOnly} of [
  {name: 'previews private bytes and carries all question fields forward', stale: false, labelOnly: false},
  {name: 'refuses stale versions', stale: true, labelOnly: false},
  {name: 'shows all persisted label-only choices in the required preview', stale: false, labelOnly: true},
]) {
  test(`stem figure replacement ${name}`, async ({page}, testInfo) => {
    await auth(page, admin);
    await mockBase(page);
    const learnerPresentation = {optionLabelStyle: 'latin', mathDirection: 'ltr', showOptionLabels: true, showOptionText: !labelOnly, optionLabels: ['P', 'Q', 'R', 'S', 'T', 'U']};
    const original = {
      ...detail('approved'),
      currentVersion: 4,
      learnerPresentation,
      version: {
        ...detail('approved').version, version: 4, correctOptionIndex: null,
        imageAlt: 'وصف الرسم الحالي', solvingStrategy: 'طريقة الحل كما هي', videoUrl: 'https://example.invalid/video',
        sourceMeta: {learnerPresentation, sourcePage: 38},
        aiContext: {explain: 'سياق محفوظ'}, voiceExplanation: {track: 'التسجيل الأصلي'},
        year: 2026, examType: 'final',
      },
      options: ['٣', '٤', '٥', '٦', '٧', '٨'].map((text, index) => ({index, text, assetId: !labelOnly && index === 4 ? 'option-asset-5' : ''})),
    };
    let head: typeof original & {version: typeof original.version & {imageUrl?: string}} = original;
    let uploaded: Buffer | undefined;
    let versionPayload: QuestionWritePayload | undefined;
    let workflowWrites = 0;
    await page.route('**/api/v1/questions/question-1/staff', r => json(r, {question: head}));
    const oldRaster = new PNG({width: 30, height: 20});
    for (let i = 0; i < oldRaster.data.length; i += 4) oldRaster.data.set([110, 65, 205, 255], i);
    const oldImage = PNG.sync.write(oldRaster);
    const oldUrl = `https://example.invalid/live.png`;
    await page.route(oldUrl, r => r.fulfill({contentType: 'image/png', body: oldImage}));
    await page.route('**/api/v1/media/assets/*', r => {
      const id = r.request().url().split('/').at(-1);
      return json(r, {asset: {id, publicUrl: oldUrl, status: 'active', mimeType: 'image/png'}});
    });
    await page.route('**/api/v1/media/question-figures/question-1/5', r => {
      const req = r.request();
      expect(req.method()).toBe('PUT');
      expect(req.headers()['content-type']).toBe('image/webp');
      expect(req.headers()['x-csrf-token']).toBe('csrf-question-bank');
      uploaded = req.postDataBuffer()!;
      expect(uploaded.subarray(0, 4).toString()).toBe('RIFF');
      expect(uploaded.subarray(8, 12).toString()).toBe('WEBP');
      const sha256 = createHash('sha256').update(uploaded).digest('hex');
      expect(req.headers()['x-content-sha256']).toBe(sha256);
      return json(r, {asset: {id: 'new-scoped-figure', publicUrl: '/api/v1/media/question-figures/new-scoped-figure', mimeType: 'image/webp', sha256, sizeBytes: uploaded.length, status: 'active', verifiedAt: '2026-12-26T00:00:00Z'}});
    });
    await page.route('**/api/v1/media/question-figures/new-scoped-figure', r => r.fulfill({contentType: 'image/webp', body: uploaded!}));
    await page.route('**/api/v1/questions/question-1/workflow', r => { workflowWrites++; return json(r, {}, 500); });
    await page.route('**/api/v1/questions/question-1/versions', r => {
      const req = r.request();
      expect(req.method()).toBe('POST');
      expect(req.headers()['x-csrf-token']).toBe('csrf-question-bank');
      expect(uploaded).toBeDefined();
      versionPayload = req.postDataJSON();
      if (stale) return json(r, {message: 'Question version conflict'}, 409);
      head = {
        ...original, currentVersion: 5, workflowStatus: 'pending_review',
        version: {...original.version, version: 5, imageAssetId: 'new-scoped-figure', imageUrl: '/api/v1/media/question-figures/new-scoped-figure', text: 'نص مصحح مع الصورة'},
      };
      return json(r, {question: head});
    });
    await page.goto('/admin-dashboard/questions');
    await page.getByRole('row').filter({hasText: 'Q-001'}).getByRole('button',{name:'فتح وتفاصيل'}).click();
    await page.getByRole('button', {name: 'تعديل نص السؤال والمعادلات والخيارات', exact: true}).click();
    const picker = page.getByLabel('استبدال صورة السؤال', {exact: true});
    const save = page.getByRole('button', {name: 'حفظ التعديل كإصدار جديد', exact: true});
    const confirm = page.getByRole('checkbox', {name: 'راجعت الصورة البديلة مع نص السؤال والخيارات'});
    const preview = page.getByTestId('question-authoring-math-preview');
    await picker.setInputFiles({name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
    await expect(page.getByRole('alert').filter({hasText: 'محتوى الملف لا يطابق نوعه المعلن. اختر صورة JPG أو PNG أو WebP سليمًا.'})).toBeVisible();
    await expect(save).toBeDisabled();
    expect(uploaded).toBeUndefined();
    const raster = new PNG({width: 120, height: 60});
    for (let i = 0; i < raster.data.length; i += 4) raster.data.set([i % 7 === 0 ? 99 : 30, 130, 90, 255], i);
    await picker.setInputFiles({name: 'reviewed-figure.png', mimeType: 'image/png', buffer: PNG.sync.write(raster)});
    const image = preview.getByRole('img', {name: 'معاينة الصورة البديلة للسؤال'});
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBe(120);
    await expect(preview.getByText(original.version.text, {exact: true})).toBeVisible();
    if (labelOnly) {
      const choices = preview.getByRole('group', {name: 'الاختيارات'}).locator(':scope > div');
      await expect(choices).toHaveText(learnerPresentation.optionLabels);
      for (const {text} of original.options) await expect(preview.getByText(text, {exact: true})).toHaveCount(0);
      await expect(preview.getByRole('img')).toHaveCount(1);
    } else {
      await expect(preview.getByText('٨', {exact: true})).toBeVisible();
      await expect(preview.getByRole('img', {name: 'صورة الخيار 5'})).toBeVisible();
    }
    await expect(save).toBeDisabled();
    expect(versionPayload).toBeUndefined();
    expect(uploaded).toBeUndefined();
    await confirm.check();
    await page.getByLabel('تعديل نص السؤال', {exact: true}).fill('نص مصحح مع الصورة');
    await expect(confirm).not.toBeChecked();
    await expect(save).toBeDisabled();
    await expect(preview.getByText('نص مصحح مع الصورة', {exact: true})).toBeVisible();
    if (!stale && process.env.STEM_REPLACEMENT_PROOF) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({width, height: 900});
        await preview.screenshot({path: `${process.env.STEM_REPLACEMENT_PROOF}/stem-replacement-${labelOnly ? 'label-only-' : ''}preview-${width}.png`});
      }
    }
    await confirm.check();
    await save.click();
    await expect.poll(() => versionPayload?.expectedCurrentVersion).toBe(4);
    const {version: originalVersion, ...originalFields} = original.version;
    expect(originalVersion).toBe(4);
    expect(versionPayload?.version).toMatchObject({
      ...originalFields,
      text: 'نص مصحح مع الصورة', imageAssetId: 'new-scoped-figure',
      pathId: original.pathId, subjectId: original.subjectId, skillLinks: original.skillLinks,
      options: original.options.map(({text, assetId}) => ({text, assetId})),
      revisionNote: 'استبدال صورة السؤال من محرر المحتوى',
    });
    expect(workflowWrites).toBe(0);
    if (stale) {
      await expect(page.getByRole('alert').filter({hasText: 'تغيّر إصدار السؤال أو حالته.'})).toBeVisible();
      await expect(page.getByText('النسخة 4', {exact: true})).toBeVisible();
    } else {
      await expect(page.getByText('النسخة 5', {exact: true})).toBeVisible();
      const modal = page.locator('article').filter({has: page.getByRole('heading', {name: 'مراجعة وتعديل عرض السؤال'})});
      await expect(modal.getByRole('img', {name: original.version.imageAlt, exact: true})).toHaveAttribute('src', '/api/v1/media/question-figures/new-scoped-figure');
      await expect(modal.getByText('بانتظار المراجعة', {exact: true})).toBeVisible();
    }
  });
}

test('written create reserves private images, attaches initial options, and saves only for review', async ({page}) => {
  await auth(page,admin);await mockBase(page);
  const row=writtenUpdate(1,'Q-PRIVATE-NEW',true);
  const item={...row,figure:{file:'stem.png',alt:'الرسم',description:'رسم السؤال'},
    options:[{text:'',figure:{file:'opt.png',alt:'خيار مرسوم',description:'شكل الخيار'}},'ثانٍ','ثالث','رابع'],
    aiContext:{...row.aiContext,optionTexts:['','ثانٍ','ثالث','رابع']}};
  const reserved='11111111-2222-4333-8444-555555555555';
  let reservations=0, publicUploads=0, creates=0;
  const images:string[]=[];const writes:string[]=[];
  await page.route('**/api/v1/questions?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search')||'';
    return json(r,{items:search?[]:[summary()],page:1,limit:100,hasMore:false});
  });
  await page.route('**/api/v1/questions/create-reservations',r=>{
    reservations++;expect(r.request().postDataJSON()).toEqual({questionCode:item.existingQuestionCode});
    return json(r,{reservation:{id:reserved,questionCode:item.existingQuestionCode,expiresAt:'2099-01-01T00:00:00Z'}},201);
  });
  await page.route('**/api/v1/media/uploads/presign',r=>{publicUploads++;return json(r,{message:'public forbidden'},403)});
  await page.route(`**/api/v1/media/question-figures/${reserved}/1`,r=>{
    const id='private-'+(images.length+1);images.push(id);
    expect(r.request().method()).toBe('PUT');
    expect(r.request().headers()['content-type']).toBe('image/webp');
    expect(r.request().headers()['x-csrf-token']).toBe('csrf-question-bank');
    return json(r,{asset:{id,status:'active',publicUrl:`/api/v1/media/question-figures/${id}`,mimeType:'image/webp',sha256:r.request().headers()['x-content-sha256'],sizeBytes:r.request().postDataBuffer()?.length,verifiedAt:'2026-12-27T00:00:00Z',version:1}});
  });
  await page.route(url=>url.pathname==='/api/v1/questions' && !url.search,r=>{
    if(r.request().method()!=='POST')return json(r,{items:[],page:1,limit:100,hasMore:false});
    creates++;const body=r.request().postDataJSON();
    expect(body.creationReservationId).toBe(reserved);
    expect(body.version.imageAssetId).toBe('private-1');
    expect(body.version.options[0]).toEqual({text:'',assetId:'private-2'});
    expect(body.version.correctOptionIndex).toBe(2);
    return json(r,{question:{...writtenCurrent(row,'draft',false),id:reserved,currentVersion:1}},201);
  });
  await page.route(`**/api/v1/questions/${reserved}/workflow`,r=>{
    const body=r.request().postDataJSON();writes.push(body.status);
    expect(body.expectedCurrentVersion).toBe(1);
    return json(r,{question:{...writtenCurrent(row,body.status,false),id:reserved,currentVersion:1}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('مسار الأسئلة الجديدة').selectOption('path-1');
  await panel.getByLabel('مادة الأسئلة الجديدة').selectOption('subject-1');
  await panel.getByLabel('المهارة الرئيسية للأسئلة الجديدة').selectOption('skill-main');
  await panel.getByLabel('المهارة الفرعية للأسئلة الجديدة').selectOption('skill-sub');
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([item]))});
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAAMIM/4EAAB/uBfsL2WiLAAAAAElFTkSuQmCC','base64');
  await panel.getByLabel('ملفات رسوم الأسئلة').setInputFiles([{name:'stem.png',mimeType:'image/png',buffer:png},{name:'opt.png',mimeType:'image/png',buffer:png}]);
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText('سيُنشأ',{exact:true})).toBeVisible();
  expect(reservations+publicUploads+creates+images.length+writes.length).toBe(0);
  await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
  await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();
  expect(reservations).toBe(1);expect(publicUploads).toBe(0);expect(creates).toBe(1);expect(images).toEqual(['private-1','private-2']);expect(writes).toEqual(['pending_review']);
});

for (const [status, payload] of [[503,{message:'temporary unavailable'}],[404,{message:'not found'}],[200,{asset:{id:'wrong',status:'active',sha256:'invalid'}}]] as const) {
test(`written check blocks uncertain media metadata ${status} instead of creating a duplicate revision`,async({page})=>{
  await auth(page,admin);await mockBase(page);
  const items=[writtenUpdate(1,'Q-UNCERTAIN-1',true)];
  await mockWrittenQuestions(page,items,new Set([1]),new Map([[1,'pending_review']]));
  await page.route('**/api/v1/media/assets/asset-old',r=>json(r,payload,status));
  let writes=0;
  await page.route('**/api/v1/questions/id-1/versions',r=>{writes++;return json(r,{message:'unexpected'},500);});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
  const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
  await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
  await panel.getByLabel('ملفات رسوم الأسئلة').setInputFiles({name:'q01.webp',mimeType:'image/webp',buffer:Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA','base64')});
  await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
  await expect(panel.getByText(/تعذر التحقق من الرسم الحالي/)).toBeVisible();
  await expect(panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'})).toBeDisabled();
  expect(writes).toBe(0);
});
}

for (const nextActor of [teacher, {...teacher,id:admin.id,email:admin.email}]) {
  test(`staff preview and private zoom cannot survive actor scope ${nextActor.id === admin.id ? 'role change' : 'account change'}`, async ({page})=>{
    await auth(page, admin); await mockBase(page);
    let switched=false;
    await page.route('**/api/v1/auth/login',r=>{switched=true;return json(r,{user:nextActor,csrfToken:'csrf-new-actor'});});
    const imageUrl='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22%3E%3Crect width=%2210%22 height=%2210%22 fill=%22red%22/%3E%3C/svg%3E';
    await page.route('**/api/v1/questions?**',r=>json(r,{items:switched?[]:[{...summary('pending_review'),text:'private synthetic A stem',imageUrl,options:[{index:0,text:'A',assetId:''},{index:1,text:'B',assetId:''}]}],page:1,limit:50,hasMore:false}));
    let release!:()=>void;
    let settled!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const done=new Promise<void>(resolve=>{settled=resolve;});
    await page.route('**/api/v1/questions/question-1/staff',async r=>{
      await gate;
      await json(r,{question:{...detail('pending_review'),version:{...detail().version,text:'late private synthetic A detail',imageUrl}}}).catch(()=>{});
      settled();
    });
    await page.goto('/tests/e2e/fixtures/question-bank-actor-scope.html');
    await expect(page.getByTestId('actor-scope')).toHaveText(admin.id+':admin');
    const row=page.getByRole('row').filter({hasText:'Q-001'});
    const requested=page.waitForRequest('**/api/v1/questions/question-1/staff');
    await row.getByTitle('معاينة السؤال').click();
    await requested;
    await row.getByTitle('اضغط لتكبير صورة السؤال').click();
    await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
    await page.getByRole('button',{name:'تبديل المستخدم التجريبي'}).click();
    await expect(page.getByTestId('actor-scope')).toHaveText(nextActor.id+':teacher');
    await expect(page.locator('html')).toHaveAttribute('data-private-question-dialog-after-switch','clear');
    await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
    await expect(page.getByText('private synthetic A stem',{exact:true})).toHaveCount(0);
    release();
    await done;
    await expect(page.getByRole('dialog',{name:'معاينة السؤال كما يراه الطالب'})).toHaveCount(0);
    await expect(page.getByText('late private synthetic A detail',{exact:true})).toHaveCount(0);
  });
}

test('staff preview retains legacy raw image and explicit asset with no duplicate or unsafe scheme', async ({page})=>{
  await auth(page,admin);await mockBase(page);
  const legacy='https://example.invalid/legacy-preview.png';
  const canonical='https://example.invalid/canonical-preview.png';
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XrXYAAAAASUVORK5CYII=','base64');
  await page.route('https://example.invalid/*-preview.png',r=>r.fulfill({contentType:'image/png',body:image}));
  await page.route('**/api/v1/media/assets/asset-1',r=>json(r,{asset:{id:'asset-1',publicUrl:canonical,status:'active',mimeType:'image/png'}}));
  const cases=[
    {id:'legacy',code:'Q-LEGACY',text:legacy,imageUrl:'',imageAssetId:'',embedded:true,expected:legacy},
    {id:'explicit',code:'Q-EXPLICIT',text:'مقدمة نصية <img src="'+canonical+'">',imageUrl:canonical,imageAssetId:'asset-1',embedded:false,expected:canonical},
    {id:'asset-only',code:'Q-ASSET-ONLY',text:'image:'+legacy,imageUrl:'',imageAssetId:'asset-1',embedded:true,expected:canonical},
    {id:'markdown',code:'Q-MARKDOWN',text:'نص مع رسم ![الرسم]('+legacy+')',imageUrl:'',imageAssetId:'',embedded:false,expected:legacy},
    {id:'unsafe',code:'Q-UNSAFE',text:'image:javascript:alert(1)',imageUrl:'',imageAssetId:'',embedded:true,expected:''},
  ];
  await page.route('**/api/v1/questions?**',r=>json(r,{items:cases.map(c=>({...summary('pending_review'),id:c.id,questionCode:c.code,text:c.text,imageUrl:c.imageUrl,imageAssetId:c.imageAssetId,options:detail().options})),page:1,limit:50,hasMore:false}));
  for(const c of cases)await page.route('**/api/v1/questions/'+c.id+'/staff',r=>json(r,{question:{...detail('pending_review'),id:c.id,questionCode:c.code,version:{...detail().version,text:c.text,imageUrl:c.imageUrl,imageAssetId:c.imageAssetId,optionsEmbeddedInImage:c.embedded}}}));
  await page.goto('/admin-dashboard/questions');
  for(const c of cases){
    await page.getByRole('row').filter({hasText:c.code}).getByTitle('معاينة السؤال').click();
    const preview=page.getByRole('dialog',{name:'معاينة السؤال كما يراه الطالب'});
    await expect(preview).toBeVisible();
    const media=preview.locator('.learner-question-preview img');
    if(c.expected){
      await expect(media).toHaveCount(1);
      await expect(media).toHaveAttribute('src',c.expected);
    }else await expect(media).toHaveCount(0);
    if(c.id==='explicit')await expect(preview.getByText('مقدمة نصية',{exact:true})).toBeVisible();
    if(c.id==='markdown')await expect(preview.getByText('نص مع رسم',{exact:true})).toBeVisible();
    await expect(preview.getByText('الإجابة الصحيحة ✓')).toHaveCount(0);
    await preview.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
  }
});


for(const stage of ['csrf','append'] as const){
  test(`written update actor fence stops follow-up writes after role switch at ${stage}`,async({page})=>{
    await auth(page,admin);await mockBase(page);
    const items=[writtenUpdate(1,'Q-ACTOR-1',false),writtenUpdate(2,'Q-ACTOR-2',false)];
    await mockWrittenQuestions(page,items,new Set(),new Map([[1,'draft'],[2,'draft']]));
    await page.route('**/api/v1/auth/login',r=>json(r,{user:teacher,csrfToken:'csrf-new-actor'}));
    let release!:()=>void,entered!:()=>void,settled!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const waiting=new Promise<void>(resolve=>{entered=resolve;});
    const done=new Promise<void>(resolve=>{settled=resolve;});
    let armed=false;const writes:string[]=[];
    await page.route('**/api/v1/auth/csrf',async r=>{
      if(stage==='csrf'&&armed){entered();await gate;await json(r,{csrfToken:'csrf-old-actor'}).catch(()=>{});settled();return;}
      await json(r,{csrfToken:'csrf-question-bank'});
    });
    await page.route(/\/api\/v1\/questions\/[^/]+\/versions$/,async r=>{
      writes.push(r.request().url());
      if(stage==='append'){entered();await gate;}
      await json(r,{question:{...writtenCurrent(items[0],'draft'),currentVersion:4}}).catch(()=>{});
      if(stage==='append')settled();
    });
    await page.route(/\/api\/v1\/questions\/[^/]+\/workflow$/,r=>{writes.push(r.request().url());return json(r,{question:writtenCurrent(items[0],'pending_review')});});
    await page.route('**/api/v1/media/question-figures/**',r=>{if(r.request().method()==='PUT')writes.push(r.request().url());return json(r,{message:'unexpected upload'},500);});
    await page.goto('/tests/e2e/fixtures/question-bank-actor-scope.html');
    await expect(page.getByTestId('actor-scope')).toHaveText(admin.id+':admin');
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
    const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
    await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'updates.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(items))});
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
    await expect(panel.getByText(/اكتمل الفحص: 2 سؤالًا مطابقًا/)).toBeVisible();
    armed=true;await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();await waiting;
    await page.getByRole('button',{name:'تبديل المستخدم التجريبي'}).click();
    await expect(page.getByTestId('actor-scope')).toHaveText(teacher.id+':teacher');
    await expect(panel).toHaveCount(0);
    release();await done;await page.waitForTimeout(300);
    expect(writes).toHaveLength(stage==='append'?1:0);
  });
}

test('admin existing invalid unchanged primary classification disables content save before POST',async({page})=>{
  await auth(page,admin);await mockBase(page);
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question:{...detail('approved'),skillLinks:[{skillId:'skill-main',relationType:'main'}]}}));
  let writes=0;await page.route('**/api/v1/questions/question-1/versions',r=>{writes++;return json(r,{message:'unexpected'},500);});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('row').filter({hasText:'Q-001'}).getByRole('button',{name:'فتح وتفاصيل'}).click();
  await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'}).click();
  await expect(page.getByText('اختر تسلسلًا صحيحًا للمهارات قبل حفظ التصنيف.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeDisabled();expect(writes).toBe(0);
  await page.getByRole('region',{name:'تعديل تصنيف السؤال'}).getByLabel('النسب',{exact:true}).check();
  await expect(page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeEnabled();expect(writes).toBe(0);
});

test('review preview keeps wide source artwork readable and keyboard zoomable in all frame sizes',async({page},testInfo)=>{
  await page.setViewportSize({width:1440,height:1000});
  await auth(page,admin);await mockBase(page);
  const stem='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1320" height="240"><rect width="1320" height="240" fill="#fff"/><path d="M2 2H1318V238H2ZM330 2V238M660 2V238M990 2V238M2 120H1318" stroke="#243045" stroke-width="4" fill="none"/><text x="100" y="85" font-size="44">120</text><text x="760" y="205" font-size="44">360</text></svg>');
  const question={...detail('pending_review'),version:{...detail().version,text:'اقرأ الجدول ثم حدد الإجابة الصحيحة.',imageAssetId:'',imageUrl:stem,correctOptionIndex:1},options:['١٢٠','٢٤٠','٣٦٠','٤٨٠'].map((text,index)=>({index,text,assetId:''}))};
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  const preview=page.locator('[data-preview-width]');
  const image=preview.locator('.learner-stem-figure img');
  await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(1320);
  for(const [label,mode] of [['كمبيوتر','wide'],['تابلت','tablet'],['جوال','phone']]){
    await page.getByRole('button',{name:label,exact:true}).click();
    await expect(preview).toHaveAttribute('data-preview-width',mode);
    await expect(preview.locator('.learner-stem-layout')).toHaveCSS('flex-direction','column');
    const sizes=await image.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,card:el.closest('.learner-stem-container')!.getBoundingClientRect().width}));
    expect(sizes.width).toBeGreaterThan(sizes.card*0.85);
    expect(sizes.width/sizes.height).toBeCloseTo(1320/240,1);
    await expect(preview.getByRole('group',{name:'الاختيارات'})).toBeVisible();
    await preview.screenshot({path:testInfo.outputPath(`wide-source-${mode}.png`)});
  }
  await image.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
});

test('difficulty labels and list filters retain both persisted casing conventions', async ({page})=>{
 await auth(page,admin);await mockBase(page);
 const rows=[{...summary(),id:'legacy-e',questionCode:'LEGACY-E',difficulty:'Easy'},{...summary(),id:'new-e',questionCode:'NEW-E',difficulty:'easy'},{...summary(),id:'legacy-h',questionCode:'LEGACY-H',difficulty:'Hard'},{...summary(),id:'unknown',questionCode:'UNKNOWN-D',difficulty:'legacy'}];
 await page.route('**/api/v1/questions?**',r=>{
   const difficulty=new URL(r.request().url()).searchParams.get('difficulty')?.toLowerCase();
   return json(r,{items:rows.filter(row=>!difficulty||row.difficulty.toLowerCase()===difficulty),page:1,limit:50,hasMore:false});
 });
 await page.goto('/admin-dashboard/questions');
 for(const [code,label] of [['LEGACY-E','سهل'],['NEW-E','سهل'],['LEGACY-H','صعب'],['UNKNOWN-D','غير محدد']]){
   await expect(page.getByRole('row').filter({hasText:code}).getByRole('cell',{name:label,exact:true})).toBeVisible();
 }
 await page.getByRole('button',{name:'سهل',exact:true}).click();
 await expect(page.getByRole('row').filter({hasText:'LEGACY-E'})).toBeVisible();
 await expect(page.getByRole('row').filter({hasText:'NEW-E'})).toBeVisible();
 await expect(page.getByRole('row').filter({hasText:'LEGACY-H'})).toHaveCount(0);
});

test('filtered question count uses current coverage without inventing totals on failed or inconsistent reads',async({page})=>{
  await auth(page,admin);await mockBase(page);
  await page.route('**/api/v1/questions?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search');
    return json(r,{items:search==='empty'?[]:[summary()],page:1,limit:50,hasMore:!search||search==='inconsistent'});
  });
  await page.route('**/api/v1/questions/coverage?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search');
    if(search==='failed')return json(r,{message:'failed'},503);
    const questionsTotal=search==='empty'?0:search==='small'||search==='inconsistent'?1:714;
    return json(r,{questionsTotal,approved:0,pendingReview:questionsTotal,unlinked:0,mainSkillCoverage:1,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false});
  });
  await page.goto('/admin-dashboard/questions');
  const count=page.getByTestId('question-filter-result-count');
  await expect(count).toHaveText('1 سؤال معروض من 714 نتيجة');
  const search=page.getByLabel('بحث بنك الأسئلة');
  await search.fill('small');await expect(count).toHaveText('1 سؤال معروض من 1 نتيجة');
  await search.fill('empty');await expect(count).toHaveText('0 سؤال معروض من 0 نتيجة');
  await search.fill('inconsistent');await expect(count).toHaveText('1 + سؤال معروض');
  await search.fill('failed');await expect(count).toHaveText('عدد النتائج غير متاح');
});

test('admin assistant remains available outside review and never overlays its modal',async({page})=>{
  await auth(page,admin);await mockBase(page);
  await page.route('**/api/v1/questions/question-1/staff',r=>json(r,{question:{...detail('pending_review'),version:{...detail().version,imageAssetId:'',imageUrl:''}}}));
  await page.setViewportSize({width:390,height:844});
  await page.goto('/admin-dashboard/questions');
  const launcher=page.getByRole('button',{name:'المساعد الذكي الصوتي'});
  await expect(launcher).toBeVisible();
  await launcher.click();
  const chat=page.locator('[data-tutor-shell]').getByRole('dialog');
  await expect(chat).toBeVisible();
  await chat.getByRole('button',{name:'إغلاق',exact:true}).click();
  await page.getByRole('button',{name:'فتح',exact:true}).first().click();
  const overlay=page.getByRole('dialog',{name:'مراجعة وتعديل عرض السؤال'}).locator('..');
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    const hit=await overlay.evaluate(el=>{
      const button=document.querySelector('[data-tutor-shell] button')!;
      const r=button.getBoundingClientRect();
      const target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return {modalOwnsPoint:Boolean(target&&el.contains(target)),assistantOwnsPoint:Boolean(target?.closest('[data-tutor-shell]'))};
    });
    expect(hit).toEqual({modalOwnsPoint:true,assistantOwnsPoint:false});
  }
  await overlay.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
  await launcher.click();
  await expect(chat).toBeVisible();
});

test('import review uses each question label policy and actual option count without inventing a key', async ({page}) => {
  await auth(page,admin); await mockBase(page);
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,{...taxonomy,paths:[...taxonomy.paths,{id:'path-tah',code:'TAH',name:'التحصيلي',description:'',sortOrder:2}]}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const source = [
    {questionCode:'TEST-LATIN-2',version:{pathId:'path-tah',type:'mcq',options:[{text:'Yes'},{text:'No'}],sourceMeta:{learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl'}}}},
    {questionCode:'TEST-ARABIC-5',version:{type:'mcq',correctOptionIndex:4,options:Array.from({length:5},(_,i)=>({text:String(i+1)})),sourceMeta:{learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl'}}}},
    {questionCode:'TEST-INVALID',version:{type:'mcq',aiContext:{optionTexts:['أ','ب']}}},
    {questionCode:'TEST-ESSAY',version:{type:'essay',options:[]}},
    {questionCode:'TEST-LEGACY-IMAGE',version:{type:'mcq',imageAssetId:'asset-legacy',optionsEmbeddedInImage:true,aiContext:{optionTexts:['أ','ب']},correctOptionIndex:1}},
  ];
  const manifest=page.getByLabel('عناصر الدفعة بصيغة JSON');
  await manifest.fill(JSON.stringify(source));
  const latin=page.getByLabel('إجابة السؤال 1');
  const arabic=page.getByLabel('إجابة السؤال 2');
  await expect(latin.locator('option')).toHaveCount(3);
  await expect(latin.locator('option')).toHaveText(['غير محدد','A (0)','B (1)']);
  await expect(latin).toHaveValue('');
  await expect(arabic.locator('option')).toHaveCount(6);
  await expect(arabic).toHaveValue('4');
  await expect(page.getByLabel('إجابة السؤال 3')).toBeDisabled();
  await expect(page.getByLabel('إجابة السؤال 4')).toHaveText('سؤال مقالي دون مفتاح اختيارات');
  await expect(page.getByLabel('إجابة السؤال 4')).toBeDisabled();
  await expect(page.getByLabel('إجابة السؤال 5').locator('option')).toHaveCount(3);
  await expect(page.getByLabel('إجابة السؤال 5')).toHaveValue('1');
  await latin.selectOption('1');
  let parsed=JSON.parse(await manifest.inputValue());
  expect(parsed[0].version.correctOptionIndex).toBe(1);
  expect(parsed[1].version.correctOptionIndex).toBe(4);
  await latin.selectOption('');
  parsed=JSON.parse(await manifest.inputValue());
  expect(parsed[0].version).not.toHaveProperty('correctOptionIndex');
  expect(parsed[1].version.options).toEqual(source[1].version.options);
  const checked=page.getByTestId('import-item-row-1').getByRole('checkbox',{name:'جاهز للمراجعة'});
  await checked.check();
  parsed[1].version.text='نص جديد للمراجعة';
  parsed[1].version.sourceMeta.passage='قطعة جديدة';
  await manifest.fill(JSON.stringify(parsed));
  await expect(checked).not.toBeChecked();
});

test('new Tahsili image import generates Latin option placeholders without changing the stored answer index', async ({page}) => {
  await auth(page,admin); await mockBase(page);
  const tahsili = { ...taxonomy,
    paths:[...taxonomy.paths,{id:'path-tah',code:'TAH',name:'التحصيلي',description:'',sortOrder:2}],
    subjects:[...taxonomy.subjects,{id:'subject-tah',pathId:'path-tah',code:'MTH',name:'رياضيات',sortOrder:1}],
    skills:[...taxonomy.skills,{id:'skill-tah',subjectId:'subject-tah',code:'ALG',name:'الجبر',description:'',kind:'main',sortOrder:1}],
  };
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,tahsili));
  await page.route('**/api/v1/media/uploads/presign',r=>json(r,{asset:{id:'asset-tah',publicUrl:'https://cdn.example.test/tah.webp',mimeType:'image/webp',sizeBytes:16,sha256:'b'.repeat(64),version:1,status:'active'},uploadRequired:false}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-tah');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-tah');
  const factory=page.getByTestId('question-import-media-factory');
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toHaveValue('latin');
  await expect(factory.getByLabel('حروف اختيارات الدفعة')).toBeDisabled();
  await expect(factory.getByLabel('الإجابة الصحيحة').locator('option')).toHaveText(['اختر الإجابة...','A (0)','B (1)','C (2)','D (3)']);
  await factory.getByLabel('رمز المستند').fill('TAHDOC');
  await factory.getByLabel('صفحة PDF').fill('1');
  await factory.getByLabel('الصفحة المطبوعة').fill('1');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('2');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-tah');
  await factory.locator('input[type="file"]').setInputFiles({name:'q1.webp',mimeType:'image/webp',buffer:Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00')});
  await expect(page.getByTestId('question-import-item-review')).toBeVisible();
  const parsed=JSON.parse(await page.getByLabel('عناصر الدفعة بصيغة JSON').inputValue());
  expect(parsed[0].version.options.map((option:{text:string})=>option.text)).toEqual(['A','B','C','D']);
  expect(parsed[0].version.correctOptionIndex).toBe(2);
  await expect(page.getByLabel('إجابة السؤال 1').locator('option')).toHaveText(['غير محدد','A (0)','B (1)','C (2)','D (3)']);
});

test('failed local draft persistence remains visible alongside successful import image upload and clears only after save',async({page})=>{
  await page.addInitScript(()=>{
    const original=Storage.prototype.setItem;
    const state=window as typeof window & { rejectImportDraftWrites?:boolean };
    state.rejectImportDraftWrites=true;
    Storage.prototype.setItem=function(key,value){
      if(state.rejectImportDraftWrites && key.startsWith('qbank_import_draft_v1:')) throw new DOMException('synthetic storage quota','QuotaExceededError');
      return original.call(this,key,value);
    };
  });
  await auth(page,admin);
  await mockBase(page);
  let presignCalls=0;
  await page.route('**/api/v1/media/uploads/presign',r=>{
    presignCalls++;
    return json(r,{asset:{id:'asset-webp-draft',publicUrl:'',mimeType:'image/webp',sizeBytes:16,sha256:'a'.repeat(64),version:1,status:'active'},uploadRequired:false});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  const factory=page.getByTestId('question-import-media-factory');
  await factory.getByLabel('رمز المستند').fill('BANK01');
  await factory.getByLabel('الإجابة الصحيحة').selectOption('1');
  await factory.getByLabel('المهارة الرئيسية للاستيراد').selectOption('skill-main');
  await factory.locator('input[type="file"]').setInputFiles({
    name:'q1.webp',mimeType:'image/webp',
    buffer:Buffer.from('RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00'),
  });
  await expect(page.getByText('تم تحويل ورفع 1 صورة بصيغة WebP إلى R2 وبناء الدفعة بنجاح.')).toBeVisible();
  const warning=page.getByTestId('import-draft-persistence-warning');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('انسخ JSON');
  const text=page.getByLabel('عناصر الدفعة بصيغة JSON');
  const before=JSON.parse(await text.inputValue());
  expect(before[0].version.imageAssetId).toBe('asset-webp-draft');
  expect(presignCalls).toBe(1);
  await page.evaluate(()=>{(window as typeof window & {rejectImportDraftWrites?:boolean}).rejectImportDraftWrites=false;});
  before[0].version.explanation='تعديل محفوظ محليًا';
  await text.fill(JSON.stringify(before));
  await expect(warning).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('qbank_import_draft_v1:')).some(k=>JSON.parse(localStorage.getItem(k)!).text.includes('تعديل محفوظ محليًا')))).toBe(true);
  expect(presignCalls).toBe(1);
});

test('bank row archive cancels safely and only changes workflow, never deletes', async ({page}) => {
  await auth(page,admin); await mockBase(page);
  let status='approved';
  const writes:string[]=[];
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[summary(status)],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/question-1',r=>{
    writes.push(r.request().method());
    return json(r,{},409);
  });
  await page.route('**/api/v1/questions/question-1/workflow',r=>{
    const req=r.request();
    const body=req.postDataJSON();
    writes.push(body.status);
    expect(body.expectedCurrentVersion).toBe(1);
    expect(req.headers()['x-csrf-token']).toBe('csrf-question-bank');
    status=body.status;
    return json(r,{question:detail(status)});
  });
  await page.goto('/admin-dashboard/questions');
  const archive=page.getByRole('button',{name:'أرشفة',exact:true});
  // Archive confirmation is the shared in-page ConfirmDialog, never a
  // browser-native dialog: cancelling inside it must write nothing.
  await archive.click();
  await expect(page.getByTestId('confirm-dialog')).toContainText('أرشفة السؤال Q-001');
  await page.getByTestId('confirm-dialog-cancel').click();
  await expect(page.getByTestId('confirm-dialog')).toHaveCount(0);
  expect(writes).toEqual([]);
  await archive.click();
  await expect(page.getByTestId('confirm-dialog')).toContainText('أرشفة السؤال Q-001');
  await page.getByTestId('confirm-dialog-confirm').click();
  await expect.poll(()=>writes.length).toBeGreaterThan(0);
  expect(writes).toEqual(['archived']);
  await page.reload();
  await expect(page.getByText('Q-001',{exact:true})).toBeVisible();
  await expect(page.getByText('مؤرشف',{exact:true}).filter({visible:true}).first()).toBeVisible();
  await expect(archive).toHaveCount(0);
  expect(writes).toEqual(['archived']);
});

for(const scenario of ['invalid','batch','ownerId','assignedTeacherId','assignedReviewerId','questionCode','revisionNote','readRetry','permission',400,401,404,422,403,409] as const){
  test('classification gate: '+scenario,async({page})=>{
    await auth(page,admin);await mockBase(page);
    const first=detail();
    first.version.revisionNote='تعديل تصنيف المهارات فقط';
    if(scenario==='invalid')first.skillLinks[1].skillId='removed';
    const rows=scenario==='batch'?[first,{...detail(),id:'question-2',questionCode:'Q-002',skillLinks:[]}]:[first];
    const writes:string[]=[];
    let checking=false;
    await page.route('**/api/v1/questions?**',r=>json(r,{items:rows,page:1,limit:50,hasMore:false}));
    await page.route('**/api/v1/questions/question-*/*',r=>{
      const [id,op]=r.request().url().split('/').slice(-2);
      const row=rows.find(x=>x.id===id)!;
      if(op==='staff'){
        if(checking&&scenario==='readRetry'){checking=false;return r.abort();}
        if(checking&&typeof scenario==='string'&&scenario!=='batch'&&scenario!=='permission'){
          const change=scenario==='revisionNote'?{version:{...row.version,revisionNote:'edited'}}:{[scenario]:'changed'};
          return json(r,{question:{...row,...change}});
        }
        return json(r,{question:row});
      }
      const body=r.request().postDataJSON();
      writes.push(id+':'+op);
      if(scenario==='permission')return json(r,{message:'Forbidden'},403);
      if(typeof scenario==='number')return json(r,{message:scenario===403?'Invalid CSRF token':'Rejected'},scenario);
      if(op==='versions')Object.assign(row,{currentVersion:2,version:{...body.version,version:2},skillLinks:body.version.skillLinks});
      else{
        expect(body.expectedCurrentVersion).toBe(row.currentVersion);
        expect(body.status).toBe('pending_review');
        row.workflowStatus='pending_review';
      }
      return json(r,{question:row});
    });
    await page.goto('/admin-dashboard/questions');
    const dialog=page.getByRole('dialog',{name:'تغيير تصنيف المهارات'});
    if(scenario==='batch'){
      await page.getByLabel('تحديد جميع الأسئلة المعروضة',{exact:true}).check();
      await page.getByRole('button',{name:'تغيير تصنيف المحدد (2)'}).click();
      await dialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption('skill-main');
      await dialog.getByRole('checkbox',{name:'النسب',exact:true}).check();
      await dialog.getByRole('button',{name:/حفظ التصنيف للمراجعة/}).click();
      await expect.poll(()=>rows.map(x=>x.workflowStatus)).toEqual(['pending_review','pending_review']);
      expect(writes).toEqual(['question-1:workflow','question-2:versions','question-2:workflow']);
      return;
    }
    await page.getByRole('button',{name:'تغيير تصنيف Q-001',exact:true}).click();
    const retry=dialog.getByRole('button',{name:/إرسال الإصدار المحفوظ/});
    const status=dialog.getByRole('status');
    if(scenario==='invalid'){
      await expect(retry).toBeDisabled();
      await expect(dialog).toContainText('غير صالح');
      expect(writes).toEqual([]);
      return;
    }
    await expect(retry).toBeEnabled();
    checking=true;
    await retry.click();
    if(typeof scenario==='number'||scenario==='permission'){
      if(scenario==='permission')await expect(status).toContainText('العملية غير متاحة لصلاحيات الحساب');
      await expect(status).toContainText('رُفض');
      if(scenario===403)await expect(status).toContainText('تعذر التحقق من الجلسة');
      if(scenario===409)await expect(status).toContainText('تعارض');
      expect(writes).toEqual(['question-1:workflow']);
    }else if(scenario==='readRetry'){
      await expect(dialog.getByLabel("تعديل المهارة الرئيسية للسؤال")).toBeEnabled();
      await expect(status).toContainText(/تعذر|فشل|لم يت/);
      expect(writes).toEqual([]);
      await retry.click();
      await expect(status).toContainText('بانتظار المراجعة');
      expect(writes).toEqual(['question-1:workflow']);
    }else{
      await expect(status).toContainText('تغيّر');
      expect(writes).toEqual([]);
    }
  });
}
