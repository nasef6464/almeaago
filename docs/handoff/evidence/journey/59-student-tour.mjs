import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'student-tour');
const log={tabs:{}};
await login(page,'<redacted-email>');
await page.waitForTimeout(1500);
const tabs=[
 ['overview','/dashboard'],['paths','/dashboard?tab=paths'],['my-courses','/dashboard?tab=my-courses'],
 ['sessions','/dashboard?tab=sessions'],['smart-path','/dashboard?tab=smart-path'],['reports','/dashboard?tab=reports'],
 ['plan','/dashboard?tab=plan'],['quizzes','/dashboard?tab=quizzes'],['school-tests','/dashboard?tab=school-tests'],
 ['mock-exams','/dashboard?tab=mock-exams'],['favorites','/dashboard?tab=favorites'],['flashcards','/dashboard?tab=flashcards'],
 ['qa','/dashboard?tab=qa'],['requests','/dashboard?tab=requests'],
];
for(const [name,path] of tabs){
  const before=events.length;
  try{
    const link=page.locator(`a[href="${path}"]`).first();
    if(await link.count()){ await link.scrollIntoViewIfNeeded().catch(()=>{}); await link.click({timeout:8000}); }
    else await page.goto(BASE+path,{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(2400);
    const d=await dump(page);
    const body=await page.locator('body').innerText();
    // main content after sidebar: take last 1800 chars
    log.tabs[name]={url:d.url,headings:d.headings,buttons:d.buttons.slice(0,25),hasSamar:body.includes('SAMAR-TEST'),tail:body.slice(-1800),events:events.slice(before).filter(e=>e.type!=='reqfailed').slice(0,5)};
    await shot(page,'student-'+name);
    console.log(name,'|',d.headings.slice(0,3).join(' / '),'| samar',log.tabs[name].hasSamar,'| btns',d.buttons.slice(0,10).join('، '));
  }catch(e){ log.tabs[name]={error:String(e).slice(0,200)}; console.log(name,'ERR',String(e).slice(0,150)); }
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('59-student-tour.json',log);
await browser.close();
