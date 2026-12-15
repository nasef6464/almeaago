import {launch,newPage,dump,events,BASE,login,save,sleep} from './lib.mjs';
export {launch,newPage,dump,events,BASE,login,save,sleep};
export async function dshot(page,name){ try{ await page.screenshot({path:`/home/hatch/workspace/tools/almeaa-stack/journey/${name}.png`,fullPage:false}); }catch(e){} }
export async function clickText(page,txt,exact=false,wait=1800){
  const loc=page.getByRole('button',{name:txt,exact}).first();
  if(await loc.count()){ try{await loc.click({timeout:5000}); await page.waitForTimeout(wait); return 'button';}catch(e){return 'button-fail:'+String(e).slice(0,160);} }
  const link=page.getByRole('link',{name:txt,exact}).first();
  if(await link.count()){ try{await link.click({timeout:5000}); await page.waitForTimeout(wait); return 'link';}catch(e){return 'link-fail:'+String(e).slice(0,160);} }
  const t=page.getByText(txt,{exact}).first();
  if(await t.count()){ try{await t.click({timeout:5000}); await page.waitForTimeout(wait); return 'text';}catch(e){return 'text-fail:'+String(e).slice(0,160);} }
  return 'not-found';
}
export function brief(d){return {url:d.url,title:d.title,headings:d.headings,buttons:d.buttons.slice(0,70),links:d.links.slice(0,50),inputs:d.inputs,body:d.bodyStart.slice(0,2200)};}
export function evSummary(ev){const m={};for(const e of ev){const k=e.type+' '+(e.status||'')+' '+(e.method||'')+' '+String(e.url||e.text||'').replace(/https?:\/\/[^/]+/,'').slice(0,130);m[k]=(m[k]||0)+1;}return m;}
export async function bodyText(page){ return await page.evaluate(()=>document.body.innerText); }
// lite context: smaller viewport + abort heavy media only (UI/API stay real) to survive parallel tracks
export async function litePage(browser,label){
  const ctx=await browser.newContext({viewport:{width:1180,height:780},locale:'ar-EG'});
  const page=await ctx.newPage();
  await page.route(/\.(png|jpe?g|webp|gif|mp4|webm)(\?|$)/i,r=>r.abort()).catch(()=>{});
  page.on('console',m=>{ if(m.type()==='error') events.push({label,type:'console-error',text:m.text().slice(0,300),url:page.url()}); });
  page.on('pageerror',e=>events.push({label,type:'pageerror',text:String(e).slice(0,400),url:page.url()}));
  page.on('response',r=>{ if(r.status()>=400) events.push({label,type:'http',status:r.status(),method:r.request().method(),url:r.url()}); });
  return {ctx,page};
}
