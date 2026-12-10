// Generates public/sitemap.xml before the build.
// Static public pages + one URL per public course (from the public API).
// Never fails the build: on any API error it keeps the static pages only.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const SITE = (process.env.SITE_URL || 'https://almeaago.vercel.app').replace(/\/$/, '');
const API = process.env.SITEMAP_API_URL; // Opt in: local/CI builds must not depend on production.
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sitemap.xml');

const staticPages = [
  ['/', 'weekly', '1.0'],
  ['/courses', 'daily', '0.9'],
  ['/mock-exams', 'weekly', '0.9'],
  ['/pricing', 'monthly', '0.7'],
  ['/for-schools', 'monthly', '0.7'],
  ['/blog', 'weekly', '0.6'],
  ['/about', 'yearly', '0.4'],
  ['/faq', 'monthly', '0.4'],
  ['/contact', 'yearly', '0.4'],
  ['/terms', 'yearly', '0.2'],
  ['/privacy', 'yearly', '0.2'],
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function publicCourseIds(api, fetcher) {
  if (!api) return [];
  try {
    const res = await fetcher(new URL('/api/v1/courses/public?limit=100', api), {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!Array.isArray(body?.items)) throw new Error('unexpected catalog response');
    return [...new Set(body.items.slice(0, 100)
      .map((item) => item?.id)
      .filter((id) => typeof id === 'string' && uuid.test(id))
      .map((id) => id.toLowerCase()))];
  } catch {
    console.warn('[sitemap] public courses unavailable; static pages only');
    return [];
  }
}

export async function generateSitemap(site, api, fetcher = fetch) {
  const origin = new URL(site).origin;
  const urls = staticPages.map(([path]) => origin + path);
  for (const id of await publicCourseIds(api, fetcher)) urls.push(`${origin}/course/${id}`);
  // A build date is not evidence of a page update. Do not fabricate lastmod.
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map((url) => `  <url><loc>${esc(url)}</loc></url>`).join('\n')
    + '\n</urlset>\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(out, await generateSitemap(SITE, API));
}
