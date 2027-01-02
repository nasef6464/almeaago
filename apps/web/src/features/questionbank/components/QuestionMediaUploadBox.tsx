import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import { ImageUp, Sparkles, Trash2 } from 'lucide-react';
import type { ClipboardEvent, Dispatch, SetStateAction } from 'react';
import type { MediaAsset } from '../api/questionbank-client';
import { LazyQuestionDrawingPad } from './LazyQuestionDrawingPad';

export interface QuestionMediaUploadBoxProps {
  imageAlt: string;
  onImageAltChange: (value: string) => void;
  imageAssetId: string;
  mediaFile: File | null;
  mediaAsset: MediaAsset | null;
  imagePreviewUrl: string;
  pending: string;
  showDrawingPad: boolean;
  setShowDrawingPad: Dispatch<SetStateAction<boolean>>;
  handlePasteImage: (event: ClipboardEvent) => void;
  handleInsertDrawing: (dataUrl: string, remember?:(id:string,csrf?:string)=>Promise<boolean>) => void | Promise<void>;
  selectImage: (file: File) => void;
  removeImage: () => void;
  uploadMedia: () => Promise<void>;
  canExtractOcr: boolean;
  ocrBusy: boolean;
  ocrStatus: { kind: 'ok' | 'err'; text: string } | null;
  onExtractFromImage: () => Promise<void>;
}

export function QuestionMediaUploadBox({
  imageAlt,
  onImageAltChange,
  imageAssetId,
  mediaFile,
  mediaAsset,
  imagePreviewUrl,
  pending,
  showDrawingPad,
  setShowDrawingPad,
  handlePasteImage,
  handleInsertDrawing,
  selectImage,
  removeImage,
  uploadMedia,
  canExtractOcr,
  ocrBusy,
  ocrStatus,
  onExtractFromImage,
}: QuestionMediaUploadBoxProps) {
  return (
    <div data-testid="question-image-upload" className="rounded-2xl border border-violet-200 bg-white p-3.5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageUp size={18} className="text-violet-700" />
          <h3 className="font-black text-sm">صورة السؤال — لصق أو رفع فوري</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDrawingPad((prev) => !prev)}
            disabled={pending==='media'||pending==='create'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition"
            data-testid="question-editor-toggle-drawing"
          >
            <span>📐 {showDrawingPad ? 'إخفاء لوحة الرسم' : 'رسم شكل هندسي'}</span>
          </button>
          {imagePreviewUrl || mediaAsset || imageAssetId ? (
            <button
              type="button"
              onClick={removeImage}
              disabled={pending === 'create'}
              className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              <Trash2 size={14} /> إزالة الصورة
            </button>
          ) : null}
        </div>
      </div>

      {showDrawingPad && (
        <div className="mt-3">
          <LazyQuestionDrawingPad
            assetId={imageAssetId} onInsertImage={handleInsertDrawing}
            onClose={() => setShowDrawingPad(false)}
          />
        </div>
      )}

      <div className="mt-3 space-y-2" onPaste={handlePasteImage}>
        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">وصف صورة السؤال (النص البديل)</label>
          <input
            aria-label="وصف صورة السؤال"
            type="text"
            value={imageAlt}
            onChange={(e) => onImageAltChange(e.target.value)}
            placeholder="وصف صورة السؤال أو النص البديل..."
            className="w-full rounded-xl border bg-white p-2 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <UnifiedFileInput
            policy={UPLOAD_POLICIES.questionImage}
            ariaLabel="ملف صورة السؤال"
            disabled={pending === 'media' || pending === 'create'}
            onFile={({ file }) => selectImage(file)}
            className="block w-full min-w-0 text-xs text-slate-700"
          />
          <button
            type="button"
            onClick={() => void uploadMedia()}
            disabled={!mediaFile || Boolean(mediaAsset) || pending === 'media' || pending === 'create'}
            className="shrink-0 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
          >
            {pending === 'media' ? 'جارٍ التحقق…' : 'رفع وتحقق'}
          </button>
        </div>
        {mediaFile && (
          <div className="space-y-1 text-xs">
            <bdi className="block break-all text-slate-700">{mediaFile.name}</bdi>
            <p role="status" className={`font-bold ${mediaAsset ? 'text-emerald-700' : 'text-slate-600'}`}>
              {mediaAsset ? 'تم التحقق من الصورة وهي جاهزة للحفظ.' : pending === 'media' ? 'جارٍ رفع الصورة والتحقق منها…' : 'ارفع الصورة وتحقق منها قبل حفظ السؤال.'}
            </p>
          </div>
        )}
        {imagePreviewUrl ? (
          <div className="mt-2 space-y-2">
            <div className="overflow-hidden rounded-xl border border-violet-100 bg-slate-50 p-2 text-center">
              <img
                loading="lazy"
                decoding="async"
                src={imagePreviewUrl}
                alt="معاينة صورة السؤال"
                className="mx-auto max-h-48 rounded-lg object-contain"
              />
            </div>
            {canExtractOcr ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={ocrBusy || pending === 'create'}
                  onClick={() => void onExtractFromImage()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles size={14} />
                  <span>{ocrBusy ? 'جارٍ استخراج النص والمعادلات...' : 'استخراج النص والمعادلات من الصورة (AI)'}</span>
                </button>
              </div>
            ) : null}
            {ocrStatus ? (
              <p
                role={ocrStatus.kind === 'err' ? 'alert' : 'status'}
                className={`text-xs font-bold ${ocrStatus.kind === 'err' ? 'text-rose-700' : 'text-emerald-700'}`}
              >
                {ocrStatus.text}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
