import {launch,litePage,dump,events,BASE,login,save,evSummary,dshot,bodyText} from './phase2-d-lib.mjs';
const browser=await launch(); const {page}=await litePage(browser,'p2-tabs');
const out={tabs:{}};
await login(page,'<redacted-email>'); await page.waitForTimeout(1800);
const tabs=[
 ['overview','/dashboard'],['sessions','/dashboard?tab=sessions'],['journey','/dashboard?tab=journey'],
 ['smart-path','/dashboard?tab=smart-path'],['reports','/dashboard?tab=reports'],['plan','/dashboard?tab=plan'],
 ['school-tests','/dashboard?tab=school-tests'],['mock-exams','/dashboard?tab=mock-exams'],
 ['flashcards','/dashboard?tab=flashcards'],['qa','/dashboard?tab=qa'],['requests','/dashboard?tab=requests'],
];
for(const [name,path] of tabs){
  try{
    const link=page.locator(`a[href="${path}"]`).first();
    if(await link.count()){ await link.scrollIntoViewIfNeeded().catch(()=>{}); await link.click({timeout:8000}); }
    else { console.log(name,'no sidebar link, goto'); await page.goto(BASE+path,{waitUntil:'domcontentloaded'}); }
    await page.waitForTimeout(3200);
    const body=await bodyText(page); const d=await dump(page);
    // main content: after طلباتي sidebar marker if present
    const idx=body.lastIndexOf('طلباتي');
    const main=(idx>=0?body.slice(idx+6):body).slice(0,3000);
    out.tabs[name]={url:d.url,headings:d.headings,buttons:d.buttons.slice(0,40),main};
    await dshot(page,'phase2-d-15-tab-'+name);
    console.log('\n==',name,d.url,'\n',main.slice(0,1500));
  }catch(e){ out.tabs[name]={error:String(e).slice(0,250)}; console.log(name,'ERR',String(e).slice(0,200)); }
}
console.log('EV',JSON.stringify(evSummary(events)));
save('phase2-d-15-student-tabs.json',{out,events});
await browser.close();
