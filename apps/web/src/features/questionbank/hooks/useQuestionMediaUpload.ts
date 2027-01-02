import { useEffect, useRef, useState, type ClipboardEvent, type Dispatch, type SetStateAction } from 'react';
import { externalFetch } from '../../../shared/api/http';
import { questionBankClient, type MediaAsset } from '../api/questionbank-client';
import { prepareDraftStemFigure } from '../utils/prepareDraftStemFigure';
import type { QuestionCreateState } from '../questionCreate';

interface UseQuestionMediaUploadOptions {
  pending: string;
  setPending: (value: string) => void;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  getCsrfToken: () => Promise<string>;
  questionCode: string;
  scopeKey: string;
  isAdmin: boolean;
  setCreate: Dispatch<SetStateAction<QuestionCreateState>>;
}

export function useQuestionMediaUpload({
  pending,
  setPending,
  setError,
  setNotice,
  getCsrfToken,
  questionCode,
  scopeKey,
  isAdmin,
  setCreate,
}: UseQuestionMediaUploadOptions) {
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaAsset, setMediaAsset] = useState<MediaAsset | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [showDrawingPad, setShowDrawingPad] = useState(false);
  const mediaRequest = useRef(0);
  const optionRequest = useRef(false);
  const [failedOptionUpload, setFailedOptionUpload] = useState<number | null>(null);
  const reservation = useRef<{ id: string; expiresAt: string; scope: string } | null>(null);
  const scope = useRef(scopeKey);

  function resetPrivateMedia() {
    if (pending === 'media' && !optionRequest.current) setPending('');
    reservation.current = null;
    mediaRequest.current += 1;
    setMediaFile(null);
    setMediaAsset(null);
    setImagePreviewUrl('');
    setFailedOptionUpload(null);
    setCreate(prev => ({ ...prev, imageAssetId: '', imageAlt: '', optionAssetIds: prev.optionAssetIds.map(() => '') }));
  }

  useEffect(() => {
    const changed = scope.current !== scopeKey;
    scope.current = scopeKey;
    if (isAdmin && changed && (reservation.current || mediaFile || mediaAsset || failedOptionUpload !== null)) {
      resetPrivateMedia();
      setError('تغير تصنيف السؤال أو كوده؛ أعد رفع الصور لهذا السؤال.');
    }
    // The reservation belongs exclusively to this scope, never to a subsequent draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  async function uploadInitialFigure(file: File, code: string, csrf: string, expectedScope: string) {
    if (!isAdmin) return questionBankClient.uploadAsset(file, code, 'question_image', csrf);
    const bytes = await prepareDraftStemFigure(file);
    if (scope.current !== expectedScope) throw new Error('تغير تصنيف السؤال أثناء تجهيز الصورة.');
    let binding = reservation.current;
    if (binding && (binding.scope !== expectedScope || Date.parse(binding.expiresAt) <= Date.now())) {
      throw new Error('انتهى حجز الصور أو تغير تصنيف السؤال؛ أعد تجهيز الصور.');
    }
    if (!binding) {
      const created = await questionBankClient.reserveQuestionCreation(code, csrf);
      if (scope.current !== expectedScope) throw new Error('تغير تصنيف السؤال أثناء حجز الصور.');
      binding = { ...created, scope: expectedScope };
      reservation.current = binding;
    }
    const asset = await questionBankClient.uploadPrivateDraftFigure(binding.id, 1, bytes, csrf);
    if (scope.current !== expectedScope || reservation.current !== binding) throw new Error('تغير تصنيف السؤال أثناء رفع الصور.');
    return asset;
  }

  function creationReservationId() {
    const binding = reservation.current;
    return binding && binding.scope === scopeKey && Date.parse(binding.expiresAt) > Date.now() ? binding.id : '';
  }

  useEffect(() => {
    if (imagePreviewUrl) return () => URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  function selectImage(file: File) {
    if (optionRequest.current) return;
    mediaRequest.current += 1;
    setMediaFile(file);
    setMediaAsset(null);
    setImagePreviewUrl(URL.createObjectURL(file));
    setNotice('');
    setError('');
    setCreate((prev) => ({
      ...prev,
      imageAssetId: '',
      imageAlt: prev.imageAlt || file.name.replace(/\.[^/.]+$/, ''),
    }));
  }

  async function verifyImage(file: File, code: string, closeDrawing=false, remember?:(id:string,csrf?:string)=>Promise<boolean>) {
    const request = ++mediaRequest.current;
    setPending('media');
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const asset = await uploadInitialFigure(file, code, csrf, scopeKey);
      if (request !== mediaRequest.current) return;
      if (asset.status !== 'active') {
        setError('لم يكتمل التحقق من الصورة. أعد محاولة الرفع.');
        return;
      }
      const sourceSaved=remember?await remember(asset.id,csrf):true;
      if(request!==mediaRequest.current)return;
      if(!sourceSaved)setNotice('أُدرج الرسم، لكن تعذّر حفظ مصدره القابل للتعديل على الخادم؛ يمكنك تعديله في هذه الجلسة فقط، ولن يُستعاد بعد إغلاق الصفحة.');
      setMediaAsset(asset);
      if (closeDrawing) setShowDrawingPad(false);
      setCreate((prev) => ({ ...prev, imageAssetId: asset.id }));
    } catch (err) {
      if (request === mediaRequest.current) {
        setError(err instanceof Error ? err.message : 'تعذر رفع الصورة. أعد المحاولة.');
      }
    } finally {
      if (request === mediaRequest.current) setPending('');
    }
  }

  async function handleImageFile(file: File, closeDrawing=false, remember?:(id:string,csrf?:string)=>Promise<boolean>) {
    if (pending === 'create' || pending === 'media' || optionRequest.current) return;
    if (isAdmin && !questionCode.trim()) { setError('أدخل كود السؤال وتصنيفه قبل إدراج الرسم أو الصورة.'); return; }
    selectImage(file);

    let code = questionCode.trim();
    if (!code) {
      code = `Q-${Date.now().toString().slice(-6)}`;
      setCreate((prev) => ({ ...prev, questionCode: code }));
    }

    await verifyImage(file, code, closeDrawing, remember);
  }

  async function handleInsertDrawing(dataUrl: string, remember?:(id:string,csrf?:string)=>Promise<boolean>) {
    try {
      const res = await externalFetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `geom-drawing-${Date.now()}.png`, { type: 'image/png' });
      await handleImageFile(file,true,remember);
    } catch {
      setError('تعذر حفظ وإدراج الرسم الهندسي.');
    }
  }

  async function uploadOptionImage(index: number, file: File, remember?:(id:string,csrf?:string)=>Promise<boolean>) {
    if (!isAdmin || pending || optionRequest.current || (failedOptionUpload !== null && failedOptionUpload !== index) || !questionCode.trim()) {
      setError('أدخل كود السؤال أولاً وتأكد من انتهاء الرفع السابق.');
      return false;
    }
    optionRequest.current = true;
    setPending('media');
    setError('');
    try {
      const csrf = await getCsrfToken();
      const asset = await uploadInitialFigure(file, questionCode.trim(), csrf, scopeKey);
      if (asset.status !== 'active' || !asset.verifiedAt) throw new Error('لم يكتمل التحقق من صورة الخيار.');
      const sourceSaved=remember?await remember(asset.id,csrf):true;setFailedOptionUpload(null);
      if(!sourceSaved)setNotice('أُدرج رسم الخيار، لكن تعذّر حفظ مصدره القابل للتعديل على الخادم؛ يمكنك تعديله في هذه الجلسة فقط، ولن يُستعاد بعد إغلاق الصفحة.');
      setCreate(prev => ({
        ...prev, optionAssetIds: prev.optionAssetIds.map((id, i) => i === index ? asset.id : id),
      }));
      return true;
    } catch (error) {
      setFailedOptionUpload(index);
      setError(error instanceof Error ? error.message : 'تعذر رفع صورة الخيار.');
      return false;
    } finally {
      optionRequest.current = false;
      setPending('');
    }
  }

  function handlePasteImage(e: ClipboardEvent) {
    const files = Array.from(e.clipboardData.files);
    const image = files.find((f) => f.type.startsWith('image/'));
    if (image) {
      e.preventDefault();
      void handleImageFile(image);
    }
  }

  function removeImage() {
    if (optionRequest.current) return;
    mediaRequest.current += 1;
    if (pending === 'media') setPending('');
    setMediaFile(null);
    setMediaAsset(null);
    setImagePreviewUrl('');
    setError('');
    setCreate((prev) => ({ ...prev, imageAssetId: '' }));
  }

  async function uploadMedia() {
    if (pending === 'media' || pending === 'create' || mediaAsset || optionRequest.current) return;
    if (!mediaFile || !questionCode.trim()) {
      return setError('أدخل كود السؤال واختر ملفاً قبل الرفع.');
    }
    await verifyImage(mediaFile, questionCode.trim());
  }

  return {
    mediaFile,
    setMediaFile,
    mediaAsset,
    setMediaAsset,
    imagePreviewUrl,
    setImagePreviewUrl,
    showDrawingPad,
    setShowDrawingPad,
    selectImage,
    handleInsertDrawing,
    handlePasteImage,
    removeImage,
    uploadMedia,
    uploadOptionImage,
    failedOptionUpload,
    creationReservationId,
    resetPrivateMedia,
    isOptionUploading: () => optionRequest.current,
    cancelFailedOptionUpload: () => { setFailedOptionUpload(null); setError(''); },
  };
}
