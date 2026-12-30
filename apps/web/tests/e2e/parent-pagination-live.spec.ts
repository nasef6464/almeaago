import { expect, test } from '@playwright/test';

test('parent real results pagination reads only linked history and returns to the newest page', async ({page,baseURL})=>{
  test.skip(process.env.PARENT_PAGINATION_LIVE!=='1','requires a seeded disposable local database');
  for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  await page.goto('/login');
  await page.locator('#smart-login-input').fill('parent@almeaa.com');
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const authenticated=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await authenticated).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/parent-dashboard');
  await page.getByRole('button',{name:'نتائج الأبناء'}).click();
  const region=page.getByRole('region',{name:'سجل نتائج الاختبارات المعتمدة'});
  const root='/api/v1/parents/children/018f0000-0000-7000-8000-000000000005/results?';
  const firstReply=await page.request.get(root+'page=1&limit=20');
  expect(firstReply.status()).toBe(200);
  expect(firstReply.headers()['cache-control']).toBe('private, no-store');
  const first=await firstReply.json();
  expect(first.page).toBe(1);expect(first.limit).toBe(20);expect(first.hasMore).toBe(true);expect(first.items).toHaveLength(20);
  await expect(region.getByRole('article')).toHaveCount(first.items.length);
  const secondReply=page.waitForResponse(r=>r.url().includes(root+'page=2&limit=20')&&r.request().method()==='GET');
  await region.getByRole('button',{name:'التالي',exact:true}).click();
  const secondResponse=await secondReply;expect(secondResponse.status()).toBe(200);
  const second=await secondResponse.json();
  expect(second.page).toBe(2);expect(second.items.length).toBeGreaterThan(0);
  const firstIds=new Set(first.items.map((row:{attemptId:string})=>row.attemptId));
  expect(second.items.every((row:{attemptId:string})=>!firstIds.has(row.attemptId))).toBe(true);
  expect(JSON.stringify(second)).not.toContain('correctOptionIndex');
  await expect(region.getByText('صفحة 2',{exact:true})).toBeVisible();
  await expect(region.getByRole('article')).toHaveCount(second.items.length);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  const foreign=await page.request.get('/api/v1/parents/children/018f0000-0000-7000-8000-000000000004/results?page=2&limit=20');
  expect([403,404]).toContain(foreign.status());
  expect(await foreign.text()).not.toContain('assessmentId');
  await region.getByRole('button',{name:'السابق',exact:true}).click();
  await expect(region.getByText('صفحة 1',{exact:true})).toBeVisible();
  await expect(region.getByRole('article')).toHaveCount(first.items.length);
  console.log('ACTUAL_PARENT_HISTORY_PAGE_2_LINKED_SCOPE');
});
