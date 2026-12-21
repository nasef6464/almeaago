#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const baseUrl = process.env.QF8_BASE_URL || 'http://127.0.0.1:8080';
const email = process.env.QF8_ADMIN_EMAIL;
const password = process.env.QF8_PASSWORD;
const scales = (process.env.QF8_SCALES || '100,1000,10000').split(',').map((value) => Number(value.trim()));
const outputPath = resolve(process.env.QF8_OUT || 'docs/migration/evidence/qf8-acceptance-20261221/benchmark-result.json');
if (!email || !password) throw new Error('QF8_ADMIN_EMAIL and QF8_PASSWORD are required');
if (!scales.length || scales.some((scale) => !Number.isInteger(scale) || scale < 100 || scale > 100000 || scale % 100 !== 0)) {
  throw new Error('QF8_SCALES must be comma-separated multiples of 100 (100..100000)');
}

let requests = 0;
async function call(pathname, init = {}) {
  requests += 1;
  const response = await fetch(baseUrl + pathname, init);
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body, headers: response.headers };
}
const pct = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index] * 10) / 10;
};
const stats = (values) => ({ count: values.length, p50: pct(values, 50), p95: pct(values, 95), max: Math.round(Math.max(...values) * 10) / 10 });

const login = await call('/api/v1/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
});
if (login.status !== 200) throw new Error('login failed: ' + login.status);
const cookie = login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
const csrfResponse = await call('/api/v1/auth/csrf', { headers: { cookie } });
if (csrfResponse.status !== 200) throw new Error('csrf failed: ' + csrfResponse.status);
const csrf = csrfResponse.body.csrfToken;
const bootstrapResponse = await call('/api/v1/taxonomy/admin/bootstrap', { headers: { cookie } });
if (bootstrapResponse.status !== 200) throw new Error('admin bootstrap failed: ' + bootstrapResponse.status);
const bootstrap = bootstrapResponse.body;
const pathRow = bootstrap.paths.find((row) => row.status === 'active' && bootstrap.subjects.some((subject) => subject.status === 'active' && subject.pathId === row.id && bootstrap.skills.some((skill) => skill.status === 'active' && skill.subjectId === subject.id)));
const subject = pathRow && bootstrap.subjects.find((row) => row.status === 'active' && row.pathId === pathRow.id && bootstrap.skills.some((skill) => skill.status === 'active' && skill.subjectId === row.id));
const skill = subject && bootstrap.skills.find((row) => row.status === 'active' && row.subjectId === subject.id);
if (!pathRow || !subject || !skill) throw new Error('No active path/subject/skill in taxonomy');

const runTag = Date.now().toString(36).toUpperCase().slice(-4);
const documentCode = 'QF8P' + runTag;
const headers = { 'Content-Type': 'application/json', cookie, 'X-CSRF-Token': csrf };
let nextQuestionNumber = 1;
let nextBatchNumber = 1;
const results = [];

for (const scale of scales) {
  const batches = scale / 100;
  const dryMs = [];
  const writeMs = [];
  const started = performance.now();
  let inserted = 0;
  for (let batchIndex = 0; batchIndex < batches; batchIndex += 1) {
    const items = [];
    for (let offset = 0; offset < 100; offset += 1) {
      const qn = nextQuestionNumber++;
      const q = String(qn).padStart(2, '0');
      items.push({
        questionCode: 'QF8PERF-' + documentCode + '-P001-Q' + q,
        version: {
          pathId: pathRow.id, subjectId: subject.id, type: 'mcq', difficulty: 'medium',
          text: 'ما ناتج ' + qn + ' + 1؟', optionsEmbeddedInImage: false, correctOptionIndex: 1,
          options: [{ text: String(qn), assetId: '' }, { text: String(qn + 1), assetId: '' }, { text: String(qn + 2), assetId: '' }],
          explanation: 'اختبار أداء اصطناعي', skillLinks: [{ skillId: skill.id, relationType: 'main' }],
          sourceMeta: { documentCode, sourceItemId: documentCode + '-' + qn, printedPageNumber: 1, printedQuestionNumber: qn },
        },
      });
    }
    const batchId = 'QF8-' + runTag + '-' + String(nextBatchNumber++).padStart(3, '0');
    let t = performance.now();
    const dry = await call('/api/v1/questions/import-batches', { method: 'POST', headers, body: JSON.stringify({ batchId, dryRun: true, taxonomySnapshot: bootstrap.snapshot, items }) });
    dryMs.push(performance.now() - t);
    if (dry.status !== 200 || dry.body?.status !== 'PASS') throw new Error('dry-run failed for ' + batchId + ': ' + dry.status + ' ' + JSON.stringify(dry.body).slice(0, 500));
    t = performance.now();
    const write = await call('/api/v1/questions/import-batches', { method: 'POST', headers, body: JSON.stringify({ batchId, dryRun: false, taxonomySnapshot: bootstrap.snapshot, items }) });
    writeMs.push(performance.now() - t);
    if (write.status !== 201 || write.body?.status !== 'IMPORTED') throw new Error('write failed for ' + batchId + ': ' + write.status + ' ' + JSON.stringify(write.body).slice(0, 500));
    inserted += write.body.inserted;
  }
  const totalWallMs = performance.now() - started;
  const readMs = [];
  for (let i = 0; i < 5; i += 1) {
    const t = performance.now();
    const read = await call('/api/v1/questions?page=1&limit=50', { headers: { cookie } });
    readMs.push(performance.now() - t);
    if (read.status !== 200) throw new Error('question list failed: ' + read.status);
  }
  results.push({ scale, inserted, batches, totalWallMs: Math.round(totalWallMs), throughputPerSec: Math.round(scale / (totalWallMs / 1000)), dryRunMs: stats(dryMs), writeMs: stats(writeMs), perBatchWallMs: Math.round(totalWallMs / batches), readFirstPageMs: stats(readMs) });
  console.log(JSON.stringify({ scale, inserted, totalWallMs: Math.round(totalWallMs), dryRunP95: results.at(-1).dryRunMs.p95, writeP95: results.at(-1).writeMs.p95 }));
}

const output = {
  benchmark: 'qf8-import-benchmark-v1', measuredAt: new Date().toISOString(), baseUrl, runTag,
  environment: 'local isolated Go API + PostgreSQL + Redis; synthetic fixture data only',
  taxonomySnapshot: bootstrap.snapshot, pathId: pathRow.id, subjectId: subject.id, skillId: skill.id,
  totalRequests: requests, totalInserted: results.reduce((sum, row) => sum + row.inserted, 0), results,
};
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(output, null, 2) + '\n');
console.log('saved ' + outputPath);
