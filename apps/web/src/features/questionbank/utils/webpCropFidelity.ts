export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function parseWebPChunks(bytes: Uint8Array): { hasVP8L: boolean; hasVP8: boolean } {
  if (bytes.length < 20) {
    throw new Error('ملف WebP الناتج غير مكتمل.');
  }
  const tag = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') {
    throw new Error('ترويسة RIFF/WEBP غير صالحة في الملف المقصوص.');
  }
  let offset = 12;
  let hasVP8L = false;
  let hasVP8 = false;
  while (offset + 8 <= bytes.length) {
    const fourCC = tag(offset);
    const size =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24);
    if (fourCC === 'VP8L') hasVP8L = true;
    if (fourCC === 'VP8 ') hasVP8 = true;
    if (size < 0) break;
    offset += 8 + size + (size % 2);
  }
  if (!hasVP8L && !hasVP8) {
    throw new Error('لم يتم العثور على مقطع ترميز WebP صالح (VP8L/VP8).');
  }
  return { hasVP8L, hasVP8 };
}

export async function verifyCroppedWebPFidelity(
  sourcePixels: ImageData,
  blob: Blob,
  expectedW: number,
  expectedH: number,
): Promise<{
  cropEncoding: 'webp_lossless' | 'webp_q100_verified';
  cropSha256: string;
  maxPixelDelta: number;
  meanPixelDelta: number;
}> {
  const buf = await blob.arrayBuffer();
  const { hasVP8L } = parseWebPChunks(new Uint8Array(buf));
  const cropSha256 = await computeSha256Hex(buf);

  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width !== expectedW || bitmap.height !== expectedH) {
      throw new Error(`تعارض أبعاد الصورة المقصوصة (${bitmap.width}x${bitmap.height} != ${expectedW}x${expectedH}).`);
    }
    const verifyCanvas = document.createElement('canvas');
    verifyCanvas.width = expectedW;
    verifyCanvas.height = expectedH;
    const vCtx = verifyCanvas.getContext('2d');
    if (!vCtx) {
      throw new Error('تعذر تهيئة سياق التحقق من جودة القص.');
    }
    vCtx.drawImage(bitmap, 0, 0);
    const decoded = vCtx.getImageData(0, 0, expectedW, expectedH).data;
    const src = sourcePixels.data;
    let maxPixelDelta = 0;
    let sumDelta = 0;
    for (let i = 0; i < src.length; i++) {
      const diff = Math.abs(src[i] - decoded[i]);
      if (diff > maxPixelDelta) maxPixelDelta = diff;
      sumDelta += diff;
    }
    const meanPixelDelta = src.length > 0 ? Number((sumDelta / src.length).toFixed(4)) : 0;
    if (!hasVP8L && (maxPixelDelta > 24 || meanPixelDelta > 2.0)) {
      throw new Error(
        `فشل التحقق من جودة القص (انحراف البكسلات max=${maxPixelDelta}, mean=${meanPixelDelta}).`,
      );
    }
    return {
      cropEncoding: hasVP8L && maxPixelDelta === 0 ? 'webp_lossless' : 'webp_q100_verified',
      cropSha256,
      maxPixelDelta,
      meanPixelDelta,
    };
  } finally {
    bitmap.close();
  }
}
