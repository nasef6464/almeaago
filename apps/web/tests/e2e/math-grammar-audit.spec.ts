import {test,expect} from '@playwright/test';
for(const width of [390,820,1440]) test(`supported grammar preserves actual layout and unsupported RTL fails visibly at ${width}px`, async ({page},testInfo) => {
 await page.setViewportSize({width,height:900});
 await page.goto('/tests/e2e/fixtures/math-grammar-audit.html');
 const row=page.locator('[data-case=rtlarithmetic] .almeaa-rtl-row');
 await expect(row.locator(':scope > span')).toHaveText(['4','+','5','×','2','=','14']);
 const xs=await row.locator(':scope > span').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().left));
 expect(xs).toEqual([...xs].sort((a,b)=>b-a));
 const root=page.locator('[data-case=rtlroot] .almeaa-rtl-sqrt');
 const sign=await root.locator('.almeaa-rtl-sqrt-sign').boundingBox();
 const body=await root.locator('.almeaa-rtl-sqrt-body').boundingBox();
 expect(sign!.x).toBeGreaterThan(body!.x);
 await expect(root.locator('.almeaa-rtl-sqrt-index')).toHaveText('3');
 const frac=page.locator('[data-case=rtlfraction] .almeaa-rtl-frac');
 const numerator=await frac.locator('.almeaa-rtl-frac-num').boundingBox();
 const denominator=await frac.locator('.almeaa-rtl-frac-den').boundingBox();
 expect(numerator!.y).toBeLessThan(denominator!.y);
 for (const id of ['trig','calculus','invalid','interval','integral','sum','log','ambiguous']) {
   await expect(page.locator('[data-case=rtl'+id+'] .almeaa-rtl-math-unsupported')).toBeVisible();
   await expect(page.locator('[data-case=rtl'+id+'] .almeaa-rtl-math-unsupported bdi')).not.toBeEmpty();
   await expect(page.locator('[data-case=rtl'+id+'] .katex')).toHaveCount(0);
 }
 for (const id of ['arithmetic','negative','mixed','brackets','root','geometry','sets','trig','stats','calculus','integral','derivative','matrices','vector','science','interval']) {
   await expect(page.locator('[data-case=ltr'+id+'] .katex')).toBeVisible();
 }
 for(const id of ['arithmetic','negative','mixed','brackets','root','fraction','geometry','sets','statistics','symbols','nested','repeating','segment','percent','vector','matrices']) {
  await expect(page.locator('[data-case=rtl'+id+'] .almeaa-rtl-math')).toBeVisible();
  await expect(page.locator('[data-case=rtl'+id+'] .almeaa-rtl-math-unsupported')).toHaveCount(0);
 }
 await expect(page.locator('[data-case=ltrmatrices] math mtable mtr')).toHaveCount(2);
 await expect(page.locator('[data-case=ltrscience] math msub')).toHaveCount(1);
 await expect(page.locator('[data-case=ltrfraction]')).toHaveCount(0);
 await page.screenshot({path:testInfo.outputPath('math-grammar.png'),fullPage:true});
});
