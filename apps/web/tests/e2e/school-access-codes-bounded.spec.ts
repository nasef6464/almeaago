import {mockSchoolPortfolio} from './fixtures/mockSchoolPortfolio';
import {expect,test,type Route} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {installBaselineMocks} from './fixtures/mockBaseline';

const schoolId='018f0000-0000-7000-8000-000000000410';
const productId='018f0000-0000-7000-8000-000000000412';
const validStart='2020-01-01T00:00:00Z',validEnd='2099-01-01T00:00:00Z';
const now='2026-12-30T00:00:00Z';
function json(r:Route,body:unknown,status=200){return r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}

test('workspace uses one summary, loads page25 and products on demand, exports all explicitly and refreshes only page1 after code write',async({page})=>{
 await installBaselineMocks(page);
 await page.route('**/api/v1/auth/me*',r=>json(r,{user:{id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']}}));
 await page.route('**/api/v1/auth/csrf*',r=>json(r,{csrfToken:'csrf-school-codes'}));
 const pagination={page:1,limit:100,total:0,totalPages:0};
 await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>json(r,{schools:[{id:schoolId,code:'CODES-TEST',name:'مدرسة الأكواد',status:'active',stats:{classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:1,contractStatus:'active'}}],pagination:{...pagination,total:1,totalPages:1}}));
 await mockSchoolPortfolio(page,()=>[{id:schoolId,code:'CODES-TEST',name:'مدرسة الأكواد',status:'active',stats:{classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:1,contractStatus:'active'}}]);
 await page.route(url=>url.pathname==='/api/v1/schools/'+schoolId,r=>json(r,{school:{id:schoolId,status:'active',stats:{classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:1,contractStatus:'active',contractEffective:true,factsKnown:true}}}));
 await page.route('**/api/v1/schools/*/classes*',r=>json(r,{classes:[],pagination}));
 await page.route('**/api/v1/schools/*/roster*',r=>json(r,{members:[],pagination:{...pagination,limit:Number(new URL(r.request().url()).searchParams.get('limit')||100)}}));
 await page.route('**/api/v1/schools/*/assignments*',r=>json(r,{assignments:[],pagination}));
 await page.route('**/api/v1/schools/*/directors*',r=>json(r,{directors:[]}));
 await page.route('**/api/v1/schools/*/contract',r=>json(r,{contract:{id:'contract',schoolId,revision:1,status:'active',modules:['SCHOOL_CORE'],validFrom:null,validUntil:null,metadata:{packageTier:'tier_foundation',allowedPaths:['qudurat_general'],maxSeats:200,maxClasses:5}}}));
 await page.route('**/api/v1/commerce/entitlements?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 const product={id:productId,code:'PKG-HIST',productType:'package',name:'باقة تاريخية',status:'active',accessMode:'paid',priceMinor:100,currency:'SAR',isVisible:true,package:{packageKind:'school',seatCapacity:null,validityDays:365,items:[]}};
 let productReads=0,summaryReads=0,writes=0;
 await page.route('**/api/v1/commerce/products?**',r=>{productReads++;return json(r,{items:[product],page:1,limit:Number(new URL(r.request().url()).searchParams.get('limit')),hasMore:false})});
 let data=Array.from({length:120},(_,i)=>({id:'code-'+(i+1),code:i===119?'=SYNTHETIC':'CODE-'+(i+1),schoolId,productId,status:i===25?'active':'paused',maxUses:5,currentUses:i===25?1:2,startsAt:validStart,expiresAt:validEnd,revision:1,createdAt:now,updatedAt:now}));
 await page.route('**/api/v1/commerce/admin/school-access-codes-summary?**',r=>{
  const q=new URL(r.request().url()).searchParams;expect(q.get('schoolId')).toBe(schoolId);summaryReads++;
  return json(r,{schoolId,totalCodes:data.length,availableCodes:data.filter(c=>c.status==='active').length,totalRegisteredUses:data.reduce((sum,c)=>sum+c.currentUses,0),asOf:now});
 });
 const rowReads:Array<{page:number;limit:number}>=[];
 let page2Failure=true;
 let reconciliationRead=false;let releaseReconciliation!:()=>void;const reconcileGate=new Promise<void>(resolve=>{releaseReconciliation=resolve});
 await page.route('**/api/v1/commerce/admin/access-codes?**',async r=>{
  const q=new URL(r.request().url()).searchParams,n=Number(q.get('page')),limit=Number(q.get('limit'));
  expect(q.get('schoolId')).toBe(schoolId);rowReads.push({page:n,limit});
  if(n===2&&limit===25&&page2Failure){page2Failure=false;return json(r,{message:'temporary'},503)}
  if(n===1&&limit===25&&writes===2){reconciliationRead=true;await reconcileGate;}
  return json(r,{items:data.slice((n-1)*limit,n*limit),page:n,limit,hasMore:n*limit<data.length});
 });
 await page.route('**/api/v1/commerce/admin/access-codes',r=>{
  expect(r.request().method()).toBe('POST');writes++;const input=r.request().postDataJSON();
  expect(input.schoolId).toBe(schoolId);
  const created={...data[0],...input,id:'new-code-'+writes,startsAt:validStart,status:'active',currentUses:0,revision:1};
  data=[created,...data];if(writes===2)return json(r,{message:'temporary after commit'},503);return json(r,{accessCode:created},201);
 });
 await page.goto('/admin-dashboard/schools');
 await page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).click();
 await expect(page.getByText(/إجمالي الأكواد: 120 · النشطة: 1/)).toBeVisible();
 expect(summaryReads).toBe(1);expect(productReads).toBe(0);expect(rowReads).toEqual([]);
 await page.getByRole('button',{name:/باقات الوصول والأكواد/}).click();
 await expect(page.getByText('CODE-25',{exact:true})).toBeVisible();
 await expect(page.getByText('CODE-26',{exact:true})).toHaveCount(0);
 await expect(page.getByLabel('الباقة المدفوعة المرتبطة')).toHaveValue(productId);
 expect(rowReads).toEqual([{page:1,limit:25}]);expect(productReads).toBe(1);
 const list=page.locator('table').filter({hasText:'رمز التفعيل'});
 await page.getByRole('button',{name:'التالي',exact:true}).last().click();
 await expect(list.getByRole('alert')).toBeVisible();
 await expect(list.getByText('CODE-25',{exact:true})).toHaveCount(0);
 await list.getByRole('button',{name:'إعادة تحميل الصفحة'}).click();
 await expect(list.getByText('CODE-26',{exact:true})).toBeVisible();
 expect(rowReads).toEqual([{page:1,limit:25},{page:2,limit:25},{page:2,limit:25}]);
 expect(summaryReads).toBe(1);
 const dl=page.waitForEvent('download');await page.getByRole('button',{name:'تصدير CSV (Excel)',exact:true}).click();
 const csv=await readFile(await(await dl).path(),'utf8');
 expect(csv.split('\r\n')).toHaveLength(121);
 expect(csv).toContain('باقة تاريخية');expect(csv).toContain("'=SYNTHETIC");
 expect(rowReads.slice(-2)).toEqual([{page:1,limit:100},{page:2,limit:100}]);
 await expect(list.getByText('CODE-26',{exact:true})).toBeVisible();
 await expect(list.getByText('CODE-1',{exact:true})).toHaveCount(0);
 const before=productReads;
 await page.getByRole('button',{name:'توليد كود وصول جديد',exact:true}).click();
 await expect.poll(()=>writes).toBe(1);
 await expect(page.getByText('إجمالي الأكواد 121 · المتاحة 2 · الاستخدامات المسجلة 239',{exact:true})).toBeVisible();
 await expect(page.getByText('صفحة الأكواد 1',{exact:true})).toBeVisible();
 expect(rowReads.at(-1)).toEqual({page:1,limit:25});expect(summaryReads).toBe(2);expect(productReads).toBe(before);
 try{
  await page.getByRole('button',{name:'توليد كود وصول جديد',exact:true}).click();
  await expect.poll(()=>reconciliationRead).toBe(true);
  await expect(page.getByRole('button',{name:'راجعت الكشف الكامل وأريد بدء كود جديد'})).toBeDisabled();
  expect(writes).toBe(2);
 }finally{releaseReconciliation()}
 await expect(page.getByText(/تأكد وجود كود الوصول المحفوظ/)).toBeVisible();
 await expect(page.getByRole('button',{name:'راجعت الكشف الكامل وأريد بدء كود جديد'})).toHaveCount(0);
 expect(writes).toBe(2);expect(rowReads.at(-1)).toEqual({page:1,limit:25});

});

test('unknown summary is not zero and delayed school A cannot overwrite a fresh A after switching away',async({page})=>{
 await installBaselineMocks(page);
 await page.route('**/api/v1/auth/me*',r=>json(r,{user:{id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']}}));
 await page.route('**/api/v1/auth/csrf*',r=>json(r,{csrfToken:'csrf-school-codes'}));
 const secondSchool='018f0000-0000-7000-8000-000000000411';
 const pagination={page:1,limit:100,total:0,totalPages:0};
 const stats={classesCount:0,studentsCount:0,teachersCount:0,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'active'};
 await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>json(r,{schools:[{id:schoolId,code:'A-TEST',name:'مدرسة أ',status:'active',stats},{id:secondSchool,code:'B-TEST',name:'مدرسة ب',status:'active',stats}],pagination:{...pagination,total:2,totalPages:1}}));
 await mockSchoolPortfolio(page,()=>[{id:schoolId,code:'A-TEST',name:'مدرسة أ',status:'active',stats},{id:secondSchool,code:'B-TEST',name:'مدرسة ب',status:'active',stats}]);
 await page.route(url=>url.pathname==='/api/v1/schools/'+schoolId||url.pathname==='/api/v1/schools/'+secondSchool,r=>json(r,{school:{id:new URL(r.request().url()).pathname.split('/').at(-1),status:'active',stats:{...stats,contractEffective:true,factsKnown:true}}}));
 await page.route('**/api/v1/schools/*/classes*',r=>json(r,{classes:[],pagination}));
 await page.route('**/api/v1/schools/*/roster*',r=>json(r,{members:[],pagination}));
 await page.route('**/api/v1/schools/*/assignments*',r=>json(r,{assignments:[],pagination}));
 await page.route('**/api/v1/schools/*/directors*',r=>json(r,{directors:[]}));
 await page.route('**/api/v1/schools/*/contract',r=>json(r,{message:'Not found'},404));
 let aReads=0,bReads=0,rowReads=0,productReads=0;
 let release!:()=>void;const held=new Promise<void>(resolve=>{release=resolve});
 await page.route('**/api/v1/commerce/admin/school-access-codes-summary?**',async r=>{
  const id=new URL(r.request().url()).searchParams.get('schoolId');
  if(id===schoolId){
   aReads++;
   if(aReads===1){await held;try{return await json(r,{schoolId:id,totalCodes:99,availableCodes:99,totalRegisteredUses:99,asOf:now})}catch{return}}
   return json(r,{schoolId:id,totalCodes:9,availableCodes:1,totalRegisteredUses:3,asOf:now});
  }
  expect(id).toBe(secondSchool);bReads++;
  if(bReads===1)return json(r,{message:'temporary'},503);
  return json(r,{schoolId:id,totalCodes:0,availableCodes:0,totalRegisteredUses:0,asOf:now});
 });
 await page.route('**/api/v1/commerce/admin/access-codes?**',r=>{rowReads++;return json(r,{items:[],page:1,limit:25,hasMore:false})});
 await page.route('**/api/v1/commerce/products?**',r=>{productReads++;return json(r,{items:[],page:1,limit:50,hasMore:false})});
 await page.goto('/admin-dashboard/schools');
 const open=(index:number)=>page.getByRole('button',{name:'فتح مساحة العمل التشغيلية',exact:true}).nth(index).click();
 const back=()=>page.getByRole('button',{name:'العودة لمحفظة المدارس',exact:true}).click();
 try{
  await open(0);await expect.poll(()=>aReads).toBe(1);
  await back();await open(1);
  await expect(page.getByText('ملخص الأكواد غير متاح.',{exact:true})).toBeVisible();
  await expect(page.getByText('بيانات غير مكتملة',{exact:true})).toBeVisible();
  await expect(page.getByText('لم يتم إصدار أكواد تفعيل لهذه المدرسة بعد.')).toHaveCount(0);
  await page.getByRole('button',{name:'إعادة تحميل ملخص الأكواد',exact:true}).click();
  await expect(page.getByText('لم يتم إصدار أكواد تفعيل لهذه المدرسة بعد.')).toBeVisible();
  await back();await open(0);
  await expect(page.getByText('إجمالي الأكواد: 9 · النشطة: 1 · الاستخدامات المسجلة: 3',{exact:true})).toBeVisible();
 }finally{release()}
 await expect(page.getByText('إجمالي الأكواد: 9 · النشطة: 1 · الاستخدامات المسجلة: 3',{exact:true})).toBeVisible();
 expect(aReads).toBe(2);expect(bReads).toBe(2);expect(rowReads).toBe(0);expect(productReads).toBe(0);
});
