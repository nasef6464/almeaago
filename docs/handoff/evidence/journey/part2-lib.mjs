import {launch,newPage,dump,shot,events,BASE,login,save,sleep} from './lib.mjs';
export {launch,newPage,dump,shot,events,BASE,login,save,sleep};
export async function clickText(page,txt,exact=false){
  const loc=page.getByRole('button',{name:txt,exact}).first();
  if(await loc.count()){ try{await loc.click({timeout:4000}); await page.waitForTimeout(1800); return 'button';}catch(e){return 'button-fail:'+String(e).slice(0,120);} }
  const link=page.getByRole('link',{name:txt,exact}).first();
  if(await link.count()){ try{await link.click({timeout:4000}); await page.waitForTimeout(1800); return 'link';}catch(e){return 'link-fail:'+String(e).slice(0,120);} }
  const t=page.getByText(txt,{exact}).first();
  if(await t.count()){ try{await t.click({timeout:4000}); await page.waitForTimeout(1800); return 'text';}catch(e){return 'text-fail:'+String(e).slice(0,120);} }
  return 'not-found';
}
export function brief(d){return {url:d.url,headings:d.headings,buttons:d.buttons.slice(0,60),links:d.links.slice(0,40),inputs:d.inputs,body:d.bodyStart.slice(0,1800)};}
export function evSummary(ev){const m={};for(const e of ev){const k=e.type+' '+(e.status||'')+' '+(e.method||'')+' '+String(e.url||e.text||'').replace(/https?:\/\/[^/]+/,'').slice(0,110);m[k]=(m[k]||0)+1;}return m;}
