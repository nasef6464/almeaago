import {test,expect} from '@playwright/test';
for (const width of [390,820,1440]) {
 test(`canonical Arabic notation and explicit legacy LTR at ${width}`,async ({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/tests/e2e/fixtures/nafes-direction-audit.html');
  const mixed=page.locator('[data-case=rtlmixed]');
  const whole=mixed.locator('.almeaa-rtl-num').first();
  const frac=mixed.locator('.almeaa-rtl-frac');
  await expect(whole).toHaveText('٢٣');
  await expect(frac.locator('.almeaa-rtl-frac-num')).toHaveText('٣');
  await expect(frac.locator('.almeaa-rtl-frac-den')).toHaveText('٤');
  expect((await whole.boundingBox())!.x).toBeGreaterThan((await frac.boundingBox())!.x);
  const exp=page.locator('[data-case=rtlexp]');
  const base=exp.locator('.almeaa-rtl-scripts-base'),sup=exp.locator('.almeaa-rtl-sup');
  await expect(base).toHaveText('٣');await expect(sup).toHaveText('٥');
  expect((await base.boundingBox())!.x).toBeGreaterThan((await sup.boundingBox())!.x);
  const relation=page.locator('[data-case=rtlrelation] .almeaa-rtl-row');
  await expect(relation.locator('.almeaa-rtl-ident')).toHaveText('س');
  await expect(relation.locator('.almeaa-rtl-op')).toHaveText(['<','−']);
  const xs=await relation.locator(':scope > span').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().left));
  expect(xs).toEqual([...xs].sort((a,b)=>b-a));
  for (const id of ['rtlbare','rtlbaretex','ltrbare']) {
   const literal=page.locator(`[data-case=${id}] bdi[dir=ltr]`);
   await expect(literal).toHaveText('>');await expect(literal).toHaveCSS('direction','ltr');
  }
  await expect(page.locator('[data-case=rtlperiodic] .question-repeating-digits')).toHaveText('٥');
  const arrow=page.locator('[data-case=rtlarrow] .almeaa-rtl-decoration--overleftarrow');
  await expect(arrow).toHaveText('س ص');
  const mark=await arrow.locator('.almeaa-rtl-decoration-mark').boundingBox();
  const label=await arrow.locator(':scope > span').last().boundingBox();
  expect(mark!.y+mark!.height).toBeLessThan(label!.y);
  await expect(page.locator('[data-case=ltrmixed] .katex')).toBeVisible();
  await page.screenshot({path:`/tmp/nafes-rtl-green-${width}.png`,fullPage:true});
 });
}
