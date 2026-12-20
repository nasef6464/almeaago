import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderSvgToWebp3x,
  sanitizeSvgSource,
  validateFigureNumbers,
  type CanvasLike,
  type FontFaceSetLike,
} from './svgToWebp.ts';

test('sanitizeSvgSource accepts valid biology/geometry SVGs and normalizes xmlns', () => {
  const raw =
    '<?xml version="1.0" encoding="UTF-8"?>\n<!-- cell diagram -->\n' +
    '<svg viewBox="0 0 240 160"><defs><linearGradient id="g1"></linearGradient><marker id="arrow"></marker></defs>' +
    '<rect x="10" y="10" width="80" height="40" fill="url(#g1)" stroke="#1e293b"/>' +
    '<line x1="20" y1="30" x2="90" y2="30" marker-end="url(#arrow)"/>' +
    '<use href="#arrow"/><text x="40" y="35">الخلية ٢</text></svg>';

  const res = sanitizeSvgSource(raw);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.width, 240);
  assert.equal(res.height, 160);
  assert.match(res.sanitizedSvg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(res.sanitizedSvg, /cell diagram/);
  assert.doesNotMatch(res.sanitizedSvg, /<\?xml/);

  const selfClosing = sanitizeSvgSource('<svg width="100" height="50"/>');
  assert.equal(selfClosing.ok, true);
  if (selfClosing.ok) {
    assert.match(selfClosing.sanitizedSvg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.equal(selfClosing.width, 100);
    assert.equal(selfClosing.height, 50);
  }
});

test('sanitizeSvgSource rejects script, foreignObject, on*, javascript:, and external hrefs', () => {
  const unsafeVectors = [
    '<svg><script>alert(1)</script></svg>',
    '<svg><svg:SCRIPT>alert(1)</svg:SCRIPT></svg>',
    '<svg><foreignObject width="100" height="100"><div>hi</div></foreignObject></svg>',
    '<svg onload="alert(1)"><circle cx="10" cy="10" r="5"/></svg>',
    '<svg><rect x="0" y="0" width="10" height="10" onclick="steal()" /></svg>',
    '<svg><a href="javascript:alert(1)"><text>click</text></a></svg>',
    '<svg><a href="java&#x09;script&#x3a;alert(1)"><text>click</text></a></svg>',
    '<svg><use xlink:href="https://evil.example/sprite.svg#x"/></svg>',
    '<svg><image href="http://evil.example/pixel.png"/></svg>',
    '<svg><use href="data:text/html,<script>alert(1)</script>"/></svg>',
    '<svg><style>@import url("https://evil.example/x.css");</style></svg>',
    '<svg><rect fill="url(https://evil.example/bg.svg#p)"/></svg>',
    '<svg><rect style="background: \\75rl(https://evil.example/x.png)"/></svg>',
    '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg><text>&xxe;</text></svg>',
    '<html><body><svg></svg></body></html>',
    '<svg xmlns="http://www.w3.org/1999/xhtml"><text>bad</text></svg>',
  ];

  for (const vector of unsafeVectors) {
    const res = sanitizeSvgSource(vector);
    assert.equal(res.ok, false, `Expected vector to be rejected: ${vector}`);
    if (!res.ok) {
      assert.equal(res.sanitizedSvg, '');
      assert.ok(res.reasons.length > 0);
    }
  }
});

test('validateFigureNumbers checks visible <text> numbers against figureFacts and questionText', () => {
  const svg =
    '<svg width="300" height="200">' +
    '<circle cx="150" cy="100" r="75" stroke-width="2.5"/>' +
    '<text x="40" y="50">الزاوية = ٦٠°</text>' +
    '<text x="60" y="90"><tspan font-weight="bold">3</tspan><tspan>.50</tspan><tspan x="120">١٬٢٠٠</tspan></text>' +
    '<text x="80" y="130">&#x34;5°</text>' +
    '</svg>';

  const validRes = validateFigureNumbers(svg, {
    figureFacts: ['زاوية الرسم 60 درجة', 1200, 'طول القاعدة 45سم'],
    questionText: 'إذا كان نصف القطر يساوي ٣٫٥ سم',
  });
  assert.equal(validRes.valid, true);
  assert.deepEqual(validRes.unexpectedNumbers, []);
  assert.deepEqual(validRes.svgNumbers, ['60', '3.5', '1200', '45']);

  const invalidRes = validateFigureNumbers(
    '<svg><text x="10" y="20">60° و 95°</text></svg>',
    { figureFacts: ['الزاوية المعلومة 60°'], questionText: 'أوجد س إذا كانت إحدى الزوايا ٣٠°' },
  );
  assert.equal(invalidRes.valid, false);
  assert.deepEqual(invalidRes.unexpectedNumbers, ['95']);

  // Ignores coordinate attributes and <defs>/<script> blocks when no visible numbers exist.
  const noVisibleNumbers = validateFigureNumbers(
    '<svg><defs><text>999</text></defs><rect x="500" y="600" width="800" height="700"/><text>القلب</text></svg>',
    { questionText: 'ما اسم العضو المشار إليه؟' },
  );
  assert.equal(noVisibleNumbers.valid, true);
  assert.deepEqual(noVisibleNumbers.svgNumbers, []);
});

test('renderSvgToWebp3x awaits fonts/Tajawal, blocks unsafe SVG pre-render, and encodes 3x WebP', async () => {
  let fontsReadyAwaited = false;
  const loadedFonts: string[] = [];
  const drawnSizes: Array<{ dw: number; dh: number; cw: number; ch: number }> = [];
  let svgMarkupSeen = '';

  const fontsMock: FontFaceSetLike = {
    get ready() {
      fontsReadyAwaited = true;
      return Promise.resolve();
    },
    load: async (font) => {
      loadedFonts.push(font);
      return [];
    },
    check: (font) => font.includes('Tajawal'),
  };

  const result = await renderSvgToWebp3x(
    '<svg viewBox="0 0 220 140"><text x="20" y="70">الخلية ٢</text></svg>',
    {
      scale: 3,
      quality: 0.9,
      fontFaceCss: '@font-face { font-family: "Tajawal"; src: url("data:font/woff2;base64,AAAA") format("woff2"); }',
      documentFonts: fontsMock,
      loadImage: async (blob) => {
        svgMarkupSeen = await blob.text();
        return { source: {} as CanvasImageSource, width: 220, height: 140 };
      },
      createCanvas: (width, height): CanvasLike => ({
        width,
        height,
        getContext: () => ({
          clearRect: () => {},
          drawImage: (_img, _dx, _dy, dw, dh) => drawnSizes.push({ dw, dh, cw: width, ch: height }),
        }),
        toBlob: (cb, type) => {
          assert.equal(type, 'image/webp');
          cb(new Blob(['RIFFwebpdata'], { type: 'image/webp' }));
        },
      }),
    },
  );

  assert.equal(fontsReadyAwaited, true);
  assert.ok(loadedFonts.some((f) => f.includes('400 16px "Tajawal"')));
  assert.ok(loadedFonts.some((f) => f.includes('700 16px "Tajawal"')));
  assert.equal(result.tajawalReady, true);
  assert.equal(result.mimeType, 'image/webp');
  assert.equal(result.scale, 3);
  assert.equal(result.logicalWidth, 220);
  assert.equal(result.logicalHeight, 140);
  assert.equal(result.width, 660);
  assert.equal(result.height, 420);
  assert.equal(result.sizeBytes, result.blob.size);
  assert.deepEqual(drawnSizes, [{ dw: 660, dh: 420, cw: 660, ch: 420 }]);
  assert.match(svgMarkupSeen, /font-family:\s*"Tajawal"/);
  assert.match(svgMarkupSeen, /data:font\/woff2;base64,AAAA/);

  // Must reject malicious SVG before touching fonts or canvas.
  let calledCanvas = false;
  await assert.rejects(
    () =>
      renderSvgToWebp3x('<svg onload="alert(1)"><circle r="5"/></svg>', {
        documentFonts: fontsMock,
        loadImage: async () => ({ source: {} as CanvasImageSource, width: 10, height: 10 }),
        createCanvas: (w, h) => {
          calledCanvas = true;
          return { width: w, height: h, getContext: () => null, toBlob: (cb) => cb(null) };
        },
      }),
    /Unsafe SVG rejected before rendering/,
  );
  assert.equal(calledCanvas, false);

  // Must reject unsafe external @import inside fontFaceCss.
  await assert.rejects(
    () =>
      renderSvgToWebp3x('<svg width="50" height="50"></svg>', {
        fontFaceCss: '@import url("https://evil.example/font.css");',
        documentFonts: fontsMock,
        loadImage: async () => ({ source: {} as CanvasImageSource, width: 50, height: 50 }),
        createCanvas: (w, h) => ({ width: w, height: h, getContext: () => null, toBlob: (cb) => cb(null) }),
      }),
    /Unsafe fontFaceCss/,
  );
});
