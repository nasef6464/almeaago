import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, role: 'ADMIN' | 'STUDENT') {
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await page.locator('#smart-login-input').fill(process.env[`QF7_${role}_EMAIL`]!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
async function csrf(page: Page) { return { 'X-CSRF-Token': (await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken }; }
async function picture(page: Page, color: string, combined = false) {
  const encoded = await page.evaluate(({ color, combined }) => {
    const c = document.createElement('canvas'); c.width = 160; c.height = 100;
    const ctx = c.getContext('2d')!; ctx.strokeStyle = color; ctx.lineWidth = 4;
    ctx.strokeRect(15, 15, 65, 65); ctx.beginPath(); ctx.moveTo(15, 80); ctx.lineTo(80, 15); ctx.stroke();
    if (combined) { ctx.font = '14px sans-serif'; ctx.fillText('Old scan A B C D', 5, 95); }
    return c.toDataURL('image/webp').split(',')[1];
  }, { color, combined });
  return Buffer.from(encoded, 'base64');
}

test('real legacy scan conversion retains old revision and exposes separate figure, stem and all choices', async ({ page, browser, baseURL }) => {
  test.skip(process.env.QF7_LIVE !== '1', 'requires disposable actual stack');
  test.setTimeout(180000);
  for (const url of [baseURL, process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  await login(page, 'ADMIN');
  const pathId='018f0000-0000-7000-a000-000000000001',subjectId='018f0000-0000-7000-b000-000000000001',skillId='018f0000-0000-7000-c000-000000000001';
  const sourceMeta={documentCode:'ISOLATED-FIGURE-FIX',learnerPresentation:{showQuestionNumber:true,showOptionLabels:true,showOptionText:false,optionLabelStyle:'arabic',mathDirection:'rtl',optionLabels:['','','','']}};
  const choices=['١٢ سم²','١٥ سم²','١٦ سم²','٢٠ سم²'];
  const makeFixture=async(suffix:string,combined:boolean)=>{
    const code='FIGURE-CONVERSION-'+suffix+'-'+Date.now();
    const res=await page.request.post('/api/v1/questions/create-reservations',{headers:await csrf(page),data:{questionCode:code}});
    expect(res.status(),await res.text()).toBe(201);
    const reservation=(await res.json()).reservation.id;
    const bytes=await picture(page,combined?'#003377':'#006644',combined);
    const upload=await page.request.put('/api/v1/media/question-figures/'+reservation+'/1',{headers:{...await csrf(page),'Content-Type':'image/webp','X-Content-SHA256':createHash('sha256').update(bytes).digest('hex')},data:bytes});
    expect(upload.status(),await upload.text()).toBe(200);
    const asset=(await upload.json()).asset.id;
    const stem='ما مساحة الجزء التجريبي المظلل '+suffix+'؟';
    const version={pathId,subjectId,type:'mcq',text:stem,imageAssetId:asset,imageAlt:'رسم هندسي تجريبي '+suffix,optionsEmbeddedInImage:true,correctOptionIndex:2,explanation:'الاختيار الثالث هو نتيجة المساحة التجريبية.',hint:'لاحظ الشكل',solvingStrategy:'احسب المساحة',videoUrl:'',sourceMeta,aiContext:{readableText:stem,optionTexts:choices},voiceExplanation:{},difficulty:'easy',examType:'qudrat',source:'isolated-test',year:2026,revisionNote:'synthetic legacy',options:choices.map(text=>({text,assetId:''})),skillLinks:[{skillId,relationType:'main'}]};
    const created=await page.request.post('/api/v1/questions',{headers:await csrf(page),data:{creationReservationId:reservation,questionCode:code,ownerType:'platform',ownerId:'',assignedTeacherId:'',version}});
    expect(created.status(),await created.text()).toBe(201);
    const q=(await created.json()).question;
    for(const status of ['pending_review','approved']){
      const r=await page.request.patch('/api/v1/questions/'+q.id+'/workflow',{headers:await csrf(page),data:{expectedCurrentVersion:1,status,reviewerNotes:''}});
      expect(r.status(),await r.text()).toBe(200);
    }
    return {id:q.id,code,stem,asset,version};
  };
  const existing=await makeFixture('RETAIN',false);
  const replacement=await makeFixture('REPLACE',true);
  // API callers must not be able to keep the legacy flag on new artwork or
  // convert it while leaving the written choices hidden.
  const invalidConversion=await page.request.post('/api/v1/questions/'+existing.id+'/versions',{headers:await csrf(page),data:{expectedCurrentVersion:1,version:{...existing.version,optionsEmbeddedInImage:false}}});
  expect(invalidConversion.status(),await invalidConversion.text()).toBe(400);
  const candidateBytes=await picture(page,'#800080');
  const pendingUpload=await page.request.put('/api/v1/media/question-figures/'+replacement.id+'/2',{headers:{...await csrf(page),'Content-Type':'image/webp','X-Content-SHA256':createHash('sha256').update(candidateBytes).digest('hex')},data:candidateBytes});
  expect(pendingUpload.status(),await pendingUpload.text()).toBe(200);
  const pendingAsset=(await pendingUpload.json()).asset.id;
  const invalidReplacement=await page.request.post('/api/v1/questions/'+replacement.id+'/versions',{headers:await csrf(page),data:{expectedCurrentVersion:1,version:{...replacement.version,imageAssetId:pendingAsset}}});
  expect(invalidReplacement.status(),await invalidReplacement.text()).toBe(400);
  for(const f of [existing,replacement]){
    const current=await page.request.get('/api/v1/questions/'+f.id+'/staff');expect(current.status()).toBe(200);expect((await current.json()).question.currentVersion).toBe(1);
  }
  const student=await browser.newPage({baseURL});
  await login(student,'STUDENT');
  const learner=async(id:string)=>{const r=await student.request.get('/api/v1/questions/'+id);expect(r.status(),await r.text()).toBe(200);return (await r.json()).question;};
  const open=async(f:typeof existing)=>{
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(f.code);
    await page.getByRole('row').filter({hasText:f.code}).getByRole('button',{name:'فتح وتفاصيل'}).click();
    const modal=page.getByRole('dialog',{name:'مراجعة وتعديل عرض السؤال'});
    await expect(modal.locator('.learner-question-preview').getByText(f.stem,{exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات',exact:true}).click();
    return modal;
  };
  try {
    let modal=await open(existing);
    const mode=page.getByRole('checkbox',{name:'عرض نص السؤال والخيارات مع الرسمة المنفصلة'});
    const save=page.getByRole('button',{name:'حفظ التعديل كإصدار جديد',exact:true});
    const preview=page.getByTestId('question-authoring-math-preview');
    await expect(mode).not.toBeChecked();await mode.check();
    await expect(preview.getByText(existing.stem,{exact:true})).toBeVisible();
    for(const value of choices)await expect(preview.getByText(value,{exact:true})).toBeVisible();
    await expect(preview.getByRole('img',{name:existing.version.imageAlt})).toBeVisible();
    await expect(save).toBeDisabled();
    const confirmed=page.getByRole('checkbox',{name:'راجعت النص والاختيارات وتأكدت أن الصورة رسمة منفصلة فقط أو تمت إزالتها'});
    await confirmed.check();
    // Changing an answer after preview must require fresh confirmation.
    await page.getByLabel('تعديل الخيار 1',{exact:true}).fill('١١ سم²');
    await expect(confirmed).not.toBeChecked();await expect(save).toBeDisabled();
    await page.getByLabel('تعديل الخيار 1',{exact:true}).fill(choices[0]);await confirmed.check();
    const saving=page.waitForResponse(r=>r.url().endsWith('/'+existing.id+'/versions')&&r.request().method()==='POST');
    await save.click();const saved=await saving;expect(saved.status(),await saved.text()).toBe(200);
    const head=(await saved.json()).question;
    expect(head.currentVersion).toBe(2);expect(head.workflowStatus).toBe('pending_review');
    expect(head.version.optionsEmbeddedInImage).toBe(false);expect(head.version.sourceMeta.learnerPresentation.showOptionText).toBe(true);
    expect(head.version.text).toBe(existing.stem);expect(head.version.correctOptionIndex).toBe(2);expect(head.options.map((o:{text:string})=>o.text)).toEqual(choices);
    expect(head.version.sourceMeta.documentCode).toBe(sourceMeta.documentCode);
    expect((await learner(existing.id)).optionsEmbeddedInImage).toBe(true);
    const publish=page.waitForResponse(r=>r.url().endsWith('/workflow')&&r.request().method()==='PATCH');
    await modal.getByRole('button',{name:'اعتماد',exact:true}).last().click();expect((await publish).status()).toBe(200);
    const exposed=await learner(existing.id);expect(exposed.version).toBe(2);expect(exposed.optionsEmbeddedInImage).toBe(false);expect(exposed.options.map((o:{text:string})=>o.text)).toEqual(choices);expect(exposed).not.toHaveProperty('correctOptionIndex');
    for(const width of [390,820,1440]){
      await page.setViewportSize({width,height:900});
      await expect(modal.locator('.learner-question-preview').getByText(existing.stem,{exact:true})).toBeVisible();
      for(const value of choices)await expect(modal.locator('.learner-question-preview').getByText(value,{exact:true})).toBeVisible();
    }
    await modal.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
    // The learner route must render the very same approved version, not merely
    // expose it in JSON. An isolated ordinary exam pins that new revision.
    const createdExam=await page.request.post('/api/v1/assessments',{headers:await csrf(page),data:{code:'FIGURE-CONVERSION-EXAM-'+Date.now(),ownerType:'platform',isVisible:true,
      version:{title:'اختبار الرسم التجريبي',pathId,subjectId,accessType:'free',kind:'normal',normalMode:'exam',optionLayout:'auto',passingScore:50,maxAttempts:1,showResultsReport:true,showAnswers:true,showExplanations:true,allowQuestionReview:true,presentation:{}},
      questions:[{questionId:existing.id,questionVersion:2,sortOrder:1,points:1}]}});
    expect(createdExam.status(),await createdExam.text()).toBe(201);let exam=(await createdExam.json()).assessment;
    for(const status of ['pending_review','approved']){const wf=await page.request.post('/api/v1/assessments/'+exam.id+'/workflow',{headers:await csrf(page),data:{expectedRevision:exam.revision,status,reviewerNotes:''}});expect(wf.status(),await wf.text()).toBe(200);exam=(await wf.json()).assessment;}
    const examPublished=await page.request.post('/api/v1/assessments/'+exam.id+'/publication',{headers:await csrf(page),data:{expectedRevision:exam.revision,published:true}});expect(examPublished.status(),await examPublished.text()).toBe(200);
    const started=student.waitForResponse(r=>r.url().endsWith('/assessments/'+exam.id+'/attempts')&&r.request().method()==='POST');
    await student.goto('/assessments/'+exam.id+'/start');const start=await started;expect([200,201]).toContain(start.status());
    for(const width of [390,820,1440]){
      await student.setViewportSize({width,height:900});await expect(student.getByRole('heading',{name:existing.stem,exact:true})).toBeVisible();
      for(const value of choices)await expect(student.getByText(value,{exact:true})).toBeVisible();
      await expect(student.getByRole('img',{name:existing.version.imageAlt})).toBeVisible();
      await expect.poll(()=>student.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await student.getByRole('button',{name:/ج.*١٦ سم/}).click();
    await student.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();await student.getByRole('button',{name:'نعم، قم بالتسليم',exact:true}).click();
    await expect(student.getByRole('heading',{name:'نتيجة الاختبار',exact:true})).toBeVisible();
    // A replacement upload from a combined scan must automatically use the separate layout.
    modal=await open(replacement);
    const bytes=await picture(page,'#800080');
    await page.getByLabel('استبدال صورة السؤال',{exact:true}).setInputFiles({name:'new-drawing.webp',mimeType:'image/webp',buffer:bytes});
    await expect(mode).toBeChecked();
    await expect(preview.getByText(replacement.stem,{exact:true})).toBeVisible();
    for(const value of choices)await expect(preview.getByText(value,{exact:true})).toBeVisible();
    const newImage=preview.getByRole('img',{name:'معاينة الصورة البديلة للسؤال'});await expect(newImage).toBeVisible();
    await expect.poll(()=>newImage.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const replacementConfirm=page.getByRole('checkbox',{name:'راجعت الصورة البديلة مع نص السؤال والخيارات'});
    await replacementConfirm.check();
    const replacing=page.waitForResponse(r=>r.url().endsWith('/'+replacement.id+'/versions')&&r.request().method()==='POST');
    await save.click();const replaced=await replacing;expect(replaced.status(),await replaced.text()).toBe(200);
    const next=(await replaced.json()).question;expect(next.version.optionsEmbeddedInImage).toBe(false);expect(next.version.sourceMeta.learnerPresentation.showOptionText).toBe(true);expect(next.version.imageAssetId).not.toBe(replacement.asset);expect(next.version.text).toBe(replacement.stem);expect(next.options.map((o:{text:string})=>o.text)).toEqual(choices);expect((await learner(replacement.id)).optionsEmbeddedInImage).toBe(true);
    // The bulk written-update workflow used by question entrants must apply
    // the same conversion flags, not fail or hide the supplied choices.
    const bulk=await makeFixture('BULK',true);
    const bulkImage=await picture(page,'#aa5500');
    const item={existingQuestionCode:bulk.code,number:1,page:79,section:1,stars:1,tagArabic:'مساحة',text:bulk.stem,options:choices,correctIndex:2,explanation:bulk.version.explanation,hint:bulk.version.hint,solvingStrategy:bulk.version.solvingStrategy,difficulty:'easy',mathDirection:'rtl',aiContext:{readableText:bulk.stem,speechText:bulk.stem,visualDescription:'مربع تجريبي مقسم',optionTexts:choices,mathExpressions:[],concepts:['مساحة'],requiredData:['الأبعاد']},figure:{file:'bulk.webp',alt:'رسمة تحديث جماعي',description:'رسم منفصل'},correctionNote:''};
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
    const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
    await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'bulk.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([item]))});
    await panel.getByLabel('ملفات رسوم الأسئلة').setInputFiles({name:'bulk.webp',mimeType:'image/webp',buffer:bulkImage});
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();await expect(panel.getByText('سيُحدّث',{exact:true})).toBeVisible();
    await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();
    const bulkHead=(await(await page.request.get('/api/v1/questions/'+bulk.id+'/staff')).json()).question;
    expect(bulkHead.currentVersion).toBe(2);expect(bulkHead.workflowStatus).toBe('pending_review');expect(bulkHead.version.optionsEmbeddedInImage).toBe(false);expect(bulkHead.version.sourceMeta.learnerPresentation.showOptionText).toBe(true);expect(bulkHead.version.sourceMeta.documentCode).toBe(sourceMeta.documentCode);expect(bulkHead.options.map((o:{text:string})=>o.text)).toEqual(choices);
    expect((await learner(bulk.id)).optionsEmbeddedInImage).toBe(true);
    const bulkApproved=await page.request.patch('/api/v1/questions/'+bulk.id+'/workflow',{headers:await csrf(page),data:{expectedCurrentVersion:2,status:'approved',reviewerNotes:''}});expect(bulkApproved.status(),await bulkApproved.text()).toBe(200);
    expect((await learner(bulk.id)).optionsEmbeddedInImage).toBe(false);
    // A new written item can include a private figure in its very first
    // revision; it need not be imported as text and patched afterward.
    // Start a fresh UI journey after the direct API approval above, which
    // requested a new CSRF token outside the browser auth provider.
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
    const newCode='FIGURE-WRITTEN-FIRST-'+Date.now();
    const newStem='ما مساحة المستطيل التجريبي الجديد؟';
    const firstFigure=await picture(page,'#2255aa');
    const newItem={...item,existingQuestionCode:newCode,number:2,text:newStem,
      aiContext:{...item.aiContext,readableText:newStem,speechText:newStem},
      figure:{file:'first.webp',alt:'رسمة مستقلة للإصدار الأول',description:'رسم هندسي منفصل'}};
    await panel.getByLabel('مسار الأسئلة الجديدة').selectOption(pathId);
    await panel.getByLabel('مادة الأسئلة الجديدة').selectOption(subjectId);
    await panel.getByLabel('المهارة الرئيسية للأسئلة الجديدة').selectOption(skillId);
    await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'first.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([newItem]))});
    await panel.getByLabel('ملفات رسوم الأسئلة').setInputFiles({name:'first.webp',mimeType:'image/webp',buffer:firstFigure});
    const searchNew=async()=>{const r=await page.request.get('/api/v1/questions?search='+encodeURIComponent(newCode)+'&page=1&limit=20');expect(r.status()).toBe(200);return (await r.json()).items.filter((q:{questionCode:string})=>q.questionCode===newCode);};
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();await expect(panel.getByText('سيُنشأ',{exact:true})).toBeVisible();
    expect(await searchNew()).toHaveLength(0);
    await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();
    const firstRows=await searchNew();expect(firstRows).toHaveLength(1);
    const firstHead=(await(await page.request.get('/api/v1/questions/'+firstRows[0].id+'/staff')).json()).question;
    expect(firstHead.currentVersion).toBe(1);expect(firstHead.workflowStatus).toBe('pending_review');
    expect(firstHead.version.text).toBe(newStem);expect(firstHead.version.imageAssetId).toBeTruthy();
    expect(firstHead.version.optionsEmbeddedInImage).toBe(false);expect(firstHead.version.correctOptionIndex).toBe(2);
    expect(firstHead.options.map((o:{text:string})=>o.text)).toEqual(choices);
    expect((await student.request.get('/api/v1/questions/'+firstRows[0].id)).status()).toBe(404);
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();await expect(panel.getByText('محفوظ للمراجعة',{exact:true})).toBeVisible();
    expect(await searchNew()).toHaveLength(1);
    console.log('ACTUAL_NEW_WRITTEN_FIGURE_REVISION_ONE_PENDING');
    console.log('ACTUAL_LEGACY_FIGURE_CONVERSION_RETAIN_AND_REPLACE');
    console.log('ACTUAL_LEGACY_FIGURE_BULK_WRITTEN_CONVERSION');
  }finally{await student.close();}
});
