import type { CandidateQuestionRegion } from './smartQuestionFactory';

// The original File and analysis remain in memory. Only the existing import
// draft's PDF identity metadata is persisted after the user opens the cropper.
export interface BookPageAnalysis {
  page: number;
  width: number;
  height: number;
  count: number;
  candidates: CandidateQuestionRegion[];
}

export interface BookImportHandoff {
  file: File;
  sha256: string;
  pageCount: number;
  selectedPage: number;
  pages: BookPageAnalysis[];
}

export function bookCandidatesForPage(
  book: BookImportHandoff | undefined,
  sha256: string,
  pageCount: number,
  pageNumber: number,
  size: { w: number; h: number },
): CandidateQuestionRegion[] {
  if (!book || book.sha256 !== sha256 || book.pageCount !== pageCount) return [];
  const page = book.pages.find((item) => item.page === pageNumber);
  if (!page || page.width < 1 || page.height < 1 || size.w < 1 || size.h < 1) return [];
  return page.candidates.flatMap((candidate) => {
    const { x, y, w, h } = candidate.rect;
    const sx = size.w / page.width;
    const sy = size.h / page.height;
    const left = Math.max(0, Math.round(x * sx));
    const top = Math.max(0, Math.round(y * sy));
    const right = Math.min(size.w, Math.round((x + w) * sx));
    const bottom = Math.min(size.h, Math.round((y + h) * sy));
    return right > left && bottom > top
      ? [{ ...candidate, rect: { x: left, y: top, w: right - left, h: bottom - top } }]
      : [];
  });
}
