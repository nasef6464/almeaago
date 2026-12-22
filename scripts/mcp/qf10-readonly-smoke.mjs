#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = resolve(here, 'almeaa-questionbank-readonly.mjs');
const baseUrl = process.env.QF10_BASE_URL || 'http://127.0.0.1:8080';
const email = process.env.QF10_ADMIN_EMAIL || 'admin@almeaa.com';
const password = process.env.QF10_PASSWORD || 'Almeaa@2026';
const evidencePath = process.env.QF10_EVIDENCE || 'docs/migration/evidence/qf10-mcp-readonly-20261222/smoke-result.json';
const auditPath = process.env.QF10_AUDIT_LOG || (evidencePath.replace(/\.json$/, '') + '-audit.jsonl');
const checks = [];
const check = (name, condition, detail = '') => { checks.push({ name, ok: Boolean(condition), detail }); if (!condition) throw new Error('CHECK FAILED: ' + name + (detail ? ' — ' + detail : '')); };

function client(extraEnv) {
  const child = spawn(process.execPath, [serverPath], { env: { ...process.env, ALMEAA_MCP_BASE_URL: baseUrl, ...extraEnv }, stdio: ['pipe', 'pipe', 'pipe'] });
  let buffer = '';
  const pending = new Map();
  let nextId = 1;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
      if (!line.trim()) continue;
      const message = JSON.parse(line);
      if (message.id !== undefined && pending.has(message.id)) { const resolveMessage = pending.get(message.id); pending.delete(message.id); resolveMessage(message); }
    }
  });
  child.stderr.on('data', (chunk) => process.stderr.write(String(chunk)));
  const request = (method, params) => new Promise((resolveMessage, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('timeout ' + method)); }, 20_000);
    pending.set(id, (message) => { clearTimeout(timer); resolveMessage(message); });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const notify = (method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  const close = () => child.kill();
  return { request, notify, close, child };
}
const textOf = (response) => { const content = response?.result?.content; return content?.[0]?.text || ''; };
async function call(clientInstance, name, args) { return clientInstance.request('tools/call', { name, arguments: args }); }

await mkdir(dirname(evidencePath), { recursive: true });
await rm(auditPath, { force: true });
const login = await fetch(baseUrl + '/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
check('admin login', login.status === 200, 'HTTP ' + login.status);
const cookie = login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
check('session cookie present', cookie.length > 0);
const env = { ALMEAA_MCP_SESSION_COOKIE: cookie, ALMEAA_MCP_ACTOR: 'qf10-smoke-admin', ALMEAA_MCP_AUDIT_LOG: auditPath, ALMEAA_MCP_SCOPES: 'questions:read,questions:detail:read,taxonomy:read' };

const full = client(env);
const init = await full.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qf10-smoke', version: '1' } });
check('initialize', init.result?.serverInfo?.name === 'almeaa-questionbank-readonly', JSON.stringify(init.result?.serverInfo || init.error));
check('tools capability advertised', Boolean(init.result?.capabilities?.tools));
full.notify('notifications/initialized', {});
const listed = await full.request('tools/list', {});
const names = (listed.result?.tools || []).map((tool) => tool.name).sort();
check('capability list', JSON.stringify(names) === JSON.stringify(['get_question', 'get_taxonomy', 'search_questions']), names.join(','));
const search = await call(full, 'search_questions', { limit: 5 });
check('search_questions succeeds', search.result?.isError === false, textOf(search).slice(0, 200));
const searchBody = JSON.parse(textOf(search));
check('search returns items', Array.isArray(searchBody.items) && searchBody.items.length > 0);
check('search result is redacted', !textOf(search).includes('ownerId') && !textOf(search).includes('assignedReviewerId') && !textOf(search).includes('sourceMeta'));
const first = searchBody.items[0];
check('search item has id/code', Boolean(first?.id && first?.questionCode), JSON.stringify({ id: first?.id, code: first?.questionCode }));

const detail = await call(full, 'get_question', { id: first.id });
check('get_question succeeds', detail.result?.isError === false, textOf(detail).slice(0, 200));
const detailText = textOf(detail);
check('detail has allowed content', detailText.includes(first.questionCode) && detailText.includes('options'));
check('detail redacts internal metadata', !detailText.includes('reviewerNotes') && !detailText.includes('assignedReviewerId') && !detailText.includes('sourceMeta') && !detailText.includes('revenueSharePercentage'));

const taxonomy = await call(full, 'get_taxonomy', {});
check('get_taxonomy succeeds', taxonomy.result?.isError === false, textOf(taxonomy).slice(0, 200));
const taxonomyBody = JSON.parse(textOf(taxonomy));
check('taxonomy snapshot present', /^tax-v1-[0-9a-f]{64}$/.test(taxonomyBody.snapshot || ''));
check('taxonomy lists present', Array.isArray(taxonomyBody.paths) && Array.isArray(taxonomyBody.subjects) && Array.isArray(taxonomyBody.skills));
check('taxonomy result is redacted', !textOf(taxonomy).includes('createdAt') && !textOf(taxonomy).includes('updatedAt'));

const auditRaw = await readFile(auditPath, 'utf8').catch(() => '');
const auditLines = auditRaw.trim() ? auditRaw.trim().split('\n').map((line) => JSON.parse(line)) : [];
check('audit records tools', auditLines.length >= 3 && auditLines.every((entry) => entry.actor === 'qf10-smoke-admin'));
full.close();

const limited = client({ ...env, ALMEAA_MCP_SCOPES: 'taxonomy:read', ALMEAA_MCP_AUDIT_LOG: '' });
await limited.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qf10-scope', version: '1' } });
limited.notify('notifications/initialized', {});
const limitedList = await limited.request('tools/list', {});
check('scope filters tool discovery', JSON.stringify((limitedList.result?.tools || []).map((tool) => tool.name)) === JSON.stringify(['get_taxonomy']));
const denied = await call(limited, 'search_questions', { limit: 1 });
check('scope denies questions tool', denied.error?.code === -32602, JSON.stringify(denied.error));
limited.close();

const noAuth = client({ ALMEAA_MCP_SESSION_COOKIE: '', ALMEAA_MCP_EMAIL: '', ALMEAA_MCP_PASSWORD: '', ALMEAA_MCP_AUDIT_LOG: '' });
await noAuth.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qf10-noauth', version: '1' } });
noAuth.notify('notifications/initialized', {});
const unauth = await call(noAuth, 'get_taxonomy', {});
check('missing auth fails closed', unauth.result?.isError === true && textOf(unauth).startsWith('AUTH_REQUIRED'), textOf(unauth).slice(0, 120));
noAuth.close();

const expired = client({ ...env, ALMEAA_MCP_SESSION_MAX_SECONDS: '0.01', ALMEAA_MCP_AUDIT_LOG: '' });
await expired.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qf10-expired', version: '1' } });
expired.notify('notifications/initialized', {});
await new Promise((resolvePromise) => setTimeout(resolvePromise, 30));
const expiredCall = await call(expired, 'get_taxonomy', {});
check('session expiry fails closed', expiredCall.result?.isError === true && textOf(expiredCall).startsWith('SESSION_EXPIRED'), textOf(expiredCall).slice(0, 120));
expired.close();

const rate = client({ ...env, ALMEAA_MCP_RATE_LIMIT_PER_MINUTE: '1', ALMEAA_MCP_AUDIT_LOG: '' });
await rate.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'qf10-rate', version: '1' } });
rate.notify('notifications/initialized', {});
await call(rate, 'search_questions', { limit: 1 });
const rateBlocked = await call(rate, 'search_questions', { limit: 1 });
check('rate limit fails closed', rateBlocked.result?.isError === true && textOf(rateBlocked).startsWith('RATE_LIMITED'), textOf(rateBlocked).slice(0, 120));
rate.close();

await writeFile(evidencePath, JSON.stringify({ checkedAt: new Date().toISOString(), baseUrl, checks, auditRows: auditLines.length, toolNames: names }, null, 2) + '\n');
console.log('QF-10 MCP read-only smoke passed: ' + checks.length + ' checks, ' + auditLines.length + ' audit rows; evidence=' + evidencePath);
