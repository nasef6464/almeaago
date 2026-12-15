import fs from 'node:fs';
import {launch,newPage,dump,shot,save,events,BASE} from './lib.mjs';
export {launch,newPage,dump,shot,save,events,BASE};
const src=fs.readFileSync(new URL('./lib.mjs',import.meta.url),'utf8');
const PW=src.match(/passInput\.fill\('([^']+)'\)/)?.[1]||src.match(/\.fill\('([^']*@?[^']*)'\)\s*;\s*await shot/)?.[1];
export async function loginE(page,email){
 for(let attempt=0;attempt<3;attempt++){
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}).catch(()=>{});
  const btn=page.getByRole('button',{name:/تسجيل الدخول/}).first();
  try{ await btn.waitFor({timeout:25000}); }catch(e){ continue; }
  await btn.click(); await page.waitForTimeout(1500);
  const em=page.locator('input[placeholder*="example.com"]').first();
  try{ await em.waitFor({timeout:15000}); }catch(e){ continue; }
  await em.fill(email);
  await page.locator('input[type=password]').first().fill(PW);
  await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();
  await page.waitForTimeout(4000);
  const body=await page.locator('body').innerText().catch(()=>'');
  if(body && !body.includes('تسجيل الدخول\n') || page.url().includes('dashboard')) return true;
  if(page.url()!==BASE+'/') return true;
 }
 return false;
}
export const body=async page=>await page.locator('body').innerText().catch(()=>'');
export async function waitText(page,text,ms=20000){
 const t0=Date.now();
 while(Date.now()-t0<ms){ if((await body(page)).includes(text)) return true; await page.waitForTimeout(700); }
 return false;
}
export async function nav(page,href,wait=2800){
 const l=page.locator(`a[href="${href}"]`).first();
 if(await l.count()){ await l.click().catch(async()=>{await page.goto(BASE+href,{waitUntil:'domcontentloaded'});}); }
 else await page.goto(BASE+href,{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(wait);
}
export function tracker(page,log){
 page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('login')){let b='';try{b=(await r.text()).slice(0,300)}catch(e){} log.calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
}
export const step=(log,n,ok,note)=>{log.steps.push({n,ok:!!ok,note:note||''});console.log(n,ok?'OK':'NO',note||'');};
export async function closeModal(page){
 for(let i=0;i<3;i++){
  const c=page.getByRole('button',{name:/^إغلاق/}).last();
  if(await c.count()){ await c.click({timeout:3000}).catch(()=>{}); await page.waitForTimeout(800); }
  else { await page.keyboard.press('Escape').catch(()=>{}); await page.waitForTimeout(500); }
  const overlay=await page.locator('div.fixed.inset-0').count().catch(()=>0);
  if(!overlay) break;
 }
}
export async function lighten(page){
 await page.route('**/*',r=>{const t=r.request().resourceType(); if(['image','font','media'].includes(t)) return r.abort(); return r.continue();});
}
