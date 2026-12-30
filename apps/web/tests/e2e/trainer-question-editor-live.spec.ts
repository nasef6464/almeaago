import {expect,test,type Page} from '@playwright/test';
import {buildWrittenQuestionCreateVersion,parseWrittenQuestionUpdates} from '../../src/features/questionbank/utils/writtenQuestionUpdates';
const pathId='018f0000-0000-7000-a000-000000000001';
const subjectId='018f0000-0000-7000-b000-000000000001';
const coach='018f0000-0000-7000-8000-000000000007';
async function signIn(page:Page,email:string){
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
async function csrf(page:Page){return {'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};}

test('real assigned trainer edits using shared math and taxonomy controls; reviewer remains read-only',async({page,browser,baseURL},info)=>{
  test.skip(process.env.QF7_LIVE!=='1','isolated Go/PG/Redis stack only');
  test.setTimeout(120000);
  expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(baseURL!).hostname);
  await signIn(page,process.env.QF7_ADMIN_EMAIL!);
  const headers=await csrf(page),suffix=Date.now().toString(36);
  // Only the simulated trainer is granted explicit question permissions for this fixture.
  const prior=await page.request.get('/api/v1/content/trainer-scopes/'+coach);
  expect(prior.status()).toBe(200);const {scope:original}=await prior.json();
  const scope=await page.request.put('/api/v1/content/trainer-scopes/'+coach,{headers,data:{pathIds:[pathId],subjectIds:[subjectId],permissions:{...original.permissions,manageQuestions:true,canPublish:true}}});
  expect(scope.status()).toBe(200);
  const trainer=await browser.newPage({baseURL,viewport:{width:390,height:844}});
  try{
    async function skill(name:string){
      const response=await page.request.post('/api/v1/taxonomy/admin/skills',{headers,data:{subjectId,code:'TRAINER-TEST-'+name+'-'+suffix,name:'مهارة تدريب تجريبية '+name,kind:'main'}});
      expect(response.status()).toBe(201);return (await response.json()).skill.id as string;
    }
    const oldSkill=await skill('A'),newSkill=await skill('B');
    async function question(name:string,author:string,reviewer:string){
      const code='TRAINER-'+name+'-'+suffix;
      const raw={existingQuestionCode:code,number:1,section:1,stars:1,page:1,tagArabic:'تحقق المحرر',text:'أوجد $\\sqrt{17}$ و $\\almeaaLTR{\\frac{3}{4}}$ '+name+'-'+suffix,options:['١','٢','٣','٤'],correctIndex:1,explanation:'شرح علمي تجريبي.',hint:'اقرأ السؤال.',solvingStrategy:'اختر الإجابة.',difficulty:'easy',aiContext:{readableText:'سؤال تجريبي',speechText:'سؤال تجريبي',visualDescription:'نص فقط',optionTexts:['١','٢','٣','٤'],mathExpressions:[],concepts:['جذور وكسور'],requiredData:['قيم السؤال']},figure:null,correctionNote:''};
      const parsed=parseWrittenQuestionUpdates(JSON.stringify([raw]),[]);expect(parsed.errors).toEqual([]);
      const version=buildWrittenQuestionCreateVersion(parsed.items[0],{pathId,subjectId,skillLinks:[{skillId:oldSkill,relationType:'main'}]},'');
      const created=await page.request.post('/api/v1/questions',{headers,data:{questionCode:code,ownerType:'platform',ownerId:'',assignedTeacherId:author,version}});
      expect(created.status(),await created.text()).toBe(201);const q=(await created.json()).question;
      if(reviewer){
        const assigned=await page.request.patch('/api/v1/questions/'+q.id+'/assignment',{headers,data:{assignedTeacherId:author,assignedReviewerId:reviewer}});
        expect(assigned.status()).toBe(200);
      }
      return {id:q.id,code};
    }
    const author=await question('AUTHOR',coach,''),reviewer=await question('REVIEW','',coach),unassigned=await question('OTHER','','');
    const submitted=await page.request.patch('/api/v1/questions/'+reviewer.id+'/workflow',{headers,data:{expectedCurrentVersion:1,status:'pending_review',reviewerNotes:''}});
    expect(submitted.status()).toBe(200);
    await signIn(trainer,'coach@almeaa.com');
    await trainer.goto('/trainer-dashboard');
    await trainer.getByRole('button',{name:'بنك الأسئلة والتمارين',exact:true}).click();
    await trainer.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
    const rows=trainer.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
    await expect(rows.getByLabel('مادة مراجعة المدرب')).toBeVisible();
    await rows.getByLabel('مادة مراجعة المدرب').selectOption(subjectId);
    const authorCard=rows.locator('article').filter({hasText:author.code});
    await expect(authorCard).toBeVisible();
    await expect(authorCard.locator('.almeaa-rtl-sqrt-body')).toHaveText('١٧');
    await expect(rows.getByText(unassigned.code,{exact:true})).toHaveCount(0);
    expect((await trainer.request.get('/api/v1/questions/'+unassigned.id+'/staff')).status()).toBe(403);
    await authorCard.getByRole('button',{name:'فتح وتفاصيل'}).click();
    const modal=trainer.getByRole('dialog',{name:'معاينة السؤال التدريبي'});
    await expect(modal.locator('.almeaa-rtl-sqrt-body')).toHaveText('١٧');
    await expect(modal.locator('.katex').first()).toBeVisible();
    await modal.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'}).click();
    await expect(modal.getByLabel('تعديل المهارة الرئيسية للسؤال')).toHaveValue(oldSkill);
    await modal.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(newSkill);
    const input=modal.getByLabel('تعديل نص السؤال',{exact:true});
    const originalText=await input.inputValue();
    await input.fill(originalText+' تصحيح المؤلف');
    const append=trainer.waitForResponse(r=>r.url().endsWith('/'+author.id+'/versions')&&r.request().method()==='POST');
    await modal.getByRole('button',{name:'حفظ التعديل كإصدار جديد'}).click();
    const saved=await append;expect(saved.status()).toBe(200);const updated=(await saved.json()).question;
    expect(updated.currentVersion).toBe(2);expect(updated.version.text).toContain('تصحيح المؤلف');
    expect(updated.skillLinks).toContainEqual({skillId:newSkill,relationType:'main'});
    await modal.getByRole('button',{name:'إغلاق المعاينة'}).click();
    await expect(authorCard).toContainText('النسخة 2');
    await expect(authorCard).toContainText('تصحيح المؤلف');
    const reviewerCard=rows.locator('article').filter({hasText:reviewer.code});
    await reviewerCard.getByRole('button',{name:'فتح وتفاصيل'}).click();
    await expect(modal.locator('.almeaa-rtl-sqrt-body')).toHaveText('١٧');
    await expect(modal.getByText(/الإجابة الصحيحة:/)).toBeVisible();
    await expect(modal.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'})).toHaveCount(0);
    await expect(modal.getByRole('button',{name:'تعديل طريقة عرض السؤال'})).toHaveCount(0);
    for(const width of [390,820,1440]){
      await trainer.setViewportSize({width,height:900});
      await modal.screenshot({path:info.outputPath('trainer-review-'+width+'.png')});
    }
    console.log('REAL_TRAINER_EDITOR_SCOPE',JSON.stringify({version:updated.currentVersion,assignedAuthor:true,reviewerReadOnly:true}));
  }finally{
    await trainer.close();
    const restored=await page.request.put('/api/v1/content/trainer-scopes/'+coach,{headers,data:{pathIds:original.pathIds,subjectIds:original.subjectIds,permissions:original.permissions}});
    expect(restored.status()).toBe(200);
  }
});

test('trainer creation navigates to the existing shared question factory and saves own scoped draft',async({page,browser,baseURL})=>{
 test.skip(process.env.QF7_LIVE!=='1','isolated Go/PG/Redis stack only');
 test.setTimeout(120000);
 expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(baseURL!).hostname);
 await signIn(page,process.env.QF7_ADMIN_EMAIL!);
 const adminHeaders=await csrf(page),suffix=Date.now().toString(36);
 const prior=await page.request.get('/api/v1/content/trainer-scopes/'+coach);expect(prior.status()).toBe(200);
 const {scope:original}=await prior.json();
 const scoped=await page.request.put('/api/v1/content/trainer-scopes/'+coach,{headers:adminHeaders,data:{pathIds:[pathId],subjectIds:[subjectId],permissions:{...original.permissions,manageQuestions:true}}});expect(scoped.status()).toBe(200);
 const skillResponse=await page.request.post('/api/v1/taxonomy/admin/skills',{headers:adminHeaders,data:{subjectId,code:'TRAINER-FACTORY-'+suffix,name:'مهارة المصنع التجريبية',kind:'main'}});
 expect(skillResponse.status()).toBe(201);
 const skillId=(await skillResponse.json()).skill.id as string;
 const trainer=await browser.newPage({baseURL,viewport:{width:390,height:844}});
 try{
  await signIn(trainer,'coach@almeaa.com');
  await trainer.goto('/trainer-dashboard');
  await trainer.getByRole('button',{name:'بنك الأسئلة والتمارين',exact:true}).click();
  await trainer.getByRole('link',{name:'إضافة سؤال جديد',exact:true}).click();
  await expect(trainer).toHaveURL(/\/admin-dashboard\/questions/);
  const panel=trainer.getByTestId('question-authoring-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel('مسار السؤال الجديد')).toHaveValue(pathId);
  await expect(panel.getByLabel('مادة السؤال الجديد')).toHaveValue(subjectId);
  await expect(panel.getByLabel('اتجاه الرياضيات الافتراضي')).toHaveValue('rtl');
  await panel.getByLabel('المهارة الرئيسية للسؤال').selectOption(skillId);
  await panel.getByLabel('كود السؤال الجديد').fill('TRAINER-FAC-'+suffix);
  await panel.getByLabel('نص السؤال الجديد').fill('أوجد $\\sqrt{17}$ '+suffix);
  for(let i=1;i<=4;i++)await panel.getByLabel('نص الخيار '+i).fill(String(i));
  await panel.getByLabel('الإجابة الصحيحة 2').check();
  await panel.getByLabel('شرح السؤال الجديد').fill('شرح تجريبي.');
  await expect(trainer.getByTestId('question-draft-preview').locator('.almeaa-rtl-sqrt-body')).toHaveText('١٧');
  const post=trainer.waitForResponse(r=>r.url().endsWith('/api/v1/questions')&&r.request().method()==='POST');
  await panel.getByRole('button',{name:'حفظ السؤال كمسودة',exact:true}).click();
  const result=await post;expect(result.status(),await result.text()).toBe(201);
  const {question}=await result.json();
  expect(question.ownerType).toBe('teacher');expect(question.ownerId).toBe(coach);
  expect(question.version.sourceMeta.learnerPresentation.mathDirection).toBe('rtl');
  expect(question.version.sourceMeta.learnerPresentation.numericStyle).toBe('context');
  expect(question.workflowStatus).toBe('draft');
  console.log('REAL_TRAINER_UNIFIED_CREATE',JSON.stringify({ownerType:question.ownerType,workflowStatus:question.workflowStatus,mathDirection:'rtl'}));
 }finally{
   await trainer.close();
   const restored=await page.request.put('/api/v1/content/trainer-scopes/'+coach,{headers:adminHeaders,data:{pathIds:original.pathIds,subjectIds:original.subjectIds,permissions:original.permissions}});expect(restored.status()).toBe(200);
 }
});
