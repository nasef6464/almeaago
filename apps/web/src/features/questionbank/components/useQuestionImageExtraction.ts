import { useState, type Dispatch, type SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';
import { extractQuestionFromImage } from '../utils/imageOcrExtract';

export function useQuestionImageExtraction({ getCsrfToken, mediaFile, imagePreviewUrl, pathId, setCreate }: {
  getCsrfToken?: () => Promise<string>;
  mediaFile: File | null;
  imagePreviewUrl: string;
  pathId: QuestionCreateState['pathId'];
  setCreate: Dispatch<SetStateAction<QuestionCreateState>>;
}) {
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleExtractFromImage = async () => {
    if (!getCsrfToken || (!mediaFile && !imagePreviewUrl)) return;
    setOcrBusy(true);
    setOcrStatus(null);
    try {
      const csrf = await getCsrfToken();
      const extracted = await extractQuestionFromImage(mediaFile, imagePreviewUrl, csrf, {
        pathId,
      });
      setCreate((prev) => ({
        ...prev,
        text: extracted.text || prev.text,
        options: extracted.options.some(Boolean) ? extracted.options : prev.options,
        correctOptionIndex:
          extracted.correctOptionIndex !== undefined ? extracted.correctOptionIndex : prev.correctOptionIndex,
        explanation: extracted.explanation || prev.explanation,
        solvingStrategy: extracted.solvingStrategy || prev.solvingStrategy,
      }));
      setOcrStatus({ kind: 'ok', text: 'تم استخراج النص والمعادلات والخيارات من الصورة بنجاح — راجعها قبل الحفظ.' });
    } catch (error) {
      setOcrStatus({
        kind: 'err',
        text: error instanceof Error ? error.message : 'تعذر استخراج النص من الصورة.',
      });
    } finally {
      setOcrBusy(false);
    }
  };

  return { ocrBusy, ocrStatus, handleExtractFromImage };
}
