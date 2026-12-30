import {test,expect} from '@playwright/test';
for(const width of [390,820,1440])test(`science and math corpus in mixed-direction question at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto('/tests/e2e/fixtures/scientific-symbols.html');
  const arabic=page.locator('[data-case^="ar"]');
  const latin=page.locator('[data-case^="en"]');
  await expect(arabic).toHaveCount(24);
  await expect(latin).toHaveCount(30);
  for(const node of await arabic.all()){
    await expect(node.locator('.almeaa-rtl-math')).toBeVisible();
    await expect(node.locator('.almeaa-rtl-math-unsupported')).toHaveCount(0);
  }
  for(const [name,size] of [['matrix',2],['matrix3',3],['det',2]] as const){
    const matrix=page.locator('[data-case="ar'+name+'"]').getByRole('table');
    const rows=matrix.getByRole('row');
    await expect(rows).toHaveCount(size);
    for(const row of await rows.all()){
      const cells=row.getByRole('cell');
      await expect(cells).toHaveCount(size);
      const a=await cells.first().boundingBox(),b=await cells.last().boundingBox();
      expect(a!.x).toBeGreaterThan(b!.x);
    }
    const top=await rows.first().boundingBox(),bottom=await rows.last().boundingBox();
    expect(top!.y).toBeLessThan(bottom!.y);
    await expect(matrix.getByRole('cell').first()).toHaveText('١');
  }
  for(const name of ['vector','accel','velocity','mean','unit','tilde','underline']){
    const decoration=page.locator('[data-case="ar'+name+'"] .almeaa-rtl-decoration');
    const mark=decoration.locator('.almeaa-rtl-decoration-mark');
    const markRect=await mark.boundingBox(),operand=await decoration.locator(':scope > span').last().boundingBox();
    expect(markRect).not.toBeNull();expect(operand).not.toBeNull();
    if(name==='underline')expect(markRect!.y).toBeGreaterThan(operand!.y);
    else expect(markRect!.y).toBeLessThan(operand!.y);
    expect(Math.abs(markRect!.x+markRect!.width/2-(operand!.x+operand!.width/2))).toBeLessThan(3);
  }
  for(const node of await latin.all()){
    await expect(node.locator('.katex')).toBeVisible();
    await expect(node.locator('.katex-error')).toHaveCount(0);
    // MathML annotations preserve scientific notation and accessibility.
    await expect(node.locator('annotation')).toHaveCount(1);
  }
  const mixed=page.locator('[data-case="mixed-direction"]');
  await expect(mixed.locator('.almeaa-rtl-num')).toContainText('١٧');
  await expect(mixed.locator('.katex-html').first()).toContainText('12');
  await expect(mixed.locator('.katex-html').last()).toContainText('H');
  await page.getByText('إدراج رمز من المكتبة أو من الخارج (Ω)',{exact:true}).click();
  await page.getByLabel('بحث الرموز').fill('نابلا');
  await page.getByRole('button',{name:/إدراج نابلا/}).click();
  await expect(page.getByLabel('نص الاختبار')).toHaveValue('النص: ∇');
  await page.getByLabel('رمز خارجي').fill('ℏ');
  await page.getByRole('button',{name:'إدراج الرمز الخارجي'}).click();
  await expect(page.getByLabel('نص الاختبار')).toHaveValue('النص: ∇ℏ');
});
