import fs from 'node:fs';
import { launch, newPage, BASE, sleep } from './lib.mjs';
const setup = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json', 'utf8'));
const browser = await launch();
const { page } = await newPage(browser, 'result-students-ui');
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
  if (await testsBtn.count()) { await testsBtn.click({ force: true }); await sleep(4000); }
  const analysis = page.locator('button', { hasText: 'تحليل النتائج' }).first();
  step('analysis button present', await analysis.count() > 0, '');
  await analysis.click({ force: true });
  await sleep(3000);
  const body = await page.evaluate(() => document.body.innerText);
  step('results modal opens', body.includes('نتائج الطلاب المستهدفين'), '');
  step('modal shows summary and statuses', body.includes('المستهدفون') && (body.includes('سلّم') || body.includes('لم يبدأ')),
    (body.match(/المستهدفون[\s\S]{0,200}/) || [''])[0].replace(/\n+/g, ' | '));
  step('no placeholder message', !body.includes('تحليل النتائج غير متاح'), '');
  await page.screenshot({ path: '/home/hatch/workspace/tools/almeaa-stack/journey/shots/result-students-supervisor.png' });
} finally {
  fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-result-students-ui.json', JSON.stringify(out, null, 2));
  await browser.close();
}
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
