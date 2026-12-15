import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
import fs from 'node:fs';
export const BASE='http://127.0.0.1:5173';
export const SHOTS='/home/hatch/workspace/tools/almeaa-stack/journey/shots';
export const events=[];
export async function launch(){
  const browser=await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox','--disable-gpu']});
  return browser;
}
export async function newPage(browser,label){
  const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-EG'});
  const page=await ctx.newPage();
  page.on('console',m=>{ if(['error','warning'].includes(m.type())) events.push({label,type:'console-'+m.type(),text:m.text().slice(0,500),url:page.url()}); });
  page.on('pageerror',e=>events.push({label,type:'pageerror',text:String(e).slice(0,500),url:page.url()}));
  page.on('response',r=>{ const s=r.status(); if(s>=400) events.push({label,type:'http',status:s,method:r.request().method(),url:r.url()}); });
  page.on('requestfailed',r=>events.push({label,type:'reqfailed',url:r.url(),err:r.failure()?.errorText}));
  return {ctx,page};
}
export async function shot(page,name){ try{ await page.screenshot({path:`${SHOTS}/${name}.png`,fullPage:false}); }catch(e){} }
export async function dump(page){
  return await page.evaluate(()=>{
    const vis=el=>{const r=el.getBoundingClientRect();const s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
    const txt=el=>(el.innerText||el.value||el.getAttribute('aria-label')||el.placeholder||'').trim().replace(/\s+/g,' ').slice(0,120);
    return {
      url:location.href,title:document.title,
      headings:[...document.querySelectorAll('h1,h2,h3')].filter(vis).map(txt).filter(Boolean).slice(0,30),
      links:[...document.querySelectorAll('a')].filter(vis).map(a=>({t:txt(a),href:a.getAttribute('href')})).filter(x=>x.t).slice(0,80),
      buttons:[...document.querySelectorAll('button,[role=button],[role=tab]')].filter(vis).map(txt).filter(Boolean).slice(0,80),
      inputs:[...document.querySelectorAll('input,select,textarea')].filter(vis).map(i=>({tag:i.tagName,type:i.type||'',name:i.name||'',ph:i.placeholder||'',label:i.getAttribute('aria-label')||'',opts:i.tagName==='SELECT'?[...i.options].map(o=>o.text).slice(0,20):undefined})).slice(0,60),
      bodyStart:document.body.innerText.replace(/\n{2,}/g,'\n').slice(0,2500)
    };
  });
}
export async function login(page,email){
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(1500);
  const loginBtn=page.getByRole('button',{name:/تسجيل الدخول/}).first();
  if(await loginBtn.count()){ await loginBtn.click(); await page.waitForTimeout(1200); }
  const d=await dump(page);
  // fill first email-like and password inputs
  const emailInput=page.locator('input[placeholder*="example.com"]').first();
  const passInput=page.locator('input[type=password]').first();
  await emailInput.fill(email);
  await passInput.fill('Almeaa@2026');
  await shot(page,'login-'+email.split('@')[0]);
  const btn=page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last();
  await btn.click();
  await page.waitForTimeout(3000);
  return {before:d,after:await dump(page)};
}
export function save(name,obj){ fs.writeFileSync(`/home/hatch/workspace/tools/almeaa-stack/journey/${name}`,JSON.stringify(obj,null,2)); }
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
