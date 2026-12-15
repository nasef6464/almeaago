import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-questions');
const log={};
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/questions"]').first().click();
await page.waitForTimeout(2800);
let d=await dump(page);
log.list={headings:d.headings,buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-2500)};
console.log('buttons',JSON.stringify(d.buttons));
console.log('tail',log.list.tail);
await shot(page,'admin-questions-list');
// إدارة البنوك
const banks=page.getByRole('button',{name:/إدارة البنوك/}).first();
if(await banks.count()){ await banks.click(); await page.waitForTimeout(2000);
 d=await dump(page); log.banks={buttons:d.buttons,inputs:d.inputs,tail:(await page.locator('body').innerText()).slice(-2000)};
 console.log('banks tail',log.banks.tail); console.log('banks inputs',JSON.stringify(d.inputs));
 await shot(page,'admin-question-banks');
}
log.events=events.filter(e=>e.type!=='reqfailed');
save('30-questions.json',log);
await browser.close();
