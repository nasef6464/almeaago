// Local-only journey: fake mailbox webhook + synthetic account.
// No real email, no production, no hosted services.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const stackEnv = {};
for (const line of fs.readFileSync(process.env.HOME + '/workspace/tools/almeaa-stack/stack.env', 'utf8').split('\n')) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) stackEnv[line.slice(0, i)] = line.slice(i + 1);
}

const mailbox = [];
const mailServer = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    try { mailbox.push(JSON.parse(raw)); } catch { mailbox.push({ raw }); }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ messageId: 'fake-' + mailbox.length }));
  });
});
await new Promise((r) => mailServer.listen(19099, '127.0.0.1', r));

const api = spawn('/tmp/almeaa-api-recovery', [], {
  env: {
    ...process.env, ...stackEnv,
    HTTP_ADDR: '127.0.0.1:18080',
    APP_ENV: 'development',
    WEB_ORIGIN: 'http://127.0.0.1:5173',
    EMAIL_PROVIDER: 'http',
    EMAIL_WEBHOOK_URL: 'http://127.0.0.1:19099/send',
    EMAIL_WEBHOOK_TOKEN: 'local-fake-token',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let apiLog = '';
api.stdout.on('data', (d) => (apiLog += d));
api.stderr.on('data', (d) => (apiLog += d));

const base = 'http://127.0.0.1:18080/api/v1/auth';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); if (!ok) console.log('FAIL', name, detail); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, body) {
  const res = await fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = {}; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}
const tokenFrom = (mail) => {
  const m = (mail?.body || '').match(/token=([A-Za-z0-9\-_%.+]+)/);
  return m ? decodeURIComponent(m[1].replace(/\+/g, '%20')) : '';
};

try {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch('http://127.0.0.1:18080/health/ready'); if (r.ok) break; } catch {}
    await sleep(300);
  }
  const stamp = Date.now();
  const email = `recovery-${stamp}@example.invalid`;
  const reg = await call('/register', { name: 'طالب استرداد تجريبي', email, password: '<redacted>' });
  check('register synthetic account', reg.status === 201, String(reg.status));
  await sleep(300);
  const verifyMail = mailbox.find((m) => m.recipientEmail === email && (m.body || '').includes('/verify-email'));
  check('verification email reached fake mailbox', !!verifyMail);

  const before = mailbox.length;
  const unknown = await call('/forgot-password', { email: `missing-${stamp}@example.invalid` });
  await sleep(300);
  check('unknown account generic 200', unknown.status === 200 && unknown.json.message?.includes('إذا كان البريد مسجلًا'));
  check('unknown account sends no mail', mailbox.length === before);

  const known = await call('/forgot-password', { email });
  await sleep(300);
  check('known account same generic message', known.status === 200 && known.json.message === unknown.json.message);
  const resetMail = mailbox.filter((m) => m.recipientEmail === email && (m.body || '').includes('/reset-password')).at(-1);
  check('reset email reached fake mailbox', !!resetMail);
  const token = tokenFrom(resetMail);
  check('reset link carries token', token.length >= 20);

  const reset = await call('/reset-password', { token, password: '<redacted>' });
  check('reset with link succeeds', reset.status === 200, String(reset.status));
  const loginNew = await call('/login', { email, password: '<redacted>' });
  check('login with new password', loginNew.status === 200, String(loginNew.status));
  const loginOld = await call('/login', { email, password: '<redacted>' });
  check('old password rejected', loginOld.status === 401, String(loginOld.status));
  const reuse = await call('/reset-password', { token, password: '<redacted>' });
  check('token reuse rejected (one-time)', reuse.status >= 400, String(reuse.status));

  // Expiry: issue a fresh token, then move its expiry into the past in the
  // isolated local DB and prove reset is refused.
  await call('/forgot-password', { email });
  await sleep(300);
  const expMail = mailbox.filter((m) => m.recipientEmail === email && (m.body || '').includes('/reset-password')).at(-1);
  const expToken = tokenFrom(expMail);
  check('second reset email issued', expToken.length >= 20 && expToken !== token);
  const require = createRequire(process.env.HOME + '/workspace/tools/almeaa-stack/package.json');
  const { Client } = require('pg');
  const db = new Client({ connectionString: stackEnv.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE auth_one_time_tokens SET expires_at = now() - interval '1 minute'
    WHERE purpose='password_reset' AND used_at IS NULL
    AND user_id = (SELECT id FROM users WHERE email=$1)`, [email]);
  await db.end();
  const expired = await call('/reset-password', { token: expToken, password: '<redacted>' });
  check('expired token rejected', expired.status >= 400, String(expired.status));
  const loginStill = await call('/login', { email, password: '<redacted>' });
  check('password unchanged after expired attempt', loginStill.status === 200);
} finally {
  api.kill('SIGTERM');
  mailServer.close();
}
const passed = results.filter((r) => r.ok).length;
console.log(JSON.stringify({ passed, total: results.length, results }, null, 1));
fs.writeFileSync(process.env.HOME + '/workspace/tools/almeaa-stack/journey/password-recovery-email-2026-12-14.json',
  JSON.stringify({ passed, total: results.length, results }, null, 1));
process.exit(passed === results.length ? 0 : 1);
