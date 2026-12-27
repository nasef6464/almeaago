import { expect, test, type Page } from '@playwright/test';

const pathId = '00000000-0000-4000-8000-000000000003';
const subjectId = '00000000-0000-4000-8000-000000000004';
const otherSubject = '00000000-0000-0000-0000-000000000007';
const topicId = '00000000-0000-0000-0000-000000000022';
const otherTopic = '00000000-0000-0000-0000-000000000023';
const questionId = '00000000-0000-0000-0000-000000000005';
const legacyId = '00000000-0000-0000-0000-000000000026';
const legacyTitle = 'تدريب الموضوع التجريبي';
const url = '/category/' + pathId + '?' + new URLSearchParams({ subject: subjectId, tab: 'skills', topic: topicId, content: 'quizzes' });

async function login(page: Page, email: string) {
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.PREPARED_PASSWORD!);
  const logged = page.waitForResponse(r => r.url().endsWith('/auth/login') && r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

test('foundation bank actual filters scope entitlement and historical attempt', async ({page,browser}) => {
  test.skip(process.env.PREPARED_QUIZ_LIVE !== '1' || process.env.PREPARED_FOUNDATION_BANK_FILTERS !== '1', 'isolated foundation fixture only');
  const adminContext=await browser.newContext();
  const entitledContext=await browser.newContext();
  try {
    const admin=await adminContext.newPage();
    await login(admin,process.env.PREPARED_ADMIN_EMAIL!);
    const headers={'X-CSRF-Token':(await (await admin.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const blue={pathId,subjectId,name:'القسم الأزرق للتأسيس',color:'blue',showPractice:false,showSkills:true,showExams:false,showMocks:false};
    const red={...blue,name:'القسم الأحمر للتدريب فقط',color:'red',showPractice:true,showSkills:false,showExams:true,showMocks:true};
    const archived={...blue,name:'قسم متعدد الظهور مؤرشف',color:'gray',showPractice:true,showExams:true,showMocks:true};
    const foreign={...blue,subjectId:otherSubject,name:'قسم مادة أخرى',color:'green',showMocks:true};
    async function createBank(data:typeof blue) {
      const r=await admin.request.post('/api/v1/questions/collections',{headers,data});
      expect(r.status(),await r.text()).toBe(200);
      return (await r.json()).item.id as string;
    }
    const blueId=await createBank(blue),redId=await createBank(red),archivedId=await createBank(archived),foreignId=await createBank(foreign);
    for (const id of [blueId,redId,archivedId]) {
      const r=await admin.request.post('/api/v1/questions/collections/'+id+'/members',{headers,data:{questionIds:[questionId],operation:'add'}});
      expect(r.status(),await r.text()).toBe(200);
    }
    const otherQuestion='00000000-0000-0000-0000-000000000008';
    const member=await admin.request.post('/api/v1/questions/collections/'+foreignId+'/members',{headers,data:{questionIds:[otherQuestion],operation:'add'}});
    expect(member.status(),await member.text()).toBe(200);
    async function publish(code:string,title:string,bankId:string,mode='practice') {
      const mock=mode==='mock',first=crypto.randomUUID(),second=crypto.randomUUID();
      const version={title,pathId,subjectId:mock?'':subjectId,accessType:'free',kind:mock?'mock':'normal',normalMode:mock?'':mode,optionLayout:'auto',passingScore:50,maxAttempts:5,showResultsReport:true,presentation:{questionBankCollectionIds:mock?[bankId,foreignId]:[bankId]},...(mock?{mockCategory:'qudrat',mockPresentationMode:'flexible',mockStrictSectionLock:false,mockTargetScore:80}:{})};
      const sections=mock?[{id:first,title:'قسم أ',subjectId,domain:'quantitative',sortOrder:1},{id:second,title:'قسم ب',subjectId:otherSubject,domain:'verbal',sortOrder:2}]:[];
      const questions=mock?[{questionId,questionVersion:1,sectionId:first,sortOrder:1,points:1},{questionId:otherQuestion,questionVersion:1,sectionId:second,sortOrder:2,points:1}]:[{questionId,questionVersion:1,sortOrder:1,points:1}];
      const r=await admin.request.post('/api/v1/assessments',{headers,data:{code,ownerType:'platform',isVisible:true,version,sections,questions}});
      expect(r.status(),await r.text()).toBe(201); let assessment=(await r.json()).assessment;
      for(const status of ['pending_review','approved']){
        const wf=await admin.request.post('/api/v1/assessments/'+assessment.id+'/workflow',{headers,data:{expectedRevision:assessment.revision,status,reviewerNotes:''}});
        expect(wf.status(),await wf.text()).toBe(200);assessment=(await wf.json()).assessment;
      }
      const publication=await admin.request.post('/api/v1/assessments/'+assessment.id+'/publication',{headers,data:{expectedRevision:assessment.revision,published:true}});
      expect(publication.status(),await publication.text()).toBe(200); return assessment.id as string;
    }
    const freeId=await publish('FOUND-BLUE-FREE','تدريب أزرق مجاني',blueId);
    const paidId=await publish('FOUND-BLUE-PAID','تدريب أزرق بباقة',blueId);
    const redAssessmentId=await publish('FOUND-RED','تدريب أحمر غير ظاهر كبنك تأسيس',redId);
    const archivedAssessmentId=await publish('FOUND-ARCHIVED','تدريب من بنك مؤرشف',archivedId);
    const archivedExamId=await publish('ARCHIVED-EXAM','اختبار من بنك مؤرشف',archivedId,'exam');
    const archivedMockId=await publish('ARCHIVED-MOCK','محاكي من بنك مؤرشف',archivedId,'mock');
    const validExamId=await publish('VALID-EXAM','اختبار من بنك نشط',redId,'exam');
    const validMockId=await publish('VALID-MOCK','محاكي من بنك نشط',redId,'mock');
    async function place(assessmentId:string,topic:string,accessType:string,slot='foundation'){
      const r=await admin.request.post('/api/v1/assessments/'+assessmentId+'/placements',{headers,data:{slot,pathId,subjectId,...(slot==='foundation'?{topicId:topic}:{}),accessType,isVisible:true}});
      expect(r.status(),await r.text()).toBe(201); return (await r.json()).placement.id as string;
    }
    const freePlacement=await place(freeId,topicId,'free');
    const paidPlacement=await place(paidId,topicId,'package');
    await place(redAssessmentId,topicId,'free');
    await place(archivedAssessmentId,topicId,'free');
    const otherPlacement=await place(freeId,otherTopic,'free');
    await place(archivedAssessmentId,'','free','training');
    await place(redAssessmentId,'','free','training');
    await place(archivedExamId,'','free','tests');
    await place(validExamId,'','free','tests');
    await login(page,process.env.PREPARED_OWNER_EMAIL!);
    const listSurface=async(slot:string,bank='')=>{
      const r=await page.request.get('/api/v1/assessment-placements/available?'+new URLSearchParams({slot,pathId,subjectId,collectionId:bank}));
      expect(r.status(),await r.text()).toBe(200);return (await r.json()).items;
    };
    const listMocks=async()=>{
      const r=await page.request.get('/api/v1/public/mock-exams');expect(r.status(),await r.text()).toBe(200);return (await r.json()).mocks;
    };
    const visibleIds=(row:{banks?:{id:string}[]})=>(row.banks||[]).map(b=>b.id).sort();
    const priorTraining=await listSurface('training',archivedId);
    const priorTests=await listSurface('tests',archivedId);
    const priorMocks=await listMocks();
    expect(priorTraining.map((row:{assessmentId:string})=>row.assessmentId)).toEqual([archivedAssessmentId]);
    expect(priorTests.map((row:{assessmentId:string})=>row.assessmentId)).toEqual([archivedExamId]);
    expect(visibleIds(priorMocks.find((m:{id:string})=>m.id===archivedMockId))).toEqual([archivedId,foreignId].sort());
    const archive=await admin.request.put('/api/v1/questions/collections/'+archivedId,{headers,data:{...archived,isArchived:true}});
    expect(archive.status(),await archive.text()).toBe(200);
    const trainingLeak=await listSurface('training',archivedId);
    const testsLeak=await listSurface('tests',archivedId);
    const mocksAfter=await listMocks();
    const archivedMock=mocksAfter.find((m:{id:string})=>m.id===archivedMockId);
    if(trainingLeak.length || testsLeak.length || visibleIds(archivedMock).includes(archivedId)){
      throw new Error('RED archived labels leak: training explicit='+trainingLeak.length+' tests explicit='+testsLeak.length+' mock badge='+visibleIds(archivedMock).includes(archivedId));
    }
    for(const [slot,oldId,validId] of [['training',archivedAssessmentId,redAssessmentId],['tests',archivedExamId,validExamId]]){
      const allSurface=await listSurface(slot);
      const old=allSurface.find((row:{assessmentId:string})=>row.assessmentId===oldId);
      expect(old).toBeDefined();expect(visibleIds(old)).toEqual([]);
      expect((await listSurface(slot,redId)).map((row:{assessmentId:string})=>row.assessmentId)).toEqual([validId]);
      await page.goto('/learning?'+new URLSearchParams({pathId,subjectId,tab:slot==='training'?'questions':'exams'}),{waitUntil:'domcontentloaded'});
      await expect(page.getByRole('button',{name:red.name,exact:true})).toBeVisible();
      await expect(page.getByRole('heading',{name:slot==='training'?/تدريب من بنك مؤرشف/:/اختبار من بنك مؤرشف/})).toBeVisible();
      await expect(page.getByText(archived.name,{exact:true})).toHaveCount(0);
    }
    expect(visibleIds(archivedMock)).toEqual([foreignId]);
    expect(visibleIds(mocksAfter.find((m:{id:string})=>m.id===validMockId))).toEqual([redId,foreignId].sort());
    await page.goto('/category/'+pathId+'?tab=mock-exams',{waitUntil:'domcontentloaded'});
    await expect(page.getByRole('heading',{name:/محاكي من بنك مؤرشف/})).toBeVisible();
    await expect(page.getByRole('button',{name:red.name,exact:true})).toBeVisible();
    await expect(page.getByText(archived.name,{exact:true})).toHaveCount(0);
    console.log('genuine archived bank browser: training/tests explicit filters empty, mock badges hidden, valid labels unchanged and published All entries retained');

    const available=(p:Page, bank='', topic=topicId, limit=30, pageNum=1) => p.request.get('/api/v1/assessment-placements/available?'+new URLSearchParams({slot:'foundation',pathId,subjectId,topicId:topic,collectionId:bank,limit:String(limit),page:String(pageNum)}));
    const all=await available(page);
    expect(all.status(),await all.text()).toBe(200);
    const allRows=(await all.json()).items;
    expect(allRows.map((r:{assessmentId:string})=>r.assessmentId).sort()).toEqual([legacyId,freeId,paidId,redAssessmentId,archivedAssessmentId].sort());
    const legacy=allRows.find((r:{assessmentId:string})=>r.assessmentId===legacyId);
    const learnerHeaders={'X-CSRF-Token':(await (await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const existing=await page.request.post('/api/v1/assessment-placements/'+legacy.placementId+'/start',{headers:learnerHeaders,data:{startKey:'historical-foundation-bank-fixture'}});
    expect([200,201]).toContain(existing.status()); const historicalId=(await existing.json()).attempt.id;
    const beforeHistory=await page.request.get('/api/v1/assessment-attempts/'+historicalId);
    expect(beforeHistory.status()).toBe(200); const historical=(await beforeHistory.json()).attempt;

    await page.goto(url,{waitUntil:'domcontentloaded'});
    const dialog=page.getByTestId('foundation-topic-dialog');
    await expect(dialog.getByRole('heading',{name:legacyTitle,exact:true})).toBeVisible();
    const filtered=await available(page,blueId);
    if(filtered.status()!==200){
      expect(await dialog.getByRole('button',{name:blue.name,exact:true}).count()).toBe(0);
      throw new Error('RED foundation bank filter missing: actual HTTP '+filtered.status()+'; real dialog has no bank control');
    }
    const rows=(await filtered.json()).items;
    expect(rows.map((r:{placementId:string})=>r.placementId).sort()).toEqual([freePlacement,paidPlacement].sort());
    expect(rows.find((r:{placementId:string})=>r.placementId===freePlacement)).toMatchObject({accessAllowed:true,canStart:true,banks:[expect.objectContaining({id:blueId})]});
    expect(rows.find((r:{placementId:string})=>r.placementId===paidPlacement)).toMatchObject({accessAllowed:false,canStart:false,banks:[expect.objectContaining({id:blueId})]});
    for(const bank of [redId,archivedId,foreignId]) {
      const denied=await available(page,bank);
      expect(denied.status(),await denied.text()).toBe(200);expect((await denied.json()).items).toEqual([]);
    }
    const sibling=await available(page,blueId,otherTopic);
    expect((await sibling.json()).items).toEqual([expect.objectContaining({placementId:otherPlacement})]);
    const first=await available(page,blueId,topicId,1,1),second=await available(page,blueId,topicId,1,2);
    const p1=await first.json(),p2=await second.json();
    expect(p1.hasMore).toBe(true);expect(p2.hasMore).toBe(false);
    expect([p1.items[0].placementId,p2.items[0].placementId].sort()).toEqual([freePlacement,paidPlacement].sort());

    await dialog.getByRole('button',{name:blue.name,exact:true}).click();
    await expect(dialog.getByRole('heading',{name:/تدريب أزرق مجاني/})).toBeVisible();
    await expect(dialog.getByRole('heading',{name:/تدريب أزرق بباقة/})).toBeVisible();
    await expect(dialog.getByRole('heading',{name:legacyTitle,exact:true})).toHaveCount(0);
    await expect(dialog.getByRole('button',{name:'فتح باقة التدريب: تدريب أزرق بباقة'})).toBeVisible();
    await expect(dialog.getByRole('button',{name:red.name,exact:true})).toHaveCount(0);
    await expect(dialog.getByRole('button',{name:archived.name,exact:true})).toHaveCount(0);
    const deniedStart=await page.request.post('/api/v1/assessment-placements/'+paidPlacement+'/start',{headers:learnerHeaders,data:{startKey:'unentitled-foundation-bank'}});
    expect(deniedStart.status()).toBe(403);
    await dialog.getByRole('button',{name:'الكل',exact:true}).click();
    await expect(dialog.getByRole('heading',{name:legacyTitle,exact:true})).toBeVisible();

    const entitled=await entitledContext.newPage();
    await login(entitled,process.env.PREPARED_OTHER_EMAIL!);
    const paidRows=(await (await available(entitled,blueId)).json()).items;
    expect(paidRows.find((r:{placementId:string})=>r.placementId===paidPlacement)).toMatchObject({accessAllowed:true,canStart:true});
    await entitled.goto(url,{waitUntil:'domcontentloaded'});
    const paidDialog=entitled.getByTestId('foundation-topic-dialog');
    await paidDialog.getByRole('button',{name:blue.name,exact:true}).click();
    let releaseStart!:()=>void, arrived!:()=>void;
    const gate=new Promise<void>(resolve=>{releaseStart=resolve;});
    const requestArrived=new Promise<void>(resolve=>{arrived=resolve;});
    await entitled.route('**/assessment-placements/'+paidPlacement+'/start',async route=>{
      arrived();await gate;await route.continue();
    });
    await paidDialog.getByRole('button',{name:'بدء التدريب: تدريب أزرق بباقة'}).click();
    await requestArrived;
    try {
      await expect(paidDialog.getByRole('button',{name:blue.name,exact:true})).toBeDisabled();
      await expect(paidDialog.getByRole('button',{name:'الكل',exact:true})).toBeDisabled();
    } finally { releaseStart(); }
    await expect(entitled.getByText('سؤال تجريبي',{exact:true})).toBeVisible();
    const after=await page.request.get('/api/v1/assessment-attempts/'+historicalId);
    expect(after.status()).toBe(200);const afterAttempt=(await after.json()).attempt;
    expect({...afterAttempt,serverTime:undefined}).toEqual({...historical,serverTime:undefined});
    console.log('genuine foundation bank browser: exact topic and bank, legacy All only, archived/foreign/hidden absent, pagination, package denied/allowed by real entitlement and unchanged historical attempt');
  } finally {
    await adminContext.close();await entitledContext.close();
  }
});
