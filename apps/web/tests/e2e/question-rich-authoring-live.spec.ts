import { expect, test, type Page, type Locator } from '@playwright/test';

const LIVE=process.env.QF7_LIVE==='1';
async function login(page: Page) {
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(process.env.QF7_ADMIN_EMAIL!);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const response=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('heading',{name:'مركز بنك الأسئلة'})).toBeVisible();
  await page.getByRole('button',{name:'سؤال جديد'}).click();
  await page.getByLabel('مسار السؤال الجديد').selectOption('018f0000-0000-7000-a000-000000000001');
  await page.getByLabel('مادة السؤال الجديد').selectOption('018f0000-0000-7000-b000-000000000001');
  await page.getByLabel('المهارة الرئيسية للسؤال').selectOption('018f0000-0000-7000-c000-000000000001');
}
async function pasteHtml(input: Locator, html: string, plain: string, range?: [number,number]) {
  return await input.evaluate((node, data)=>{
    const el=node as HTMLInputElement|HTMLTextAreaElement;
    el.focus();
    el.setSelectionRange(data.range?.[0] ?? 0,data.range?.[1] ?? el.value.length);
    const clipboardData=new DataTransfer();
    clipboardData.setData('text/html',data.html);
    clipboardData.setData('text/plain',data.plain);
    const e=new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true});
    el.dispatchEvent(e);
    return e.defaultPrevented;
  },{html,plain,range});
}
const WORD='<p class="MsoNormal" dir="rtl" lang="ar"><b onclick="alert(1)">احسب</b><script>window.clipboardAttack=1</script><img src="http://127.0.0.1:1/bad.png" onerror="alert(2)"><style>p{display:none}</style> ٢٥ و25، س<sup>٢</sup></p><p class="MsoNormal" dir="ltr" lang="en">Compute <math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mn>25</mn><mn>5</mn></mfrac></math></p><table dir="rtl"><tr><th>القيمة</th><th>Value</th></tr><tr><td>٢٥</td><td>25</td></tr></table>';
test.describe('real rich authoring acceptance',()=>{
  test.skip(!LIVE,'requires disposable real stack');
  for (const [width,height] of [[390,844],[820,1180],[1440,900]]) test(`Word clipboard, formula, actual safe HTML save and preview ${width}px`, async ({page,browser,baseURL},testInfo)=>{
    await page.setViewportSize({width,height});
    test.setTimeout(120000);
    await login(page);
    const stem=page.getByLabel('نص السؤال الجديد');
    const preview=page.getByTestId('question-draft-preview');
    expect(await pasteHtml(stem,WORD,'احسب ٢٥ و25\nCompute 25/5')).toBe(true);
    const pasted=await stem.inputValue();
    expect(pasted).toContain('٢٥');
    expect(pasted).toContain('25');
    expect(pasted).toContain('$\\frac{25}{5}$');
    expect(pasted).toContain('$س^{٢}$');
    expect(pasted).toContain('<table');
    expect(pasted).not.toMatch(/onclick|onerror|<script|<img|<style|class="MsoNormal"/);
    await expect(preview.locator('table')).toBeVisible();
    await expect(preview.locator('b,strong')).toContainText('احسب');
    await expect(preview.locator('p[lang="en"][dir="ltr"]')).toBeVisible();
    await expect(preview.locator('p[lang="ar"][dir="rtl"]')).toBeVisible();
    expect(await page.evaluate(()=> (window as unknown as {clipboardAttack?:number}).clipboardAttack)).toBeUndefined();
    // Unsupported Office equation objects must not be flattened to a false number.
    expect(await pasteHtml(stem,'<p class="MsoNormal"><m:oMath><m:f><m:num><m:r><m:t>5</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f></m:oMath></p>','5/2')).toBe(true);
    await expect(stem).toHaveValue('5/2');
    // Restore the genuinely pasted rich question for real persistence.
    await pasteHtml(stem,WORD.replace('Compute <math',`Compute ${width} <math`),'احسب ٢٥ و25\nCompute 25/5');
    await expect(preview.locator('table')).toBeVisible();
    await expect(preview.locator('b,strong')).toHaveText('احسب');
    await expect(preview.locator('p[lang="en"][dir="ltr"]')).toBeVisible();
    await expect(preview.locator('p[lang="ar"][dir="rtl"]')).toBeVisible();
    await page.getByLabel('اتجاه الرياضيات الافتراضي').selectOption('ltr');
    await expect(preview.locator('.katex').first()).toBeVisible();
    await page.getByLabel('اتجاه الرياضيات الافتراضي').selectOption('rtl');
    await expect(preview.locator('.almeaa-rtl-math').first()).toBeVisible();
    await page.getByLabel('حروف الاختيارات الافتراضية').selectOption('latin');
    for(const [i,v] of ['','٥','6','٧'].entries()) await page.getByLabel('نص الخيار '+(i+1)).fill(v);
    const second=page.getByLabel('نص الخيار 2');
    await second.fill('قبل بعد');
    expect(await pasteHtml(second,'<em>٥</em>','٥',[4,4])).toBe(true);
    await expect(second).toHaveValue('قبل <em>٥</em>بعد');
    await pasteHtml(second,'<b>٥</b>','٥');
    await expect(second).toHaveValue('<b>٥</b>');
    const first=page.getByLabel('نص الخيار 1');
    await first.focus();
    await page.getByRole('button',{name:'محرر معادلات (KaTeX)'}).click();
    await page.locator('#latex-code').fill('\\sqrt{16}');
    await page.getByRole('button',{name:'إدراج على السبورة'}).click();
    await expect(first).toHaveValue('$\\sqrt{16}$');
    await expect(preview.getByRole('list',{name:'خيارات السؤال'})).toContainText('A');
    await page.getByLabel('حروف الاختيارات الافتراضية').selectOption('arabic');
    await expect(preview.getByRole('list',{name:'خيارات السؤال'})).toContainText('أ');
    await page.getByLabel('الإجابة الصحيحة 2').check();
    await page.getByLabel('شرح السؤال الجديد').fill('الناتج ٥؛ $\\frac{25}{5}=5$');
    await page.getByLabel('كود السؤال الجديد').fill('QFRICH-AUDIT-'+Date.now());
    await page.screenshot({path:testInfo.outputPath('rich-preview.png'),fullPage:true});
    const result=page.waitForResponse(r=>r.url().endsWith('/api/v1/questions')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'حفظ السؤال كمسودة'}).click();
    const response=await result; expect(response.status()).toBe(201);
    const q=(await response.json()).question;
    const readback=await page.request.get('/api/v1/questions/'+q.id+'/staff');expect(readback.status()).toBe(200);
    const saved=(await readback.json()).question;
    expect(saved.version.text).toContain('<table');
    expect(saved.version.text).toMatch(/<(b|strong)>احسب<\/(b|strong)>/);
    expect(saved.version.text).toContain('dir="rtl"');
    expect(saved.version.text).toContain('٢٥');
    expect(saved.options[0].text).toBe('$\\sqrt{16}$');
    expect(saved.options[1].text).toBe('<b>٥</b>');
    expect(saved.version.correctOptionIndex).toBe(1);
    expect(saved.version.sourceMeta.learnerPresentation.mathDirection).toBe('rtl');
    const student=await browser.newPage({baseURL,viewport:{width,height}});
    await student.goto('/login',{waitUntil:'domcontentloaded'});
    await student.locator('#smart-login-input').fill(process.env.QF7_STUDENT_EMAIL!);
    await student.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
    const studentLogin=student.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
    await student.locator('#smart-login-submit').click();
    expect((await studentLogin).status()).toBe(200);
    expect((await student.request.get('/api/v1/questions/'+q.id)).status()).toBe(404);
    const send=page.waitForResponse(r=>r.url().endsWith('/workflow')&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'إرسال للمراجعة',exact:true}).click();
    expect((await send).status()).toBe(200);
    const approve=page.waitForResponse(r=>r.url().endsWith('/workflow')&&r.request().method()==='PATCH');
    await page.getByRole('button',{name:'اعتماد',exact:true}).last().click();
    expect((await approve).status()).toBe(200);
    const learner=await student.request.get('/api/v1/questions/'+q.id);expect(learner.status()).toBe(200);
    const learnerQuestion=(await learner.json()).question;
    expect(learnerQuestion.text).toBe(saved.version.text);
    expect(learnerQuestion.options[0].text).toBe('$\\sqrt{16}$');
    expect(learnerQuestion.options[1].text).toBe('<b>٥</b>');
    expect(learnerQuestion).not.toHaveProperty('correctOptionIndex');
    expect(learnerQuestion).not.toHaveProperty('explanation');
    await student.close();
    console.log('RICH_SAVED_ACTUAL',JSON.stringify({text:saved.version.text,options:saved.options.map((o:any)=>o.text),presentation:saved.version.sourceMeta.learnerPresentation,status:saved.workflowStatus}));
  });
  test('figure edits preserve or break geometry and Arabic numeral input',async({page},testInfo)=>{
    await login(page);
    const library=page.getByTestId('question-figure-library');
    await library.locator('summary').first().click();
    const axes=library.locator('article').filter({hasText:'محاور إحداثية'});
    await axes.locator('details summary').click();
    const x=axes.getByLabel('تعديل محاور إحداثية: إحداثي س');
    await expect(x).toHaveValue('3');
    await x.fill('١');
    const arabicX=await x.inputValue();
    expect(arabicX).toBe('١');
    const diagram=await axes.locator('img').evaluate(img=>{
      const svg=decodeURIComponent((img.getAttribute('src')||'').split(',')[1]);
      const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
      const point=Array.from(doc.querySelectorAll('circle')).at(-1)!;
      const line=doc.querySelector('line[stroke="#2563eb"]')!;
      return {point:[point.getAttribute('cx'),point.getAttribute('cy')],end:[line.getAttribute('x2'),line.getAttribute('y2')],svg};
    });
    expect(diagram.point).toEqual(diagram.end);
    await axes.getByLabel('تعديل محاور إحداثية: إحداثي ص').fill('0');
    await x.fill('0');
    await expect(axes.getByRole('alert')).toBeVisible();
    await expect(axes.getByRole('button',{name:'إدراج رسم محاور إحداثية'})).toBeDisabled();
    await x.fill('١');
    await expect(axes.getByRole('alert')).toHaveCount(0);
    console.log('FIGURE_COORDINATE_ACTUAL',JSON.stringify({arabicInputRetained:arabicX,point:diagram.point,segmentEnd:diagram.end}));
    await page.screenshot({path:testInfo.outputPath('figure-detached-endpoint.png'),fullPage:true});
    const line=library.locator('article').filter({hasText:'خط أعداد'});
    await line.locator('details summary').click();
    await line.getByLabel('تعديل خط أعداد: الحد الأدنى').fill('7');
    await expect(page.getByTestId('question-authoring-panel')).toBeVisible();
    await expect(line.getByRole('alert')).toBeVisible();
    await expect(line.getByRole('button',{name:'إدراج رسم خط أعداد'})).toBeDisabled();
    await line.getByLabel('تعديل خط أعداد: الحد الأدنى').fill('-۲');
    await expect(line.getByRole('alert')).toHaveCount(0);
    await expect(line.getByRole('button',{name:'إدراج رسم خط أعداد'})).toBeEnabled();
    const circle=library.locator('article').filter({hasText:'دائرة وقطاع'});
    await circle.locator('details summary').click();
    await circle.getByLabel('تعديل دائرة وقطاع: نصف القطر').fill('٦ سم');
    const circleSvg=await circle.locator('img').evaluate(img=>decodeURIComponent((img.getAttribute('src')||'').split(',')[1]));
    expect(circleSvg).toContain('٦ سم');
    await page.screenshot({path:testInfo.outputPath('figure-corrected-preview.png'),fullPage:true});
    if (process.env.QF9_LOCAL_MEDIA==='1') {
      for (const name of ['E2E_API_TARGET','PLAYWRIGHT_BASE_URL','QF9_LOCAL_MEDIA_URL']) {
        expect(new URL(process.env[name]!).hostname).toBe('127.0.0.1');
      }
      await page.route('**/*', async route => {
        const target=new URL(route.request().url());
        return ['http:','https:'].includes(target.protocol) && target.hostname!=='127.0.0.1'
          ? route.abort('blockedbyclient') : route.continue();
      });
      await page.getByLabel('كود السؤال الجديد').fill('QFRICHFIG-'+Date.now());
      const completed=page.waitForResponse(r=>/question-figures\/.+\/1$/.test(r.url())&&r.request().method()==='PUT');
      await circle.getByRole('button',{name:'إدراج رسم دائرة وقطاع'}).click();
      const media=await completed;expect(media.status()).toBe(200);
      expect((await media.json()).asset.status).toBe('active');
      await expect(page.getByTestId('question-draft-preview').locator('img')).toBeVisible();
      await page.screenshot({path:testInfo.outputPath('figure-inserted-preview.png'),fullPage:true});
    }
  });
});
