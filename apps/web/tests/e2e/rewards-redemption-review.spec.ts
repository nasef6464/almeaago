import {expect,test,type Route} from '@playwright/test';
const accountId='00000000-0000-4000-8000-000000000001';
const rowId='00000000-0000-4000-8000-000000000002';
const date='2026-12-28T08:00:00Z';
const boundaryDate='2026-12-28T07:59:59.123456Z',boundaryID='00000000-0000-4000-8000-000000000019';
const json=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

test('admin redemption review is on-demand, status-specific, precise and read-only',async({page})=>{
 await page.route('**/api/v1/auth/me',r=>json(r,{user:{id:'admin-fixture',name:'مدير',email:'admin@example.invalid',roles:['admin'],role:'admin',status:'active'}}));
 await page.route('**/api/v1/rewards/admin/campaigns?activity=recent',r=>json(r,{campaigns:[],activity:{budgets:[],rules:[],entries:[
  {id:'ledger-a',accountId,currency:'ap',entryType:'adjustment',signedDelta:9,createdAt:date},
  {id:'ledger-b',accountId,currency:'xp',entryType:'adjustment',signedDelta:3,createdAt:date}]}}));
 await page.route('**/api/v1/rewards/admin/settings/kill-switch',r=>json(r,{killSwitch:{enabled:false}}));
 await page.route('**/api/v1/rewards/admin/appeals*',r=>json(r,{appeals:[]}));
 const calls:string[]=[];
 const cursors:Array<[string|null,string|null]>=[];let failOlder=true;
 let resolveReleased!:()=>void;
 const releaseGate=new Promise<void>(resolve=>{resolveReleased=resolve});
 await page.route('**/api/v1/rewards/admin/redemptions/*?*',async r=>{
  const url=new URL(r.request().url());const status=url.searchParams.get('status')!;
  calls.push(status);cursors.push([url.searchParams.get('beforeCreatedAt'),url.searchParams.get('beforeId')]);expect(r.request().method()).toBe('GET');expect(url.pathname.endsWith(accountId)).toBe(true);
  if(calls.length===1)return json(r,{message:'unavailable'},503);
  if(url.searchParams.has('beforeId')){
   expect(url.searchParams.get('beforeCreatedAt')).toBe(boundaryDate);expect(url.searchParams.get('beforeId')).toBe(boundaryID);
   if(failOlder){failOlder=false;return json(r,{message:'temporary older'},503)}
   return json(r,{review:{accountId,status,limit:20,hasMore:false,before:{createdAt:boundaryDate,id:boundaryID},items:[{id:'00000000-0000-4000-8000-000000000111',status,apAmount:'1',createdAt:'2026-12-28T07:59:59.123455Z',updatedAt:date}]}});
  }
  if(status==='released'){await releaseGate;return json(r,{review:{accountId,status,limit:20,hasMore:false,items:[{id:'00000000-0000-4000-8000-000000000222',status,apAmount:'18',createdAt:date,updatedAt:date}]}}).catch(()=>{});}
  return json(r,{review:{accountId,status,limit:20,hasMore:status==='reserved',...(status==='reserved'?{nextCursor:{createdAt:boundaryDate,id:boundaryID}}:{}),items:status==='reserved'?Array.from({length:20},(_,i)=>({id:i===0?rowId:i===19?boundaryID:`00000000-0000-4000-8000-000000000${String(i+100).padStart(3,'0')}`,status,apAmount:i===0?'9007199254740993':'2',createdAt:i===19?boundaryDate:i===0?date:`2026-12-28T07:59:59.${999999-i}Z`,updatedAt:date})):[]}});
 });
 await page.goto('/admin-dashboard/rewards');
 const panel=page.getByTestId('rw3-admin');
 await expect(panel.getByText('9 AP')).toBeVisible();
 expect(calls).toEqual([]);
 await expect(panel.getByRole('button',{name:'مراجعة عمليات الاستبدال',exact:true})).toHaveCount(1);
 await panel.getByRole('button',{name:'مراجعة عمليات الاستبدال',exact:true}).click();
 const review=panel.getByRole('region',{name:'مراجعة عمليات الاستبدال'});
 await expect(review.getByRole('alert')).toBeVisible();
 await expect(review.getByText(/لا توجد عمليات/)).toHaveCount(0);
 await review.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
 await expect(review.getByText('9007199254740993 AP',{exact:true})).toBeVisible();
 await expect(review.getByText(/توجد سجلات أقدم/)).toBeVisible();
 await review.getByRole('button',{name:'الصفحة التالية',exact:true}).click();
 await expect(review.getByRole('alert')).toBeVisible();
 await expect(review.getByText('9007199254740993 AP',{exact:true})).toHaveCount(0);
 await review.getByRole('button',{name:'إعادة المحاولة',exact:true}).click();
 await expect(review.getByText('1 AP',{exact:true})).toBeVisible();
 await expect(review.getByText('الصفحة 2',{exact:true})).toBeVisible();
 await review.getByRole('button',{name:'الصفحة السابقة',exact:true}).click();
 await expect(review.getByText('9007199254740993 AP',{exact:true})).toBeVisible();
 expect(cursors.slice(0,5)).toEqual([[null,null],[null,null],[boundaryDate,boundaryID],[boundaryDate,boundaryID],[null,null]]);

 await review.getByLabel('حالة عملية الاستبدال').selectOption('fulfilled');
 await expect(review.getByText('لا توجد عمليات مكتملة مسجلة لهذا الحساب.')).toBeVisible();
 await expect(review.getByText('9007199254740993 AP',{exact:true})).toHaveCount(0);
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  await expect(review).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 await review.getByLabel('حالة عملية الاستبدال').selectOption('released');
 await expect.poll(()=>calls.at(-1)).toBe('released');
 await review.getByLabel('حالة عملية الاستبدال').selectOption('failed');
 await expect(review.getByText('لا توجد عمليات فاشلة مسجلة لهذا الحساب.')).toBeVisible();
 resolveReleased();
 await expect(review.getByText('لا توجد عمليات فاشلة مسجلة لهذا الحساب.')).toBeVisible();
 await expect(review.getByText('18 AP',{exact:true})).toHaveCount(0);
 await panel.getByRole('button',{name:'إغلاق مراجعة الاستبدال',exact:true}).click();
 await expect(review).toHaveCount(0);
 expect(calls).toEqual(['reserved','reserved','reserved','reserved','reserved','fulfilled','released','failed']);
});
