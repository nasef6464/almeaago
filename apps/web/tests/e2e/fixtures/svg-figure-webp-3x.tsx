import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/latin-400.css';
import '@fontsource/tajawal/latin-700.css';
import { buildValidatedFigureSvg } from '../../../src/features/questionbank/utils/figureTemplates/buildValidatedFigureSvg';
import { renderSvgToWebp3x } from '../../../src/features/questionbank/utils/svgToWebp';
import { loadTajawalFontFaceCss } from '../../../src/features/questionbank/utils/tajawalFontEmbed';

interface FixtureReport {
  builtOk: boolean;
  fontCssHasWoff2DataUri: boolean;
  fontCssCachedMatch: boolean;
  mimeType: string;
  width: number;
  height: number;
  decodedWidth: number;
  decodedHeight: number;
  sizeBytes: number;
  riffHeader: string;
  webpHeader: string;
  nonWhiteInkPixels: number;
  tajawalReady: boolean;
  foreignNumberRejected: boolean;
  foreignNumbers: string[];
  maliciousSvgRejected: boolean;
  xssTriggered: boolean;
}

async function runLiveConversion() {
  const root = document.getElementById('root');
  if (!root) return;

  try {
    const built = buildValidatedFigureSvg(
      {
        kind: 'triangle',
        rightAngle: true,
        vertices: ['أ', 'ب', 'ج'],
        sides: { a: '4 سم', b: '3 سم', c: '5 سم' },
        angles: { A: '53°', C: '37°' },
        dimensions: { width: 360, height: 240 },
        facts: [3, 4, 5, 53, 37],
      },
      'في المثلث القائم أ ب ج، احسب مساحة المثلث إذا علمت أن الأضلاع 3 سم و4 سم والوتر 5 سم',
    );
    if (!built.ok) {
      throw new Error(`Expected valid template SVG, got: ${built.reasons.join('; ')}`);
    }

    const [fontCssFirst, fontCssSecond] = await Promise.all([
      loadTajawalFontFaceCss(),
      loadTajawalFontFaceCss(),
    ]);

    const rendered = await renderSvgToWebp3x(built.svg, {
      scale: 3,
      quality: 0.92,
      fontFaceCss: fontCssFirst,
    });

    const bytes = new Uint8Array(await rendered.blob.arrayBuffer());
    const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));

    // Decode produced WebP in real browser ImageBitmap & measure actual drawn ink pixels.
    const bitmap = await createImageBitmap(rendered.blob);
    const verifyCanvas = document.createElement('canvas');
    verifyCanvas.width = bitmap.width;
    verifyCanvas.height = bitmap.height;
    const vCtx = verifyCanvas.getContext('2d');
    if (!vCtx) throw new Error('Failed to create verification 2d canvas');
    vCtx.drawImage(bitmap, 0, 0);
    const pixels = vCtx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let nonWhiteInkPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const a = pixels[i + 3];
      if (a > 200 && (r < 120 || g < 120 || b < 180)) {
        nonWhiteInkPixels += 1;
      }
    }

    const previewImg = document.createElement('img');
    previewImg.src = URL.createObjectURL(rendered.blob);
    previewImg.width = 360;
    previewImg.height = 240;
    previewImg.alt = 'مثلث قائم';
    root.appendChild(previewImg);

    const foreignRes = buildValidatedFigureSvg(
      { kind: 'triangle', sides: { a: '4', b: '3', c: '88' }, facts: [3, 4] },
      'مثلث أضلاعه 3 و 4',
    );

    let maliciousSvgRejected = false;
    try {
      await renderSvgToWebp3x('<svg onload="window.svgFigureXss=1" width="100" height="100"></svg>', {
        fontFaceCss: fontCssFirst,
      });
    } catch {
      maliciousSvgRejected = true;
    }

    const report: FixtureReport = {
      builtOk: built.ok,
      fontCssHasWoff2DataUri: fontCssFirst.includes('data:font/woff2;base64,'),
      fontCssCachedMatch: fontCssFirst === fontCssSecond,
      mimeType: rendered.mimeType,
      width: rendered.width,
      height: rendered.height,
      decodedWidth: bitmap.width,
      decodedHeight: bitmap.height,
      sizeBytes: rendered.sizeBytes,
      riffHeader: ascii(0, 4),
      webpHeader: ascii(8, 12),
      nonWhiteInkPixels,
      tajawalReady: rendered.tajawalReady,
      foreignNumberRejected: !foreignRes.ok,
      foreignNumbers: foreignRes.ok ? [] : foreignRes.unexpectedNumbers,
      maliciousSvgRejected,
      xssTriggered: Boolean((window as { svgFigureXss?: unknown }).svgFigureXss),
    };

    const output = document.createElement('pre');
    output.dataset.testid = 'webp-result';
    output.textContent = JSON.stringify(report);
    root.appendChild(output);
  } catch (err) {
    const errorEl = document.createElement('pre');
    errorEl.dataset.testid = 'webp-error';
    errorEl.textContent = err instanceof Error ? err.message : String(err);
    root.appendChild(errorEl);
  }
}

void runLiveConversion();
