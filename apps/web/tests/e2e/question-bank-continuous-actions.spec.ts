import { expect, test, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const question={id:'question-1',questionCode:'Q-001',currentVersion:2,workflowStatus:'pending_review',ownerType:'platform',ownerId:'',pathId:'path-1',subjectId:'subject-1',assignedTeacherId:'',type:'mcq',difficulty:'medium',examType:'',source:'manual',year:null,hasImage:false,hasVideo:false,hasExplanation:false,mainSkillId:'',skillIds:[],updatedAt:'2026-09-27T10:00:00Z',text:'نص المراجعة',options:[{index:0,text:'أول',assetId:''},{index:1,text:'ثان',assetId:''}]};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],skills:[]};

test('changing the question scope while bulk approval awaits CSRF prevents stale writes and releases the new scope', async ({page})=>{
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  let csrfStarted=false;
  let finishCsrf!:()=>void;
  const waiting=new Promise<void>(resolve=>{finishCsrf=resolve;});
  await page.route('**/api/v1/auth/csrf',async r=>{csrfStarted=true;await waiting;return json(r,{csrfToken:'csrf-bulk'});});
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:1,approved:0,pendingReview:1,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**',r=>{
    const search=new URL(r.request().url()).searchParams.get('search');
    return json(r,{items:[search==='new'?{...question,id:'question-2',questionCode:'Q-002'}:question],page:1,limit:50,hasMore:false});
  });
  await page.route('**/api/v1/questions/*/staff',r=>json(r,{question:{...question,pathCode:'QDR',version:{version:2,text:question.text}}}));
  const writes:string[]=[];
  await page.route('**/api/v1/questions/*/workflow',r=>{writes.push(r.request().url());return json(r,{question:{...question,workflowStatus:'approved'}});});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect.poll(()=>csrfStarted).toBe(true);
  // Change filter scope and then return to the same old scope: generation fencing prevents ABA.
  await page.getByLabel('بحث بنك الأسئلة').fill('new');
  await expect(review.getByLabel('تحديد السؤال Q-002',{exact:true})).toBeVisible();
  await page.getByLabel('بحث بنك الأسئلة').fill('');
  await expect(review.getByLabel('تحديد السؤال Q-001',{exact:true})).toBeVisible();
  await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
  await expect(page.getByRole('button',{name:'اعتماد جماعي (1)'})).toBeEnabled();
  const csrfResponse=page.waitForResponse(r=>r.url().endsWith('/auth/csrf'));
  finishCsrf();
  expect((await csrfResponse).status()).toBe(200);
  await expect(page.getByRole('button',{name:'اعتماد جماعي (1)'})).toBeEnabled();
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect(page.getByText('تم اعتماد 1 سؤال، وتعذر تنفيذ الإجراء على 0.',{exact:true})).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContain('/questions/question-1/workflow');
});

test('bulk approval never claims a stale already-approved row as a successful write', async ({page})=>{
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-bulk'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:1,approved:0,pendingReview:1,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  let externallyChanged=false;
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[{...question,workflowStatus:externallyChanged?'pending_review':'approved',currentVersion:externallyChanged?3:2}],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/*/staff',r=>json(r,{question:{...question,pathCode:'QDR',currentVersion:3,version:{version:3,text:question.text}}}));
  const writes:number[]=[];
  await page.route('**/api/v1/questions/*/workflow',r=>{writes.push(r.request().postDataJSON().expectedCurrentVersion);return json(r,{question:{...question,currentVersion:3,workflowStatus:'approved'}});});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await expect(review.getByText('معتمد · النسخة 2',{exact:true})).toBeVisible();
  await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
  externallyChanged=true;
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect(page.getByText(/تم اعتماد 0 سؤال، وتعذر تنفيذ الإجراء على 0.*تم تخطي 1 سؤال/)).toBeVisible();
  await expect(review.getByText('بانتظار المراجعة · النسخة 3',{exact:true})).toBeVisible();
  await expect(review.getByLabel('تحديد السؤال Q-001',{exact:true})).toBeChecked();
  expect(writes).toEqual([]);
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect(page.getByText('تم اعتماد 1 سؤال، وتعذر تنفيذ الإجراء على 0.',{exact:true})).toBeVisible();
  expect(writes).toEqual([3]);
});

test('trainer continuous review never exposes a cached A page while a new A request is pending after scope switch', async ({page})=>{
  const teacher={...admin,id:'reviewer-1',role:'teacher',roles:['teacher']};
  const scopedTaxonomy={...taxonomy,subjects:[...taxonomy.subjects,{...taxonomy.subjects[0],id:'subject-2',name:'مادة ثانية'}]};
  let switched=false;
  let freshARequested=false;
  let finishA!:()=>void;
  let finishB!:()=>void;
  const waitA=new Promise<void>(resolve=>{finishA=resolve;});
  const waitB=new Promise<void>(resolve=>{finishB=resolve;});
  const requestRow=(code:string,subjectId:string)=>({...question,questionCode:code,subjectId,assignedReviewerId:teacher.id});
  await page.route(url=>url.pathname.startsWith('/api/'),async r=>{
    const url=new URL(r.request().url());
    if(url.pathname==='/api/v1/auth/me')return json(r,{user:teacher});
    if(url.pathname==='/api/v1/content/trainer-scopes/me')return json(r,{scope:{userId:teacher.id,pathIds:['path-1'],subjectIds:[],permissions:{manageQuestions:true,canPublish:true,canDelete:false}}});
    if(url.pathname==='/api/v1/taxonomy/bootstrap')return json(r,scopedTaxonomy);
    if(url.pathname==='/api/v1/questions'&&url.searchParams.get('includeOptions')==='true'){
      if(url.searchParams.get('subjectId')==='subject-2'){
        switched=true;
        await waitB;
        return json(r,{items:[requestRow('B','subject-2')],page:1,limit:50,hasMore:false}).catch(()=>{});
      }
      if(switched){freshARequested=true;await waitA;}
      return json(r,{items:[requestRow(switched?'A-FRESH':'A-CACHED','subject-1')],page:1,limit:50,hasMore:false});
    }
    return json(r,{items:[],ads:[],announcements:[],hasMore:false});
  });
  await page.goto('/trainer-dashboard');
  await page.getByRole('button',{name:'بنك الأسئلة والتمارين',exact:true}).click();
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  const subject=review.getByLabel('مادة مراجعة المدرب');
  await subject.selectOption('subject-1');
  await expect(review.getByLabel('تحديد السؤال A-CACHED',{exact:true})).toBeVisible();
  await subject.selectOption('subject-2');
  await expect.poll(()=>switched).toBe(true);
  await expect(review.getByLabel('تحديد السؤال A-CACHED',{exact:true})).toHaveCount(0);
  await subject.selectOption('subject-1');
  await expect.poll(()=>freshARequested).toBe(true);
  await expect(review.getByText('جاري تحميل الأسئلة...',{exact:true})).toBeVisible();
  await expect(review.getByLabel('تحديد السؤال A-CACHED',{exact:true})).toHaveCount(0);
  await expect(review.getByRole('button',{name:/اعتماد جماعي/})).toHaveCount(0);
  finishB(); finishA();
  await expect(review.getByLabel('تحديد السؤال A-FRESH',{exact:true})).toBeVisible();
  await expect(review.getByLabel('تحديد السؤال B',{exact:true})).toHaveCount(0);
});

test('legacy unscoped teacher table retains authorized options, continuous review uses scope projection without new detail reads', async ({page})=>{
  const teacher={...admin,id:'teacher-1',role:'teacher',roles:['teacher']};
  const own={...question,ownerType:'teacher',ownerId:teacher.id,assignedTeacherId:teacher.id};
  const {options,...summary}=own;
  expect(options.length).toBeGreaterThan(0);
  const detailReads:string[]=[];
  let projections=0;
  await page.route(url=>url.pathname.startsWith('/api/'),async r=>{
    const url=new URL(r.request().url());
    if(url.pathname==='/api/v1/auth/me')return json(r,{user:teacher});
    if(url.pathname==='/api/v1/auth/csrf')return json(r,{csrfToken:'csrf'});
    if(url.pathname==='/api/v1/taxonomy/bootstrap')return json(r,taxonomy);
    if(url.pathname==='/api/v1/questions/coverage')return json(r,{questionsTotal:1,approved:0,pendingReview:1,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false});
    if(url.pathname==='/api/v1/questions'){
      const projected=url.searchParams.get('includeOptions')==='true';
      if(projected) projections++;
      return json(r,{items:[projected?own:summary],page:1,limit:50,hasMore:false});
    }
    if(url.pathname==='/api/v1/questions/question-1/staff'){
      detailReads.push(url.pathname);
      return json(r,{question:{...own,version:{version:2,text:own.text,optionsEmbeddedInImage:false}}});
    }
    return json(r,{items:[],ads:[],announcements:[],hasMore:false});
  });
  await page.goto('/admin-dashboard/questions');
  await expect(page.getByRole('table').getByText('ثان',{exact:true})).toBeVisible();
  expect(detailReads).toHaveLength(1);
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await expect(review.getByText('اختر المسار والمادة لعرض اختيارات الأسئلة ضمن صلاحياتك.')).toBeVisible();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await expect(review.getByText('ثان',{exact:true})).toBeVisible();
  expect(projections).toBeGreaterThan(0);
  expect(detailReads).toHaveLength(1);
});

test('bulk approval blocks unsupported stored RTL math and preserves pending revision; accepts valid correction', async ({page})=>{
  await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf-bulk'}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
  await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:1,approved:0,pendingReview:1,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  let corrected=false; let writes=0;
  await page.route('**/api/v1/questions?**',r=>json(r,{items:[{...question,currentVersion:corrected?3:2,workflowStatus:writes?'approved':'pending_review'}],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/*/staff',r=>json(r,{question:{...question,pathCode:'QDR',currentVersion:corrected?3:2,learnerPresentation:{mathDirection:'ltr'},version:{version:corrected?3:2,text:corrected?'$\\frac{١}{٢}$':'$\\sin(س)$'}}}));
  await page.route('**/api/v1/questions/*/workflow',r=>{writes++;return json(r,{question:{...question,workflowStatus:'approved'}});});
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
  await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect(page.getByText(/تم اعتماد 0 سؤال، وتعذر تنفيذ الإجراء على 1/)).toBeVisible();
  expect(writes).toBe(0);
  corrected=true;
  await page.reload();
  await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
  await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
  await page.getByRole('button',{name:'اعتماد جماعي (1)'}).click();
  await expect(page.getByText('تم اعتماد 1 سؤال، وتعذر تنفيذ الإجراء على 0.',{exact:true})).toBeVisible();
  expect(writes).toBe(1);
});

test('trainer decisions require both grants, an independent assignment and the granted subject in both views', async ({page})=>{
  test.setTimeout(90000);
  const teacher={...admin,id:'teacher-1',role:'teacher',roles:['teacher']};
  const row={...question,assignedReviewerId:teacher.id};
  const own={...row,id:'own',questionCode:'OWN',ownerType:'teacher',ownerId:teacher.id};
  let permissions={manageQuestions:true,canPublish:true,canDelete:false};
  await page.route(url=>url.pathname.startsWith('/api/'),async r=>{
    const {pathname}=new URL(r.request().url());
    if(pathname==='/api/v1/auth/me')return json(r,{user:teacher});
    if(pathname==='/api/v1/content/trainer-scopes/me')return json(r,{scope:{userId:teacher.id,pathIds:[],subjectIds:['subject-1'],permissions}});
    if(pathname==='/api/v1/taxonomy/bootstrap')return json(r,taxonomy);
    if(pathname==='/api/v1/questions')return json(r,{items:[row,own],page:1,limit:50,hasMore:false});
    return json(r,{items:[],ads:[],announcements:[],hasMore:false});
  });
  for (const [manageQuestions,canPublish] of [[true,true],[true,false],[false,true]]) {
    permissions={manageQuestions,canPublish,canDelete:false};
    const granted=manageQuestions && canPublish;
    await page.goto('/trainer-dashboard');
    await page.getByRole('button',{name:'بنك الأسئلة والتمارين',exact:true}).click();
    await expect(page.getByText('Q-001',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'اعتماد أكاديمي'})).toHaveCount(granted?1:0);
    await expect(page.getByRole('button',{name:'إرجاع للتعديل'})).toHaveCount(granted?1:0);
    await page.getByRole('button',{name:'عرض المراجعة المتتابعة'}).click();
    const review=page.getByRole('region',{name:'المراجعة المتتابعة للأسئلة'});
    await review.getByLabel('مادة مراجعة المدرب').selectOption('subject-1');
    await review.getByLabel('تحديد السؤال Q-001',{exact:true}).check();
    const approve=review.getByRole('button',{name:/اعتماد جماعي/});
    if(granted){
      await expect(approve).toBeEnabled();
      await review.getByLabel('تحديد السؤال OWN',{exact:true}).check();
      await expect(approve).toBeDisabled();
    } else await expect(approve).toHaveCount(0);
  }
});
