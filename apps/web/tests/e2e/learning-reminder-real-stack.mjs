import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const base=new URL(process.env.G2_REMINDER_WEB || '');
if(process.env.LEARNING_REMINDER_LIVE!=='1' || base.hostname!=='127.0.0.1') throw new Error('Isolated loopback only');
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const route='/api/v1/notifications/me/learning-reminder-policy';
const signIn=async email=>{
 const ctx=await browser.newContext({baseURL:base.href,viewport:{width:820,height:1180}}),page=await ctx.newPage();
 await page.goto('/login');
 await page.locator('#smart-login-input').first().fill(email);
 await page.locator('input[type=password],input[name=password]').first().fill(process.env.G2_REMINDER_PASSWORD);
 await Promise.all([page.waitForURL(u=>!u.pathname.includes('/login'),{timeout:25000}),page.locator('button[type=submit]').first().click()]);
 await page.goto('/profile');
 return {ctx,page};
};
try {
 const {ctx,page}=await signIn(process.env.G2_REMINDER_STUDENT);
 const card=page.getByRole('region',{name:'تذكيرات التعلم'});
 await expect(card.getByText('الموافقة المحفوظة: معطلة')).toBeVisible({timeout:15000});
 const read=async()=>{const r=await page.request.get(route);assert.equal(r.status(),200);return r.json()};
 assert.deepEqual((await read()).policy.revision,0);
 await card.getByRole('button',{name:'معاينة المواعيد'}).click();
 await expect(card.getByText(/معاينة افتراضية للمواعيد/)).toBeVisible();
 assert.equal((await read()).policy.revision,0);
 await card.getByRole('checkbox',{name:/أوافق على تذكيرات التعلم/}).check();
 await card.getByRole('button',{name:'حفظ إعدادات التذكيرات'}).click();
 await expect(card.getByText('الموافقة المحفوظة: مفعلة')).toBeVisible();
 assert.equal((await read()).policy.revision,1);
 await page.reload();await expect(card.getByText('الموافقة المحفوظة: مفعلة')).toBeVisible();
 for(const width of [390,820,1440]) {
  await page.setViewportSize({width,height:900});
  await expect.poll(()=>card.evaluate(el=>el.getBoundingClientRect().left>=0&&el.getBoundingClientRect().right<=innerWidth)).toBe(true);
  if(process.env.G2_REMINDER_SCREEN_DIR) await card.screenshot({path:process.env.G2_REMINDER_SCREEN_DIR+'/reminder-'+width+'.png'});
 }
 await card.getByRole('button',{name:'إلغاء الموافقة الآن'}).click();
 await expect(card.getByText('الموافقة المحفوظة: معطلة')).toBeVisible();
 assert.equal((await read()).policy.revision,2);
 await ctx.close();
 const other=await signIn(process.env.G2_REMINDER_OTHER);const otherResponse=await other.page.request.get(route);assert.equal(otherResponse.status(),200);assert.equal((await otherResponse.json()).policy.revision,0);await other.ctx.close();
 const parent=await signIn(process.env.G2_REMINDER_PARENT);await expect(parent.page.getByRole('link',{name:'فتح صندوق الإشعارات'})).toBeVisible();await expect(parent.page.getByRole('region',{name:'تذكيرات التعلم'})).toHaveCount(0);assert.equal((await parent.page.request.get(route)).status(),403);await parent.ctx.close();
 console.log('Actual G2 student and parent login, preview, save, reload and cancel passed');
} finally { await browser.close(); }
