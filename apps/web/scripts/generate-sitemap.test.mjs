import assert from 'node:assert/strict';
import test from 'node:test';
import { generateSitemap } from './generate-sitemap.mjs';

const site = 'https://example.test';
const api = 'http://127.0.0.1:4000';
const id = '12345678-1234-1234-1234-123456789abc';

test('default sitemap is deterministic and does not call a remote API', async () => {
  const xml = await generateSitemap(site, undefined, () => assert.fail('unexpected network'));
  assert.ok(xml.includes(`<loc>${site}/courses</loc>`));
  assert.ok(!xml.includes('lastmod'));
});

test('public course URLs are bounded, valid and unique; API failure preserves static URLs', async () => {
  const local = await generateSitemap(site);
  const xml = await generateSitemap(site, api, async (url) => {
    assert.equal(url.href, `${api}/api/v1/courses/public?limit=100`);
    return Response.json({ items: [{ id }, { id: id.toUpperCase() }, { id: '-'.repeat(36) }, null] });
  });
  assert.equal(xml.split(`/course/${id}`).length, 2);
  assert.ok(!xml.includes('-'.repeat(36)));
  assert.equal(await generateSitemap(site, api, async () => new Response('', { status: 503 })), local);
});
