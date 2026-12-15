import {launch,newPage,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {ctx,page}=await newPage(browser,'public-tour');
const log={pages:{}};
const routes=[['home','/'],['courses','/courses'],['mock-exams','/mock-exams'],['learning','/learning'],['assessments','/assessments'],['cart','/cart'],['for-schools','/for-schools'],['about','/about'],['faq','/faq'],['contact','/contact']];
for(const [name,path] of routes){
  try{
    await page.goto(BASE+path,{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(2400);
    const d=await dump(page);
    const body=await page.locator('body').innerText();
    log.pages[name]={url:d.url,headings:d.headings.slice(0,8),hasSamar:body.includes('SAMAR-TEST'),hasPkg:body.includes('باقة SAMAR-TEST'),hasExam:body.includes('اختبار SAMAR-TEST'),hasMock:body.includes('محاكي SAMAR-TEST'),body:body.slice(0,1600),buttons:d.buttons.slice(0,15)};
    await shot(page,'public-'+name);
    console.log(name,d.url.replace(BASE,''),'samar',log.pages[name].hasSamar,'pkg',log.pages[name].hasPkg,'exam',log.pages[name].hasExam,'mock',log.pages[name].hasMock,'|',d.headings.slice(0,3).join(' / '));
  }catch(e){ log.pages[name]={error:String(e).slice(0,200)}; console.log(name,'ERR',String(e).slice(0,150)); }
}
// search
try{
  await page.goto(BASE+'/',{waitUntil:'domcontentloaded'}); await page.waitForTimeout(2200);
  const searchBtn=page.getByRole('button',{name:/فتح البحث/}).first();
  if(await searchBtn.count()){ await searchBtn.click(); await page.waitForTimeout(1500);
    const d=await dump(page);
    log.search={inputs:d.inputs,buttons:d.buttons.slice(0,20),tail:(await page.locator('body').innerText()).slice(0,1500)};
    console.log('search inputs',JSON.stringify(d.inputs));
    const input=page.locator('input:visible').first();
    if(await input.count()){ await input.fill('SAMAR-TEST'); await page.waitForTimeout(2200);
      const body=await page.locator('body').innerText();
      log.searchResults={hasSamar:body.includes('SAMAR-TEST'),body:body.slice(0,2000)};
      console.log('search results hasSamar',log.searchResults.hasSamar);
      await shot(page,'public-search-samar');
    }
  }
}catch(e){ log.searchError=String(e).slice(0,300); console.log('search ERR',log.searchError); }
log.events=events.filter(e=>e.type!=='reqfailed');
save('57-public.json',log);
await browser.close();
