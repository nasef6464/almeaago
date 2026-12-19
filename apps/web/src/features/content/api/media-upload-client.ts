import { apiFetch } from '../../../shared/api/http';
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

function putWithProgress(
  url: string,
  headers: Record<string, string>,
  bytes: ArrayBuffer,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('تم إلغاء الرفع.', 'AbortError'));
    };
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`فشل رفع الملف إلى التخزين (${xhr.status}).`));
      }
    };
    xhr.onerror = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(new Error('تعذر الاتصال بخادم التخزين أثناء الرفع.'));
    };
    xhr.onabort = () => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(new DOMException('تم إلغاء الرفع.', 'AbortError'));
    };
    xhr.send(bytes);
  });
}

export async function uploadMediaFile(options: UploadMediaOptions): Promise<UploadedMediaAsset> {
  const { file, kind, code, getCsrfToken, onProgress, signal } = options;
  const bytes = await file.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException('تم إلغاء الرفع.', 'AbortError');
  }

  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const csrf = await getCsrfToken();
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');

  // Upload handshakes opt out of the default 15s API timeout: storage
  // verification can outlast it for large files (the XHR PUT is separate).
  const presignRes = await apiFetch('/api/v1/media/uploads/presign', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    signal,
    body: JSON.stringify({
      kind,
      questionCode: code,
      mimeType,
      sizeBytes: file.size,
      sha256,
    }),
  }, { timeoutMs: 0 });
  if (!presignRes.ok) {
    const errBody = await presignRes.json().catch(() => ({}));
    throw new Error(errBody?.message || 'تعذر تهيئة رابط الرفع المؤقت.');
  }

  const presigned = (await presignRes.json()) as {
    asset: { id: string; publicUrl?: string; mimeType?: string; sizeBytes?: number };
    uploadRequired: boolean;
    upload?: { url: string; headers?: Record<string, string> };
  };

  if (presigned.uploadRequired) {
    if (!presigned.upload?.url) {
      throw new Error('رابط الرفع المؤقت غير متوفر.');
    }
    await putWithProgress(
      presigned.upload.url,
      presigned.upload.headers || { 'Content-Type': mimeType },
      bytes,
      onProgress,
      signal,
    );
    const completeRes = await apiFetch(`/api/v1/media/uploads/${encodeURIComponent(presigned.asset.id)}/complete`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': csrf },
      signal,
    }, { timeoutMs: 0 });
    if (!completeRes.ok) {
      const errBody = await completeRes.json().catch(() => ({}));
      throw new Error(errBody?.message || 'تعذر اعتماد اكتمال رفع الملف.');
    }
  } else {
    onProgress?.(100);
  }

  return {
    assetId: presigned.asset.id,
    publicUrl: presigned.asset.publicUrl || '',
    mimeType,
    sizeBytes: file.size,
  };
}
