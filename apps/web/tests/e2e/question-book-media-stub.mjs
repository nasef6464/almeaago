// Test-only, disposable loopback object boundary. Never use for hosted R2.
import http from 'node:http';
import { createHash } from 'node:crypto';

if (process.env.QF9_LOCAL_MEDIA !== '1') throw new Error('QF9_LOCAL_MEDIA=1 is required');
const port = Number(process.env.QF9_LOCAL_MEDIA_PORT || 19092);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid local media port');
const maxObjectBytes = 15 * 1024 * 1024;
// Direct uploads now land in private quarantine, are stream-verified into a
// server-only staged copy, then promoted by server-side copy to the final
// key; quarantine/staged objects are deleted after promotion. The cap must
// hold final objects plus one upload's transient quarantine+staged pair.
const maxObjects = process.env.QF9_LOCAL_MEDIA_MANUAL === '1' ? 12 : 8;
// Manual mode holds PUT responses so specs can observe the pending-upload
// UI state; 700ms raced the spec's own clicks under load.
const putDelay = process.env.QF9_LOCAL_MEDIA_MANUAL === '1' ? 4000 : 0;
const objects = new Map();

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'PUT, GET, HEAD, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Type');
  const key = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
  if (key === '/__qf9_media_proof' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([...objects].map(([key, object]) => ({ key, sha256: object.sha256, size: object.buf.length }))));
    return;
  }
  if (!key.startsWith('/private/question-sources/v2/') && !key.startsWith('/public/questions/v2/') && !key.startsWith('/private/question-drafts/figures/v1/') && !key.startsWith('/private/quarantine/v1/') && !key.startsWith('/private/staging/v1/')) {
    res.writeHead(404).end();
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    res.writeHead(204).end();
    return;
  }
  if (req.method === 'PUT') {
    const copySource = req.headers['x-amz-copy-source'];
    if (copySource) {
      // Server-side promotion copy (staged -> final). S3 confirms with a
      // CopyObjectResult document; failure can hide inside a 200, so the
      // API requires that document before it trusts the promotion.
      const sourceKey = decodeURIComponent(String(copySource));
      const source = objects.get(sourceKey);
      if (!source) {
        res.writeHead(404, { 'Content-Type': 'application/xml' });
        res.end('<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchKey</Code></Error>');
        return;
      }
      if (!objects.has(key) && objects.size >= maxObjects) {
        res.writeHead(413).end();
        return;
      }
      objects.set(key, {
        buf: source.buf,
        mime: req.headers['content-type'] || source.mime,
        etag: source.etag,
        sha256: source.sha256,
      });
      res.writeHead(200, { 'Content-Type': 'application/xml', ETag: `"${source.etag}"` });
      res.end(`<?xml version="1.0" encoding="UTF-8"?><CopyObjectResult><ETag>"${source.etag}"</ETag></CopyObjectResult>`);
      return;
    }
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
