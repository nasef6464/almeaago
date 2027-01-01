import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import { Eye, Upload, X } from 'lucide-react';
import type { MutableRefObject } from 'react';
import {
  LazySharedVideoPlayer,
  type SharedVideoPlayerHandle,
} from '../../learning/components/LazySharedVideoPlayer';
import type { CreateLessonInput } from '../api/content-types';
import { lessonPreviewVideoUrl } from './lessonStudentPreviewModel';
import { uploadMediaFile } from '../api/media-upload-client';

interface LessonVideoSectionProps {
  lessonId?: string;
  title: string;
  canMutate: boolean;
  uploadingVideo: boolean;
  setUploadingVideo: (value: boolean) => void;
  videoUploadProgress: number;
  setVideoUploadProgress: (value: number) => void;
  videoUploadError: string;
  setVideoUploadError: (value: string) => void;
  videoUploadAbortRef: MutableRefObject<AbortController | null>;
  videoSource: CreateLessonInput['videoSource'];
  setVideoSource: (value: CreateLessonInput['videoSource']) => void;
  videoUrl: string;
  setVideoUrl: (value: string) => void;
  previewVideoUrl: string;
  setPreviewVideoUrl: (value: string) => void;
  assetIds: string[];
  setAssetIds: (value: string[]) => void;
  showVideoPreview: boolean;
  setShowVideoPreview: (updater: (prev: boolean) => boolean) => void;
  previewVideoTime: number;
  setPreviewVideoTime: (value: number) => void;
  previewPlayerRef: MutableRefObject<SharedVideoPlayerHandle | null>;
  getCsrfToken(): Promise<string>;
}

export function LessonVideoSection({
  lessonId,
  title,
  canMutate,
  uploadingVideo,
  setUploadingVideo,
  videoUploadProgress,
  setVideoUploadProgress,
  videoUploadError,
  setVideoUploadError,
  videoUploadAbortRef,
  videoSource,
  setVideoSource,
  videoUrl,
  setVideoUrl,
  previewVideoUrl,
  setPreviewVideoUrl,
  assetIds,
  setAssetIds,
  showVideoPreview,
  setShowVideoPreview,
  previewVideoTime,
  setPreviewVideoTime,
  previewPlayerRef,
  getCsrfToken,
}: LessonVideoSectionProps) {
  return (
    <section className="grid gap-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-[180px_1fr]">
      <label className="space-y-2">
        <span className="text-sm font-black text-gray-700">مصدر الفيديو</span>
        <select
          disabled={!canMutate || uploadingVideo}
          value={videoSource}
          onChange={(event) => {
            const next = event.target.value as CreateLessonInput['videoSource'];
            if (next !== videoSource && (next === 'upload' || videoSource === 'upload')) {
              setAssetIds([]);
              setVideoUrl('');
              setPreviewVideoUrl('');
              setVideoUploadError('');
            }
            setVideoSource(next);
          }}
          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
        >
          <option value="youtube">YouTube</option>
          <option value="vimeo">Vimeo</option>
          <option value="upload">Media/R2</option>
        </select>
      </label>
      <label className="space-y-2">
        <span className="text-sm font-black text-gray-700">رابط الفيديو</span>
        <input
          disabled={!canMutate || uploadingVideo || videoSource === 'upload'}
          type="url"
          maxLength={2048}
          value={videoUrl}
          onChange={(event) => setVideoUrl(event.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          placeholder="https://..."
        />
      </label>
      {videoSource === 'upload' ? (
        <div className="md:col-span-2 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black text-indigo-900">رفع فيديو مباشرة إلى R2 (MP4 / WebM)</p>
              <p className="text-[11px] font-medium text-indigo-700">يرفع الملف مباشرة عبر رابط موقّع دون تمرير البايتات عبر خادم التطبيق.</p>
            </div>
            <div className="flex items-center gap-2">
              {uploadingVideo ? (
                <button
                  type="button"
                  onClick={() => videoUploadAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-50"
                >
                  <X size={14} />
                  إلغاء الرفع ({videoUploadProgress}%)
                </button>
              ) : (
                <label className={`inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white cursor-pointer hover:bg-indigo-700 ${!canMutate ? 'opacity-50 pointer-events-none' : ''}`}>
                  <Upload size={14} />
                  {assetIds.length > 0 ? 'استبدال ملف الفيديو' : 'اختيار ورفع فيديو'}
                  <UnifiedFileInput
                    policy={UPLOAD_POLICIES.lessonVideo}
                    disabled={!canMutate || uploadingVideo}
                    className="hidden"
                    onError={setVideoUploadError}
                    hideInlineError
                    onFile={async ({ file }) => {
                      setVideoUploadError('');
                      setVideoUploadProgress(0);
                      setUploadingVideo(true);
                      const controller = new AbortController();
                      videoUploadAbortRef.current = controller;
                      try {
                        const uploaded = await uploadMediaFile({
                          file,
                          kind: 'lesson_video',
                          code: `LES-${lessonId || Date.now()}`,
                          getCsrfToken,
                          onProgress: setVideoUploadProgress,
                          signal: controller.signal,
                        });
                        setVideoUrl('');
                        setAssetIds([uploaded.assetId]);
                        // Immediate playable preview of the just-uploaded
                        // file; after save/reopen the staff signed URL
                        // (previewVideoUrl) takes over.
                        setPreviewVideoUrl(URL.createObjectURL(file));
                      } catch (cause: unknown) {
                        if (cause instanceof DOMException && cause.name === 'AbortError') {
                          setVideoUploadError('تم إلغاء رفع الفيديو. يمكنك إعادة المحاولة في أي وقت.');
                        } else {
                          setVideoUploadError(cause instanceof Error ? cause.message : 'تعذر رفع الفيديو.');
                        }
                      } finally {
                        setUploadingVideo(false);
                        videoUploadAbortRef.current = null;
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>
          {uploadingVideo ? (
            <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100">
              <div className="h-full bg-indigo-600 transition-all" style={{ width: `${videoUploadProgress}%` }} />
            </div>
          ) : null}
          {videoUploadError ? (
            <p className="text-xs font-bold text-rose-700">{videoUploadError}</p>
          ) : null}
          {assetIds.length > 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
              <span>ملف الفيديو مرتبط ({assetIds[0]}) — يُوقّع مؤقتًا للطالب المخول فقط.</span>
              {canMutate ? (
                <button type="button" onClick={() => { setAssetIds([]); setPreviewVideoUrl(''); }} className="text-rose-700 hover:underline">
                  فك ربط الملف
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {lessonPreviewVideoUrl({ videoSource, videoUrl, previewVideoUrl }) ? (
        <div className="md:col-span-2 pt-2 border-t border-gray-100 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowVideoPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-black text-indigo-700 hover:bg-indigo-50 transition cursor-pointer"
            >
              <Eye size={15} />
              {showVideoPreview ? 'إخفاء معاينة الفيديو' : 'معاينة الفيديو وضبط التوقيت التفاعلي'}
            </button>
            {showVideoPreview ? (
              <span className="text-xs font-mono font-bold text-gray-500">
                موضع التشغيل الحالي:{' '}
                <span className="font-black text-indigo-600">
                  {Math.floor(previewVideoTime / 60)}:
                  {String(previewVideoTime % 60).padStart(2, '0')}
                </span>
              </span>
            ) : null}
          </div>
          {showVideoPreview ? (
            <div className="max-w-xl mx-auto w-full aspect-video rounded-2xl overflow-hidden border border-gray-200 shadow-sm bg-black">
              <LazySharedVideoPlayer
                ref={previewPlayerRef}
                url={lessonPreviewVideoUrl({ videoSource, videoUrl, previewVideoUrl })}
                title={title || 'معاينة الفيديو'}
                onTimeUpdate={(sec) => setPreviewVideoTime(Math.floor(sec))}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
