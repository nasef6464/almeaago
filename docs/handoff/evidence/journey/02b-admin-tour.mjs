import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {ctx,page}=await newPage(browser,'admin-tour2');
await login(page,'<redacted-email>');
const sections=[
 ['content','/admin-dashboard/content'],['taxonomy','/admin-dashboard/taxonomy'],
 ['foundation','/admin-dashboard/content?tab=foundation'],['skills','/admin-dashboard?tab=skills'],
 ['review','/admin-dashboard/content?tab=review'],['questions','/admin-dashboard/questions'],
 ['lessons','/admin-dashboard/content?tab=lessons'],['library','/admin-dashboard/content?tab=library'],
 ['assessments','/admin-dashboard/assessments'],['barcode','/admin-dashboard/assessments?tab=barcode'],
 ['commerce','/admin-dashboard/commerce'],['users','/admin-dashboard/users'],['trainers','/admin-dashboard/trainers'],
 ['schools','/admin-dashboard/schools'],['notifications','/admin-dashboard/notifications'],
 ['classroom','/admin-dashboard/classroom'],['ai','/admin-dashboard/ai'],['reports','/admin-dashboard/reports'],
 ['operations','/admin-dashboard/operations'],['announcements','/admin-dashboard/announcements'],
 ['integrations','/admin-dashboard/integrations'],['backups','/admin-dashboard/backups'],
];
const out={};
for(const [name,path] of sections){
  const before=events.length;
  try{
    const link=page.locator(`a[href="${path}"]`).first();
    if(await link.count()){ await link.scrollIntoViewIfNeeded().catch(()=>{}); await link.click({timeout:8000}); }
    else await page.goto(BASE+path,{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(2600);
    const d=await dump(page);
    const ev=events.slice(before).filter(e=>e.type!=='reqfailed');
    out[name]={path,url:d.url,headings:d.headings,buttons:d.buttons.slice(0,50),inputs:d.inputs.slice(0,20),links:d.links.filter(l=>String(l.href).includes('admin')).slice(0,10),body:d.bodyStart.slice(0,1500),events:ev.slice(0,10),eventCount:ev.length};
    await shot(page,'admin-'+name);
    console.log(name,'|',d.url.replace(BASE,''),'|',d.headings.slice(0,3).join(' / '),'| btns:',d.buttons.slice(3,14).join('، '),'| ev',ev.length);
  }catch(e){ out[name]={path,error:String(e).slice(0,250)}; console.log(name,'ERR',String(e).slice(0,180)); await page.goto(BASE+'/admin-dashboard',{waitUntil:'domcontentloaded'}).catch(()=>{}); await page.waitForTimeout(2000); }
}
out.allEvents=events.filter(e=>e.type!=='reqfailed');
save('02b-admin-tour.json',out);
await browser.close();
