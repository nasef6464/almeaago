import { chromium } from '/home/hatch/workspace/projects/almeaago/apps/web/node_modules/playwright/index.mjs';
const browser = await chromium.launch({args:['--disable-dev-shm-usage','--no-sandbox','--disable-gpu']});
const results = [];
const check = (name, ok, extra='') => { results.push({name, ok, extra}); console.log(ok?'PASS':'FAIL', name, extra); };
for (const width of [390, 820]) {
  const ctx = await browser.newContext({viewport:{width, height:844}, locale:'ar-EG'});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('http://127.0.0.1:5173/', {waitUntil:'domcontentloaded'});
  await page.waitForTimeout(2500);
  const toggle = page.getByRole('button', {name:'فتح القائمة'});
  check(`toggle visible ${width}`, await toggle.isVisible().catch(()=>false));
  await toggle.click();
  await page.waitForTimeout(600);
  const panel = page.getByLabel('قائمة التنقل الكاملة');
  check(`panel opens ${width}`, await panel.isVisible().catch(()=>false));
  // move focus inside panel, then Escape
  const firstLink = panel.locator('a').first();
  await firstLink.focus().catch(()=>{});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  check(`Escape closes panel ${width}`, !(await panel.isVisible().catch(()=>false)));
  check(`no page errors ${width}`, errors.length===0, errors.join(';').slice(0,200));
  await ctx.close();
}
await browser.close();
const passed = results.filter(r=>r.ok).length;
console.log(`RESULT ${passed}/${results.length}`);
process.exit(passed===results.length?0:1);
