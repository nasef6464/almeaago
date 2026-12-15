import {launch,newPage,dump,shot,events,login,save,brief,evSummary,clickText} from './part2-lib.mjs';
const PW='Almeaa@2026';
const browser=await launch(); const {page}=await newPage(browser,'admin');
await login(page,'<redacted-email>'); await page.waitForTimeout(5000);
await clickText(page,/إدارة المستخدمين/); await page.waitForTimeout(2000);
const users=[
 ['مشرف LC1 التجريبي','<redacted-email>','مشرف'],
 ['ولي أمر LC1 التجريبي','<redacted-email>','ولي أمر'],
 ['طالب LC1 الأول التجريبي','<redacted-email>','طالب'],
 ['طالب LC1 المستقل التجريبي','<redacted-email>','طالب'],
 ['مدرب LC1 المستقل التجريبي','<redacted-email>','معلم / مدرب'],
];
const out={};
for(const [name,email,role] of users){
  await clickText(page,'إضافة مستخدم جديد'); await page.waitForTimeout(600);
  await page.locator('input[placeholder*="محمد أحمد"]').fill(name);
  await page.locator('input[placeholder="<redacted-email>"]').fill(email);
  await page.locator('input[type=password]').fill(PW);
  const sels=page.locator('select'); await sels.nth(await sels.count()-1).selectOption({label:role});
  await clickText(page,'إنشاء المستخدم'); await page.waitForTimeout(2200);
  let d=await dump(page);
  const ok=d.bodyStart.includes(email);
  // search to verify if paginated out
  await page.locator('input[placeholder*="ابحث بالاسم"]').fill(email); await page.waitForTimeout(1500);
  d=await dump(page);
  const row=d.bodyStart.slice(d.bodyStart.indexOf(email)-200,d.bodyStart.indexOf(email)+300);
  out[email]={role,visibleAfterSearch:d.bodyStart.includes(email),row};
  console.log(email,role,'visible',out[email].visibleAfterSearch,'ROW',row.replace(/\n/g,' | '));
  await page.locator('input[placeholder*="ابحث بالاسم"]').fill(''); await page.waitForTimeout(800);
}
await shot(page,'phase1-a-09-users-created');
console.log('EV',JSON.stringify(evSummary(events)));
save('phase1-a-09-admin-users-create.json',{out,events});
await browser.close();
