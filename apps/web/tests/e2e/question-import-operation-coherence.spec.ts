import {expect,test,type Page,type Route} from '@playwright/test';
const admin={id:'admin-test',email:'admin@school.test',name:'مدير اختبار',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const staff=['author-1','reviewer-1','reviewer-2'].map((id,i)=>({...admin,id,email:id+'@school.test',name:['مؤلف أول','مراجع أول','مراجع ثان'][i],role:'teacher',roles:['teacher'],isActive:true}));
const batchId='SYNTH_T5B_001';
const taxonomy={paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],skills:[{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}]};
const reply=(r:Route,body:unknown)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
async function fixture(page:Page){
  let assignedReviewerId='reviewer-1', lookups=0, rollbacks=0;
  const writes:unknown[]=[];
  let holdWrite:Promise<void>|undefined;
  await page.route('**/api/v1/**',r=>r.fulfill({status:404,contentType:'application/json',body:'{}'}));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>reply(r,{csrfToken:'csrf-test-only'}));
  await page.route('**/api/v1/auth/admin/users?**',r=>reply(r,{users:staff,pagination:{page:1,limit:20,total:staff.length,totalPages:1}}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>reply(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>reply(r,{...taxonomy,snapshot:'TAX-SYNTH',levels:[]}));
  await page.route('**/api/v1/questions/coverage?**',r=>reply(r,{questionsTotal:2,approved:0,pendingReview:2,unlinked:0,mainSkillCoverage:2,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
  await page.route('**/api/v1/questions?**',r=>reply(r,{items:[],page:1,limit:50,hasMore:false}));
  const details=()=>({batchId,status:'imported',requestedCount:2,insertedCount:2,createdAt:'2026-12-04T18:00:00Z',questions:[{ID:'q1',QuestionCode:'SYNTH-Q1',CurrentVersion:1,WorkflowStatus:'pending_review',AssignedTeacherID:'author-1',AssignedReviewerID:assignedReviewerId},{ID:'q2',QuestionCode:'SYNTH-Q2',CurrentVersion:1,WorkflowStatus:'pending_review',AssignedTeacherID:'author-1',AssignedReviewerID:'reviewer-1'}]});
  await page.route('**/api/v1/questions/import-batches/'+batchId,r=>{lookups++;return reply(r,{batch:details()})});
  await page.route('**/api/v1/questions/import-batches/'+batchId+'/rollback',r=>{rollbacks++;return reply(r,{batch:details()})}); // same ID, unexpected status
  await page.route('**/api/v1/questions/q1/assignment',async r=>{
    const body=r.request().postDataJSON();writes.push(body);if(holdWrite)await holdWrite;
    assignedReviewerId=body.assignedReviewerId;return reply(r,{question:{id:'q1',assignedTeacherId:body.assignedTeacherId,assignedReviewerId}});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  const id=page.getByLabel('معرف دفعة الاستيراد'),lookup=page.getByRole('button',{name:'فحص حالة الدفعة'}),rollback=page.getByRole('button',{name:'التراجع عن الدفعة'}),row=page.getByTestId('batch-workflow-row-SYNTH-Q1'),other=page.getByTestId('batch-workflow-row-SYNTH-Q2');
  await id.fill(batchId);await lookup.click();await expect(row).toBeVisible();await expect(row.getByLabel('مؤلف SYNTH-Q1')).toHaveValue('author-1');
  return {id,lookup,rollback,row,other,writes,get lookups(){return lookups},get rollbacks(){return rollbacks},hold(p:Promise<void>){holdWrite=p}};
}
test('T5b unchanged row assignment does not write and reviewer edit preserves author',async({page})=>{
  const f=await fixture(page),save=f.row.getByRole('button',{name:'حفظ الإسناد'});
  await expect(save).toBeDisabled();expect(f.writes).toHaveLength(0);
  await f.row.getByLabel('مراجع SYNTH-Q1').selectOption('reviewer-2');await expect(save).toBeEnabled();await save.click();
  await expect.poll(()=>f.writes.length).toBe(1);
  expect(f.writes[0]).toEqual({assignedTeacherId:'author-1',assignedReviewerId:'reviewer-2'});
  await expect(f.row.getByLabel('مراجع SYNTH-Q1')).toHaveValue('reviewer-2');await expect(save).toBeDisabled();
});
test('T5b a pending row write locks batch identity, lookup, rollback and other row writes',async({page})=>{
  const f=await fixture(page);let release!:()=>void;f.hold(new Promise<void>(r=>release=r));
  try {
    await f.row.getByLabel('مراجع SYNTH-Q1').selectOption('reviewer-2');await f.row.getByRole('button',{name:'حفظ الإسناد'}).click();await expect.poll(()=>f.writes.length).toBe(1);
    await expect(f.id).toBeDisabled();await expect(f.lookup).toBeDisabled();await expect(f.rollback).toBeDisabled();
    await expect(f.other.getByRole('button',{name:'اعتماد مباشر'})).toBeDisabled();await expect(f.row.getByLabel('مراجع SYNTH-Q1')).toBeDisabled();
  } finally {release();}
  await expect(f.id).toBeEnabled();await expect(f.lookup).toBeEnabled();expect(f.rollbacks).toBe(0);
});
test('T5b unexpected rollback status requires fresh lookup before retry',async({page})=>{
  const f=await fixture(page);await f.rollback.click();await expect.poll(()=>f.rollbacks).toBe(1);await expect(f.rollback).toHaveCount(0);await expect(f.lookup).toBeEnabled();
  await f.lookup.click();await expect(f.rollback).toBeVisible();expect(f.lookups).toBe(2);expect(f.rollbacks).toBe(1);
});

test('T5b pending row action keeps the bulk review controls read-only',async({page})=>{
  const f=await fixture(page);
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill('[{"questionCode":"SYNTH-DRAFT","version":{}}]');
  const bulk=page.getByLabel('تطبيق الصعوبة جماعيًا');
  await expect(bulk).toBeEnabled();
  let release!:()=>void;f.hold(new Promise<void>(resolve=>release=resolve));
  try {
    await f.row.getByLabel('مراجع SYNTH-Q1').selectOption('reviewer-2');await f.row.getByRole('button',{name:'حفظ الإسناد'}).click();
    await expect.poll(()=>f.writes.length).toBe(1);
    await expect(bulk).toBeDisabled();
    await expect(page.getByRole('button',{name:'تطبيق الصعوبة'})).toBeDisabled();
  } finally { release(); }
  await expect(bulk).toBeEnabled();
});

for(const problem of ['wrong-author','missing-reviewer','null-response']){
  test('T5b same-ID malformed assignment acknowledgement requires authoritative lookup: '+problem,async({page})=>{
    const f=await fixture(page),save=f.row.getByRole('button',{name:'حفظ الإسناد'});
    let calls=0;
    await page.route('**/api/v1/questions/q1/assignment',r=>{
      calls++;
      if(problem==='null-response')return reply(r,null);
      return reply(r,{question:{id:'q1',assignedTeacherId:problem==='wrong-author'?'reviewer-1':'author-1',...(problem==='missing-reviewer'?{}:{assignedReviewerId:'reviewer-2'})}});
    });
    await f.row.getByLabel('مراجع SYNTH-Q1').selectOption('reviewer-2');
    await save.click();
    await expect(page.getByRole('alert').filter({hasText:'تعذر تأكيد الإسناد'})).toBeVisible();
    await expect(f.row.getByLabel('مؤلف SYNTH-Q1')).toHaveValue('author-1');
    await expect(f.row.getByLabel('مراجع SYNTH-Q1')).toHaveValue('reviewer-2');
    await expect(save).toBeDisabled();
    await expect(f.lookup).toBeEnabled();
    expect(calls).toBe(1);
    await f.lookup.click();
    await expect(f.row.getByLabel('مراجع SYNTH-Q1')).toHaveValue('reviewer-1');
    await expect(page.getByText(/تم تحديث بيانات الدفعة من الخادم/)).toBeVisible();
    await expect(save).toBeDisabled();
    expect(calls).toBe(1);
  });
}

test('T5b same-ID explicit lookup replaces a prior confirmed workflow overlay with actual server status',async({page})=>{
  const f=await fixture(page);
  await page.route('**/api/v1/questions/q1/staff',r=>reply(r,{question:{id:'q1',currentVersion:1}}));
  await page.route('**/api/v1/questions/q1/workflow',r=>reply(r,{question:{id:'q1',currentVersion:1,workflowStatus:'rejected'}}));
  await f.row.getByLabel('ملاحظة مراجعة SYNTH-Q1').fill('مراجعة اختبارية');
  await f.row.getByRole('button',{name:'إرجاع للتعديل'}).click();
  await expect(f.row.getByRole('button',{name:'تقديم للمراجعة'})).toBeVisible();
  // Fixture returns pending_review on lookup, as if externally changed.
  await f.lookup.click();
  await expect(f.row.getByRole('button',{name:'اعتماد مباشر'})).toBeVisible();
  await expect(f.row.getByRole('button',{name:'تقديم للمراجعة'})).toHaveCount(0);
});

test('T5b wrong workflow acknowledgement never creates successful overlay and locks row until lookup',async({page})=>{
  const f=await fixture(page);
  await page.route('**/api/v1/questions/q1/staff',r=>reply(r,{question:{id:'q1',currentVersion:1}}));
  await page.route('**/api/v1/questions/q1/workflow',r=>reply(r,{question:{id:'q1',currentVersion:2,workflowStatus:'rejected'}}));
  await f.row.getByLabel('ملاحظة مراجعة SYNTH-Q1').fill('مراجعة اختبارية');
  await f.row.getByRole('button',{name:'إرجاع للتعديل'}).click();
  await expect(page.getByRole('alert').filter({hasText:'تعذر تأكيد حالة المراجعة'})).toBeVisible();
  await expect(f.row.getByRole('button',{name:'اعتماد مباشر'})).toBeDisabled();
  await expect(f.row.getByRole('button',{name:'تقديم للمراجعة'})).toHaveCount(0);
  await f.lookup.click();
  await expect(f.row.getByRole('button',{name:'اعتماد مباشر'})).toBeEnabled();
});
