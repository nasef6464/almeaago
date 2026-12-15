import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';
const setup = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json', 'utf8'));
const browser = await launch();
const { page } = await newPage(browser, 'result-reflection-ui');
const out = { steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 250)}`); };
try {
  await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  await page.locator('input[placeholder*="example.com"]').first().fill(setup.emails.supervisorWhole);
  await page.locator('input[type=password]').first().fill('Almeaa@2026');
  await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).last().click({ force: true });
  await sleep(3500);
  await page.goto(BASE + '/supervisor-dashboard?tab=tests', { waitUntil: 'domcontentloaded' });
  await sleep(5000);
  const testsBtn = page.locator('button', { hasText: 'الاختبارات والتحليل' }).first();
  step('tests tab visible', await testsBtn.count() > 0, page.url());
  if (await testsBtn.count()) { await testsBtn.click({ force: true }); await sleep(4000); }
  const body = await page.evaluate(() => document.body.innerText);
  console.log('BODY>>>', body.slice(0, 1500).replace(/\n+/g, ' | '));
  step('participation card shows real fraction', /\(\d+\/\d+ طالب\)/.test(body),
    (body.match(/نسبة الإنجاز والمشاركة[^\n]*\n[^\n]*/) || [''])[0]);
  step('average label present', body.includes('المتوسط العام للدرجات'),
    (body.match(/المتوسط العام للدرجات:[^\n]*\n[^\n]*/) || [''])[0]);
  step('KPI participation real', /نسبة المشاركة المدرسية\s+[\d.]+%/.test(body),
    (body.match(/نسبة المشاركة المدرسية\s+[^\n]*/) || [''])[0]);
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/result-reflection-supervisor.png' });
} finally {
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-result-reflection-ui.json', JSON.stringify(out, null, 2));
  await browser.close();
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
