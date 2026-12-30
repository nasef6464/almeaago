import {expect,test,type Route} from '@playwright/test';
const admin={id:'preview-admin',email:'preview-admin@school.test',name:'مدير اختبار',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const taxonomy={paths:[{id:'path-1',code:'QDR',name:'القدرات'}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي'}],skills:[]};
const reply=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

test('T5e malformed or oversized manifest stays editable without preview rows or network preflight',async({page})=>{
  let writes=0;
  await page.route('**/api/v1/**',r=>reply(r,{},404));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>reply(r,{csrfToken:'csrf-synthetic-preview'}));
  await page.route('**/api/v1/auth/admin/users?**',r=>reply(r,{users:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>reply(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>reply(r,{...taxonomy,snapshot:'TAX-SYNTH',levels:[]}));
  await page.route('**/api/v1/questions?**',r=>reply(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/import-batches',r=>{
    writes++;
    const body=r.request().postDataJSON();
    return reply(r,{status:'PASS',mode:'DRY_RUN',batchId:body.batchId,requested:1,prepared:1,inserted:0,questionCodes:['SYNTH'],issues:[],conflicts:[]});
  });
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('معرف دفعة الاستيراد').fill('SYNTH_PREVIEW');
  const text=page.getByLabel('عناصر الدفعة بصيغة JSON'), check=page.getByRole('button',{name:'فحص الدفعة قبل الاستيراد'}), error=page.getByTestId('import-preview-error'), rows=page.getByTestId('question-import-item-review');
  for(const invalid of ['[null]',JSON.stringify([{questionCode:'SYNTH',version:{sourceMeta:{learnerPresentation:{optionLabels:[12]}}}}]),JSON.stringify(Array.from({length:101},(_,i)=>({questionCode:'SYNTH-'+i,version:{}})))]){
    await text.fill(invalid);
    await expect(error).toBeVisible();
    await expect(rows).toHaveCount(0);
    await expect(check).toBeDisabled();
    await expect(text).toHaveValue(invalid);
    expect(writes).toBe(0);
  }
  await text.fill(JSON.stringify([{questionCode:'SYNTH',version:{}}]));
  await expect(error).toHaveCount(0);
  await expect(rows).toBeVisible();
  await check.click();
  await expect(page.getByText('الدفعة جاهزة للاستيراد.')).toBeVisible();
  expect(writes).toBe(1);
});
