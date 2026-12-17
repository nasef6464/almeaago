import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

// Baseline measured from the built initial HTML entry on 2026-12-17.
const BUDGET = { totalGzip: 360_000, entryJsGzip: 300_000, cssGzip: 45_000 };
const dist = resolve(process.argv[2] || 'dist');
const indexPath = join(dist, 'index.html');
if (!existsSync(indexPath)) {
  console.error(`bundle-budget: ${indexPath} not found; run npm run build first`);
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"?]+\.(?:js|css))"/g)].map((m) => m[1]))];
const entry = /<script\b[^>]*\bsrc="(\/assets\/[^"?]+\.js)"/.exec(html)?.[1];
const css = assets.filter((a) => a.endsWith('.css'));
if (!entry || assets.length === 0 || css.length === 0) {
  console.error('bundle-budget: no entry JS/CSS assets found in index.html');
  process.exit(1);
}
const rows = assets.map((asset) => {
  const path = join(dist, asset);
  if (!existsSync(path)) { console.error(`bundle-budget: missing ${path}`); process.exit(1); }
  const raw = readFileSync(path);
  return { asset, raw: raw.length, gzip: gzipSync(raw, { level: 9 }).length };
});
const totalGzip = rows.reduce((sum, row) => sum + row.gzip, 0);
const entryGzip = rows.find((row) => row.asset === entry)?.gzip ?? 0;
const cssGzip = rows.filter((row) => row.asset.endsWith('.css')).reduce((sum, row) => sum + row.gzip, 0);
for (const row of rows) console.log(`${row.asset}\t${row.raw} B raw\t${row.gzip} B gzip`);
console.log(`bundle-budget: entry=${entryGzip} total=${totalGzip} css=${cssGzip} (budget ${BUDGET.entryJsGzip}/${BUDGET.totalGzip}/${BUDGET.cssGzip})`);
const failures = [];
if (entryGzip > BUDGET.entryJsGzip) failures.push(`entry JS gzip ${entryGzip} > ${BUDGET.entryJsGzip}`);
if (totalGzip > BUDGET.totalGzip) failures.push(`initial total gzip ${totalGzip} > ${BUDGET.totalGzip}`);
if (cssGzip > BUDGET.cssGzip) failures.push(`initial CSS gzip ${cssGzip} > ${BUDGET.cssGzip}`);
if (failures.length) {
  console.error('bundle-budget FAILED: ' + failures.join('; '));
  process.exit(1);
}
console.log('bundle-budget PASS');
