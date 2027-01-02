import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page, role: 'ADMIN' | 'STUDENT') {
  await page.goto('/login', {waitUntil: 'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env[`QF7_${role}_EMAIL`]!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const response = page.waitForResponse(r => r.url().includes('/api/v1/auth/login') && r.request().method() === 'POST');
  await page.locator('#smart-login-submit').click();
  expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
async function artwork(page: Page, color: string) {
  const data = await page.evaluate(color => {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 80;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = color; ctx.fillRect(0, 0, 120, 80);
    return canvas.toDataURL('image/png').split(',')[1];
  }, color);
  return {name: color+'.png', mimeType:'image/png', buffer:Buffer.from(data, 'base64')};
}
// The option artwork also renders in the bank/review surfaces behind the
// editor, so an unscoped page-level img lookup can pass on a stale copy.
// Scope to the editor section (nearest section ancestor of its file input)
// and require every artwork image it shows for option 1 to resolve to the
// exact asset id, via the draft-figure preview path the API presents.
async function expectEditorOptionArtwork(page: Page, assetId: string) {
  const editor = page.getByLabel('تعديل صورة الخيار 1').locator('xpath=ancestor::section[1]');
  const images = editor.getByRole('img', {name: 'صورة الخيار 1', exact: true});
  await expect(images.first()).toBeVisible();
  const srcs = await images.evaluateAll(imgs => imgs.map(img => img.getAttribute('src')));
  expect(srcs.length).toBeGreaterThan(0);
  expect(new Set(srcs)).toEqual(new Set([`/api/v1/media/question-figures/${assetId}`]));
  return editor;
}
test('manual drawing and per-option media in version one; edit removes only new stem and independently replaces options', async ({page,browser,baseURL}) => {
  test.skip(process.env.QF7_LIVE !== '1', 'requires disposable real stack');
  test.setTimeout(180000);
  await signIn(page, 'ADMIN');
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('مسار السؤال الجديد').selectOption('018f0000-0000-7000-a000-000000000001');
  await page.getByLabel('مادة السؤال الجديد').selectOption('018f0000-0000-7000-b000-000000000001');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('018f0000-0000-7000-c000-000000000001');
  let reserveCount=0, initialPutCount=0, createCount=0;
  page.on('request',r=>{
    if(r.method()==='POST' && r.url().endsWith('/questions/create-reservations')) reserveCount++;
    if(r.method()==='POST' && r.url().endsWith('/api/v1/questions')) createCount++;
    if(r.method()==='PUT' && /question-figures\/.+\/1$/.test(r.url())) initialPutCount++;
  });
  const library = page.getByTestId('question-figure-library');
  await library.locator('summary').first().click();
  await library.getByRole('button',{name:/إدراج رسم/}).first().click();
  await expect(page.getByText('أدخل كود السؤال وتصنيفه قبل إدراج الرسم أو الصورة.')).toBeVisible();
  expect(reserveCount).toBe(0);
  expect(initialPutCount).toBe(0);
  await page.getByLabel('كود السؤال الجديد').fill('MEDIA-LIVE-'+Date.now());
  await page.getByLabel('نص السؤال الجديد').fill('أي رسم يمثل الاختيار؟');
  await page.getByLabel('شرح السؤال الجديد').fill('الخيار الثالث هو الشكل المطلوب.');
  await page.getByLabel('نص الخيار 2').fill('4');
  await page.getByLabel('نص الخيار 4').fill('6');
  await page.getByLabel('الإجابة الصحيحة 3').check();
  const abandoned = page.waitForResponse(r => /question-figures\/.+\/1$/.test(r.url()) && r.request().method()==='PUT');
  await library.getByRole('button',{name:/إدراج رسم/}).first().click();
  const initialStem=(await (await abandoned).json()).asset;
  const guest=await browser.newPage({baseURL});
  expect((await guest.request.get('/api/v1/media/question-figures/'+initialStem.id)).status()).toBe(404);
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  await page.getByLabel('كود السؤال الجديد').fill('MEDIA-LIVE-NEW-'+Date.now());
  await expect(page.getByTestId('question-image-upload').getByRole('img',{name:'معاينة صورة السؤال'})).toHaveCount(0);
  const stemUploaded=page.waitForResponse(r => /question-figures\/.+\/1$/.test(r.url()) && r.request().method()==='PUT');
  await library.getByRole('button',{name:/إدراج رسم/}).first().click();
  const actualStem=(await (await stemUploaded).json()).asset;
  expect(actualStem.id).not.toBe(initialStem.id);
  expect((await guest.request.get('/api/v1/media/question-figures/'+actualStem.id)).status()).toBe(404);
  await expect(page.getByText('تم التحقق من الصورة وهي جاهزة للحفظ.')).toBeVisible();
  const saveCreate = page.getByRole('button',{name:'حفظ السؤال كمسودة'});
  await page.getByLabel('ملف صورة الخيار 1').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
  // Unified upload inspection rejects mismatched content before any upload
  // attempt exists, so there is no failed attempt to cancel and saving the
  // otherwise-valid draft is not blocked.
  await expect(page.getByRole('alert').filter({hasText:'محتوى الملف لا يطابق نوعه المعلن'})).toBeVisible();
  await expect(page.getByRole('button',{name:'إلغاء محاولة رفع صورة الخيار 1'})).toHaveCount(0);
  await expect(saveCreate).toBeEnabled();
  // Real local test storage delays its PUT response; never intercept the product API.
  const pendingOption=page.waitForRequest(r => /question-figures\/.+\/1$/.test(r.url()) && r.method()==='PUT');
  const optionUploaded=page.waitForResponse(r => /question-figures\/.+\/1$/.test(r.url()) && r.request().method()==='PUT');
  await page.getByLabel('ملف صورة الخيار 1').setInputFiles(await artwork(page,'blue'));
  await pendingOption;
  const bankTab=page.getByRole('tab',{name:'بنك الأسئلة'});
  const factoryTab=page.getByRole('tab',{name:'مصنع الأسئلة'});
  const newQuestion=page.getByRole('button',{name:'سؤال جديد'});
  const before=[reserveCount,initialPutCount,createCount];
  await bankTab.evaluate((button: HTMLButtonElement)=>button.click());
  await newQuestion.evaluate((button: HTMLButtonElement)=>button.click());
  await expect(bankTab).toBeDisabled();
  await expect(factoryTab).toHaveAttribute('aria-selected','true');
  await expect(page.getByTitle('فتح نسخة في المنشئ الموحد (لنقلها لمادة أخرى)')).toHaveCount(0);
  expect([reserveCount,initialPutCount,createCount]).toEqual(before);
  await expect(saveCreate).toBeDisabled();
  await expect(page.getByLabel('كود السؤال الجديد')).toBeDisabled();
  await expect(page.getByLabel('مسار السؤال الجديد')).toBeDisabled();
  await page.getByRole('button',{name:'إزالة الصورة',exact:true}).click();
  await expect(page.getByTestId('question-image-upload').getByRole('img',{name:'معاينة صورة السؤال'})).toBeVisible();
  await expect(saveCreate).toBeDisabled();
  const actualOption=(await (await optionUploaded).json()).asset;
  expect((await guest.request.get('/api/v1/media/question-figures/'+actualOption.id)).status()).toBe(404);
  await expect(page.getByRole('button',{name:'إزالة صورة الخيار 1'})).toBeVisible();
  await page.getByLabel('ملف صورة الخيار 3').setInputFiles(await artwork(page,'red'));
  await expect(page.getByRole('button',{name:'إزالة صورة الخيار 3'})).toBeVisible();
  await page.getByRole('button',{name:'إزالة صورة الخيار 1'}).click();
  await expect(page.getByRole('button',{name:'إزالة صورة الخيار 1'})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'إزالة صورة الخيار 3'})).toBeVisible();
  await page.getByLabel('ملف صورة الخيار 1').setInputFiles(await artwork(page,'blue'));
  await expect(page.getByRole('button',{name:'إزالة صورة الخيار 1'})).toBeVisible();
  await expect(page.getByTestId('question-draft-preview').getByRole('img',{name:'صورة الخيار 3'})).toBeVisible();
  for (const width of [390,820,1440]) {
    await page.setViewportSize({width,height:900});
    await expect(page.getByTestId('question-draft-preview').getByRole('img',{name:'صورة الخيار 3'})).toBeVisible();
    await page.getByTestId('question-draft-preview').screenshot({path:test.info().outputPath(`media-preview-${width}.png`)});
  }
  const created = page.waitForResponse(r => r.url().endsWith('/api/v1/questions') && r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
  const response = await created; expect(response.status()).toBe(201);
  const q = (await response.json()).question;
  expect(q.currentVersion).toBe(1);
  expect(q.version.imageAssetId).toBe(actualStem.id);
  expect(q.options.map((o: {assetId:string}) => Boolean(o.assetId))).toEqual([true,false,true,false]);
  expect(q.version.correctOptionIndex).toBe(2);
  const student = await browser.newPage({baseURL});
  await signIn(student, 'STUDENT');
  expect((await student.request.get('/api/v1/questions/'+q.id)).status()).toBe(404);
  expect((await student.request.get('/api/v1/media/question-figures/'+q.options[0].assetId)).status()).toBe(404);
  const send = page.waitForResponse(r => r.url().endsWith('/workflow') && r.request().method()==='PATCH');
  await page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).click();
  expect((await send).status()).toBe(200);
  const approve = page.waitForResponse(r => r.url().endsWith('/workflow') && r.request().method()==='PATCH');
  await page.getByRole('button',{name:'اعتماد',exact:true}).last().click();
  expect((await approve).status()).toBe(200);
  const original = (await (await student.request.get('/api/v1/questions/'+q.id)).json()).question;
  expect(original.imageAssetId).toBe(q.version.imageAssetId);
  expect(original.options[0].assetId).toBe(q.options[0].assetId);
  expect((await student.request.get('/api/v1/media/question-figures/'+q.options[0].assetId)).status()).toBe(200);
  expect((await guest.request.get('/api/v1/media/question-figures/'+q.version.imageAssetId)).status()).toBe(200);
  await guest.close();
  await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'}).click();
  await page.getByRole('button',{name:'إزالة صورة السؤال الحالية'}).click();
  let editPutCount=0;
  page.on('request',r=>{ if(r.method()==='PUT' && /question-figures\/.+\/2$/.test(r.url())) editPutCount++; });
  await page.getByLabel('تعديل صورة الخيار 1').setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
  // Same unified-inspection rejection as creation: no upload attempt, no
  // cancel affordance, original option artwork retained, and the edit save
  // is not blocked by the bad file.
  await expect(page.getByRole('alert').filter({hasText:'محتوى الملف لا يطابق نوعه المعلن'})).toBeVisible();
  expect(editPutCount).toBe(0);
  // Retained artwork is the original published asset, proven inside the
  // editor itself rather than by any same-named image elsewhere on the page.
  const editor = await expectEditorOptionArtwork(page, original.options[0].assetId);
  await expect(editor.getByRole('button',{name:'إلغاء محاولة رفع صورة الخيار 1'})).toHaveCount(0);
  await expect(editor.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeEnabled();
  const uploaded = page.waitForResponse(r => /question-figures\/.+\/2$/.test(r.url()) && r.request().method()==='PUT');
  await page.getByLabel('تعديل صورة الخيار 1').setInputFiles(await artwork(page,'green'));
  const uploadedResponse = await uploaded;
  expect(uploadedResponse.status()).toBe(200);
  expect(editPutCount).toBe(1);
  const replacementAsset = (await uploadedResponse.json()).asset;
  expect(replacementAsset.id).toBeTruthy();
  expect(replacementAsset.id).not.toBe(original.options[0].assetId);
  await expect(page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeEnabled();
  await page.getByLabel('تعديل الخيار 3').fill('قيمة بديلة');
  await page.getByRole('button',{name:'إزالة صورة الخيار 3'}).click();
  const append = page.waitForResponse(r => /\/versions$/.test(r.url()) && r.request().method()==='POST');
  await page.getByRole('button',{name:'حفظ التعديل كإصدار جديد'}).click();
  const appended = await append;
  expect(appended.status()).toBe(200);
  const next=(await appended.json()).question;
  expect(next.currentVersion).toBe(2);
  expect(next.version.imageAssetId).toBeFalsy();
  expect(next.options[0].assetId).toBe(replacementAsset.id);
  expect(next.options[2].assetId).toBeFalsy();
  expect(next.version.correctOptionIndex).toBe(2);
  const stillOriginal=(await (await student.request.get('/api/v1/questions/'+q.id)).json()).question;
  expect(stillOriginal.imageAssetId).toBe(original.imageAssetId);
  expect(stillOriginal.options[0].assetId).toBe(original.options[0].assetId);
  expect((await student.request.get('/api/v1/media/question-figures/'+next.options[0].assetId)).status()).toBe(404);
  const approveNext=page.waitForResponse(r => r.url().endsWith('/workflow') && r.request().method()==='PATCH');
  await page.getByRole('button',{name:'اعتماد',exact:true}).last().click();
  expect((await approveNext).status()).toBe(200);
  const publishedNext=(await (await student.request.get('/api/v1/questions/'+q.id)).json()).question;
  expect(publishedNext.imageAssetId).toBeFalsy();
  expect(publishedNext.options[0].assetId).toBe(next.options[0].assetId);
  const released=await student.request.get('/api/v1/media/question-figures/'+publishedNext.options[0].assetId);
  expect(released.status()).toBe(200);
  expect(released.headers()['content-type']).toContain('image/webp');
  expect((await released.body()).toString('ascii',0,4)).toBe('RIFF');
  expect(editPutCount).toBe(1);
  await page.getByRole('button',{name:'تعديل نص السؤال والمعادلات والخيارات'}).click();
  // Reopening the editor shows the replacement asset itself (the one the
  // single PUT created and version 2 published), not the original artwork
  // still visible in the retained version-1 surfaces.
  const reopenedEditor = await expectEditorOptionArtwork(page, replacementAsset.id);
  await expect(reopenedEditor.getByRole('button',{name:'إلغاء محاولة رفع صورة الخيار 1'})).toHaveCount(0);
  await expect(reopenedEditor.getByRole('button',{name:'حفظ التعديل كإصدار جديد'})).toBeEnabled();
  await student.close();
  console.log('MANUAL_MEDIA_REAL: drawing and options saved v1; independent removal and replacement v2 pending; published v1 retained');
});
