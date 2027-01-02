import { expect, test, type Page, type Route } from '@playwright/test';

// R3: Ctrl+P on a unified print route must print only the A4 sheet — never
// the dashboard shell, navigation, filters, or buttons — with long text
// unclipped and table headers repeated on every page. page.pdf() runs the
// same print pipeline as Ctrl+P; the PDF is read back with pdfjs-dist.
// Arabic glyphs extract as presentation forms, so content proof uses unique
// Latin/digit markers plus DOM assertions for the Arabic copy.
async function pdfProof(buffer: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: string[] = [];
  let width = 0;
  let height = 0;
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    width = viewport.width;
    height = viewport.height;
    const content = await page.getTextContent();
    pages.push(content.items.map((item: any) => item.str).join(' ').replace(/\s+/g, ''));
  }
  return { pages, width, height, compact: pages.join(' ') };
}

const admin = { id: 'admin-1', email: 'admin@example.com', name: 'مدير المنصة', status: 'active', avatarUrl: '', emailVerified: true, role: 'admin', roles: ['admin'] };
const longTitle = 'LONGTITLE' + 'W'.repeat(120) + 'ENDOFTITLE';
const longSkill = 'LONGSKILL' + 'S'.repeat(100) + 'ENDOFSKILL';

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

async function openReports(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => json(route, { user: admin }));
  await page.route('**/api/v1/reports/overview**', (route) => json(route, {
    scope: { kind: 'platform', studentCount: 600, sampledStudentCount: 500, isTruncated: true, limits: { students: 500, results: 2000, attempts: 3000 }, canDetail: true, canExport: true },
    assessment: { resultCount: 2500, sampledResultCount: 2000, resultsTruncated: true, attemptCount: 4000, sampledAttemptCount: 3000, attemptsTruncated: true, averageScore: 76.5, passed: 1200, failed: 800, passRate: 60 },
    weakestSkills: Array.from({ length: 30 }, (_, i) => ({
      skillId: `skill-${i}`, skillName: i === 0 ? longSkill : `SKILLROW${String(i).padStart(2, '0')}`,
      evidenceCount: 5, affectedStudents: 3, mastery: 40,
    })),
  }));
  await page.route('**/api/v1/reports/results?**', (route) => json(route, {
    items: Array.from({ length: 60 }, (_, i) => ({
      attemptId: `attempt-${i}`, studentId: `student-${i}`, studentName: `STUDENTROW${String(i).padStart(2, '0')}`,
      assessmentId: 'assessment-1', assessmentVersion: 1, title: i === 0 ? longTitle : `RESULTROW${String(i).padStart(2, '0')}`,
      pathId: 'path-1', subjectId: 'subject-1', score: 60, passed: true, correctAnswers: 6, wrongAnswers: 4,
      unanswered: 0, timeSpentSeconds: 420, finalizedAt: '2026-09-27T08:00:00Z',
    })),
    page: 1, limit: 60, total: 2600, hasMore: true,
  }));
  await page.goto('/reports');
  await expect(page.getByTestId('report-print-preview-btn')).toBeVisible();
  await expect(page.getByText('RESULTROW59').first()).toBeVisible();
}

for (const dark of [false, true]) {
  test(`Ctrl+P without opening preview prints only the A4 sheet (${dark ? 'dark' : 'light'})`, async ({ page }) => {
    await openReports(page);
    if (dark) await page.locator('html').evaluate((el) => el.classList.add('dark'));
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      // No preview modal is opened: this is the raw Ctrl+P path.
      await expect(page.getByTestId('report-print-preview')).toHaveCount(0);
      await page.emulateMedia({ media: 'print' });
      const paper = page.locator('#professional-report-print');
      await expect(paper).toBeVisible();
      await expect(page.locator('body > :visible')).toHaveCount(1);
      await expect(page.locator('button:visible, input:visible, select:visible, textarea:visible, nav:visible')).toHaveCount(0);
      await expect(paper.locator('thead').first()).toHaveCSS('display', 'table-header-group');
      const pdf = await pdfProof(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
      // A4 at 72dpi, regardless of the screen viewport width.
      expect(Math.abs(pdf.width - 595.28)).toBeLessThan(2);
      expect(Math.abs(pdf.height - 841.89)).toBeLessThan(2);
      expect(pdf.pages.length).toBeGreaterThanOrEqual(3);
      // Long unbroken text is wrapped, not clipped.
      expect(pdf.compact).toContain('ENDOFTITLE');
      expect(pdf.compact).toContain('ENDOFSKILL');
      // First and last rows of both long tables reach paper.
      expect(pdf.compact).toContain('SKILLROW29');
      expect(pdf.compact).toContain('STUDENTROW59');
      expect(pdf.compact).toContain('RESULTROW59');
      // Table headers repeat on continuation pages (Arabic extracts as
      // presentation forms: skills header المهارة/الإتقان and results
      // header التقييم/الطالب/الدرجة each appear on more than one page).
      expect(pdf.pages.filter((t) => t.includes('ﺎﻬﻤﻟانﺎﻘﺗﻹا')).length).toBeGreaterThanOrEqual(2);
      expect(pdf.pages.filter((t) => t.includes('ﻢﻴﻴﻘﺘﻟاﺐﻟﺎﻄﻟاﺔﺟرﺪﻟا')).length).toBeGreaterThanOrEqual(2);
      // Dashboard shell / filters / export buttons never reach paper.
      expect(pdf.compact).not.toContain('REPORTING');
      expect(pdf.compact).not.toContain('CSV');
      expect(pdf.compact).not.toContain('Excel');
      await page.emulateMedia({ media: 'screen' });
    }
  });
}

test('print preview modal still prints the same single sheet', async ({ page }) => {
  await openReports(page);
  await page.getByTestId('report-print-preview-btn').click();
  const preview = page.getByTestId('report-print-preview');
  await expect(preview).toBeVisible();
  await expect(page.locator('#professional-report-print')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#professional-report-print')).toBeVisible();
  await expect(page.locator('body > :visible')).toHaveCount(1);
  await expect(preview).toBeHidden();
  const pdf = await pdfProof(await page.pdf({ printBackground: true, preferCSSPageSize: true }));
  expect(pdf.compact).toContain('ENDOFTITLE');
  expect(pdf.compact).not.toContain('REPORTING');
});
