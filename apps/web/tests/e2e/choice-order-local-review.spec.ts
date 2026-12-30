import {expect,test} from '@playwright/test';
test('actual shared preview: text and adjacent image-only RTL direction',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:844});
  const read=async(id:string)=>page.getByTestId(id).locator('.automatic-choice-grid').evaluate(el=>({dir:getComputedStyle(el).direction,decl:el.getAttribute('data-choice-direction'),x:Array.from(el.children).slice(0,4).map(c=>Math.round(c.getBoundingClientRect().x))}));
  const en=await read('english'),ar=await read('arabic'),pic=await read('image-only');
  console.log('WIDTH',width,JSON.stringify({en,ar,pic}));
  expect(en.dir).toBe('ltr');expect(ar.dir).toBe('rtl');
  expect.soft(pic.dir,'Arabic image-only must not use an earlier English card').toBe('rtl');
 }
 await page.getByRole('button',{name:'Switch'}).click();
 const after=await page.getByTestId('switch').locator('.automatic-choice-grid').evaluate(el=>({dir:getComputedStyle(el).direction,decl:el.getAttribute('data-choice-direction')}));
 console.log('AFTER_SWITCH',JSON.stringify(after));expect.soft(after.dir).toBe('rtl');
});

test('numeric-only stems take their row language: English A-D left to right, Arabic reversed',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 await page.setViewportSize({width:1440,height:900});
 const read=async(id:string)=>page.getByTestId(id).locator('.automatic-choice-grid').evaluate(el=>({
   dir:getComputedStyle(el).direction,
   decl:el.getAttribute('data-choice-direction'),
   labels:Array.from(el.children).slice(0,4).map(c=>c.querySelector('span')?.textContent?.trim()||''),
   x:Array.from(el.children).slice(0,4).map(c=>Math.round(c.getBoundingClientRect().x)),
   stemDir:el.parentElement?.querySelector('.question-rich-content')?.getAttribute('dir')||'',
 }));
 const en=await read('numeric-english'),ar=await read('numeric-arabic');
 console.log('NUMERIC',JSON.stringify({en,ar}));
 expect(en.decl).toBe('ltr');expect(en.dir).toBe('ltr');
 expect(en.labels).toEqual(['A','B','C','D']);
 expect([...en.x].sort((a,b)=>a-b)).toEqual(en.x);
 expect(en.stemDir).toBe('ltr');
 expect(ar.decl).toBe('rtl');expect(ar.dir).toBe('rtl');
 expect(ar.labels).toEqual(['أ','ب','ج','د']);
 expect([...ar.x].sort((a,b)=>b-a)).toEqual(ar.x);
 await page.getByTestId('numeric-english').screenshot({path:'test-results/numeric-english.png'});
 await page.getByTestId('numeric-arabic').screenshot({path:'test-results/numeric-arabic.png'});
});

test('Tahsili Arabic prose, Latin choice order and LTR math agree in author preview, attempt and review library', async ({page}) => {
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for (const width of [390,820,1440]) {
  await page.setViewportSize({width,height:844});
  for (const id of ['tahsili-mixed','tahsili-attempt','tahsili-library','tahsili-editor']) {
   const card = page.getByTestId(id);
   const grid = card.locator('.automatic-choice-grid');
   await expect.soft(grid,id+' '+width).toHaveAttribute('data-choice-direction','ltr',{timeout:1000});
   const labels=await grid.evaluate(el=>Array.from(el.children).slice(0,4).map(c=>(c.querySelector('.attempt-choice-body > span:first-child') ?? c.querySelector('span'))?.textContent?.trim()));
   expect.soft(labels,id+' '+width).toEqual(['A','B','C','D']);
   if(id!=='tahsili-library'){
    const stem=card.locator('.question-rich-content').first();
    await expect(stem).toHaveAttribute('dir','rtl');
    await expect(stem).toHaveAttribute('data-math-direction','ltr');
   }
  }
 }
});

test('classroom teacher and student keep Tahsili direction with a stale stored question',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:844});
  for(const id of ['classroom-student','classroom-teacher']){
   const card=page.getByTestId(id);
   await expect(card.locator('.question-rich-content').first()).toHaveAttribute('dir','rtl');
   await expect(card.locator('.question-rich-content').first()).toHaveAttribute('data-math-direction','ltr');
   // Both surfaces now use the same grid, not a separate teacher implementation.
   await expect(card.locator('.automatic-choice-grid')).toHaveAttribute('data-choice-direction','ltr');
   for(const label of ['A','B','C','D']) await expect(card.getByText(label,{exact:true})).toBeVisible();
  }
 }
});

test('Arabic question digits localize in stem, options, powers, fraction and root without changing Latin code',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:900});
  const card=page.getByTestId('arabic-digits');
  await expect(card.getByText('H2O',{exact:false})).toBeVisible();
  await expect(card.locator('.question-rich-content').first()).toContainText('٣٫٨');
  await expect(card.locator('.almeaa-rtl-num').first()).toHaveText('٢');
  await expect(card.locator('.almeaa-rtl-frac-den .almeaa-rtl-num')).toHaveText('٢٧');
  await expect(card.locator('.almeaa-rtl-sqrt-body .almeaa-rtl-num')).toHaveText('١٧');
  await expect(card.getByText('٣٢٫٥',{exact:true})).toBeVisible();
  await expect(page.getByTestId('numeric-english').locator('.question-rich-content').first()).toContainText('5');
 }
});

test('Tahsili equation-only question uses A–D left-to-right even with stale Arabic metadata',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:844});
  const card=page.getByTestId('tahsili-math-only');
  const grid=card.locator('.automatic-choice-grid');
  await expect(grid).toHaveAttribute('data-choice-direction','ltr');
  await expect(card.locator('.question-rich-content').first()).toHaveAttribute('data-math-direction','ltr');
  const choices=await grid.evaluate(el=>Array.from(el.children).slice(0,4).map(c=>({label:c.querySelector('span')?.textContent?.trim(),x:c.getBoundingClientRect().x,y:c.getBoundingClientRect().y})));
  expect(choices.map(c=>c.label)).toEqual(['A','B','C','D']);
  for(let i=1;i<choices.length;i++) if(Math.abs(choices[i].y-choices[i-1].y)<2)expect(choices[i].x).toBeGreaterThan(choices[i-1].x);
 }
});
