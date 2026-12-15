import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
const BASE='http://127.0.0.1:15173';
const browser=await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox']});
async function login(email,w=1440,h=900){
 const ctx=await browser.newContext({viewport:{width:w,height:h},locale:'ar-EG'});
 const page=await ctx.newPage();
 page.on('pageerror',e=>console.log('PAGEERROR',String(e).slice(0,300)));
 page.on('response',r=>{if(r.status()>=500)console.log('5XX',r.status(),r.url())});
 await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(1800);
 console.log('loginpage',page.url(),(await page.locator('body').innerText()).slice(0,400).replace(/\n+/g,' | '));
 await page.locator('input[placeholder*="example.com"]').first().fill(email);
 await page.locator('input[type=password]').first().fill('Almeaa@2026');
 await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
 await page.waitForTimeout(3500);
 console.log(email,'->',page.url());
 console.log((await page.locator('body').innerText()).slice(0,600).replace(/\n+/g,' | '));
 const links=await page.evaluate(()=>[...document.querySelectorAll('a')].map(a=>[a.innerText.trim().slice(0,40),a.getAttribute('href')]).filter(x=>x[0]&&x[1]));
 console.log('links',JSON.stringify(links.slice(0,40)));
 return {ctx,page};
}
for(const e of ['<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>','<redacted-email>']){
 const {ctx}=await login(e); await ctx.close();
}
await browser.close();
