import net from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export function validateMediaStack(env) {
  if (env.E2E_ISOLATED_STACK !== '1') throw new Error('isolated stack confirmation required');
  function localUrl(raw, name, protocols) {
    const url = new URL(raw || '');
    if (!protocols.includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
      throw new Error(`${name} must target loopback only`);
    }
    return url;
  }
  const api = localUrl(env.E2E_API_URL || 'http://127.0.0.1:18089', 'API', ['http:']);
  const web = localUrl(env.E2E_WEB_URL || 'http://127.0.0.1:14182', 'WEB', ['http:']);
  for (const url of [api, web]) {
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || !url.port) throw new Error('invalid local HTTP origin');
  }
  const db = localUrl(env.E2E_DATABASE_URL, 'DB', ['postgres:', 'postgresql:']);
  const name = decodeURIComponent(db.pathname.slice(1));
  if (!/^[a-zA-Z0-9_]+_(test|e2e)$/i.test(name) || /prod|neon/i.test(name)) throw new Error('disposable database required');
  if (db.hash || db.searchParams.get('sslmode') !== 'disable' || [...db.searchParams.keys()].length !== 1) throw new Error('only explicit sslmode=disable is allowed');
  if (!env.E2E_API_BIN || !env.E2E_REDIS_BIN) throw new Error('explicit local API and Redis binaries required');
  function port(raw) {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('invalid isolated service port');
    return n;
  }
  const redisPort = port(env.E2E_REDIS_PORT || '16388');
  const r2Port = port(env.E2E_R2_PORT || '19090');
  const ports = [Number(api.port), Number(web.port), Number(db.port || 5432), redisPort, r2Port];
  if (new Set(ports).size !== ports.length) throw new Error('isolated service ports must be distinct');
  return { redisPort, r2Port };
}

function redisInfo(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    let data = '';
    socket.setTimeout(750, () => socket.destroy(new Error('Redis probe timeout')));
    socket.on('error', reject);
    socket.on('connect', () => socket.write('*2\r\n$4\r\nINFO\r\n$6\r\nserver\r\n'));
    socket.on('data', chunk => {
      data += chunk.toString('utf8');
      const end = data.indexOf('\r\n');
      if (end < 0) return;
      const length = Number(data.slice(1, end));
      if (!data.startsWith('$') || !Number.isInteger(length) || length < 0 || length > 65536) {
        socket.destroy(new Error('invalid Redis INFO response'));
        return;
      }
      if (Buffer.byteLength(data.slice(end + 2)) >= length + 2) {
        socket.destroy();
        resolve(data.slice(end + 2));
      }
    });
    socket.on('end', () => reject(new Error('incomplete Redis INFO response')));
  });
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const done = (up) => { socket.destroy(); resolve(up); };
    socket.setTimeout(300);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

// Launch a dedicated, nonpersistent Redis process; never reuse an existing server.
export async function startOwnedRedis(binary, port) {
  if (await isPortListening(port)) throw new Error('isolated Redis port is already in use');
  const proc = spawn(binary, ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  let failure;
  proc.on('error', error => { failure = error; });
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (failure || proc.exitCode !== null || proc.signalCode !== null) throw new Error('isolated Redis process failed to start');
      let info;
      try { info = await redisInfo(port); } catch { await delay(100); continue; }
      const pid = /^process_id:(\d+)\r?$/m.exec(info)?.[1];
      const version = /^redis_version:([^\r\n]+)\r?$/m.exec(info)?.[1];
      if (!version || (process.platform !== 'win32' && Number(pid) !== proc.pid)) {
        throw new Error('Redis endpoint is not the process started by this test');
      }
      return { proc, version };
    }
    throw new Error('isolated Redis readiness timeout');
  } catch (error) {
    proc.kill();
    throw error;
  }
}
