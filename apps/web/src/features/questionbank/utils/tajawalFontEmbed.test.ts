import assert from 'node:assert/strict';
import test from 'node:test';
import { createTajawalFontLoader } from './tajawalFontEmbed.ts';

test('createTajawalFontLoader embeds 400/700 Arabic and Latin woff2 data URIs and caches in memory', async () => {
  let loadCount = 0;
  const loader = createTajawalFontLoader({
    arabic400: async () => {
      loadCount += 1;
      return { default: 'data:application/octet-stream;base64,QUFBQQ==' };
    },
    arabic700: async () => ({ default: 'data:font/woff2;base64,QkJCQg==' }),
    latin400: async () => ({ default: 'data:font/woff2;base64,Q0NDQw==' }),
    latin700: async () => ({ default: 'data:font/woff2;base64,RERERA==' }),
  });

  const [first, second] = await Promise.all([loader(), loader()]);
  assert.equal(first, second);
  assert.equal(loadCount, 1);
  assert.match(first, /font-family: "Tajawal"/);
  assert.match(first, /font-weight: 400/);
  assert.match(first, /font-weight: 700/);
  assert.match(first, /data:font\/woff2;base64,QUFBQQ==/);
  assert.match(first, /data:font\/woff2;base64,QkJCQg==/);
  assert.match(first, /data:font\/woff2;base64,Q0NDQw==/);
  assert.match(first, /data:font\/woff2;base64,RERERA==/);
});

test('createTajawalFontLoader rejects non-data URIs and resets cache so retries succeed', async () => {
  let failFirst = true;
  const loader = createTajawalFontLoader({
    arabic400: async () => ({ default: failFirst ? 'https://evil.example/font.woff2' : 'data:font/woff2;base64,QUFBQQ==' }),
    arabic700: async () => ({ default: 'data:font/woff2;base64,QkJCQg==' }),
    latin400: async () => ({ default: 'data:font/woff2;base64,Q0NDQw==' }),
    latin700: async () => ({ default: 'data:font/woff2;base64,RERERA==' }),
  });

  await assert.rejects(() => loader(), /data:font\/woff2 URI|base64/);
  failFirst = false;
  const recovered = await loader();
  assert.match(recovered, /data:font\/woff2;base64,QUFBQQ==/);
});
