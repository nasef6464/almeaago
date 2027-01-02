import { expect, test, type Page } from '@playwright/test';

async function signIn(page:Page,role:'ADMIN'|'STUDENT'){
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env['QF7_'+role+'_EMAIL']!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const response=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

test('real mixed drawing is stored in version one and visible intact to a learner after approval',async({page,browser,baseURL},info)=>{
  test.skip(process.env.QF7_LIVE!=='1','isolated real stack required');
  test.setTimeout(120000);
  await page.setViewportSize({width:1100,height:900});
  await signIn(page,'ADMIN');
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('مسار السؤال الجديد').selectOption('018f0000-0000-7000-a000-000000000001');
  await page.getByLabel('مادة السؤال الجديد').selectOption('018f0000-0000-7000-b000-000000000001');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('018f0000-0000-7000-c000-000000000001');
  const code='DRAW-MIXED-'+Date.now();
  await page.getByLabel('كود السؤال الجديد').fill(code);
  await page.getByLabel('نص السؤال الجديد').fill('أي قيمة تمثل طول الضلع المرسوم؟ '+code);
  await page.getByLabel('شرح السؤال الجديد').fill('اقرأ الرسم ثم قارن القيم.');
  await page.getByLabel('وصف صورة السؤال').fill('رسم مستطيل وعبارتان رياضيتان');
  for(const [i,v] of ['١','٢','٣','٤'].entries())await page.getByLabel('نص الخيار '+(i+1)).fill(v);
  await page.getByLabel('الإجابة الصحيحة 2').check();
  await page.getByTestId('question-editor-toggle-drawing').click();
  const canvas=page.getByTestId('question-editor-drawing-canvas');
  await expect(canvas).toBeVisible();
  await page.getByRole('button',{name:'مستطيل / مربع',exact:true}).click();
  await canvas.scrollIntoViewIfNeeded();
  const box=await canvas.boundingBox();if(!box)throw Error('drawing canvas unavailable');
  // Place a small shape separately from the two mathematical labels.
  await page.mouse.move(box.x+box.width*.08,box.y+box.height*.10);
  await page.mouse.down();await page.mouse.move(box.x+box.width*.18,box.y+box.height*.24,{steps:6});await page.mouse.up();
  await page.getByRole('button',{name:'رمز / كتابة',exact:true}).click();
  await page.getByLabel('نوع النص على الرسم').selectOption('math');
  await page.getByLabel('نص الرمز الرياضي').fill('\\sqrt{17}');
  await canvas.scrollIntoViewIfNeeded();
  const first=await canvas.boundingBox();if(!first)throw Error('drawing canvas unavailable');
  await page.mouse.click(first.x+first.width*.30,first.y+first.height*.30);
  await expect(page.locator('[data-figure-label]').first()).toContainText('١٧');
  await page.getByRole('button',{name:'نص جديد',exact:true}).click();
  await page.getByLabel('اتجاه معادلة الرسم').selectOption('ltr');
  await page.getByLabel('نص الرمز الرياضي').fill('\\frac{3}{4}');
  await canvas.scrollIntoViewIfNeeded();
  const second=await canvas.boundingBox();if(!second)throw Error('drawing canvas unavailable');
  await page.mouse.click(second.x+second.width*.66,second.y+second.height*.60);
  await expect(page.locator('[data-figure-label]')).toHaveCount(2);
  const uploaded=page.waitForResponse(r=>/question-figures\/.+\/1$/.test(r.url())&&r.request().method()==='PUT');
  await page.getByTestId('question-editor-insert-drawing').click();
  const upload=await uploaded;expect(upload.status()).toBe(200);
  const asset=(await upload.json()).asset;
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  await expect(page.getByTestId('question-draft-preview').locator('img').first()).toBeVisible();
  for(const width of [390,820,1440]){
    await page.setViewportSize({width,height:900});
    await page.getByTestId('question-draft-preview').screenshot({path:info.outputPath('mixed-drawing-'+width+'.png')});
  }
  const create=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  const created=await create;expect(created.status()).toBe(201);
  const question=(await created.json()).question;
  expect(question.currentVersion).toBe(1);
  expect(question.version.imageAssetId).toBe(asset.id);

  // A fresh browser context has no in-memory scene or uploaded source file.
  const editor=await browser.newPage({baseURL,viewport:{width:1100,height:900}});
  try{
    await signIn(editor,'ADMIN');
    await editor.goto('/tests/e2e/fixtures/drawing-labels.html?restore='+encodeURIComponent(asset.id));
    const source=editor.waitForResponse(r=>r.url().includes(asset.id)&&r.url().includes('figure-source')&&r.request().method()==='GET');
    await editor.getByRole('button',{name:'استعادة الرسم المحفوظ'}).click();
    expect((await source).status()).toBe(200);
    const restored=editor.locator('[data-figure-label]');
    await expect(restored).toHaveCount(2);
    await expect(restored.first()).toContainText('١٧');
    await editor.getByRole('button',{name:'مسح',exact:true}).click();
    await expect(restored).toHaveCount(0);
    await editor.getByRole('button',{name:'تراجع',exact:true}).click();
    await expect(restored).toHaveCount(2);
  }finally{await editor.close();}
  const learner=await browser.newPage({baseURL,viewport:{width:390,height:844}});
  try{
    await signIn(learner,'STUDENT');
    expect((await learner.request.get('/api/v1/questions/'+question.id)).status()).toBe(404);
    expect((await learner.request.get('/api/v1/media/question-figures/'+asset.id)).status()).toBe(404);
    const review=page.waitForResponse(r=>r.url().endsWith('/workflow')&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).click();
    expect((await review).status()).toBe(200);
    const approval=page.waitForResponse(r=>r.url().endsWith('/workflow')&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'اعتماد',exact:true}).last().click();
    expect((await approval).status()).toBe(200);
    const published=(await (await learner.request.get('/api/v1/questions/'+question.id)).json()).question;
    expect(published.imageAssetId).toBe(asset.id);
    expect(published.text).toContain(code);
    const pixels=await learner.evaluate(async id=>{
      const result=await fetch('/api/v1/media/question-figures/'+id);
      if(!result.ok)throw Error('published figure unavailable');
      const image=await createImageBitmap(await result.blob());
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const context=canvas.getContext('2d')!;context.drawImage(image,0,0);
      const ink=(left:number,top:number,right:number,bottom:number)=>{
        const data=context.getImageData(Math.floor(image.width*left),Math.floor(image.height*top),Math.floor(image.width*(right-left)),Math.floor(image.height*(bottom-top))).data;
        let count=0;for(let i=0;i<data.length;i+=4)if(data[i]<150&&data[i+1]<150&&data[i+2]<150&&data[i+3]>128)count++;return count;
      };
      return {type:result.headers.get('content-type'),width:image.width,height:image.height,shape:ink(.05,.07,.21,.27),arabic:ink(.22,.18,.40,.42),latin:ink(.56,.46,.76,.74)};
    },asset.id);
    expect(pixels.type).toContain('image/webp');
    expect(pixels.width).toBeGreaterThanOrEqual(1000);
    expect(pixels.width/pixels.height).toBeCloseTo(2,1);
    for(const n of [pixels.shape,pixels.arabic,pixels.latin])expect(n).toBeGreaterThan(50);
    console.log('REAL_DRAWING_RELEASED',JSON.stringify(pixels));
  }finally{await learner.close();}
});
