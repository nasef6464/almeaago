import { useEffect, useRef, useState, type ClipboardEvent, type Dispatch, type SetStateAction } from 'react';
import { externalFetch } from '../../../shared/api/http';
import { questionBankClient, type MediaAsset } from '../api/questionbank-client';
import type { QuestionCreateState } from '../questionCreate';

interface UseQuestionMediaUploadOptions {
  pending: string;
  setPending: (value: string) => void;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  getCsrfToken: () => Promise<string>;
  questionCode: string;
  setCreate: Dispatch<SetStateAction<QuestionCreateState>>;
}

export function useQuestionMediaUpload({
  pending,
  setPending,
  setError,
  setNotice,
  getCsrfToken,
  questionCode,
  setCreate,
}: UseQuestionMediaUploadOptions) {
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaAsset, setMediaAsset] = useState<MediaAsset | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [showDrawingPad, setShowDrawingPad] = useState(false);
  const mediaRequest = useRef(0);

  useEffect(() => {
    if (imagePreviewUrl) return () => URL.revokeObjectURL(imagePreviewUrl);
  }, [imagePreviewUrl]);

  function selectImage(file: File) {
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

  async function verifyImage(file: File, code: string) {
    const request = ++mediaRequest.current;
    setPending('media');
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const asset = await questionBankClient.uploadAsset(file, code, 'question_image', csrf);
      if (request !== mediaRequest.current) return;
      if (asset.status !== 'active') {
        setError('لم يكتمل التحقق من الصورة. أعد محاولة الرفع.');
        return;
      }
      setMediaAsset(asset);
      setCreate((prev) => ({ ...prev, imageAssetId: asset.id }));
    } catch (err) {
      if (request === mediaRequest.current) {
        setError(err instanceof Error ? err.message : 'تعذر رفع الصورة. أعد المحاولة.');
      }
    } finally {
      if (request === mediaRequest.current) setPending('');
    }
  }

  async function handleImageFile(file: File) {
    if (pending === 'create' || pending === 'media') return;
    selectImage(file);

    let code = questionCode.trim();
    if (!code) {
      code = `Q-${Date.now().toString().slice(-6)}`;
      setCreate((prev) => ({ ...prev, questionCode: code }));
    }

    await verifyImage(file, code);
  }

  async function handleInsertDrawing(dataUrl: string) {
    try {
      const res = await externalFetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `geom-drawing-${Date.now()}.png`, { type: 'image/png' });
      await handleImageFile(file);
      setShowDrawingPad(false);
    } catch {
      setError('تعذر حفظ وإدراج الرسم الهندسي.');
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
    mediaRequest.current += 1;
    if (pending === 'media') setPending('');
    setMediaFile(null);
    setMediaAsset(null);
    setImagePreviewUrl('');
    setError('');
    setCreate((prev) => ({ ...prev, imageAssetId: '' }));
  }

  async function uploadMedia() {
    if (pending === 'media' || pending === 'create' || mediaAsset) return;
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
  };
}
