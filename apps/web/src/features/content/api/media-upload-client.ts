import { apiFetch } from '../../../shared/api/http';
import { uploadPresignedMedia, type PresignedMedia } from '../../../shared/api/presigned-media-upload';
export type MediaUploadKind =
  | 'question_image'
  | 'question_import_image'
  | 'question_source_page'
  | 'explanation_audio'
  | 'library_document'
  | 'course_thumbnail'
  | 'course_document'
  | 'lesson_video';

export interface UploadedMediaAsset {
  assetId: string;
  publicUrl: string;
  mimeType: string;
  sizeBytes: number;
}

export interface UploadMediaOptions {
  file: File;
  kind: MediaUploadKind;
  code: string;
  getCsrfToken: () => Promise<string>;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

type MediaAsset = { id: string; status: string; publicUrl?: string; mimeType?: string; sizeBytes?: number };

export async function uploadMediaFile(options: UploadMediaOptions): Promise<UploadedMediaAsset> {
  const { file, kind, code, getCsrfToken, onProgress, signal } = options;
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
  let csrf = '';
  // Metadata handshakes retain the content flow's unlimited request timeout:
  // large-file verification may outlast the shared default.
  const asset = await uploadPresignedMedia<MediaAsset>({
    file, kind, code, mimeType, mode: 'xhr', onProgress, signal,
    presign: async (input) => {
      csrf = await getCsrfToken();
      if (signal?.aborted) throw new DOMException('تم إلغاء الرفع.', 'AbortError');
      const response = await apiFetch('/api/v1/media/uploads/presign', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        signal, body: JSON.stringify(input),
      }, { timeoutMs: 0 });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.message || 'تعذر تهيئة رابط الرفع المؤقت.');
      }
      return response.json() as Promise<PresignedMedia<MediaAsset>>;
    },
    complete: async (assetId) => {
      const response = await apiFetch(`/api/v1/media/uploads/${encodeURIComponent(assetId)}/complete`, {
        method: 'POST', credentials: 'include',
        headers: { 'X-CSRF-Token': csrf }, signal,
      }, { timeoutMs: 0 });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.message || 'تعذر اعتماد اكتمال رفع الملف.');
      }
      return (await response.json() as {asset: MediaAsset}).asset;
    },
  });
  return {
    assetId: asset.id,
    publicUrl: asset.publicUrl || '',
    mimeType,
    sizeBytes: file.size,
  };
}
