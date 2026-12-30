import { expect, test, type Page, type Route } from '@playwright/test';

const admin = {id:'staff-admin',name:'مدير اختبار',email:'staff-admin@school.test',roles:['admin'],role:'admin',status:'active',emailVerified:true};
const staff = Array.from({length:121},(_,i)=>({id:'staff-'+(i+1),name:'معلم تجريبي '+(i+1),email:'staff-'+(i+1)+'@school.test',roles:['teacher'],role:'teacher',status:'active',isActive:true}));
const taxonomy={paths:[{id:'path-1',code:'QDR',name:'القدرات',description:'',sortOrder:1}],subjects:[{id:'subject-1',pathId:'path-1',code:'QNT',name:'الكمي',sortOrder:1}],skills:[{id:'skill-main',subjectId:'subject-1',code:'NUM',name:'الأعداد',description:'',kind:'main',sortOrder:1}]};
const reply=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
async function setup(page:Page, failFirst = false) {
  const calls:Array<{page:number;limit:number;search:string}>=[];
  await page.route('**/api/v1/**',r=>reply(r,{},404));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/admin/users?**',r=>{
    const query=new URL(r.request().url()).searchParams;
    const p=Number(query.get('page')||1),limit=Number(query.get('limit')||100),search=query.get('search')||'';
    calls.push({page:p,limit,search});
    expect(query.get('role')).toBe('teacher');expect(query.get('isActive')).toBe('true');
    if(failFirst&&calls.length===1)return reply(r,{message:'not ready'},503);
    const matches=staff.filter(s=>s.name.includes(search)||s.email.includes(search));
    return reply(r,{users:matches.slice((p-1)*limit,p*limit),pagination:{page:p,limit,total:matches.length,totalPages:Math.ceil(matches.length/limit)}});
  });
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>reply(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>reply(r,{...taxonomy,snapshot:'TAX-SYNTH',levels:[]}));
  await page.route('**/api/v1/questions?**',r=>reply(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/questions/import-batches/SYNTH_STAFF_001',r=>reply(r,{batch:{batchId:'SYNTH_STAFF_001',status:'imported',requestedCount:1,insertedCount:1,createdAt:'2026-12-04T18:00:00Z',questions:[{ID:'q-1',QuestionCode:'SYNTH-ROW',WorkflowStatus:'pending_review',AssignedTeacherID:'staff-121',AssignedReviewerID:'staff-2'}]}}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  return calls;
}

test('T5c staff search reaches beyond first 100 and preserves selection across result pages',async({page})=>{
  const calls=await setup(page), input=page.getByLabel('بحث المؤلف والمراجع'), find=page.getByRole('button',{name:'بحث الموظفين',exact:true});
  await expect(page.getByText('صفحة 1 من 7')).toBeVisible();
  const teacher=page.getByLabel('المؤلف المكلف للدفعة');
  await expect(teacher.locator('option[value="staff-121"]')).toHaveCount(0);
  await page.getByRole('button',{name:'التالي في الموظفين'}).click();
  await expect(page.getByText('صفحة 2 من 7')).toBeVisible();
  await expect(teacher.locator('option[value="staff-21"]')).toHaveCount(1);
  await input.fill('staff-121@school.test');expect(calls).toHaveLength(2);
  await find.click();
  await expect(teacher.locator('option[value="staff-121"]')).toHaveCount(1);
  await teacher.selectOption('staff-121');
  await input.fill('staff-2@school.test');await find.click();
  await expect(page.getByLabel('المراجع العلمي المكلف للدفعة').locator('option[value="staff-2"]')).toHaveCount(1);
  await expect(teacher).toHaveValue('staff-121');
  await expect(teacher.locator('option[value="staff-121"]')).toContainText('معلم تجريبي 121');
  expect(calls).toEqual([{page:1,limit:20,search:''},{page:2,limit:20,search:''},{page:1,limit:20,search:'staff-121@school.test'},{page:1,limit:20,search:'staff-2@school.test'}]);
});

test('T5c unknown current row assignment stays selected until exact staff search finds name',async({page})=>{
  await setup(page);
  await expect(page.getByText('صفحة 1 من 7')).toBeVisible();
  await page.getByLabel('معرف دفعة الاستيراد').fill('SYNTH_STAFF_001');
  await page.getByRole('button',{name:'فحص حالة الدفعة'}).click();
  const row=page.getByTestId('batch-workflow-row-SYNTH-ROW'),teacher=row.getByLabel('مؤلف SYNTH-ROW');
  await expect(teacher).toHaveValue('staff-121');
  await expect(teacher.locator('option:checked')).toContainText('إسناد محفوظ خارج نتائج البحث');
  await expect(row.getByRole('button',{name:'حفظ الإسناد'})).toBeDisabled();
  await page.getByLabel('بحث المؤلف والمراجع').fill('staff-121@school.test');
  await page.getByRole('button',{name:'بحث الموظفين',exact:true}).click();
  await expect(teacher.locator('option:checked')).toContainText('معلم تجريبي 121');
  await expect(row.getByLabel('مراجع SYNTH-ROW')).toHaveValue('staff-2');
  await expect(row.getByRole('button',{name:'حفظ الإسناد'})).toBeDisabled();
});

test('T5c staff directory read failure is visible and retry stays bounded',async({page})=>{
  const calls=await setup(page,true);
  await expect(page.getByText('تعذر تحميل نتائج الموظفين.')).toBeVisible();
  await page.getByRole('button',{name:'إعادة محاولة الموظفين'}).click();
  await expect(page.getByText('صفحة 1 من 7')).toBeVisible();
  expect(calls).toEqual([{page:1,limit:20,search:''},{page:1,limit:20,search:''}]);
});

test('T5c overlong Arabic search does not send a request rejected by the server byte limit',async({page})=>{
  const calls=await setup(page);
  await expect(page.getByText('صفحة 1 من 7')).toBeVisible();
  const before=calls.length;
  await page.getByLabel('بحث المؤلف والمراجع').fill('س'.repeat(61));
  await expect(page.getByText('نص البحث أطول من الحد المسموح.')).toBeVisible();
  await expect(page.getByRole('button',{name:'بحث الموظفين',exact:true})).toBeDisabled();
  expect(calls).toHaveLength(before);
});
