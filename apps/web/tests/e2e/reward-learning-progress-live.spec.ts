import {expect,test} from '@playwright/test';

test('real learner indicators recover independently without any reward movement',async({page,baseURL})=>{
 test.skip(process.env.RW6_PROGRESS_LIVE!=='1','requires seeded disposable local stack');
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 await page.goto('/login');
 await page.locator('#smart-login-input').fill('student@almeaa.com');
 await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
 const authenticated=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login')&&r.request().method()==='POST');
 await page.locator('#smart-login-submit').click();
 expect((await authenticated).status()).toBe(200);
 await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
 const summaryPath='/api/v1/learning-progress/achievements';
 const rewardsPath='/api/v1/rewards/me?limit=10';
 const summaryResult=await page.request.get(summaryPath);
 expect(summaryResult.status()).toBe(200);
 const {summary}=await summaryResult.json();
 const before=await page.request.get(rewardsPath);
 expect(before.status()).toBe(200);
 const rewards=await before.json();
 let recover=false,reads=0;
 await page.route('**'+summaryPath,route=>{
  reads++;
  return recover?route.continue():route.fulfill({status:503,contentType:'application/json',body:'{"message":"local test summary failure"}'});
 });
 await page.goto('/achievements');
 const progress=page.getByTestId('learning-progress-status');
 await expect(progress.getByRole('alert')).toBeVisible();
 await expect(page.locator('[data-testid^="badge-card-"]')).toHaveCount(0);
 await expect(page.getByTestId('learning-progress-summary')).toContainText('غير متاح');
 const card=page.getByTestId('rewards-ledger-card');
 await expect(card.getByText('نقاط الخبرة (XP)',{exact:true}).locator('..')).toContainText(String(rewards.account.xpBalance));
 await expect(card.getByText('AP المتاح',{exact:true}).locator('..')).toContainText(String(rewards.account.apAvailable));
 expect(reads).toBe(1);
 recover=true;
 await progress.getByRole('button',{name:'إعادة المحاولة'}).click();
 await expect(page.getByTestId('badge-card-royal_hundred')).toContainText(`${summary.points} / 1000 نقطة تعلم`);
 await expect(page.getByTestId('learning-progress-summary')).toContainText('ليست أوسمة التميز المعتمدة');
 expect(reads).toBe(2);
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 const after=await (await page.request.get(rewardsPath)).json();
 expect(after.account).toEqual(rewards.account);
 expect(after.entries).toEqual(rewards.entries);
 console.log('ACTUAL_RW6_LEARNING_INDICATORS_REWARDS_INDEPENDENT');
});
