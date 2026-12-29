import { expect, test } from '@playwright/test';

test('actual admin opens scoped diagnostic draft guide without writing or publishing', async ({page,baseURL}) => {
 test.skip(process.env.G4_LIVE!=='1','requires isolated actual stack');
 for (const addr of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(addr!).hostname);
 await page.goto('/login');await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const logIn=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');await page.locator('#smart-login-submit').click();expect((await logIn).status()).toBe(200);await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
 const taxResponse=await page.request.get('/api/v1/taxonomy/bootstrap?phase=core');expect(taxResponse.status()).toBe(200);const taxonomy=await taxResponse.json();const subject=taxonomy.subjects.find((s:{pathId:string})=>taxonomy.paths.some((p:{id:string})=>p.id===s.pathId));expect(subject).toBeTruthy();
 let writes=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/v1/assessments')&&r.method()!=='GET')writes++});
 await page.goto('/admin-dashboard/assessments');await page.getByRole('button',{name:'اختبار جديد',exact:true}).click();
 const baseline=page.getByRole('button',{name:'استخدام قالب القياس القبلي'});const followup=page.getByRole('button',{name:'استخدام قالب القياس البعدي'});await expect(baseline).toBeDisabled();
 await page.getByLabel('مسار الاختبار').selectOption(subject.pathId);await page.getByLabel('مادة الاختبار').selectOption(subject.id);await expect(baseline).toBeEnabled();await baseline.click();
 await expect(page.getByPlaceholder(/الاختبار المحاكي الشامل/)).toHaveValue('قياس قبلي — '+subject.name);await expect(page.getByPlaceholder(/تعليمات موجهة للطالب/)).toHaveValue(/ليس درجة رسمية/);await expect(followup).toBeDisabled();
 for(const width of [390,820,1440]){await page.setViewportSize({width,height:900});await expect(baseline).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);if(process.env.WORLD_UI_CAPTURE==='1')await page.screenshot({path:`test-results/world-diagnostic-${width}.png`,fullPage:true});}
 expect(writes).toBe(0);
 console.log('ACTUAL_DIAGNOSTIC_DRAFT_GUIDE_SCOPE_NO_WRITE');
});
