import { expect,test } from '@playwright/test';
test.skip(process.env.G5_PREVIEW_LIVE!=='1','isolated actual stack required');
test('student preview is explicit and read-only against actual Go catalog',async({page})=>{
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_STUDENT_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);const login=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await login).status()).toBe(200);await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
 await page.goto('/plan');await page.getByLabel('اسم الخطة').fill('معاينة وقتية تجريبية');const name=page.getByLabel('اسم الخطة');await expect(name).toHaveValue('معاينة وقتية تجريبية');
 let writes=0;page.on('request',r=>{if(new URL(r.url()).pathname==='/api/v1/study-plans'&&r.method()!=='GET')writes++});
 const reply=page.waitForResponse(r=>r.url().includes('/api/v1/study-plans/preview')&&r.request().method()==='POST');await page.getByRole('button',{name:'عرض معاينة تنظيم الاختبارات'}).click();const res=await reply;expect(res.status()).toBe(200);expect(res.headers()['cache-control']).toBe('private, no-store');const out=await res.json();expect(out.previewOnly).toBe(true);expect(out.scope).toBe('assessment_only');expect(out.candidateLimit).toBe(40);await expect(page.getByText(/لا تعني المعاينة حصر كل الاختبارات/)).toBeVisible();await expect(page.getByText(/لا يحفظ هذه المعاينة تلقائيًا/)).toBeVisible();expect(writes).toBe(0);
 await page.getByLabel('اسم الخطة').fill('تغيير الاختيار');await expect(page.getByText(/لا تعني المعاينة حصر كل الاختبارات/)).toHaveCount(0);expect(writes).toBe(0);
 console.log('ACTUAL_G5_TIMED_PLAN_PREVIEW_NO_WRITE');
});
