import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const sourceTitle = 'ALMEAA CODAX | Qudrat & Tahsili';
const productionOrigin = 'https://almeaago.vercel.app';
const nonIndexablePages = [
  '/login', '/signup', '/forgot-password', '/reset-password', '/verify-email',
  '/dashboard', '/dashboard/', '/admin-dashboard', '/admin/quiz-gen', '/section/example',
  '/school-teacher-dashboard', '/school-director', '/school-director-dashboard',
  '/instructor-dashboard', '/trainer-dashboard', '/coach-dashboard', '/supervisor-dashboard',
  '/parent-dashboard', '/classroom/join', '/classroom/example/projector',
  '/quiz', '/results', '/assessment-results/example/', '/assessment-attempts/example',
  '/assessment-assignments', '/assessments/example/start', '/my-quizzes', '/my-requests',
  '/reports', '/profile', '/favorites', '/review/practice', '/plan', '/notifications',
  '/achievements', '/cart', '/checkout', '/redeem', '/live-assessment',
  '/barcode-test/example', '/b', '/b/example',
];

test('hosting excludes account pages and assessment links from search indexing', async () => {
  const config = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));
  const rule = config.headers.find(({ headers }: { headers: { key: string; value: string }[] }) =>
    headers.some(({ key, value }) => key === 'X-Robots-Tag' && value === 'noindex, nofollow'));
  expect(rule).toBeDefined();
  const routeGroup = /^\/:scope\(([a-z|-]+)\)\/:path\(\.\*\)\?$/.exec(rule.source);
  expect(routeGroup).not.toBeNull();
  const matches = new RegExp(`^/(${routeGroup![1]})(/.*)?$`);
  for (const path of nonIndexablePages) expect(path).toMatch(matches);
  for (const path of ['/', '/courses', '/mock-exams', '/quizzes', '/schools', '/blog', '/pricing', '/about', '/category/quant', '/api/v1/health', '/dashboard-demo']) {
    expect(path).not.toMatch(matches);
  }
});

test('hosting only rewrites recognised deep links to the React application', async () => {
  const routes = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8')).rewrites;
  expect(routes.filter(({ destination }: { destination: string }) => destination === '/index.html')).toHaveLength(1);
  const shell = routes.find(({ destination }: { destination: string }) => destination === '/index.html');
  const pattern = /^\/\((\(\?:.+\)\/\?)\)$/.exec(shell.source);
  expect(pattern).not.toBeNull();
  const matches = new RegExp(`^/${pattern![1]}$`, 'i');
  const app = await readFile(new URL('../../src/app/App.tsx', import.meta.url), 'utf8');
  const appRoutes = [...app.matchAll(/<Route path="([^"]+)"/g)].map(match => match[1]);
  expect(appRoutes.length).toBeGreaterThan(50);
  for (const path of appRoutes.filter(path => path !== '*' && path !== '/')) {
    const concretePath = path.replace(/:[a-zA-Z]+/g, 'example');
    expect(concretePath).toMatch(matches);
    expect(`${concretePath}/`).toMatch(matches);
  }
  for (const path of [
    '/missing-public-page', '/courses/missing', '/admin-dashboard/missing',
    '/assessment-results/example/missing', '/verify/cert/example/missing',
    '/category/example/topic/extra', '/foo.svg', '/api/v1/health', '/health/ready',
  ]) expect(path).not.toMatch(matches);
  expect(routes).toEqual(expect.arrayContaining([
    expect.objectContaining({ source: '/api/:path*', destination: expect.stringContaining('/api/:path*') }),
    expect.objectContaining({ source: '/health/:path*', destination: expect.stringContaining('/health/:path*') }),
  ]));
});

test('missing pages request no indexing and restore homepage metadata on return', async ({ page }, testInfo) => {
  test.setTimeout(75_000);
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: {} }));
  const robots = page.locator('head meta[name="robots"]');
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/missing-public-page-for-indexing-check', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeVisible();
    await expect(robots).toHaveAttribute('content', 'noindex, follow');
    await expect(page).toHaveTitle('الصفحة غير موجودة | منصة المئة');
    await page.screenshot({ path: testInfo.outputPath(`missing-${width}.png`), animations: 'disabled' });
    await page.getByRole('link', { name: 'العودة للرئيسية' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(robots).toHaveAttribute('content', 'index, follow');
    await expect(page).toHaveTitle('منصة المئة | قدرات وتحصيلي');
  }
});

test('the hosting error document works without the React application', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto('/404.html', { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveTitle('الصفحة غير موجودة | منصة المئة');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.locator('head meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
      await expect(page.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeVisible();
      await expect(page.locator('script')).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`hosting-404-${width}.png`), animations: 'disabled' });
    }
    await page.getByRole('link', { name: 'العودة للرئيسية' }).click();
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await context.close();
  }
});

test('hosting sends the homepage canonical only for the homepage', async () => {
  const config = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));
  const canonicalRules = config.headers.filter(
    ({ headers }: { headers: { key: string }[] }) => headers.some(({ key }) => key.toLowerCase() === 'link'),
  );
  expect(canonicalRules).toEqual([
    { source: '/', headers: [{ key: 'Link', value: `<${productionOrigin}/>; rel="canonical"` }] },
  ]);
});

test('public document restores original SEO, manifest and crawler boundaries at all RTL widths', async ({ page, request }, testInfo) => {
  const manifestResponse = await request.get('/site.webmanifest');
  expect(manifestResponse.status()).toBe(200);
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({
    name: 'ALMEAA CODAX',
    short_name: 'ALMEAA',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    lang: 'ar',
    dir: 'rtl',
  });
  expect(manifest.icons).toContainEqual(expect.objectContaining({
    src: '/images/homepage-hero-boy-platform.webp',
    type: 'image/webp',
  }));
  const imageResponse = await request.get('/images/homepage-hero-boy-platform.webp');
  expect(imageResponse.status()).toBe(200);
  expect(imageResponse.headers()['content-type']).toContain('image/webp');

  const robotsResponse = await request.get('/robots.txt');
  expect(robotsResponse.status()).toBe(200);
  const robots = await robotsResponse.text();
  expect(robots.split(/\r?\n/)).toContain(`Sitemap: ${productionOrigin}/sitemap.xml`);
  const sitemapResponse = await request.get('/sitemap.xml');
  expect(sitemapResponse.status()).toBe(200);
  expect(sitemapResponse.headers()['content-type']).toMatch(/xml/);
  const sitemap = await sitemapResponse.text();
  // generate-sitemap.mjs emits the 10 static public pages (each verified as a
  // registered App.tsx route); public-course URLs only join when SITEMAP_API_URL
  // is opted in, which this harness never sets.
  expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((entry) => entry[1])).toEqual([
    '/', '/courses', '/mock-exams', '/for-schools', '/blog',
    '/about', '/faq', '/contact', '/terms', '/privacy',
  ].map((path) => `${productionOrigin}${path}`));
  expect(robots).toContain('User-agent: *');
  expect(robots).toContain('Allow: /');
  const disallowedPrefixes = [...robots.matchAll(/^Disallow:[ \t]*(\/\S*)/gm)].map(match => match[1]);
  for (const path of nonIndexablePages) {
    expect(disallowedPrefixes.some(prefix => path.startsWith(prefix))).toBe(false);
  }

  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    // Keep the existing Arabic browser title until the shared header/site identity\n    // owner resolves its contract; source Open Graph title is checked below.\n    await expect(page).toHaveTitle(/منصة المئة/);
    const head = await page.evaluate(() => {
      const meta = (selector: string) => document.head.querySelector<HTMLMetaElement>(selector)?.content ?? '';
      return {
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        robots: meta('meta[name="robots"]'),
        locale: meta('meta[property="og:locale"]'),
        type: meta('meta[property="og:type"]'),
        siteName: meta('meta[property="og:site_name"]'),
        ogTitle: meta('meta[property="og:title"]'),
        ogDescription: meta('meta[property="og:description"]'),
        ogImage: meta('meta[property="og:image"]'),
        ogImageAlt: meta('meta[property="og:image:alt"]'),
        twitterCard: meta('meta[name="twitter:card"]'),
        twitterImage: meta('meta[name="twitter:image"]'),
        manifest: document.head.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.getAttribute('href') ?? '',
      };
    });
    expect(head).toMatchObject({
      lang: 'ar',
      dir: 'rtl',
      robots: 'index, follow',
      locale: 'ar_SA',
      type: 'website',
      siteName: 'ALMEAA CODAX',
      ogTitle: sourceTitle,
      ogImageAlt: 'منصة المئة للقدرات والتحصيلي',
      twitterCard: 'summary_large_image',
      manifest: '/site.webmanifest',
    });
    expect(head.ogDescription.length).toBeGreaterThan(10);
    const socialImage = `${productionOrigin}/images/homepage-hero-boy-platform.webp`;
    expect(head.ogImage).toBe(socialImage);
    expect(head.twitterImage).toBe(socialImage);
    await testInfo.attach(`public-document-${width}`, {
      body: await page.screenshot({ animations: 'disabled' }),
      contentType: 'image/png',
    });
  }
});

test('bare /b barcode link opens directly and survives reload at all RTL widths', async ({ page }) => {
  test.setTimeout(75_000);
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: {} }));
  for (const [width, height] of [[390, 844], [820, 1180], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/b', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/b$/);
    await expect(page.getByRole('heading', { name: 'اختبار باركود / عام' })).toBeVisible();
    await expect(page.getByLabel('رمز الاختبار')).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/b$/);
    await expect(page.getByRole('heading', { name: 'اختبار باركود / عام' })).toBeVisible();
    await expect(page.getByLabel('رمز الاختبار')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
