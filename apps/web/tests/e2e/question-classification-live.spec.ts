import { expect,test,type Page } from '@playwright/test';
import { buildWrittenQuestionCreateVersion,parseWrittenQuestionUpdates } from '../../src/features/questionbank/utils/writtenQuestionUpdates';
import type { QuestionDetail,QuestionSkillLink } from '../../src/features/questionbank/api/questionbank-client';
const enabled=process.env.QF7_LIVE==='1';
async function csrf(page:Page){return {'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};}
async function login(page:Page,email:string){
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const response=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  return csrf(page);
}
const main=(skillId:string):QuestionSkillLink=>({skillId,relationType:'main'});
const sub=(skillId:string):QuestionSkillLink=>({skillId,relationType:'sub'});
const secondary=(skillId:string):QuestionSkillLink=>({skillId,relationType:'secondary'});
const sorted=(links:QuestionSkillLink[])=>links.map(link=>link.relationType+':'+link.skillId).sort();
test.describe('real question reclassification through written update and admin editor',()=>{
  test.skip(!enabled,'requires isolated Go API PostgreSQL and Redis');
  test('explicit taxonomy changes pending head only, preserve original published classification, reject wrong scope, and edit manually',async({page,browser,baseURL})=>{
    test.setTimeout(120_000);page.setDefaultTimeout(20_000);
    for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
    await page.setViewportSize({width:390,height:844});
    await login(page,process.env.QF7_ADMIN_EMAIL!);
    const pathId='018f0000-0000-7000-a000-000000000001',subjectId='018f0000-0000-7000-b000-000000000001',foreign='018f0000-0000-7000-c000-000000000003';
    const suffix=Date.now().toString(36);
    async function skill(code:string,kind:'main'|'sub',parentSkillId?:string){
      const response=await page.request.post('/api/v1/taxonomy/admin/skills',{headers:await csrf(page),data:{subjectId,code:'QFR-'+code+'-'+suffix,name:'مهارة اختبار '+code,kind,...(parentSkillId?{parentSkillId}:{})}});
      expect(response.status()).toBe(201);return (await response.json()).skill.id as string;
    }
    const a=await skill('A','main'), b=await skill('B','main'), sec=await skill('S','main');
    const a1=await skill('A1','sub',a),b1=await skill('B1','sub',b),b2=await skill('B2','sub',b);
    const initial=[main(a),sub(a1),secondary(sec)],target=[main(b),sub(b1),secondary(sec)];
    const code='QFR-CLASS-'+suffix;
    const raw={existingQuestionCode:code,number:1,section:1,stars:1,page:1,tagArabic:'اختبار التصنيف',text:'سؤال تصنيف تجريبي '+suffix,options:['١','٢','٣','٤'],correctIndex:1,explanation:'الإجابة ٢.',hint:'اقرأ السؤال.',solvingStrategy:'اختر الإجابة.',difficulty:'easy',aiContext:{readableText:'سؤال تصنيف',speechText:'سؤال تصنيف',visualDescription:'نص بلا رسم',optionTexts:['١','٢','٣','٤'],mathExpressions:[],concepts:['تصنيف'],requiredData:['الأرقام']},figure:null,correctionNote:''};
    const parsed=parseWrittenQuestionUpdates(JSON.stringify([raw]),[]);
    expect(parsed.errors).toEqual([]);
    const version=buildWrittenQuestionCreateVersion(parsed.items[0],{pathId,subjectId,skillLinks:initial},'');
    const created=await page.request.post('/api/v1/questions',{headers:await csrf(page),data:{questionCode:code,ownerType:'platform',ownerId:'',assignedTeacherId:'',version}});
    expect(created.status()).toBe(201);const q=(await created.json()).question as QuestionDetail;
    async function workflow(expectedCurrentVersion:number,status:string){
      const response=await page.request.patch('/api/v1/questions/'+q.id+'/workflow',{headers:await csrf(page),data:{expectedCurrentVersion,status,reviewerNotes:''}});
      expect(response.status()).toBe(200);
    }
    await workflow(1,'pending_review');await workflow(1,'approved');
    const student=await browser.newPage({baseURL});await login(student,process.env.QF7_STUDENT_EMAIL!);
    async function learner(versionNumber:number,links:QuestionSkillLink[]){
      const response=await student.request.get('/api/v1/questions/'+q.id);
      expect(response.status()).toBe(200);
      const body=(await response.json()).question;
      expect(body.version).toBe(versionNumber);expect(sorted(body.skillLinks)).toEqual(sorted(links));
      expect(body).not.toHaveProperty('correctOptionIndex');expect(body).not.toHaveProperty('explanation');
    }
    await learner(1,initial);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
    await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
    const panel=page.getByRole('region',{name:'تحديث أسئلة موجودة بملف مكتوب'});
    let appends=0;
    page.on('request',request=>{if(request.url().endsWith('/versions')&&request.method()==='POST')appends++;});
    const upload=async(links:QuestionSkillLink[])=>{await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'classification.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{...raw,skillLinks:links}]))});await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();};
    await upload([main(b),sub(a1)]);
    await expect(panel.getByText('التصنيف المطلوب غير صالح لمادة السؤال أو لتسلسل المهارات.',{exact:true})).toBeVisible();
    await expect(panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'})).toBeDisabled();expect(appends).toBe(0);
    await upload([main(foreign)]);
    await expect(panel.getByText('التصنيف المطلوب غير صالح لمادة السؤال أو لتسلسل المهارات.',{exact:true})).toBeVisible();expect(appends).toBe(0);
    await upload([main(b),sub(b1)]);
    await expect(panel.getByText('سيُحدّث',{exact:true})).toBeVisible();
    await expect(panel.getByText(/التصنيف المطلوب:.*مهارة اختبار B.*مهارة اختبار B1/)).toBeVisible();expect(appends).toBe(0);
    await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
    await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();expect(appends).toBe(1);
    const staff=async()=>(await (await page.request.get('/api/v1/questions/'+q.id+'/staff')).json()).question as QuestionDetail;
    let head=await staff();expect(head.currentVersion).toBe(2);expect(head.workflowStatus).toBe('pending_review');expect(sorted(head.skillLinks)).toEqual(sorted(target));
    expect(head.version.correctOptionIndex).toBe(1);expect(head.version.text).toBe(raw.text);
    await learner(1,initial);
    await upload([main(b),sub(b1)]);
    await expect(panel.getByText('محفوظ للمراجعة',{exact:true})).toBeVisible();
    expect(appends).toBe(1);expect((await staff()).currentVersion).toBe(2);
    const denied=await student.request.post('/api/v1/questions/'+q.id+'/versions',{headers:await csrf(student),data:{expectedCurrentVersion:2,version}});
    expect(denied.status()).toBe(403);expect((await denied.json()).message).toMatch(/forbidden|access denied/i);
    const invalidDirect=await page.request.post('/api/v1/questions/'+q.id+'/versions',{headers:await csrf(page),data:{expectedCurrentVersion:2,version:{...version,skillLinks:[main(b),sub(a1)]}}});
    expect(invalidDirect.status()).toBe(409);expect((await staff()).currentVersion).toBe(2);
    await workflow(2,'approved');await learner(2,target);
    await page.setViewportSize({width:820,height:1180});
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(code);
    const row=page.getByRole('row').filter({hasText:code});
    await row.getByRole('button',{name:'فتح وتفاصيل'}).click();
    await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات',exact:true}).click();
    const fields=page.getByRole('region',{name:'تعديل تصنيف السؤال'});
    await expect(fields.getByLabel('تعديل المهارة الرئيسية للسؤال')).toHaveValue(b);
    await fields.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(a);
    await expect(page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeDisabled();
    await fields.getByLabel('مهارة اختبار A1',{exact:true}).check();
    await page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'}).click();
    await expect.poll(async()=>(await staff()).currentVersion).toBe(3);
    head=await staff();expect(head.workflowStatus).toBe('pending_review');expect(sorted(head.skillLinks)).toEqual(sorted(initial));
    expect(head.version.correctOptionIndex).toBe(1);await learner(2,target);
    await page.getByRole('button',{name:'إغلاق تفاصيل السؤال'}).click();
    const quick=page.getByRole('button',{name:'تغيير تصنيف '+code,exact:true});
    await quick.click();
    const quickDialog=page.getByRole('dialog',{name:'تغيير تصنيف المهارات'});
    await quickDialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(b);
    await quickDialog.getByLabel('مهارة اختبار B1',{exact:true}).check();
    await quickDialog.getByRole('button',{name:'حفظ التصنيف للمراجعة (1)',exact:true}).click();
    await expect(quickDialog.getByText('حُفظ 1 سؤالًا للمراجعة. لا اعتماد تلقائيًا.',{exact:true})).toBeVisible();
    await quickDialog.getByRole('button',{name:'إغلاق',exact:true}).click();
    head=await staff();expect(head.currentVersion).toBe(4);expect(head.workflowStatus).toBe('pending_review');expect(sorted(head.skillLinks)).toEqual(sorted(target));
    expect(head.version.correctOptionIndex).toBe(1);expect(head.version.text).toBe(raw.text);await learner(2,target);
    async function createExtra(extraCode:string,scopeSubject:string,links:QuestionSkillLink[],publish=true){
      const header=await csrf(page);
      const created=await page.request.post('/api/v1/questions',{headers:header,data:{questionCode:extraCode,ownerType:'platform',ownerId:'',assignedTeacherId:'',version:{...version,subjectId:scopeSubject,skillLinks:links}}});
      expect(created.status()).toBe(201);const result=(await created.json()).question as QuestionDetail;
      if(!publish)return result.id;
      for(const status of ['pending_review','approved']){
        const response=await page.request.patch('/api/v1/questions/'+result.id+'/workflow',{headers:await csrf(page),data:{expectedCurrentVersion:1,status,reviewerNotes:''}});
        expect(response.status()).toBe(200);
      }
      return result.id;
    }
    const secondCode=code+'-SECOND',foreignCode=code+'-FOREIGN';
    const secondId=await createExtra(secondCode,subjectId,initial);
    const foreignId=await createExtra(foreignCode,'018f0000-0000-7000-b000-000000000002',[main(foreign)]);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(code);
    await page.getByRole('button',{name:'عرض المراجعة المتتابعة',exact:true}).click();
    const continuous=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
    await expect(continuous.getByText(raw.text,{exact:true}).first()).toBeVisible();
    await continuous.getByRole('button',{name:'تغيير تصنيف '+code,exact:true}).click();
    await expect(quickDialog.getByLabel('تعديل المهارة الرئيسية للسؤال')).toHaveValue(b);
    await quickDialog.getByRole('button',{name:'إلغاء',exact:true}).click();
    await page.getByLabel('تحديد السؤال '+code,{exact:true}).check();
    await page.getByLabel('تحديد السؤال '+secondCode,{exact:true}).check();
    await page.getByLabel('تحديد السؤال '+foreignCode,{exact:true}).check();
    await expect(page.getByRole('button',{name:'تغيير تصنيف المحدد (3)',exact:true})).toBeDisabled();
    await page.getByLabel('تحديد السؤال '+foreignCode,{exact:true}).uncheck();
    await page.getByRole('button',{name:'تغيير تصنيف المحدد (2)',exact:true}).click();
    await quickDialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(b);
    await quickDialog.getByLabel('مهارة اختبار B2',{exact:true}).check();
    await expect(quickDialog.getByRole('list',{name:'معاينة التصنيف قبل الحفظ'}).getByRole('listitem')).toHaveCount(2);
    await quickDialog.getByRole('button',{name:'حفظ التصنيف للمراجعة (2)',exact:true}).click();
    await expect(quickDialog.getByText('حُفظ 2 سؤالًا للمراجعة. لا اعتماد تلقائيًا.',{exact:true})).toBeVisible();
    await quickDialog.getByRole('button',{name:'إغلاق',exact:true}).click();
    const bulkTarget=[main(b),sub(b2),secondary(sec)];
    const secondHead=(await (await page.request.get('/api/v1/questions/'+secondId+'/staff')).json()).question;
    const foreignHead=(await (await page.request.get('/api/v1/questions/'+foreignId+'/staff')).json()).question;
    head=await staff();expect(head.currentVersion).toBe(5);expect(sorted(head.skillLinks)).toEqual(sorted(bulkTarget));expect(head.workflowStatus).toBe('pending_review');
    expect(secondHead.currentVersion).toBe(2);expect(secondHead.workflowStatus).toBe('pending_review');expect(sorted(secondHead.skillLinks)).toEqual(sorted(bulkTarget));
    expect(foreignHead.currentVersion).toBe(1);expect(foreignHead.workflowStatus).toBe('approved');await learner(2,target);
    const secondPublic=(await (await student.request.get('/api/v1/questions/'+secondId)).json()).question;
    expect(secondPublic.version).toBe(1);expect(sorted(secondPublic.skillLinks)).toEqual(sorted(initial));
    // A separate batch exceeds the reported ten-row boundary.
    // The initial unfiltered page can already contain the new rows. Wait for
    // the searched scope before checking them, since switching clears selection.
    const searchBatch=async(prefix:string)=>{
      const loaded=page.waitForResponse(r=>{
        const url=new URL(r.url());
        return url.pathname==='/api/v1/questions' && url.searchParams.get('search')===prefix && r.request().method()==='GET';
      });
      await page.getByLabel('بحث بنك الأسئلة').fill(prefix);
      expect((await loaded).status()).toBe(200);
    };
    const batchPrefix=code+'-BATCH-';
    const batchIds:string[]=[];
    for(let i=0;i<13;i++)batchIds.push(await createExtra(batchPrefix+i,subjectId,initial));
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await searchBatch(batchPrefix);
    for(let i=0;i<13;i++)await page.getByLabel('تحديد السؤال '+batchPrefix+i,{exact:true}).check();
    await page.getByRole('button',{name:'تغيير تصنيف المحدد (13)',exact:true}).click();
    await quickDialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(b);
    await quickDialog.getByRole('checkbox',{name:'مهارة اختبار B2',exact:true}).check();
    await quickDialog.getByRole('button',{name:'حفظ التصنيف للمراجعة (13)',exact:true}).click();
    await expect(quickDialog.getByText('حُفظ 13 سؤالًا للمراجعة. لا اعتماد تلقائيًا.',{exact:true})).toBeVisible();
    await quickDialog.getByRole('button',{name:'إغلاق',exact:true}).click();
    await page.reload();
    for(const id of batchIds){
      const read=await page.request.get('/api/v1/questions/'+id+'/staff');
      expect(read.status()).toBe(200);
      const current=(await read.json()).question;
      expect(current.currentVersion).toBe(2);
      expect(current.workflowStatus).toBe('pending_review');
      expect(sorted(current.skillLinks)).toEqual(sorted(bulkTarget));
      const published=await student.request.get('/api/v1/questions/'+id);
      expect(published.status()).toBe(200);
      expect((await published.json()).question.version).toBe(1);
    }
    console.log('ACTUAL_CLASSIFICATION_13: pending v2, student pinned v1');
    // Legacy content may become invalid when the taxonomy gains an active child.
    // Reproduce Q05 without accessing or altering a real question.
    const legacyMain=await skill('LEGACY','main'),legacyCode=code+'-LEGACY';
    const legacyId=await createExtra(legacyCode,subjectId,[main(legacyMain)]);
    const legacySub=await skill('LEGACY-SUB','sub',legacyMain);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();await page.getByRole('button',{name:'تحديث الأسئلة'}).click();
    await panel.getByLabel('ملف تحديثات الأسئلة JSON').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{...raw,existingQuestionCode:legacyCode}]))});
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
    await expect(panel.getByText('تصنيف السؤال الحالي غير مكتمل أو تغير؛ اختر مهارة رئيسية وفرعية صحيحتين قبل التنفيذ.',{exact:true})).toBeVisible();
    await expect(panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'})).toBeDisabled();
    await panel.getByLabel('مسار الأسئلة الجديدة').selectOption(pathId);
    await panel.getByLabel('مادة الأسئلة الجديدة').selectOption(subjectId);
    await panel.getByLabel('المهارة الرئيسية للأسئلة الجديدة').selectOption(legacyMain);
    await panel.getByLabel('المهارة الفرعية للأسئلة الجديدة').selectOption(legacySub);
    await panel.getByLabel(/تطبيق التصنيف المحدد على الأسئلة الموجودة/).check();
    await panel.getByRole('button',{name:'فحص التحديثات قبل التنفيذ'}).click();
    await expect(panel.getByText('سيُحدّث',{exact:true})).toBeVisible();
    await panel.getByRole('button',{name:'تنفيذ تحديث الأسئلة'}).click();
    await expect(panel.getByText(/اكتمل تحديث الأسئلة: 1 من 1/)).toBeVisible();
    const legacyHead=(await (await page.request.get('/api/v1/questions/'+legacyId+'/staff')).json()).question;
    expect(legacyHead.currentVersion).toBe(2);expect(legacyHead.workflowStatus).toBe('pending_review');expect(sorted(legacyHead.skillLinks)).toEqual(sorted([main(legacyMain),sub(legacySub)]));
    const legacyPublic=(await (await student.request.get('/api/v1/questions/'+legacyId)).json()).question;
    expect(legacyPublic.version).toBe(1);expect(sorted(legacyPublic.skillLinks)).toEqual(sorted([main(legacyMain)]));
    await page.setViewportSize({width:1440,height:900});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
    // Persist a draft exactly as after a successful append but interrupted review submission.
    const recoverCode='QFR-RESUME-'+suffix;
    const createDraft=await page.request.post('/api/v1/questions',{headers:await csrf(page),data:{
      questionCode:recoverCode,ownerType:'platform',ownerId:'',assignedTeacherId:'',version,
    }});
    expect(createDraft.status()).toBe(201);
    const recoverId=(await createDraft.json()).question.id;
    const uri='/api/v1/questions/'+recoverId;
    const readDraft=async()=> (await (await page.request.get(uri+'/staff')).json()).question;
    for(const invalid of [{revisionNote:'س'.repeat(501)}]){
      const rejected=await page.request.post(uri+'/versions',{headers:await csrf(page),data:{expectedCurrentVersion:1,version:{...version,...invalid}}});
      expect(rejected.status()).toBe(400);
      expect((await readDraft()).currentVersion).toBe(1);
    }
    const append=await page.request.post(uri+'/versions',{headers:await csrf(page),data:{expectedCurrentVersion:1,version:{...version,skillLinks:target,revisionNote:'تعديل تصنيف المهارات فقط'}}});
    expect(append.ok()).toBeTruthy();
    const draft=await readDraft();
    expect(draft.currentVersion).toBe(2);
    expect(draft.workflowStatus).toBe('draft');
    const beforeResume=appends;
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(recoverCode);
    await page.getByRole('button',{name:'تغيير تصنيف '+recoverCode,exact:true}).click();
    await quickDialog.getByRole('button',{name:/إرسال الإصدار المحفوظ/}).click();
    await expect(quickDialog.getByRole('status')).toContainText('بانتظار المراجعة');
    expect(appends).toBe(beforeResume);
    await quickDialog.getByRole('button',{name:'إغلاق',exact:true}).click();
    const resumed=await readDraft();
    expect(resumed.workflowStatus).toBe('pending_review');
    // Duplicate visible choices warn, never reject (owner rule: as in the book).
    // Append v3 from an independent admin session: GET /auth/csrf rotates the
    // session token, so fetching one through this page would invalidate the
    // token the loaded UI cached and the archive PATCH below would fail with
    // 403 "Invalid CSRF token" instead of reaching the version check. A
    // separate session also models the real stale-row cause: another editor
    // moved the server to v3 while this row still shows v2.
    const editorContext=await browser.newContext({baseURL});
    try{
      const editor=await editorContext.newPage();
      await login(editor,process.env.QF7_ADMIN_EMAIL!);
      const duplicate=await editor.request.post(uri+'/versions',{headers:await csrf(editor),data:{expectedCurrentVersion:2,version:{...version,options:version.options.map(o=>({...o,text:'٤'}))}}});
      expect(duplicate.ok(),`duplicate append status=${duplicate.status()}`).toBeTruthy();
    }finally{
      await editorContext.close();
    }
    const atV3=await readDraft();
    expect(atV3.currentVersion).toBe(3);
    expect(atV3.workflowStatus).toBe('pending_review');
    expect(resumed.currentVersion).toBe(2);
    expect(sorted(resumed.skillLinks)).toEqual(sorted(target));
    // The actor archiving from the stale row is a platform admin, so only
    // the version mismatch may refuse the write (409, never 403).
    const me=await page.request.get('/api/v1/auth/me');
    expect(me.status()).toBe(200);
    expect((await me.json()).user.roles).toContain('admin');
    const rowArchive=page.getByRole('row').filter({hasText:recoverCode}).getByRole('button',{name:'أرشفة',exact:true});
    // The visible row still carries v2 while the server is at v3: archiving
    // from the stale row must conflict (409, expectedCurrentVersion=2 sent)
    // and leave the question pending_review at v3.
    const staleArchive=page.waitForResponse(r=>r.url().includes(uri+'/workflow')&&r.request().method()==='PATCH');
    await rowArchive.click();
    await page.getByTestId('confirm-dialog-confirm').click();
    const staleResponse=await staleArchive;
    const staleBody=await staleResponse.json().catch(()=>({}));
    const staleError=String(staleBody.code||staleBody.message||'');
    expect(staleResponse.status(),`stale archive error=${staleError}`).toBe(409);
    expect(staleError).toContain('conflicts');
    expect(JSON.parse(staleResponse.request().postData()||'{}').expectedCurrentVersion).toBe(2);
    const afterStale=await readDraft();
    expect(afterStale.workflowStatus).toBe('pending_review');
    expect(afterStale.currentVersion).toBe(3);
    // Refetch the row at v3, then cancel and confirm archive for real.
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(recoverCode);
    const freshArchive=page.getByRole('row').filter({hasText:recoverCode}).getByRole('button',{name:'أرشفة',exact:true});
    await freshArchive.click();
    await page.getByTestId('confirm-dialog-cancel').click();
    const afterCancel=await readDraft();
    expect(afterCancel.workflowStatus).toBe('pending_review');
    expect(afterCancel.currentVersion).toBe(3);
    const confirmArchive=page.waitForResponse(r=>r.url().includes(uri+'/workflow')&&r.request().method()==='PATCH');
    await freshArchive.click();
    await page.getByTestId('confirm-dialog-confirm').click();
    const confirmResponse=await confirmArchive;
    expect(confirmResponse.status()).toBe(200);
    expect(JSON.parse(confirmResponse.request().postData()||'{}').expectedCurrentVersion).toBe(3);
    await expect.poll(async()=>(await readDraft()).workflowStatus).toBe('archived');
    expect((await readDraft()).currentVersion).toBe(3);
    await page.reload({waitUntil:'domcontentloaded'});
    expect((await readDraft()).workflowStatus).toBe('archived');
    expect((await readDraft()).currentVersion).toBe(3);
    console.log('ACTUAL_BANK_RECOVERY: invalid appends rejected; draft v2 resumed without append; duplicate choices warned not rejected; stale v2 archive conflicted 409; refetched v3 archive cancel and confirm retained v3 after reload');
    // D1: the taxonomy changes between a successful save and the next review request.
    const staleMain=await skill('STALE','main');
    const staleCode='QFR-STALE-'+suffix;
    const staleId=await createExtra(staleCode,subjectId,initial,false);
    async function persistClassification(id:string,links:QuestionSkillLink[]){
      const saved=await page.request.post('/api/v1/questions/'+id+'/versions',{headers:await csrf(page),data:{
        expectedCurrentVersion:1,version:{...version,skillLinks:links,revisionNote:'تعديل تصنيف المهارات فقط'},
      }});
      expect(saved.ok()).toBeTruthy();
      await checkHead(id,'draft',links);
    }
    async function checkHead(id:string,status:string,links:QuestionSkillLink[],hasPublished=false){
      const response=await page.request.get('/api/v1/questions/'+id+'/staff');
      expect(response.status()).toBe(200);
      const current=(await response.json()).question;
      expect(current.currentVersion).toBe(2);
      expect(current.workflowStatus).toBe(status);
      expect(sorted(current.skillLinks)).toEqual(sorted(links));
      const published=await student.request.get('/api/v1/questions/'+id);
      if(!hasPublished){expect([403,404]).toContain(published.status());return;}
      expect(published.status()).toBe(200);
      const visible=(await published.json()).question;
      expect(visible.version).toBe(1);
      expect(sorted(visible.skillLinks)).toEqual(sorted(initial));
    }
    const staleLinks=[main(staleMain),secondary(sec)];
    await persistClassification(staleId,staleLinks);
    await skill('STALE-SUB','sub',staleMain);
    const staleAttempt=await page.request.patch('/api/v1/questions/'+staleId+'/workflow',{headers:await csrf(page),data:{
      expectedCurrentVersion:2,status:'pending_review',reviewerNotes:'',
    }});
    expect(staleAttempt.status()).toBe(409);
    expect((await staleAttempt.json()).message).toContain('تصنيف السؤال غير صالح');
    await checkHead(staleId,'draft',staleLinks);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await page.getByLabel('بحث بنك الأسئلة').fill(staleCode);
    await page.getByRole('button',{name:'تغيير تصنيف '+staleCode,exact:true}).click();
    await expect(quickDialog.getByRole('button',{name:/إرسال الإصدار المحفوظ/})).toBeDisabled();
    await expect(quickDialog).toContainText('غير صالح');
    console.log('D1: stale draft rejected by workflow and disabled on reopen; unpublished draft stays hidden');

    // D2: reopen a mixed batch after the first append persisted but review was interrupted.
    const mixedPrefix='QFR-MIX-'+suffix;
    const savedId=await createExtra(mixedPrefix+'-SAVED',subjectId,initial,false);
    const changedId=await createExtra(mixedPrefix+'-CHANGED',subjectId,initial);
    await persistClassification(savedId,target);
    await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
    await searchBatch(mixedPrefix);
    for(const tail of ['-SAVED','-CHANGED'])await page.getByLabel('تحديد السؤال '+mixedPrefix+tail,{exact:true}).check();
    await page.getByRole('button',{name:'تغيير تصنيف المحدد (2)',exact:true}).click();
    await quickDialog.getByLabel('تعديل المهارة الرئيسية للسؤال').selectOption(b);
    await quickDialog.getByLabel('مهارة اختبار B1',{exact:true}).check();
    const beforeMixed=appends;
    await quickDialog.getByRole('button',{name:'حفظ التصنيف للمراجعة (2)',exact:true}).click();
    await expect(quickDialog.getByText('حُفظ 2 سؤالًا للمراجعة. لا اعتماد تلقائيًا.',{exact:true})).toBeVisible();
    expect(appends).toBe(beforeMixed+1);
    await page.reload();
    await checkHead(savedId,'pending_review',target);
    await checkHead(changedId,'pending_review',target,true);
    console.log('D2: mixed reopened batch sent both rows with one append; pending v2, published v1');
    await student.close();
    console.log('ACTUAL_WRITTEN_CLASSIFICATION: dry-run reads only; v1 old skills survive v2 pending; v2 approved; native v3 manual pending; v4 quick cell; continuous card quick dialog and v5 selected bulk; foreign untouched; newly required child rejected by dry-run and repaired through explicit batch classification; invalid hierarchy and student rejected');
  });
});
