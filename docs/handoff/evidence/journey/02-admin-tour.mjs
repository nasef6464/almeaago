import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {ctx,page}=await newPage(browser,'admin-tour');
await login(page,'<redacted-email>');
const sections=[
 ['overview','/admin-dashboard'],['content','/admin-dashboard/content'],['taxonomy','/admin-dashboard/taxonomy'],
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
    await page.goto(BASE+path,{waitUntil:'domcontentloaded'});
    await page.waitForTimeout(1800);
    const d=await dump(page);
    out[name]={path,url:d.url,headings:d.headings,buttons:d.buttons.slice(0,40),inputs:d.inputs.slice(0,15),body:d.bodyStart.slice(0,1200),newEvents:events.slice(before).filter(e=>e.type!=='reqfailed')};
    await shot(page,'admin-'+name);
    console.log(name,'OK',d.headings.slice(0,3).join(' | '),'btns:',d.buttons.slice(0,12).join('، '));
  }catch(e){ out[name]={path,error:String(e).slice(0,300)}; console.log(name,'ERR',String(e).slice(0,200)); }
}
out.allEvents=events;
save('02-admin-tour.json',out);
await browser.close();
