import {mockSchoolPortfolio} from './fixtures/mockSchoolPortfolio';
import { expect, test, type Page, type Route } from '@playwright/test';
import { installBaselineMocks } from './fixtures/mockBaseline';

const schoolId = '018f0000-0000-7000-8000-000000000410';
function json(route: Route, data: unknown, status=200) {
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
}
const stored = {
  id:'contract-fixture',schoolId,revision:1,status:'active',modules:['SCHOOL_CORE'],
  validFrom:null,validUntil:null,metadata:{packageTier:'tier_foundation',allowedPaths:['qudurat_general'],maxSeats:200,maxClasses:5,logoUrl:''},updatedAt:'2026-12-29T00:00:00Z'
};
async function setup(page: Page) {
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me*',r=>json(r,{user:{id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']}}));
  await page.route('**/api/v1/auth/csrf*',r=>json(r,{csrfToken:'csrf-school-contract'}));
  const pagination = {page:1,limit:100,total:0,totalPages:1};
  await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>json(r,{schools:[{id:schoolId,code:'SCH-410',name:'مدرسة تجريبية للعقد',status:'active',stats:{classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'active'}}],pagination:{...pagination,total:1}}));
 await mockSchoolPortfolio(page,()=>[{id:schoolId,code:'SCH-410',name:'مدرسة تجريبية للعقد',status:'active',stats:{classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'active'}}]);
  await page.route('**/api/v1/schools/*/classes*',r=>json(r,{classes:[],pagination}));
  await page.route('**/api/v1/schools/*/roster*',r=>json(r,{members:[],pagination}));
  await page.route('**/api/v1/schools/*/assignments*',r=>json(r,{assignments:[],pagination}));
  await page.route('**/api/v1/schools/*/directors*',r=>json(r,{directors:[]}));
  await page.route('**/api/v1/commerce/products*',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.route('**/api/v1/commerce/admin/access-codes*',r=>json(r,{items:[],page:1,limit:100,hasMore:false}));
}
async function open(page: Page) {
  await page.goto('/admin-dashboard/schools');
  await page.getByRole('button',{name:'العقد والباقة'}).click();
  await expect(page.getByRole('heading',{name:/إدارة العقود والباقات/})).toBeVisible();
}
test('T6d saved status is independent of draft and contract fields lock during a pending save',async({page})=>{
  await setup(page);
  let requested=0;
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve});
  await page.route('**/api/v1/schools/*/contract',async r=>{
    if(r.request().method()==='GET')return json(r,{contract:stored});
    ++requested;
    const payload=r.request().postDataJSON();
    expect(payload.expectedRevision).toBe(1);
    expect(payload.status).toBe('inactive');
    await gate;
    return json(r,{contract:{...stored,...payload,revision:2}});
  });
  await open(page);
  await page.getByRole('button',{name:'معلق (Inactive)'}).click();
  await expect(page.getByText('حالة العقد المحفوظة: نشط',{exact:true})).toBeVisible();
  await expect(page.getByText('تغييرات غير محفوظة',{exact:true})).toBeVisible();
  try {
    await page.getByRole('button',{name:'حفظ واعتماد بنود العقد'}).click();
    await expect.poll(()=>requested).toBe(1);
    for(const loc of [page.locator('input[type=number]').first(),page.locator('input[type=date]').first(),page.getByRole('checkbox').first(),page.getByRole('button',{name:'نشط (Active)'}),page.locator('button[aria-pressed]').first(),page.getByRole('button',{name:'تعديل الاسم'}),page.getByRole('button',{name:'فتح تقرير التسليم'}),page.getByRole('button',{name:/نظرة عامة والعمليات/})])await expect(loc).toBeDisabled();
    await expect(page.getByText('حالة العقد المحفوظة: نشط',{exact:true})).toBeVisible();
  } finally {release()}
  await expect(page.getByText('حالة العقد المحفوظة: معلق',{exact:true})).toBeVisible();
  await expect(page.getByText('تغييرات غير محفوظة',{exact:true})).toHaveCount(0);
  await expect(page.locator('input[type=number]').first()).toBeEnabled();
});
test('T6d unreadable contract cannot be edited as if loaded',async({page})=>{
  await setup(page);
  await page.route('**/api/v1/schools/*/contract',r=>json(r,{message:'temporary error'},500));
  await open(page);
  await expect(page.getByText('تعذر قراءة العقد من الخادم. لم يتم تغيير أي بيانات محليًا.')).toBeVisible();
  await expect(page.locator('input[type=number]').first()).toBeDisabled();
  await expect(page.getByRole('button',{name:'نشط (Active)'})).toBeDisabled();
});
test('T6d rejected save preserves the draft and saved revision until retry succeeds',async({page})=>{
  await setup(page);
  let requests=0;
  await page.route('**/api/v1/schools/*/contract',async r=>{
    if(r.request().method()==='GET')return json(r,{contract:stored});
    const payload=r.request().postDataJSON();
    expect(payload.expectedRevision).toBe(1);
    expect(payload.status).toBe('inactive');
    if(++requests===1)return json(r,{message:'تعذر مؤقتاً'},503);
    return json(r,{contract:{...stored,...payload,revision:2}});
  });
  await open(page);
  await page.getByRole('button',{name:'معلق (Inactive)'}).click();
  await page.getByRole('button',{name:'حفظ واعتماد بنود العقد'}).click();
  await expect(page.getByText('تعذر مؤقتاً',{exact:true})).toBeVisible();
  await expect(page.getByText('حالة العقد المحفوظة: نشط',{exact:true})).toBeVisible();
  await expect(page.getByText('تغييرات غير محفوظة',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'معلق (Inactive)'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'حفظ واعتماد بنود العقد'}).click();
  await expect(page.getByText('حالة العقد المحفوظة: معلق',{exact:true})).toBeVisible();
  expect(requests).toBe(2);
});
