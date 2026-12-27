import { apiFetch } from '../../../shared/api/http';
import type { QuestionDetail } from '../api/questionbank-client';
import { prepareDraftStemFigure } from './prepareDraftStemFigure';

export async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function validateFigureFile(file: File): Promise<void> {
  const expectedMime = /\.png$/i.test(file.name) ? 'image/png'
    : /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg';
  if (file.type && file.type !== expectedMime) throw new Error(`نوع ملف الرسم ${file.name} لا يطابق امتداده.`);
  try {
    await prepareDraftStemFigure(file);
  } catch (error) {
    throw new Error(`ملف الرسم ${file.name}: ${error instanceof Error ? error.message : 'تعذر تجهيز الصورة.'}`);
  }
}

async function assetSha256(assetId: string): Promise<string> {
  if (!assetId) return '';
  try {
    const response = await apiFetch(`/api/v1/media/assets/${encodeURIComponent(assetId)}`, { credentials: 'include' });
    if (!response.ok) throw new Error('asset lookup failed');
    const data = await response.json() as { asset?: { id?: string; sha256?: string; status?: string } };
    if (data.asset?.id !== assetId || data.asset.status !== 'active' || !/^[a-f0-9]{64}$/i.test(data.asset.sha256 ?? '')) {
      throw new Error('invalid asset metadata');
    }
    return data.asset.sha256!.toLowerCase();
  } catch {
    throw new Error('تعذر التحقق من الرسم الحالي. أعد الفحص قبل إنشاء إصدار جديد.');
  }
}

const hasWrittenUpdate = (current: QuestionDetail) => {
  const meta = current.version.sourceMeta;
  return meta !== null && typeof meta === 'object' && !Array.isArray(meta) && 'writtenUpdate' in meta && Boolean(meta.writtenUpdate);
};
export const currentFigureAssetSha256 = (current: QuestionDetail) =>
  hasWrittenUpdate(current) ? assetSha256(current.version.imageAssetId) : Promise.resolve('');
export const currentOptionAssetSha256 = (current: QuestionDetail) =>
  hasWrittenUpdate(current) ? Promise.all(current.options.map((option) => assetSha256(option.assetId))) : Promise.resolve([] as string[]);

