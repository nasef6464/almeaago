import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

if (process.env.E2E_ISOLATED_STACK !== '1') throw new Error('Use a disposable isolated stack only');
const loopback = (name) => {
  const value = new URL(process.env[name] || '');
  if (!['127.0.0.1','localhost','::1'].includes(value.hostname)) throw new Error(name + ' must be loopback');
  return value;
};
const web = loopback('G2_WEB_URL');
loopback('G2_API_URL');
const db = loopback('G2_DATABASE_URL');
if (!db.pathname || /prod|neon/i.test(db.pathname)) throw new Error('Disposable local database required');
const email = process.env.G2_FIXTURE_EMAIL;
const password = process.env.G2_FIXTURE_PASSWORD;
if (!email || !password) throw new Error('Synthetic fixture credentials required');
const output = process.env.G2_OUTPUT_DIR || 'test-results/g2-real-stack';
await mkdir(output, { recursive: true });
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({baseURL:web.href,viewport:{width:820,height:1180}});
 const page=await context.newPage();
 const pathId='018f0000-0000-7000-a000-000000000001';
 const api='/api/v1/mastery/goal-coverage?pathId='+pathId;
 const card=()=>page.getByRole('region',{name:'تغطية مهارات الهدف'});
 const check=async(n)=>{
  const r=await page.request.get(api);assert.equal(r.status(),200,await r.text());const b=await r.json();assert.equal(b.coveredSkills,n);assert.equal(b.totalSkills,1);console.log('coverage',n,'/',b.totalSkills,'reason',b.missingSkills.map(x=>x.reason));return b;
 };
 try {
  await page.goto('/login');await page.locator('#smart-login-input').first().fill(email);await page.locator('input[type=password],input[name=password]').first().fill(password);
  await Promise.all([page.waitForURL(u=>!u.pathname.includes('/login'),{timeout:20000}),page.locator('button[type=submit]').first().click()]);
  let me=await page.request.get('/api/v1/auth/me');assert.equal(me.status(),200);assert.ok((await me.json()).user.roles.includes('student'));
  await page.goto('/dashboard?tab=smart-path');await expect(card()).toBeVisible({timeout:15000});await check(0);await page.screenshot({path:path.join(output,'before.png')});
  for(let i=0;i<3;i++){
   const id='00000000-0000-4000-8700-'+String(20+i).padStart(12,'0');
   await page.goto('/assessments/'+id+'/start');
   const option=page.getByRole('button',{name:i===0?/اختيار خاطئ$/:/اختيار صحيح$/});
   await expect(option).toBeVisible({timeout:20000});await option.click();
   await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
   const submitted=page.waitForResponse(r=>r.url().includes('/submit')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
   let res=await submitted;assert.equal(res.status(),200,await res.text());let body=await res.json();console.log('assessment',i,'score',body.result.score);assert.equal(Number(body.result.score),i===0?0:100);
   const coverage=await check(i===2?1:0);
   if(i===0)assert.equal(coverage.missingSkills[0].reason,'INSUFFICIENT_EVIDENCE');
   if(i===1)assert.equal(coverage.missingSkills[0].reason,'INSUFFICIENT_EVIDENCE');
  }
  await page.goto('/dashboard?tab=smart-path');await expect(card()).toContainText('اكتملت تغطية مهارات الهدف',{timeout:15000});
  for(const [w,h] of [[390,844],[820,1180],[1440,900]]){await page.setViewportSize({width:w,height:h});await expect(card()).toBeVisible();await page.screenshot({path:path.join(output,'coverage-'+w+'.png')});}
  console.log('actual student diagnostic-practice-recheck passed');
 }catch(e){console.error('browser state',new URL(page.url()).pathname);throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
