// Test-only, disposable loopback object boundary. Never use for hosted R2.
import http from 'node:http';
import { createHash } from 'node:crypto';

if (process.env.QF9_LOCAL_MEDIA !== '1') throw new Error('QF9_LOCAL_MEDIA=1 is required');
const port = Number(process.env.QF9_LOCAL_MEDIA_PORT || 19092);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local media port');
const maxObjectBytes = 15 * 1024 * 1024;
const maxObjects = process.env.QF9_LOCAL_MEDIA_MANUAL === '1' ? 8 : 4;
const putDelay = process.env.QF9_LOCAL_MEDIA_MANUAL === '1' ? 700 : 0;
const objects = new Map();

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'PUT, GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Type');
  const key = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
  if (key === '/__qf9_media_proof' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([...objects].map(([key, object]) => ({ key, sha256: object.sha256, size: object.buf.length }))));
    return;
  }
  if (!key.startsWith('/private/question-sources/v2/') && !key.startsWith('/public/questions/v2/') && !key.startsWith('/private/question-drafts/figures/v1/')) {
    res.writeHead(404).end();
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  if (req.method === 'PUT') {
    if (req.headers['if-none-match'] === '*' && objects.has(key)) {
      res.writeHead(412).end();
      return;
    }
    if (!objects.has(key) && objects.size >= maxObjects) {
      res.writeHead(413).end();
      return;
    }
    const chunks = [];
    let received = 0;
    req.on('data', (chunk) => {
      received += chunk.length;
      if (received > maxObjectBytes) {
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const buf = Buffer.concat(chunks);
      const etag = createHash('md5').update(buf).digest('hex');
      const sha256 = createHash('sha256').update(buf).digest('hex');
      objects.set(key, { buf, mime: req.headers['content-type'] || 'application/octet-stream', etag, sha256 });
      setTimeout(() => res.writeHead(200, { ETag: `"${etag}"` }).end(), putDelay);
    });
    return;
  }
  if (req.method !== 'HEAD' && req.method !== 'GET') {
    res.writeHead(405).end();
    return;
  }
  const entry = objects.get(key);
  if (!entry) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'Content-Type': entry.mime,
    'Content-Length': entry.buf.length,
    ETag: `"${entry.etag}"`,
    'X-Amz-Meta-Sha256': entry.sha256,
  });
  res.end(req.method === 'HEAD' ? undefined : entry.buf);
});

server.listen(port, '127.0.0.1');
