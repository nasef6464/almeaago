import { expect, test } from '@playwright/test';

// Read the generated PDF back with the project's own pdfjs-dist. Arabic glyphs
// extract as presentation forms, so content proof uses unique Latin/digit
// markers plus DOM assertions for the Arabic copy.
async function pdfProof(buffer: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((item: any) => item.str).join(' ') + ' ';
  }
  return { pages: doc.numPages, compact: text.replace(/\s+/g, '') };
}

const longStudent = 'CERTSTUDENTMARKER' + 'X'.repeat(70);
const longCourse = 'CERTCOURSEMARKER' + 'Y'.repeat(70);

test('course certificate prints through the unified sheet with no official claim at 390 and 1440', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.route('**/api/v1/learning-progress/certificates/*', route =>
    route.fulfill({ json: { certificate: {
      verificationCode: 'CERT-CODE-42', courseName: longCourse, studentName: longStudent,
      completionPercentage: 100, issuedAt: '2026-11-01T12:00:00Z',
    } } }));

  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/certificate/CERT-CODE-42', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: longStudent })).toBeVisible();
    // No official/government claim anywhere on the page; the platform-record
    // disclaimer is part of the printed document itself.
    await expect(page.locator('body')).not.toContainText('موثقة رسمياً');
    await expect(page.locator('body')).not.toContainText('طباعة الشهادة الرسمية');
    await expect(page.locator('body')).not.toContainText('السجل الرسمي');
    await expect(page.locator('body')).not.toContainText('إنجاز معتمدة');
    const sheet = page.locator('#course-certificate-print');
    await expect(sheet).toHaveCount(1);
    await expect(sheet).toContainText('ليست شهادة رسمية من جهة حكومية');
    await expect(sheet).toContainText(longStudent);
    await expect(sheet).toContainText('CERT-CODE-42');
    await expect(page.getByRole('button', { name: 'طباعة الشهادة', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

    if (width === 1440) await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.emulateMedia({ media: 'print' });
    await expect(sheet).toBeVisible();
    // Designed light document surface survives dark mode on paper.
    await expect(sheet.locator('> div')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    // Computed colors equal the light design at 390 (light) and 1440 (dark):
    // the dark theme remaps amber-900/indigo-50 to pale tints that would wash
    // out on the restored white paper if the print sheet did not restore them.
    const qrText = sheet.getByText('امسح الكود بكاميرا الجوال للتحقق الفوري', { exact: true });
    await expect(qrText).toHaveCSS('color', 'rgb(120, 53, 15)'); // amber-900
    await expect(sheet.locator('aside')).toHaveCSS('background-color', 'rgba(255, 251, 235, 0.5)'); // amber-50/50
    await expect(sheet.locator('aside')).toHaveCSS('border-color', 'rgb(253, 230, 138)'); // amber-200
    await expect(sheet.locator('aside > div')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    const qrFills = await sheet.locator('aside svg path').evaluateAll(els => els.map(el => getComputedStyle(el).fill));
    expect(qrFills).toContain('rgb(30, 41, 59)'); // QR modules
    expect(qrFills).toContain('rgb(255, 255, 255)'); // QR background
    await expect(sheet.getByText('CERT-CODE-42', { exact: true })).toHaveCSS('background-color', 'rgb(238, 242, 255)'); // indigo-50
    await expect(sheet.getByText(/ليست شهادة رسمية من جهة حكومية/)).toHaveCSS('color', 'rgb(100, 116, 139)'); // slate-500
    // Only the unified sheet prints: every other body child is display:none.
    const othersVisible = await page.evaluate(() =>
      Array.from(document.body.children)
        .filter(el => el.id !== 'course-certificate-print')
        .filter(el => getComputedStyle(el).display !== 'none').length);
    expect(othersVisible).toBe(0);
    // Action buttons never reach paper.
    await expect(sheet.locator('button:visible')).toHaveCount(0);
    const proof = await pdfProof(await page.pdf({
      path: testInfo.outputPath(`course-certificate-${width}.pdf`),
      format: 'A4', preferCSSPageSize: true, printBackground: true,
    }));
    expect(proof.pages).toBe(1);
    expect(proof.compact).toContain('CERTSTUDENTMARKER');
    expect(proof.compact).toContain('CERT-CODE-42');
    await page.emulateMedia({ media: 'screen' });
  }
});

test('unverified certificate code mounts no print sheet and no print button', async ({ page }) => {
  test.setTimeout(120_000);
  await page.route('**/api/v1/learning-progress/certificates/*', route =>
    route.fulfill({ json: { certificate: {
      verificationCode: 'OTHER-CODE', courseName: 'دورة', studentName: 'طالب',
      completionPercentage: 100, issuedAt: '2026-11-01T12:00:00Z',
    } } }));
  await page.goto('/certificate/CERT-CODE-42', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert')).toContainText('تعذر التحقق');
  await expect(page.locator('#course-certificate-print')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /طباعة/ })).toHaveCount(0);
});
