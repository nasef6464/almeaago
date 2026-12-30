import {expect,test} from '@playwright/test';

for(const width of [390,820,1440])test(`plain signed powers and explicit ambiguity preserve geometry and source at ${width}px`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/tests/e2e/fixtures/signed-plain-power.html');
  const section=(id:string)=>page.locator(`[data-case="${id}"]`);
  for(const [id,baseText,supText] of [['plain-arabic','٥','-٥'],['plain-variable','س','−١'],['plain-western','3','12'],['plain-positive','x','+2'],['grouped-explicit','٥','-٥']]){
    const rtl=section('rtl'+id);
    const base=rtl.locator('.almeaa-rtl-scripts-base'),sup=rtl.locator('.almeaa-rtl-sup');
    await expect(base).toHaveText(baseText);await expect(sup).toHaveText(supText);
    const b=(await base.boundingBox())!,s=(await sup.boundingBox())!;
    expect(b.x).toBeGreaterThan(s.x);
    expect(s.y+s.height/2).toBeLessThan(b.y+b.height/2);
    expect(s.y+s.height).toBeLessThan(b.y+b.height);
    const ltr=section('ltr'+id);
    await expect(ltr.locator('.katex')).toBeVisible();
    const math=ltr.locator('math msup');await expect(math).toHaveCount(1);
    await expect(math.locator(':scope > *').last()).toHaveText(supText.replace('-', '−'));
    const source=await ltr.getAttribute('data-source');
    expect(source).not.toBeNull();
    await expect(ltr.locator('annotation')).toContainText('{');
  }
  await expect(section('rtlplain-arabic')).toHaveAttribute('data-source','٥^-٥');
  await expect(section('rtlunbraced-explicit').locator('.almeaa-rtl-math-unsupported')).toBeVisible();
  await expect(section('rtlunbraced-explicit').locator('.almeaa-rtl-sup')).toHaveCount(0);
  await expect(section('ltrunbraced-explicit').locator('.question-math-review-warning bdi')).toHaveText('$٥^-٥$');
  await expect(section('ltrunbraced-explicit').locator('.katex')).toHaveCount(0);
  await expect(section('rtlexplicit-ltr').locator('.question-math-review-warning')).toBeVisible();
  await expect(section('ltrexplicit-rtl').locator('.almeaa-rtl-math-unsupported')).toBeVisible();
  await expect(section('ltrlegacy-ltr-numeric').locator('.katex')).toBeVisible();
  // The prior #718 review warning is authoring-only for a bare unsigned run:
  // a historical x^12 keeps its TeX parse, not a silently repaired x^{12}.
  await expect(section('ltrlegacy-ltr-numeric').locator('math msup > :last-child')).toHaveText('1');
  await expect(section('ltrlone-charge').locator('.katex')).toBeVisible();
  await expect(section('rtllone-charge').locator('.almeaa-rtl-sup')).toHaveText('+');
  for(const direction of ['rtl','ltr'])for(const id of ['compound','raw-command','unit','date']){
    await expect(section(direction+id).locator('.almeaa-rtl-math,.katex,.question-math-review-warning')).toHaveCount(0);
    await expect(section(direction+id).locator('.question-rich-content')).toHaveText((await section(direction+id).getAttribute('data-source'))!);
  }
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await page.screenshot({path:testInfo.outputPath('signed-plain-power.png'),fullPage:true});
});
