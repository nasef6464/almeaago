export interface PrintImageState {
  questionNumber: number;
  complete: boolean;
  naturalWidth: number;
  failed: boolean;
}

export interface PrintImageSummary {
  ready: boolean;
  failedQuestionNumbers: number[];
}

// A printable copy is ready only when every question image actually
// loaded. A failed or broken (zero natural width) image blocks printing
// and is named by question number, so a PDF never comes out silently
// incomplete (Instinct review 2026-12-14).
export function summarizePrintImages(images: PrintImageState[]): PrintImageSummary {
  const failedQuestionNumbers = images
    .filter((img) => img.failed || (img.complete && img.naturalWidth === 0))
    .map((img) => img.questionNumber);
  const pending = images.some((img) => !img.complete && !img.failed);
  return {
    ready: failedQuestionNumbers.length === 0 && !pending,
    failedQuestionNumbers,
  };
}
