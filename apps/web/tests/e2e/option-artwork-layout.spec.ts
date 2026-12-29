import { expect, test, type Page } from '@playwright/test';

const svg = (label: string) =>
  'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="140"><rect width="200" height="140" fill="#eef2ff"/><circle cx="100" cy="70" r="45" fill="none" stroke="#3730a3" stroke-width="4"/><text x="100" y="76" text-anchor="middle" font-size="20">${label}</text></svg>`);

test.setTimeout(90000);

const artworkQuestion = {
  id: 'art1', version: 1, sectionId: '', sortOrder: 0, points: 1, type: 'mcq',
  text: 'أي الرسوم يمثل الدائرة؟', passage: '', imageAssetId: '', imageUrl: svg('stem'),
  imageAlt: 'رسمة رأس السؤال', optionsEmbeddedInImage: false,
  learnerPresentation: { optionLabelStyle: 'latin', showOptionText: true, showOptionLabels: true, mathDirection: 'ltr' },
  options: ['A', 'B', 'C', 'D'].map((text, index) => ({ index, text: text+')', assetId: '', imageUrl: svg(text) })),
};

const table = (p: string[]) =>
  `<table><tr><th>X</th><td>0</td><td>1</td><td>2</td></tr><tr><th>P(X)</th>${p.map(v => `<td>${v}</td>`).join('')}</tr></table>`;
const tableQuestion = {
  ...artworkQuestion, id: 'tbl1', imageUrl: '',
  text: 'رميت قطعتي نقد متمايزتين مرة واحدة، فأي الجداول يمثل التوزيع الاحتمالي؟',
  options: [
    ['1/4', '1/2', '1/4'], ['1/2', '1/4', '1/4'], ['1/4', '1/4', '1/2'], ['1/3', '1/3', '1/3'],
  ].map((p, index) => ({ index, text: table(p), assetId: '' })),
};

async function open(page: Page, questions: unknown[]) {
  await page.route('**/api/v1/public-assessments/layout/start', r =>
    r.fulfill({ json: { attempt: { id: 'pub-1', title: 'اختبار', attemptNumber: 1, status: 'in_progress', questions, optionLayout: 'auto' } }, status: 201 }));
  await page.goto('/barcode-test/layout', { waitUntil: 'commit' });
}

for (const width of [390, 820, 1440]) {
  test(`artwork choices arrange automatically with no duplicate label at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page, [artworkQuestion]);
    const grid = page.locator('.automatic-choice-grid');
    await expect(grid).toBeVisible();
    // Automatic arrangement: 2x2 on phone, four in one row when they fit.
    const expectedColumns = width === 390 ? '2' : '4';
    await expect.poll(() => grid.evaluate(el => getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim())).toBe(expectedColumns);
    const tiles = grid.locator(':scope > div');
    await expect(tiles).toHaveCount(4);
    const boxes = await tiles.evaluateAll(els => els.map(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) }; }));
    expect(boxes[0].y).toBe(boxes[1].y);
    if (expectedColumns === '2') {
      expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
      expect(boxes[2].y).toBe(boxes[3].y);
    } else {
      expect(boxes[2].y).toBe(boxes[0].y);
      expect(boxes[3].y).toBe(boxes[0].y);
    }
    // Label chip only: the stored "A" option text must not render a second time.
    await expect(grid.getByText('A', { exact: true })).toHaveCount(1);
    // Stem figure beside text when wide, below it when narrow, never cropped.
    const layout = page.locator('.learner-stem-layout');
    const stem = await layout.evaluate(el => {
      const text = el.querySelector('.learner-stem-text')!.getBoundingClientRect();
      const figure = el.querySelector('.learner-stem-figure')!.getBoundingClientRect();
      const img = el.querySelector('img')!;
      return { text, figure, fit: getComputedStyle(img).objectFit, imgWidth: img.getBoundingClientRect().width };
    });
    expect(stem.fit).toBe('contain');
    expect(stem.imgWidth).toBeGreaterThan(150);
    if (width >= 768) expect(Math.abs(stem.figure.y - stem.text.y)).toBeLessThan(40);
    else expect(stem.figure.y).toBeGreaterThan(stem.text.y);
  });
}

test('text-table choices fit measured intrinsic width and stay readable on phone (P146-Q65 shape)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await open(page, [tableQuestion]);
  const grid = page.locator('.automatic-choice-grid');
  await expect(grid.locator('table')).toHaveCount(4);
  await expect.poll(() => grid.evaluate(el => getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim())).toMatch(/^[12]$/);
  const cell = grid.locator('td').first();
  const fontSize = await cell.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  expect(fontSize).toBeGreaterThanOrEqual(12);
  await expect(grid.locator('table .katex').first()).toBeVisible();
  const overflow = await grid.evaluate(el => Array.from(el.querySelectorAll('table')).some(t => t.getBoundingClientRect().width > t.closest('.automatic-choice-grid > div')!.getBoundingClientRect().width + 1));
  expect(overflow).toBe(false);
});

test('mixed artwork and widest text or table determine one safe grid, preserved labels and horizontal containment', async ({page}) => {
  await page.setViewportSize({width:390,height:900});
  const wideTable='<table><tr>'+Array.from({length:8},(_,i)=>'<td>Long column '+i+'</td>').join('')+'</tr></table>';
  const mixed={...artworkQuestion,options:[
    {index:0,text:'B) mathematical meaning must remain',assetId:'',imageUrl:svg('a')},
    {index:1,text:'Long authored option content which cannot fit beside another option without wrapping',assetId:''},
    {index:2,text:wideTable,assetId:''},
    {index:3,text:'A',assetId:'',imageUrl:svg('a')},
  ]};
  await open(page,[mixed]);
  const grid=page.locator('.automatic-choice-grid');
  await expect.poll(()=>grid.evaluate(el=>getComputedStyle(el).getPropertyValue('--automatic-choice-columns').trim())).toBe('1');
  await expect(grid.getByText('B) mathematical meaning must remain',{exact:true})).toBeVisible();
  await expect(grid.getByText('A',{exact:true})).toHaveCount(2);
  const fits=await grid.evaluate(el=>{
    const table=el.querySelector('table')!;
    const tile=table.closest('.automatic-choice-grid > div')!;
    const scroll=table.closest('.choice-fit-text')!;
    return {tableWidth:table.getBoundingClientRect().width,tileWidth:tile.getBoundingClientRect().width,scrollWidth:scroll.scrollWidth,clientWidth:scroll.clientWidth,overflow:getComputedStyle(scroll).overflowX,viewport:document.documentElement.clientWidth,pageWidth:document.documentElement.scrollWidth};
  });
  expect(fits.tableWidth).toBeGreaterThan(fits.tileWidth);
  expect(fits.scrollWidth).toBeGreaterThan(fits.clientWidth);
  expect(fits.overflow).toBe('auto');
  expect(fits.pageWidth).toBeLessThanOrEqual(fits.viewport+1);
});

test('actual short, medium and long content adapts to container width, hidden labels and symbols stay intact', async ({page}, testInfo) => {
  const textOptions=(text:string)=>Array.from({length:4},(_,index)=>({index,text,assetId:''}));
  const questions=[
    {...artworkQuestion,id:'short',imageUrl:'',options:textOptions('2')},
    {...artworkQuestion,id:'medium',imageUrl:'',options:textOptions('123456789012')},
    {...artworkQuestion,id:'long',imageUrl:'',options:textOptions('Long authored phrase with several words and an explicit mathematical value 123456789')},
    {...artworkQuestion,id:'hidden',imageUrl:'',learnerPresentation:{...artworkQuestion.learnerPresentation,showOptionLabels:false,optionLabels:['✓','B','C','D']},options:[
      {index:0,text:'(✓)',assetId:'',imageUrl:svg('a')},
      {index:1,text:'B)',assetId:'',imageUrl:svg('b')},
      {index:2,text:'$A$',assetId:'',imageUrl:svg('c')},
      {index:3,text:'D) literal expression',assetId:'',imageUrl:svg('d')},
    ]},
  ];
  await open(page,questions);
  const grids=page.locator('.automatic-choice-grid');
  await expect(grids).toHaveCount(4);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));});
    const columns=await grids.evaluateAll(nodes=>nodes.map(node=>Number(getComputedStyle(node).getPropertyValue('--automatic-choice-columns'))));
    expect(columns[0]).toBeGreaterThanOrEqual(columns[1]);
    expect(columns[1]).toBeGreaterThan(columns[2]);
    if(width===390){expect(columns[2]).toBe(1);}
    else{expect(columns[0]).toBe(4);}
    const hidden=grids.nth(3);
    await expect(hidden.getByText('(✓)',{exact:true})).toBeVisible();
    await expect(hidden.getByText('B)',{exact:true})).toBeVisible();
    await expect(hidden.getByText('D) literal expression',{exact:true})).toBeVisible();
    await expect(hidden.locator('.katex')).toHaveCount(1);
    await hidden.screenshot({path:testInfo.outputPath(`hidden-labels-${width}.png`)});
  }
  const hidden=grids.nth(3);
  await hidden.getByRole('img').first().click();
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
  await expect(hidden.getByRole('button',{pressed:true})).toHaveCount(0);
});

test('wide stem and passage tables remain horizontally reachable at phone, tablet and desktop sizes', async ({page}, testInfo) => {
  const wideTable='<table><tr>'+Array.from({length:60},(_,i)=>'<th>عنوان '+i+'</th>').join('')+'</tr><tr>'+Array.from({length:60},(_,i)=>'<td>'+i+'</td>').join('')+'</tr></table>';
  const question={...artworkQuestion,id:'wide-stem',imageUrl:'',text:wideTable,passage:wideTable,options:Array.from({length:4},(_,index)=>({index,text:String(index),assetId:''}))};
  await open(page,[question]);
  const article=page.locator('article').filter({has:page.locator('.automatic-choice-grid')});
  await expect(article.locator('table')).toHaveCount(2);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    const geometry=await article.locator('table').evaluateAll(tables=>tables.map(table=>{
      const wrapper=table.closest<HTMLElement>('.question-rich-content')!;
      const before=wrapper.scrollLeft;
      wrapper.scrollLeft=-wrapper.scrollWidth;
      const after=wrapper.scrollLeft;
      wrapper.scrollLeft=before;
      const style=getComputedStyle(wrapper);
      return {scrollWidth:wrapper.scrollWidth,clientWidth:wrapper.clientWidth,scrollHeight:wrapper.scrollHeight,clientHeight:wrapper.clientHeight,overflowX:style.overflowX,before,after,pageWidth:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth};
    }));
    for(const g of geometry){
      expect(g.scrollWidth).toBeGreaterThan(g.clientWidth);
      expect(g.overflowX).toBe('auto');
      expect(Math.abs(g.after-g.before)).toBeGreaterThan(0);
      expect(g.scrollHeight-g.clientHeight).toBeLessThanOrEqual(2);
      expect(g.pageWidth).toBeLessThanOrEqual(g.viewport+1);
    }
    await article.screenshot({path:testInfo.outputPath(`wide-stem-passage-${width}.png`)});
  }
});

test('wide stem diagram uses the readable full card while retaining separate choices', async ({page}, testInfo) => {
  const widthOnSource=1320, heightOnSource=240;
  const stem='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${widthOnSource}" height="${heightOnSource}"><rect width="1320" height="240" fill="#fff"/><path d="M2 2H1318V238H2ZM330 2V238M660 2V238M990 2V238M2 120H1318" fill="none" stroke="#243045" stroke-width="4"/><text x="100" y="85" font-size="44">120</text><text x="760" y="205" font-size="44">360</text></svg>`);
  await open(page,[{...artworkQuestion,imageUrl:stem,options:artworkQuestion.options.map(o=>({...o,imageUrl:''}))}]);
  const layout=page.locator('.learner-stem-layout');
  const image=layout.getByRole('img',{name:'رسمة رأس السؤال'});
  await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(widthOnSource);
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await expect(layout).toHaveCSS('flex-direction','column');
    const measure=await image.evaluate(el=>{
      const image=el.getBoundingClientRect(), wrapper=el.closest('.learner-stem-container')!.getBoundingClientRect();
      return {width:image.width,height:image.height,container:wrapper.width,page:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth};
    });
    expect(measure.width).toBeGreaterThan(measure.container*0.85);
    expect(measure.width/measure.height).toBeCloseTo(widthOnSource/heightOnSource,1);
    expect(measure.page).toBeLessThanOrEqual(measure.viewport+1);
    await expect(page.getByRole('group',{name:'الاختيارات'})).toBeVisible();
    await layout.screenshot({path:testInfo.outputPath(`wide-diagram-${width}.png`)});
  }
  await image.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'تكبير صورة السؤال'})).toHaveCount(0);
});
