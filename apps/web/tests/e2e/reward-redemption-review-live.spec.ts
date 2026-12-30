import {expect,test,type Page} from '@playwright/test';
const accountId='018f0000-0000-7000-8000-000000000444';
const root='/api/v1/rewards/admin/redemptions/'+accountId+'?status=';
async function login(page:Page,email:string){
 await page.goto('/login');
 await page.locator('#smart-login-input').fill(email);
 await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const result=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();
 expect((await result).status()).toBe(200);
 await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
test('RW4 real admin review reads recorded redemptions without changing grants',async({page,browser,baseURL})=>{
 test.skip(process.env.RW4_REVIEW_LIVE!=='1','requires disposable seeded local database');
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await login(page,'admin@almeaa.com');
 const killPath='/api/v1/rewards/admin/settings/kill-switch';
 expect((await (await page.request.get(killPath)).json()).killSwitch.enabled).toBe(false);
 await page.goto('/admin-dashboard/rewards');
 const row=page.getByRole('article').filter({hasText:accountId}).filter({has:page.getByRole('button',{name:'مراجعة عمليات الاستبدال',exact:true})});
 const response=page.waitForResponse(r=>r.url().includes(root+'reserved')&&r.request().method()==='GET');
 await row.getByRole('button',{name:'مراجعة عمليات الاستبدال',exact:true}).click();
 const result=await response;expect(result.status()).toBe(200);expect(result.headers()['cache-control']).toBe('private, no-store');
 const body=await result.json();expect(body.review.items).toHaveLength(20);expect(body.review.items[0].apAmount).toBe('15');expect(body.review.hasMore).toBe(true);
 const cursor=body.review.nextCursor;expect(cursor).toEqual({id:body.review.items[19].id,createdAt:body.review.items[19].createdAt});
 for(const field of ['targetId','targetKind','idempotencyKey','failureReason','userId','rw4-private-target'])expect(JSON.stringify(body)).not.toContain(field);
 const region=page.getByRole('region',{name:'مراجعة عمليات الاستبدال'});
 await expect(region.getByText('15 AP',{exact:true})).toBeVisible();
 const pageTwo=page.waitForResponse(r=>r.url().includes(root+'reserved')&&new URL(r.url()).searchParams.get('beforeId')===cursor.id);
 await region.getByRole('button',{name:'الصفحة التالية',exact:true}).click();
 const second=await pageTwo;expect(second.status()).toBe(200);expect(second.headers()['cache-control']).toBe('private, no-store');
 expect(new URL(second.url()).searchParams.get('beforeCreatedAt')).toBe(cursor.createdAt);
 const pageTwoData=(await second.json()).review;expect(pageTwoData.before).toEqual(cursor);expect(pageTwoData.items).toHaveLength(1);expect(pageTwoData.items[0].apAmount).toBe('1');expect(pageTwoData.hasMore).toBe(false);expect(new Set([...body.review.items,...pageTwoData.items].map(i=>i.id)).size).toBe(21);
 await expect(region.getByText('1 AP',{exact:true})).toBeVisible();
 await region.getByRole('button',{name:'الصفحة السابقة',exact:true}).click();
 await expect(region.getByText('15 AP',{exact:true})).toBeVisible();

 for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)}
 await region.getByLabel('حالة عملية الاستبدال').selectOption('fulfilled');
 await expect(region.getByText('لا توجد عمليات مكتملة مسجلة لهذا الحساب.')).toBeVisible();
 expect((await (await page.request.get(killPath)).json()).killSwitch.enabled).toBe(false);
 const other=await browser.newContext();
 try{const student=await other.newPage();await student.goto(baseURL!);expect((await student.request.get(new URL(root+'reserved',baseURL).href)).status()).toBe(401);await login(student,'student@almeaa.com');expect((await student.request.get(new URL(root+'reserved',baseURL).href)).status()).toBe(403)}finally{await other.close()}
 console.log('ACTUAL_RW4_REDEMPTION_REVIEW_UI_SCOPE');
 console.log('ACTUAL_RW4_REDEMPTION_REVIEW_CURSOR_UI');
});
