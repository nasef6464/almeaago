import {launch,litePage,dump,events,BASE,login,save,evSummary,clickText,dshot,bodyText,brief} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'parent');
const calls=[]; page.on('response',async r=>{ if(r.request().method()!=='GET'&&!r.url().includes('/auth/login')){let b='';try{b=(await r.text()).slice(0,400)}catch(e){} calls.push({m:r.request().method(),s:r.status(),url:r.url().replace(BASE,''),res:b});}});
const out={tabs:{}};
const r=await login(page,'<redacted-email>');
out.landing=brief(r.after); await dshot(page,'phase2-d-40-parent-landing');
console.log('LANDING',r.after.url,'\n',r.after.bodyStart.slice(0,2600));
for(const t of ['نتائج الأبناء','المهارات الضعيفة','تقرير الأسبوع','الموافقات','ربط ابن جديد','متابعة الأبناء']){
  console.log('TAB',t,await clickText(page,new RegExp(t.slice(0,10)),false,2800));
  const body=await bodyText(page); const d=await dump(page);
  const idx=body.indexOf('متابعة الأبناء ببساطة');
  out.tabs[t]={url:d.url,main:(idx>=0?body.slice(idx):body.slice(-3000)).slice(0,3200),buttons:d.buttons.slice(0,50),inputs:d.inputs};
  await dshot(page,'phase2-d-40-parent-'+t.replace(/\s/g,'-'));
  console.log(t,'\n',out.tabs[t].main.slice(0,2200));
  console.log('BTNS',d.buttons.slice(0,30).join(' | '));
}
out.calls=calls;
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-40-parent-tour.json',{out,events});
await browser.close();
