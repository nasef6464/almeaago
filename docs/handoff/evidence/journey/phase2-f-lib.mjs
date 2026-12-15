import {BASE,dump,shot,events} from './lib.mjs';
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function nav(page,path,wait=3200){
  const link=page.locator(`a[href="${path}"]`).first();
  if(await link.count()){ await link.scrollIntoViewIfNeeded().catch(()=>{}); await link.click({timeout:10000}).catch(async()=>{await page.goto(BASE+path,{waitUntil:'domcontentloaded'});}); }
  else await page.goto(BASE+path,{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(wait);
  return dump(page);
}
export async function clickBtn(page,name,wait=2500){
  const b=page.getByRole('button',{name}).first();
  if(!(await b.count())) return false;
  await b.scrollIntoViewIfNeeded().catch(()=>{});
  await b.click({timeout:10000}).catch(()=>{});
  await page.waitForTimeout(wait);
  return true;
}
export function evSince(n){ return events.slice(n).filter(e=>e.type!=='reqfailed'&&!(e.type==='http'&&e.status===401)).slice(0,12); }
export {dump,shot,events,BASE};
