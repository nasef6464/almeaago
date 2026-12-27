import { loadGeneratedSvgImage } from '../svgToWebp';

/** Lossless transparent 3x PNG handoff for the existing drawing upload adapter.
 * The adapter encodes WebP once; avoid a lossy WebP-to-PNG roundtrip. */
export async function renderGeneratedFigurePngDataUrl(rawSvg: string, fontFaceCss: string): Promise<string> {
  const image = await loadGeneratedSvgImage(rawSvg, fontFaceCss);
  const width = Math.round((image.logicalWidth ?? image.width) * 3);
  const height = Math.round((image.logicalHeight ?? image.height) * 3);
  if (width < 1 || height < 1 || width > 4096 || height > 4096) throw new Error('Invalid generated figure dimensions');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image.source, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}
