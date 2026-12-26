const MAX_BYTES = 15 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

export async function prepareDraftStemFigure(file: File): Promise<Blob> {
  if (file.size < 12 || file.size > MAX_BYTES) throw new Error('اختر صورة صالحة بحجم لا يزيد عن 15 ميغابايت.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const tag = (start: number) => String.fromCharCode(...header.subarray(start, start + 4));
  const mimeType = tag(0) === 'RIFF' && tag(8) === 'WEBP' ? 'image/webp'
    : [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => header[index] === byte) ? 'image/png'
    : header[0] === 255 && header[1] === 216 && header[2] === 255 ? 'image/jpeg'
    : '';
  if (!mimeType) throw new Error('اختر ملف صورة بصيغة WebP أو PNG أو JPEG.');
  const original = file.slice(0, file.size, mimeType);
  const decoded = await createImageBitmap(original).catch(() => {
    throw new Error('تعذر قراءة الصورة. اختر ملفًا صالحًا.');
  });
  try {
    if (!decoded.width || !decoded.height || decoded.width * decoded.height > MAX_PIXELS) {
      throw new Error('أبعاد الصورة كبيرة جدًا. الحد الأقصى 16 مليون بكسل.');
    }
    if (mimeType === 'image/webp') return original;
    const canvas = document.createElement('canvas');
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر تجهيز الصورة. جرّب اختيار ملف WebP.');
    context.drawImage(decoded, 0, 0);
    const webp = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 1));
    if (!webp || webp.type !== 'image/webp') throw new Error('تعذر تحويل الصورة. جرّب اختيار ملف WebP.');
    if (webp.size > MAX_BYTES) throw new Error('حجم الصورة بعد التحويل أكبر من 15 ميغابايت.');
    return webp;
  } finally {
    decoded.close();
  }
}
