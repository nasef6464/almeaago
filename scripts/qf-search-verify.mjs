import cp from 'node:child_process';

const PG_DATA = 'C:\\Users\\nasef\\.gemini\\antigravity\\brain\\51ca4687-688f-40e8-96c3-0b99eb8366f4\\scratch\\qf-combo-pgdata';
const PG_LOG = 'C:\\Users\\nasef\\.gemini\\antigravity\\brain\\51ca4687-688f-40e8-96c3-0b99eb8366f4\\scratch\\qf-combo-pg.log';
const PSQL = 'C:\\almeaago\\pgsql\\bin\\psql.exe';
const PG_CTL = 'C:\\almeaago\\pgsql\\bin\\pg_ctl.exe';
const DB = 'postgresql://almeaa@127.0.0.1:55441/almeaa_qf_fresh?sslmode=disable';
const API = 'C:\\Users\\nasef\\.gemini\\antigravity\\brain\\51ca4687-688f-40e8-96c3-0b99eb8366f4\\scratch\\almeaa-api-combo.exe';
const REDIS = 'C:\\Users\\nasef\\AppData\\Local\\Microsoft\\WinGet\\Packages\\taizod1024.redis-windows-fork_Microsoft.Winget.Source_8wekyb3d8bbwe\\Redis-8.10.1-Windows-x64-msys2\\redis-server.exe';

let r, a;
try {
  cp.execFileSync(PG_CTL, ['-D', PG_DATA, '-l', PG_LOG, '-o', '-h 127.0.0.1 -p 55441', 'start'], { stdio: 'ignore' });
  cp.execFileSync(PSQL, [DB, '-v', 'ON_ERROR_STOP=1', '-c', `
    INSERT INTO courses(id,title,description,path_id,subject_id,owner_type,workflow_status,is_published,is_visible) VALUES
      ('55555555-5555-4555-8555-555555555521','COMBO_SEARCH_VISIBLE','visible desc','11111111-1111-4111-8111-111111111101','11111111-1111-4111-8111-111111111102','platform','approved',true,true),
      ('55555555-5555-4555-8555-555555555522','COMBO_SEARCH_HIDDEN','hidden desc','33333333-3333-4333-8333-333333333301','33333333-3333-4333-8333-333333333302','platform','approved',true,true)
    ON CONFLICT (id) DO NOTHING;
  `], { stdio: 'pipe' });
  r = cp.spawn(REDIS, ['--port', '16231', '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  a = cp.spawn(API, [], {
    cwd: 'c:\\almeaago\\almeaa-qf-combo-1231',
    env: {
      ...process.env,
      APP_ENV: 'development', HTTP_ADDR: '127.0.0.1:18231', WEB_ORIGIN: 'http://127.0.0.1:14231',
      DATABASE_URL: DB, REDIS_URL: 'redis://127.0.0.1:16231/0',
      JWT_SECRET: 's'.repeat(40), CLASSROOM_PIN_SECRET: 'p'.repeat(32), AUTH_OTP_PEPPER: 'o'.repeat(32),
      COOKIE_SECURE: 'false', MEDIA_STORAGE_PROVIDER: 'r2',
      R2_ACCOUNT_ID: 'x', R2_BUCKET: 'pub', R2_PRIVATE_BUCKET: 'priv',
      R2_PUBLIC_BASE_URL: 'http://127.0.0.1:19231/pub', R2_ENDPOINT: 'http://127.0.0.1:19231',
      R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 'sec',
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch('http://127.0.0.1:18231/health/live')).ok) break; } catch {}
    await new Promise(z => setTimeout(z, 250));
  }
  const res = await fetch('http://127.0.0.1:18231/api/v1/search?q=COMBO_SEARCH_&type=all&limit=20');
  const body = await res.text();
  console.log('STATUS:', res.status, 'VISIBLE:', body.includes('COMBO_SEARCH_VISIBLE'), 'HIDDEN:', body.includes('COMBO_SEARCH_HIDDEN'));
  console.log(body.slice(0, 600));
} finally {
  if (a) a.kill('SIGTERM');
  if (r) r.kill('SIGTERM');
  try { cp.execFileSync(PG_CTL, ['-D', PG_DATA, 'stop', '-m', 'fast'], { stdio: 'ignore' }); } catch {}
}
