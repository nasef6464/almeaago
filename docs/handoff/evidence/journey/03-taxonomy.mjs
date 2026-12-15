import {launch,newPage,login,dump,shot,save,events,BASE} from './lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'admin-taxonomy');
await login(page,'<redacted-email>');
await page.locator('a[href="/admin-dashboard/taxonomy"]').first().click();
await page.waitForTimeout(2200);
const out={initial:await dump(page)};
// add path
await page.getByRole('button',{name:/إضافة مسار جديد/}).first().click();
await page.waitForTimeout(1000);
out.pathForm=await dump(page); await shot(page,'admin-path-form');
console.log('PATH FORM inputs',JSON.stringify(out.pathForm.inputs));
console.log('PATH FORM buttons',JSON.stringify(out.pathForm.buttons.slice(0,30)));
console.log('PATH FORM body',out.pathForm.bodyStart.slice(0,1500));
save('03-taxonomy-form.json',{out,events:events.filter(e=>e.type!=='reqfailed')});
await browser.close();
