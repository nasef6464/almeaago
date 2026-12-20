import fs from 'node:fs';
import { expect, test, webkit } from '@playwright/test';

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
] as const;

for (const theme of ['light', 'dark'] as const) {
  for (const viewport of VIEWPORTS) {
    test(`RTL Arabic math renders cleanly with no overflow in ${theme} mode at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const url = theme === 'dark'
        ? '/tests/e2e/fixtures/rtl-arabic-math.html?theme=dark'
        : '/tests/e2e/fixtures/rtl-arabic-math.html';
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('rtl-math-comparison')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);

      const overflow = await page.evaluate(() => ({
        docScroll: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflowingDeterministic: Array.from(document.querySelectorAll('[data-engine="deterministic-rtl"]'))
          .filter((el) => el.scrollWidth > window.innerWidth)
          .map((el) => (el as HTMLElement).dataset.case ?? 'unknown'),
      }));
      expect(overflow.docScroll).toBeLessThanOrEqual(overflow.innerWidth);
      expect(overflow.overflowingDeterministic).toEqual([]);

      // Deterministic radical must open to the left (hook sign on the right side of the radicand).
      const sqrtGeometry = await page.evaluate(() => {
        const host = document.querySelector('[data-engine="deterministic-rtl"][data-case="sqrt"]');
        const sign = host?.querySelector('.almeaa-rtl-sqrt-sign')?.getBoundingClientRect();
        const body = host?.querySelector('.almeaa-rtl-sqrt-body')?.getBoundingClientRect();
        const nthHost = document.querySelector('[data-engine="deterministic-rtl"][data-case="nth-root"]');
        const idx = nthHost?.querySelector('.almeaa-rtl-sqrt-index')?.getBoundingClientRect();
        const nthBody = nthHost?.querySelector('.almeaa-rtl-sqrt-body')?.getBoundingClientRect();
        const fracSqrtHost = document.querySelector('[data-engine="deterministic-rtl"][data-case="sqrt-frac"]');
        const fracSign = fracSqrtHost?.querySelector('.almeaa-rtl-sqrt-sign')?.getBoundingClientRect();
        const fracBody = fracSqrtHost?.querySelector('.almeaa-rtl-sqrt-body')?.getBoundingClientRect();
        return { sign, body, idx, nthBody, fracSign, fracBody };
      });
      expect(sqrtGeometry.sign).toBeTruthy();
      expect(sqrtGeometry.body).toBeTruthy();
      expect(sqrtGeometry.sign!.left).toBeGreaterThanOrEqual(sqrtGeometry.body!.right - 2);
      expect(sqrtGeometry.idx!.left).toBeGreaterThanOrEqual(sqrtGeometry.nthBody!.right - 4);
      expect(sqrtGeometry.fracSign!.height).toBeGreaterThanOrEqual(sqrtGeometry.fracBody!.height * 0.85);

      // Fraction top/bottom stacking & RTL order of compound fractions (1/2 on right, + middle, 1/3 on left).
      const fracGeometry = await page.evaluate(() => {
        const simple = document.querySelector('[data-engine="deterministic-rtl"][data-case="frac-simple-1"]');
        const num = simple?.querySelector('.almeaa-rtl-frac-num')?.getBoundingClientRect();
        const den = simple?.querySelector('.almeaa-rtl-frac-den')?.getBoundingClientRect();
        const compound = document.querySelector('[data-engine="deterministic-rtl"][data-case="frac-compound"]');
        const fracs = compound?.querySelectorAll('.almeaa-rtl-frac') ?? [];
        const op = compound?.querySelector('.almeaa-rtl-op')?.getBoundingClientRect();
        return {
          numText: simple?.querySelector('.almeaa-rtl-frac-num')?.textContent?.trim(),
          denText: simple?.querySelector('.almeaa-rtl-frac-den')?.textContent?.trim(),
          num,
          den,
          firstFrac: fracs[0]?.getBoundingClientRect(),
          secondFrac: fracs[1]?.getBoundingClientRect(),
          op,
        };
      });
      expect(fracGeometry.numText).toBe('5');
      expect(fracGeometry.denText).toBe('3');
      expect(fracGeometry.num!.bottom).toBeLessThanOrEqual(fracGeometry.den!.top + 2);
      expect(fracGeometry.firstFrac!.left).toBeGreaterThanOrEqual(fracGeometry.op!.right - 4);
      expect(fracGeometry.op!.left).toBeGreaterThanOrEqual(fracGeometry.secondFrac!.right - 4);

      // Exponent position in RTL: superscript sits top-left (lower top and left-of-right edge of base).
      const powGeometry = await page.evaluate(() => {
        const host = document.querySelector('[data-engine="deterministic-rtl"][data-case="poly-pow"]');
        const scripts = host?.querySelector('.almeaa-rtl-scripts');
        const base = scripts?.querySelector('.almeaa-rtl-scripts-base')?.getBoundingClientRect();
        const sup = scripts?.querySelector('.almeaa-rtl-sup')?.getBoundingClientRect();
        return { base, sup };
      });
      expect(powGeometry.sup!.top).toBeLessThan(powGeometry.base!.top + powGeometry.base!.height * 0.5);
      expect(powGeometry.sup!.right).toBeLessThanOrEqual(powGeometry.base!.left + 6);

      // Dark mode text contrast color & safety checks (inequalities intact, XSS blocked).
      const safety = await page.evaluate(() => {
        const box = document.querySelector('[data-testid="rtl-math-safety"]') as HTMLElement | null;
        const detColor = getComputedStyle(document.querySelector('[data-engine="deterministic-rtl"] .almeaa-rtl-math')!).color;
        return {
          text: box?.textContent ?? '',
          imgCount: box?.querySelectorAll('img, script').length ?? -1,
          xssFlag: (window as { rtlMathXss?: unknown }).rtlMathXss,
          detColor,
          indicText: document.querySelector('[data-testid="rtl-math-indic"]')?.textContent ?? '',
        };
      });
      expect(safety.imgCount).toBe(0);
      expect(safety.xssFlag).toBeUndefined();
      expect(safety.text).toContain('س < 5 و ص > 2');
      expect(safety.indicText).toContain('٥');
      expect(safety.indicText).toContain('٢٥');
      if (theme === 'dark') {
        expect(safety.detColor).toBe('rgb(249, 250, 251)');
      }
    });
  }
}

test('spike telemetry: compare Native MathML dir=rtl vs Deterministic RTL at 390px in Chromium (and WebKit if installed)', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/tests/e2e/fixtures/rtl-arabic-math.html', { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('rtl-math-comparison')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const metrics = await page.evaluate(() => {
    const readBox = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
    };

    const nativeMathFont = getComputedStyle(document.querySelector('[data-engine="native-mathml"] math')!).fontFamily;
    const detFont = getComputedStyle(document.querySelector('[data-engine="deterministic-rtl"] .almeaa-rtl-math')!).fontFamily;

    const nativeMsqrt = document.querySelector('[data-engine="native-mathml"][data-case="sqrt"] msqrt');
    const nativeMsqrtBox = nativeMsqrt?.getBoundingClientRect();
    const nativeRadicandBox = nativeMsqrt?.firstElementChild?.getBoundingClientRect();
    // Width left-of-radicand vs right-of-radicand reveals which side Chromium placed the radical glyph!
    const nativeLeftGap = nativeMsqrtBox && nativeRadicandBox ? Math.round(nativeRadicandBox.left - nativeMsqrtBox.left) : null;
    const nativeRightGap = nativeMsqrtBox && nativeRadicandBox ? Math.round(nativeMsqrtBox.right - nativeRadicandBox.right) : null;

    const detSqrtSign = readBox('[data-engine="deterministic-rtl"][data-case="sqrt"] .almeaa-rtl-sqrt-sign');
    const detSqrtBody = readBox('[data-engine="deterministic-rtl"][data-case="sqrt"] .almeaa-rtl-sqrt-body');

    const nativeNth = document.querySelector('[data-engine="native-mathml"][data-case="nth-root"] mroot');
    const nativeNthBase = nativeNth?.children[0]?.getBoundingClientRect();
    const nativeNthIndex = nativeNth?.children[1]?.getBoundingClientRect();

    const nativeSup = document.querySelector('[data-engine="native-mathml"][data-case="poly-pow"] msup');
    const nativeSupBase = nativeSup?.children[0]?.getBoundingClientRect();
    const nativeSupExp = nativeSup?.children[1]?.getBoundingClientRect();

    const mixedNative = document.querySelector('[data-engine="native-mathml"][data-case="mixed-bidi"]');
    const mixedDet = document.querySelector('[data-engine="deterministic-rtl"][data-case="mixed-bidi"]');

    return {
      tajawalLoaded: document.fonts.check('16px "Tajawal"'),
      nativeMathFont,
      detFont,
      nativeSqrtHook: { leftGap: nativeLeftGap, rightGap: nativeRightGap },
      detSqrtHook: { signLeft: detSqrtSign?.left, bodyRight: detSqrtBody?.right },
      nativeNthOrder: nativeNthBase && nativeNthIndex
        ? { indexRight: Math.round(nativeNthIndex.right), baseLeft: Math.round(nativeNthBase.left), indexLeft: Math.round(nativeNthIndex.left), baseRight: Math.round(nativeNthBase.right) }
        : null,
      nativeSupSide: nativeSupBase && nativeSupExp
        ? { expRight: Math.round(nativeSupExp.right), baseLeft: Math.round(nativeSupBase.left), expLeft: Math.round(nativeSupExp.left), baseRight: Math.round(nativeSupBase.right) }
        : null,
      mixedOverflow390: {
        nativeScrollWidth: mixedNative?.scrollWidth ?? 0,
        nativeClientWidth: mixedNative?.clientWidth ?? 0,
        detScrollWidth: mixedDet?.scrollWidth ?? 0,
        detClientWidth: mixedDet?.clientWidth ?? 0,
      },
    };
  });

  const webkitPath = webkit.executablePath();
  const webkitAvailable = Boolean(webkitPath && fs.existsSync(webkitPath));
  let webkitInfo = 'unavailable (WebKit binary not installed locally or in CI; Chromium-only workflow)';
  if (webkitAvailable) {
    const browser = await webkit.launch();
    try {
      const wPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await wPage.goto(page.url(), { waitUntil: 'domcontentloaded' });
      await wPage.locator('[data-testid="rtl-math-comparison"]').waitFor();
      await wPage.evaluate(() => document.fonts.ready);
      const wOverflow = await wPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      webkitInfo = `ran (390px no-overflow=${String(wOverflow)})`;
    } finally {
      await browser.close();
    }
  }

  testInfo.annotations.push({ type: 'spike-metrics', description: JSON.stringify({ ...metrics, webkitInfo }) });
  console.log('RTL_MATH_SPIKE_METRICS:', JSON.stringify({ ...metrics, webkitInfo }));
  // Ensure deterministic renderer itself passes key parity metrics in Chromium.
  expect(metrics.tajawalLoaded).toBe(true);
  expect(metrics.mixedOverflow390.detScrollWidth).toBeLessThanOrEqual(metrics.mixedOverflow390.detClientWidth);
  expect(metrics.detSqrtHook.signLeft!).toBeGreaterThanOrEqual((metrics.detSqrtHook.bodyRight ?? 0) - 2);
});
