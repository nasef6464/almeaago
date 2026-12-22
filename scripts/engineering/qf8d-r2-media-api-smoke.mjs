#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const base = process.env.QF8D_BASE_URL || 'http://127.0.0.1:8080';
const email = process.env.QF8D_ADMIN_EMAIL;
const password = process.env.QF8D_PASSWORD;
const questionCode = process.env.QF8D_QUESTION_CODE;
const evidencePath = process.env.QF8D_EVIDENCE || 'r2-media-api-smoke.json';
if (!email || !password || !questionCode) throw new Error('QF8D_ADMIN_EMAIL, QF8D_PASSWORD, QF8D_QUESTION_CODE are required');

let cookie = '';
let csrf = '';
async function call(path, init = {}) {
  const headers = new Headers(init.headers || {});
  if (cookie && !headers.has('cookie')) headers.set('cookie', cookie);
  const response = await fetch(base + path, { ...init, headers });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body, text };
}
async function getCsrf() {
  if (csrf) return csrf;
  const response = await call('/api/v1/auth/csrf', { headers: { cookie } });
  if (response.status !== 200 || !response.body?.csrfToken) throw new Error('csrf failed: ' + response.status);
  csrf = response.body.csrfToken;
  return csrf;
}
function expectJson(response, status, label) {
  if (response.status !== status) throw new Error(label + ' failed: HTTP ' + response.status + ' ' + String(response.text || '').slice(0, 250));
  return response.body;
}

const login = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
if (login.status !== 200) throw new Error('login failed: HTTP ' + login.status);
cookie = login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');

const payload = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63600000000200015e2d9b0000000049454e44ae426082', 'hex');
const sha256 = createHash('sha256').update(payload).digest('hex');
const csrfToken = await getCsrf();
const presign = expectJson(await call('/api/v1/media/uploads/presign', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
  body: JSON.stringify({ kind: 'question_image', questionCode, sha256, mimeType: 'image/png', sizeBytes: payload.length }),
}), 200, 'presign');
if (!presign.asset?.id || presign.asset.status !== 'pending_upload' || !presign.uploadRequired || !presign.upload?.url) {
  throw new Error('presign did not return a pending upload: ' + JSON.stringify({ status: presign.asset?.status, uploadRequired: presign.uploadRequired, hasUrl: Boolean(presign.upload?.url) }));
}
const objectKey = 'questions/v2/' + questionCode + '/' + sha256 + '.png';

const uploadResponse = await fetch(presign.upload.url, { method: presign.upload.method || 'PUT', headers: presign.upload.headers || {}, body: payload });
if (uploadResponse.status < 200 || uploadResponse.status >= 300) throw new Error('R2 direct upload failed: ' + uploadResponse.status);
const complete = expectJson(await call('/api/v1/media/uploads/' + encodeURIComponent(presign.asset.id) + '/complete', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken } }), 200, 'complete');
const asset = complete.asset;
if (!asset || asset.status !== 'active' || asset.mimeType !== 'image/png' || asset.sizeBytes !== payload.length || asset.sha256 !== sha256 || !asset.publicUrl || !asset.verifiedAt) {
  throw new Error('complete asset mismatch: ' + JSON.stringify({ status: asset?.status, mime: asset?.mimeType, size: asset?.sizeBytes, shaMatch: asset?.sha256 === sha256, publicUrl: Boolean(asset?.publicUrl), verifiedAt: Boolean(asset?.verifiedAt) }));
}
const readBack = expectJson(await call('/api/v1/media/assets/' + encodeURIComponent(asset.id), { headers: { cookie } }), 200, 'asset readback');
if (readBack.asset?.status !== 'active' || readBack.asset?.sha256 !== sha256) throw new Error('asset readback mismatch');

const publicResponse = await fetch(asset.publicUrl);
const publicBytes = Buffer.from(await publicResponse.arrayBuffer());
if (publicResponse.status !== 200 || !publicBytes.equals(payload)) throw new Error('public asset read failed: HTTP ' + publicResponse.status + ' match=' + publicBytes.equals(payload));

let dbRow = '';
if (process.env.DATABASE_URL) {
  dbRow = execFileSync('psql', [process.env.DATABASE_URL, '-Atc', "select status || '|' || mime_type || '|' || size_bytes || '|' || sha256 || '|' || (verified_at is not null) from assets where id = '" + asset.id + "'"], { encoding: 'utf8' }).trim();
  if (!dbRow.startsWith('active|image/png|' + payload.length + '|' + sha256 + '|t')) throw new Error('PostgreSQL asset row mismatch: ' + dbRow);
}

const evidence = {
  checkedAt: new Date().toISOString(), questionCode, assetId: asset.id, objectKey,
  bytes: payload.length, sha256, presignStatus: presign.asset.status, uploadStatus: uploadResponse.status,
  completeStatus: 'active', assetVerifiedAt: asset.verifiedAt, publicStatus: publicResponse.status, publicMatches: true,
  dbRow, readBackStatus: readBack.asset.status,
};
await writeFile(evidencePath, JSON.stringify(evidence, null, 2) + '\n');
console.log('R2 media API cycle passed: asset=' + asset.id + ' bytes=' + payload.length + ' upload=' + uploadResponse.status + ' public=' + publicResponse.status + ' db=' + (dbRow ? 'verified' : 'skipped'));
