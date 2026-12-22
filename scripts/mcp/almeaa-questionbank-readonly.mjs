#!/usr/bin/env node
// Read-only stdio MCP adapter for the existing ALMEAA question-bank API.
// No database access, no writes, no approval actions, and no secrets are logged.
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import readline from 'node:readline';

const baseUrl = (process.env.ALMEAA_MCP_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const scopes = new Set((process.env.ALMEAA_MCP_SCOPES || 'questions:read,questions:detail:read,taxonomy:read').split(',').map((x) => x.trim()).filter(Boolean));
const rateLimit = Math.max(1, Number(process.env.ALMEAA_MCP_RATE_LIMIT_PER_MINUTE || 30));
const sessionMaxMs = process.env.ALMEAA_MCP_SESSION_MAX_SECONDS
  ? Math.max(0.01, Number(process.env.ALMEAA_MCP_SESSION_MAX_SECONDS)) * 1000
  : Math.max(1, Number(process.env.ALMEAA_MCP_SESSION_MAX_MINUTES || 60)) * 60_000;
const auditLog = process.env.ALMEAA_MCP_AUDIT_LOG || '';
const email = process.env.ALMEAA_MCP_EMAIL || '';
const password = process.env.ALMEAA_MCP_PASSWORD || '';
const actor = process.env.ALMEAA_MCP_ACTOR || email || 'configured-session';
let cookie = (process.env.ALMEAA_MCP_SESSION_COOKIE || '').trim();
let sessionStartedAt = Date.now();
const recentCalls = [];

class ToolError extends Error { constructor(code, message) { super(message); this.code = code; } }
const clip = (value, max) => { const text = typeof value === 'string' ? value : ''; return text.length > max ? text.slice(0, max) + '…' : text; };

async function loginIfNeeded() {
  if (cookie) return;
  if (!email || !password) throw new ToolError('AUTH_REQUIRED', 'Provide a personal session cookie or MCP email/password.');
  const response = await fetch(baseUrl + '/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (response.status !== 200) throw new ToolError('AUTH_FAILED', 'Login was rejected by the API.');
  cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
  if (!cookie) throw new ToolError('AUTH_FAILED', 'Login returned no session cookie.');
  sessionStartedAt = Date.now();
}

async function apiGet(pathname, params = {}) {
  if (Date.now() - sessionStartedAt > sessionMaxMs) throw new ToolError('SESSION_EXPIRED', 'MCP session exceeded its configured maximum age; restart the connector.');
  await loginIfNeeded();
  const url = new URL(baseUrl + pathname);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  const response = await fetch(url, { headers: { cookie } });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  if (response.status === 401) throw new ToolError('AUTH_REQUIRED', 'The API session is missing or expired.');
  if (!response.ok) throw new ToolError('API_ERROR', 'Question-bank API returned HTTP ' + response.status + '.');
  return body;
}

async function writeAudit(entry) {
  if (!auditLog) return;
  await mkdir(dirname(auditLog), { recursive: true });
  await appendFile(auditLog, JSON.stringify({ at: new Date().toISOString(), actor, ...entry }) + '\n');
}

function takeRateLimit() {
  const now = Date.now();
  while (recentCalls.length > 0 && now - recentCalls[0] >= 60_000) recentCalls.shift();
  if (recentCalls.length >= rateLimit) throw new ToolError('RATE_LIMITED', 'MCP tool rate limit exceeded; retry after a minute.');
  recentCalls.push(now);
}

function assertOnlyKeys(args, allowed) {
  for (const key of Object.keys(args)) if (!allowed.includes(key)) throw new ToolError('INVALID_ARGUMENTS', 'Unknown argument: ' + key);
}
function textArg(args, name, max = 200) {
  const value = args[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > max) throw new ToolError('INVALID_ARGUMENTS', name + ' must be a string up to ' + max + ' chars.');
  return value.trim() || undefined;
}
function intArg(args, name, fallback, min, max) {
  const value = args[name];
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) throw new ToolError('INVALID_ARGUMENTS', name + ' must be an integer between ' + min + ' and ' + max + '.');
  return value;
}

const projectSummary = (row) => ({
  id: row.id, questionCode: row.questionCode, currentVersion: row.currentVersion, workflowStatus: row.workflowStatus,
  type: row.type, difficulty: row.difficulty, examType: row.examType, source: row.source,
  pathId: row.pathId, subjectId: row.subjectId, mainSkillId: row.mainSkillId,
  skillIds: Array.isArray(row.skillIds) ? row.skillIds : [],
  hasImage: Boolean(row.hasImage), hasVideo: Boolean(row.hasVideo), hasExplanation: Boolean(row.hasExplanation),
  text: clip(row.text, 320), updatedAt: row.updatedAt,
});

const TOOLS = [
  {
    name: 'search_questions', scope: 'questions:read',
    description: 'ابحث في بنك الأسئلة (قراءة فقط) مع فلاتر التصنيف والحالة. يعيد ملخصات مختصرة.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {
      search: { type: 'string', maxLength: 200 }, pathId: { type: 'string' }, subjectId: { type: 'string' },
      workflowStatus: { type: 'string' }, difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
      type: { type: 'string', enum: ['mcq', 'true_false', 'essay'] },
      page: { type: 'integer', minimum: 1, default: 1 }, limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
    } },
    async handler(args) {
      assertOnlyKeys(args, ['search', 'pathId', 'subjectId', 'workflowStatus', 'difficulty', 'type', 'page', 'limit']);
      const page = intArg(args, 'page', 1, 1, 10_000);
      const limit = intArg(args, 'limit', 20, 1, 50);
      const query = { page, limit };
      for (const key of ['search', 'pathId', 'subjectId', 'workflowStatus', 'difficulty', 'type']) {
        const value = textArg(args, key, key === 'search' ? 200 : 120);
        if (value) query[key] = value;
      }
      const body = await apiGet('/api/v1/questions', query);
      const items = Array.isArray(body?.items) ? body.items.map(projectSummary) : [];
      return { count: items.length, page: body?.page ?? page, limit: body?.limit ?? limit, hasMore: Boolean(body?.hasMore), items };
    },
  },
  {
    name: 'get_question', scope: 'questions:detail:read',
    description: 'اقرأ تفاصيل سؤال للمراجعة/التأليف (قراءة فقط) مع الخيارات والشرح؛ بلا ملاحظات المراجعة أو بيانات الإسناد الداخلية.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', minLength: 36, maxLength: 36 } } },
    async handler(args) {
      assertOnlyKeys(args, ['id']);
      const id = textArg(args, 'id', 36);
      if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) throw new ToolError('INVALID_ARGUMENTS', 'id must be a question UUID.');
      const body = await apiGet('/api/v1/questions/' + encodeURIComponent(id) + '/staff');
      const q = body?.question;
      if (!q || !q.version) throw new ToolError('NOT_FOUND', 'Question was not returned.');
      return { question: {
        id: q.id, questionCode: q.questionCode, currentVersion: q.currentVersion, workflowStatus: q.workflowStatus,
        pathId: q.pathId, subjectId: q.subjectId, type: q.version.type,
        text: clip(q.version.text, 4000), imageAssetId: q.version.imageAssetId || '', imageAlt: q.version.imageAlt || '',
        imageUrl: q.version.imageUrl || '', optionsEmbeddedInImage: Boolean(q.version.optionsEmbeddedInImage),
        difficulty: q.version.difficulty || '', examType: q.version.examType || '', source: q.version.source || '',
        correctOptionIndex: q.version.correctOptionIndex, explanation: clip(q.version.explanation, 4000),
        hint: clip(q.version.hint, 2000), solvingStrategy: clip(q.version.solvingStrategy, 4000),
        videoUrl: q.version.videoUrl || '',
        options: (q.options || []).map((option) => ({ index: option.index, text: clip(option.text, 1000), assetId: option.assetId || '' })),
        skillLinks: q.skillLinks || [], learnerPresentation: q.learnerPresentation || null,
      } };
    },
  },
  {
    name: 'get_taxonomy', scope: 'taxonomy:read',
    description: 'اقرأ لقطة التصنيف الخادمية (المسارات والمواد والمهارات) لاختيار نطاق صحيح',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    async handler(args) {
      assertOnlyKeys(args, []);
      const body = await apiGet('/api/v1/taxonomy/admin/bootstrap');
      const pick = (rows, keys) => (Array.isArray(rows) ? rows.map((row) => Object.fromEntries(keys.map((key) => [key, row[key]]))) : []);
      return { snapshot: body?.snapshot || '', paths: pick(body?.paths, ['id', 'code', 'name', 'status']), subjects: pick(body?.subjects, ['id', 'pathId', 'code', 'name', 'status']), skills: pick(body?.skills, ['id', 'subjectId', 'code', 'name', 'status']) };
    },
  },
];

async function callTool(name, args) {
  const tool = TOOLS.find((candidate) => candidate.name === name);
  if (!tool) return { error: { code: -32602, message: 'Unknown tool: ' + name } };
  if (!scopes.has(tool.scope)) return { error: { code: -32602, message: 'Tool is not granted by MCP scopes: ' + name } };
  const started = Date.now();
  try {
    takeRateLimit();
    const result = await tool.handler(args || {});
    await writeAudit({ tool: name, scope: tool.scope, ok: true, durationMs: Date.now() - started });
    return { result: { content: [{ type: 'text', text: JSON.stringify(result) }], isError: false } };
  } catch (error) {
    const code = error instanceof ToolError ? error.code : 'INTERNAL_ERROR';
    const message = error instanceof ToolError ? error.message : 'Tool failed safely.';
    try { await writeAudit({ tool: name, scope: tool.scope, ok: false, error: code, durationMs: Date.now() - started }); } catch { /* audit failure never leaks data */ }
    return { result: { content: [{ type: 'text', text: code + ': ' + message }], isError: true } };
  }
}

async function handleMessage(message) {
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  if (message.method === 'notifications/initialized') return null;
  if (!hasId) return null;
  const id = message.id;
  if (message.method === 'initialize') {
    const requested = message.params?.protocolVersion;
    const supported = ['2024-11-05', '2025-03-26', '2025-06-18'];
    return { jsonrpc: '2.0', id, result: { protocolVersion: supported.includes(requested) ? requested : supported[supported.length - 1], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'almeaa-questionbank-readonly', version: '0.1.0' }, instructions: 'Read-only access to the existing ALMEAA question-bank API. No writes, approvals, SQL or secrets.' } };
  }
  if (message.method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (message.method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS.filter((tool) => scopes.has(tool.scope)).map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } })) } };
  if (message.method === 'tools/call') {
    const outcome = await callTool(message.params?.name, message.params?.arguments);
    return outcome.error ? { jsonrpc: '2.0', id, error: outcome.error } : { jsonrpc: '2.0', id, ...outcome };
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + String(message.method) } };
}

const output = (payload) => process.stdout.write(JSON.stringify(payload) + '\n');
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of rl) {
  const trimmed = line.trim();
  if (!trimmed) continue;
  let message;
  try { message = JSON.parse(trimmed); } catch { output({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') { output({ jsonrpc: '2.0', id: message?.id ?? null, error: { code: -32600, message: 'Invalid Request' } }); continue; }
  try { const response = await handleMessage(message); if (response) output(response); }
  catch { output({ jsonrpc: '2.0', id: message.id ?? null, error: { code: -32603, message: 'Internal error' } }); }
}
