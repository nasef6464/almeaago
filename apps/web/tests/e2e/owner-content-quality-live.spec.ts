import { expect, test, type Page } from '@playwright/test';

test.skip(process.env.G4_LIVE !== '1', 'requires isolated Go/PostgreSQL/Redis seed');
async function login(page:Page,email:string,password:string){
 await page.context().clearCookies();await page.goto('/login');
 await page.locator('#smart-login-input').fill(email);await page.locator('#smart-login-password').fill(password);
 const result=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();expect((await result).status()).toBe(200);await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
test('owner content diagnostic real login, exact skill rows and student denial',async({page})=>{
 await login(page,process.env.QF7_ADMIN_EMAIL!,process.env.QF7_PASSWORD!);
 const tax=await(await page.request.get('/api/v1/taxonomy/bootstrap?phase=full')).json();
 const subject=tax.subjects.find((s:{id:string;pathId:string})=>tax.paths.some((p:{id:string})=>p.id===s.pathId)&&tax.skills.some((k:{subjectId:string})=>k.subjectId===s.id));expect(subject).toBeTruthy();
 await page.goto('/admin-dashboard/reports?view=intelligence&tab=quality');
 await expect(page.getByRole('heading',{name:'جودة المحتوى وفجوات بنك الأسئلة'})).toBeVisible();
 await page.getByLabel('مسار جودة المحتوى').selectOption(subject.pathId);
 const reply=page.waitForResponse(r=>r.url().includes('/api/v1/reports/content-quality?'));
 await page.getByLabel('مادة جودة المحتوى').selectOption(subject.id);
 const response=await reply;expect(response.status()).toBe(200);expect(response.headers()['cache-control']).toBe('private, no-store');const out=await response.json();
 expect(out.subjectId).toBe(subject.id);expect(out.pathId).toBe(subject.pathId);expect(out.activeSkills).toBeGreaterThan(0);expect(out.items.length).toBeGreaterThan(0);
 await expect(page.getByRole('region',{name:'ملخص المخزون المنشور'})).toContainText(String(out.publishedQuestions));
 for (const width of [390,820,1440]) {
  await page.setViewportSize({width,height:900});await expect(page.getByText(out.items[0].name,{exact:true}).first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(2);
  await page.screenshot({path:`test-results/g4-owner-content-quality-live-${width}.png`,fullPage:true});
 }
 const overviewReply=page.waitForResponse(r=>r.url().includes('/api/v1/reports/intelligence/overview?'));
 await page.getByRole('button',{name:'الصورة العامة'}).click();const overviewRes=await overviewReply;expect(overviewRes.status()).toBe(200);const overview=await overviewRes.json();expect(overview.targetPopulationKnown).toBe(false);expect(overview.releaseStatus).toBe("synthetic_preview");expect(overview.sources).toHaveLength(2);
 await expect(page.getByRole('heading',{name:'الصورة العامة لشواهد القياس'})).toBeVisible();
 for (const [button,path,heading] of [['المهارات والمواد','/intelligence/skills?','المهارات والمواد في العينة المقاسة'],['الجاهزية والخطط','/intelligence/goals?','الجاهزية والخطط'],['المدارس والتدخلات','/intelligence/schools?','المدارس والتدخلات'],['السياسات والمراقبة','/intelligence/goals?','السياسات والمراقبة']]) {
  const result=page.waitForResponse(r=>r.url().includes('/api/v1/reports'+path));await page.getByRole('navigation',{name:'تبويبات ذكاء التعلم'}).getByRole('button',{name:button}).click();const resp=await result;expect(resp.status()).toBe(200);expect(resp.headers()['cache-control']).toBe('private, no-store');await expect(page.getByRole('heading',{name:heading,exact:true})).toBeVisible();
 }

 await page.getByRole('button',{name:'جودة المحتوى والفجوات'}).click();
 await page.getByRole('link',{name:'فتح بنك الأسئلة'}).first().click();
 await expect(page).toHaveURL(new RegExp(`/admin-dashboard/questions\\?pathId=${subject.pathId}&subjectId=${subject.id}&skillId=${out.items[0].skillId}`));
 await login(page,process.env.QF7_STUDENT_EMAIL!,process.env.QF7_PASSWORD!);
 const denied=await page.request.get(`/api/v1/reports/content-quality?pathId=${subject.pathId}&subjectId=${subject.id}`);expect(denied.status()).toBe(403);expect(denied.headers()['cache-control']).toBe('private, no-store');
 expect(await denied.text()).not.toContain(out.items[0].name);
 console.log('ACTUAL_G4_OWNER_SIX_TABS_PRIVATE_SCOPE');
});
