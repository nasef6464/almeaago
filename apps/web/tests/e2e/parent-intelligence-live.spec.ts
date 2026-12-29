import {expect,test} from '@playwright/test';
test.skip(process.env.G4_LIVE!=='1','requires disposable local actual stack');
test('parent actual login shows only linked students and rejects unrelated results',async({page})=>{
 await page.goto('/login');await page.locator('#smart-login-input').fill('parent@almeaa.com');await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const login=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await login).status()).toBe(200);await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/parent-dashboard');await expect(page.getByTestId('parent-child-card').first()).toBeVisible();
 const reply=await page.request.get('/api/v1/parents/dashboard?page=1&limit=20');expect(reply.status()).toBe(200);const data=await reply.json();
 expect(data.children.length).toBeGreaterThan(0);expect(data.children.every((c:{studentId:string})=>c.studentId==='018f0000-0000-7000-8000-000000000005')).toBe(true);
 await expect(page.getByTestId('parent-child-card')).toHaveCount(data.children.length);
 const foreign=await page.request.get('/api/v1/parents/children/018f0000-0000-7000-8000-000000000004/results?page=1&limit=20');expect([403,404]).toContain(foreign.status());expect(await foreign.text()).not.toContain('assessmentId');
 await page.getByRole('button',{name:'المهارات الضعيفة'}).click();await expect(page.getByText(/عدم ظهور مهارة تحتاج متابعة لا يثبت/)).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
 console.log('ACTUAL_G3_PARENT_LINKED_SCOPE_AND_EVIDENCE');
});
