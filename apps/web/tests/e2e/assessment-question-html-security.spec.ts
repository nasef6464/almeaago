import { expect, test } from '@playwright/test';

test('question markup is sanitized while formatting and blanks remain visible', async ({page}) => {
  await page.route('**/api/v1/auth/me', r => r.fulfill({json:{user:{id:'s1',name:'طالب',email:'s@example.invalid',role:'student',roles:['student'],status:'active'}}}));
  await page.route('**/api/v1/auth/csrf', r => r.fulfill({json:{csrfToken:'csrf'}}));
  await page.route('**/api/v1/assessments/a1/attempts', r => r.fulfill({json:{attempt:{id:'a',assessmentId:'a1',assessmentVersion:1,attemptNumber:1,status:'in_progress',title:'اختبار',startedAt:new Date().toISOString(),expiresAt:null,showProgressBar:true,allowQuestionReview:true,questions:[{id:'q',version:1,sectionId:'',sortOrder:0,points:1,type:'mcq',text:'<strong>اختر</strong> .... <svg onload="window.questionAttack=1"></svg><a href="javascript:window.questionAttack=2">الرابط</a>',imageAssetId:'',imageUrl:'',imageAlt:'',optionsEmbeddedInImage:false,passage:'',options:[{index:0,text:'نعم',assetId:''},{index:1,text:'لا',assetId:''}]}],answers:[]}}}));
  await page.goto('/assessments/a1/start',{waitUntil:'domcontentloaded'});
  await expect(page.locator('h2 strong')).toHaveText('اختر');
  await expect(page.locator('h2 .question-blank')).toHaveText('....');
  await expect(page.locator('h2 svg[onload], h2 a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).questionAttack)).toBeUndefined();
});

test('shared rich question rendering removes executable markup and keeps math', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-html-safety.html',{waitUntil:'domcontentloaded'});
  const result=page.getByTestId('normalized');
  await expect(result.locator('strong')).toHaveText('سؤال');
  await expect(result.locator('.question-blank')).toBeVisible();
  await expect(result.locator('.katex')).toHaveCount(1);
  await expect(result.locator('svg[onload], a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).sharedAttack)).toBeUndefined();
});

test('shared renderer supports backslash delimiters and slash fractions while preserving MathML semantics', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-math-render.html',{waitUntil:'domcontentloaded'});
  const delimited=page.getByTestId('delimited');
  await expect(delimited.locator('.katex')).toHaveCount(2);
  await expect(delimited.locator('.katex-display')).toHaveCount(1);
  await expect(delimited.locator('math annotation')).toHaveCount(2);
  await expect(delimited.locator('math annotation').first()).toHaveText('\\frac{1}{2}');
  expect(await delimited.evaluate(el => el.innerText)).not.toMatch(/\\frac|\\sqrt/);

  const slash=page.getByTestId('slash');
  await expect(slash.locator('.katex')).toHaveCount(2);
  await expect(slash.locator('mfrac')).toHaveCount(2);

  const decimal=page.getByTestId('decimal-date');
  await expect(decimal.locator('.katex')).toHaveCount(0);
  await expect(decimal).toContainText('5/2.5');
  await expect(decimal).toContainText('12/5/2026');

  const stored=page.getByTestId('stored-math');
  await expect(stored.locator('.katex')).toHaveCount(1);
  await expect(stored.locator('annotation')).toHaveText('x');
});

test('shared renderer strips styling/script paths and never decodes tags twice', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-math-render.html',{waitUntil:'domcontentloaded'});
  const sanitized=page.getByTestId('sanitized');
  await expect(sanitized.locator('strong')).toHaveText('سؤال');
  await expect(sanitized.locator('.katex')).toHaveCount(1);
  await expect(sanitized.locator('script')).toHaveCount(0);
  await expect(sanitized.locator('[onmouseover]')).toHaveCount(0);
  await expect(sanitized.locator('span[style="color:red"]')).toHaveCount(0);
  await expect(sanitized.locator('a[href^="javascript:"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).mathAttack)).toBeUndefined();

  const entity=page.getByTestId('entity');
  await expect(entity.locator('img')).toHaveCount(0);
  await expect(entity).toContainText('<img src=x onerror=window.mathAttack=4>');
});


test('comparison text and pmatrix survive HTML parsing without truncating math', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-math-render.html',{waitUntil:'domcontentloaded'});
  const plain=page.getByTestId('plain-compare');
  await expect(plain).toHaveText("إذا كان س < 5 و س > 2");
  const comparison=page.getByTestId('math-compare');
  await expect(comparison.locator('.katex')).toHaveCount(2);
  await expect(comparison.locator('math annotation')).toHaveText(["a<b","c>d"]);
  const pmatrix=page.getByTestId('matrix');
  await expect(pmatrix.locator('.katex')).toHaveCount(1);
  await expect(pmatrix.locator('math annotation')).toHaveText("\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}");
});

test('script, error handlers and javascript URLs inside math stay inert text', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-math-render.html',{waitUntil:'domcontentloaded'});
  await expect(page.getByTestId('math-script').locator('script')).toHaveCount(0);
  await expect(page.getByTestId('math-image').locator('img')).toHaveCount(0);
  await expect(page.getByTestId('math-link').locator('a[href^="javascript:"]')).toHaveCount(0);
  await expect(page.locator('[onerror]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).mathAttack)).toBeUndefined();
});


test('Go-stored entities round-trip to clean KaTeX without double-escaping', async ({page}) => {
  await page.goto('/tests/e2e/fixtures/question-math-render.html',{waitUntil:'domcontentloaded'});
  const compare=page.getByTestId('stored-compare');
  await expect(compare.locator('.katex')).toHaveCount(2);
  await expect(compare.locator('math annotation')).toHaveText(["a<b","c>d"]);
  const matrix=page.getByTestId('stored-matrix');
  await expect(matrix.locator('.katex')).toHaveCount(1);
  await expect(matrix.locator('math annotation')).toHaveText(["\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}"]);
  await expect(matrix).not.toContainText('amp;');
  const script=page.getByTestId('stored-math-script');
  await expect(script.locator('script')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).mathAttack)).toBeUndefined();
});
