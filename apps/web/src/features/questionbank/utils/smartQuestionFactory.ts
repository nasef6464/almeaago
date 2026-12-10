import * as pdfjsLib from 'pdfjs-dist';

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CandidateQuestionRegion {
  id: string;
  rect: CropRect;
  source: 'pdf_text_layout' | 'ink_projection';
  confidence: number;
  textPreview?: string;
}

export interface SkillSuggestion {
  skillId: string;
  skillName: string;
  score: number;
  reason: string;
}

export type SimilarityTier = 'exact_visual' | 'near_duplicate' | 'similar' | 'distinct';

export function normalizeArabicForMatch(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();
}

export function computeDHashFromCanvas(sourceCanvas: HTMLCanvasElement): string {
  const w = 9;
  const h = 8;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    gray[j] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }
  let hash = 0n;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w - 1; x++) {
      const left = gray[y * w + x];
      const right = gray[y * w + x + 1];
      hash = (hash << 1n) | (left > right ? 1n : 0n);
    }
  }
  return hash.toString(16).padStart(16, '0');
}

export function hammingDistance(hexA: string, hexB: string): number {
  if (!/^[a-f0-9]{16}$/i.test(hexA) || !/^[a-f0-9]{16}$/i.test(hexB)) {
    return 64;
  }
  let diff = BigInt('0x' + hexA) ^ BigInt('0x' + hexB);
  let dist = 0;
  while (diff > 0n) {
    dist += Number(diff & 1n);
    diff >>= 1n;
  }
  return dist;
}

export function classifyVisualSimilarity(distance: number): SimilarityTier {
  if (distance === 0) return 'exact_visual';
  if (distance <= 5) return 'near_duplicate';
  if (distance <= 12) return 'similar';
  return 'distinct';
}

export function suggestSkillForText(
  text: string,
  skills: Array<{ id: string; name: string; code?: string }>,
): SkillSuggestion | null {
  const norm = normalizeArabicForMatch(text);
  if (!norm || skills.length === 0) return null;
  let best: SkillSuggestion | null = null;
  for (const sk of skills) {
    const normName = normalizeArabicForMatch(sk.name);
    const tokens = normName.split(/[\s\-_/،,()]+/).filter((t) => t.length >= 2);
    let score = 0;
    const matched: string[] = [];
    for (const token of tokens) {
      if (norm.includes(token)) {
        score += token.length >= 4 ? 2 : 1;
        matched.push(token);
      }
    }
    if (sk.code && norm.includes(sk.code.toLowerCase())) {
      score += 3;
      matched.push(sk.code);
    }
    if (score > 0 && (!best || score > best.score)) {
      best = {
        skillId: sk.id,
        skillName: sk.name,
        score,
        reason: matched.slice(0, 3).join('، '),
      };
    }
  }
  return best;
}

export function detectCandidateRegionsFromImageData(
  imageData: Pick<ImageData, 'width' | 'height' | 'data'>,
  options?: { minGapPx?: number; minBandHeightPx?: number; paddingPx?: number },
): CandidateQuestionRegion[] {
  const { width, height, data } = imageData;
  if (width < 20 || height < 20) return [];
  const minGap = options?.minGapPx ?? Math.max(18, Math.round(height * 0.03));
  const minBandH = options?.minBandHeightPx ?? Math.max(16, Math.round(height * 0.03));
  const pad = options?.paddingPx ?? 6;

  // Compute row ink density (dark or colored non-white pixels)
  const rowInk = new Uint8Array(height);
  for (let y = 0; y < height; y++) {
    let inkCount = 0;
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (data[idx + 3] > 20 && lum < 236) {
        inkCount++;
      }
    }
    if (inkCount >= Math.max(3, Math.floor(width * 0.008))) {
      rowInk[y] = 1;
    }
  }

  // Group into vertical bands separated by >= minGap blank rows
  const bands: Array<{ y1: number; y2: number }> = [];
  let inBand = false;
  let bandStart = 0;
  let gapRun = 0;
  for (let y = 0; y < height; y++) {
    if (rowInk[y] === 1) {
      if (!inBand) {
        inBand = true;
        bandStart = y;
      }
      gapRun = 0;
    } else if (inBand) {
      gapRun++;
      if (gapRun >= minGap) {
        bands.push({ y1: bandStart, y2: y - gapRun });
        inBand = false;
        gapRun = 0;
      }
    }
  }
  if (inBand) {
    bands.push({ y1: bandStart, y2: height - 1 });
  }

  const regions: CandidateQuestionRegion[] = [];
  for (const band of bands) {
    if (band.y2 - band.y1 + 1 < minBandH) continue;
    let minX = width;
    let maxX = 0;
    for (let y = band.y1; y <= band.y2; y++) {
      const rowOffset = y * width * 4;
      for (let x = 0; x < width; x++) {
        const idx = rowOffset + x * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        if (data[idx + 3] > 20 && lum < 236) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxX - minX + 1 < 20) continue;
    const x = Math.max(0, minX - pad);
    const y = Math.max(0, band.y1 - pad);
    const w = Math.min(width - x, maxX - minX + 1 + pad * 2);
    const h = Math.min(height - y, band.y2 - band.y1 + 1 + pad * 2);
    regions.push({
      id: `cand-ink-${regions.length + 1}`,
      rect: { x, y, w, h },
      source: 'ink_projection',
      confidence: 0.78,
    });
  }
  return regions;
}

const QUESTION_START_RE = /^(\s*(?:س|Q)?\s*[0-9٠-٩]{1,3}\s*[-.)ـ:]|\([0-9٠-٩]{1,3}\))/i;

export async function detectCandidateRegionsFromPdfPage(
  page: pdfjsLib.PDFPageProxy,
  scale: number,
  fallbackImageData?: Pick<ImageData, 'width' | 'height' | 'data'>,
): Promise<CandidateQuestionRegion[]> {
  try {
    const viewport = page.getViewport({ scale });
    const textContent = await page.getTextContent();
    const rawItems: Array<{ str: string; x: number; y: number; w: number; h: number }> = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontSize = Math.max(8, Math.hypot(tx[0], tx[1]));
      const pt = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
      const w = Math.max(4, item.width * scale);
      const h = Math.max(fontSize, (item.height || fontSize) * scale);
      rawItems.push({
        str: item.str.trim(),
        x: Math.max(0, pt[0]),
        y: Math.max(0, pt[1] - h),
        w,
        h,
      });
    }
    if (rawItems.length === 0) {
      return fallbackImageData ? detectCandidateRegionsFromImageData(fallbackImageData) : [];
    }

    // Group items into visual lines by vertical proximity
    rawItems.sort((a, b) => (Math.abs(a.y - b.y) > 8 ? a.y - b.y : a.x - b.x));
    const lines: Array<{ text: string; x1: number; y1: number; x2: number; y2: number }> = [];
    for (const it of rawItems) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(it.y - last.y1) <= Math.max(8, it.h * 0.6)) {
        last.text = `${last.text} ${it.str}`.trim();
        last.x1 = Math.min(last.x1, it.x);
        last.y1 = Math.min(last.y1, it.y);
        last.x2 = Math.max(last.x2, it.x + it.w);
        last.y2 = Math.max(last.y2, it.y + it.h);
      } else {
        lines.push({ text: it.str, x1: it.x, y1: it.y, x2: it.x + it.w, y2: it.y + it.h });
      }
    }

    // Group lines into question blocks by question markers or large vertical gaps
    const blocks: Array<{ texts: string[]; x1: number; y1: number; x2: number; y2: number }> = [];
    const avgLineH = lines.reduce((acc, l) => acc + (l.y2 - l.y1), 0) / Math.max(1, lines.length);
    for (const line of lines) {
      const prev = blocks[blocks.length - 1];
      const startsQuestion = QUESTION_START_RE.test(line.text);
      const largeGap = prev ? line.y1 - prev.y2 > avgLineH * 1.6 : false;
      if (!prev || startsQuestion || largeGap) {
        blocks.push({ texts: [line.text], x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2 });
      } else {
        prev.texts.push(line.text);
        prev.x1 = Math.min(prev.x1, line.x1);
        prev.y1 = Math.min(prev.y1, line.y1);
        prev.x2 = Math.max(prev.x2, line.x2);
        prev.y2 = Math.max(prev.y2, line.y2);
      }
    }

    const pad = 10;
    const maxW = Math.floor(viewport.width);
    const maxH = Math.floor(viewport.height);
    const regions = blocks
      .map((b, idx) => {
        const x = Math.max(0, Math.floor(b.x1 - pad));
        const y = Math.max(0, Math.floor(b.y1 - pad));
        const w = Math.min(maxW - x, Math.ceil(b.x2 - b.x1 + pad * 2));
        const h = Math.min(maxH - y, Math.ceil(b.y2 - b.y1 + pad * 2));
        return {
          id: `cand-pdf-${idx + 1}`,
          rect: { x, y, w, h },
          source: 'pdf_text_layout' as const,
          confidence: QUESTION_START_RE.test(b.texts[0] || '') ? 0.92 : 0.82,
          textPreview: b.texts.join(' ').slice(0, 120),
        };
      })
      .filter((r) => r.rect.w >= 20 && r.rect.h >= 16);

    if (regions.length > 0) return regions;
    return fallbackImageData ? detectCandidateRegionsFromImageData(fallbackImageData) : [];
  } catch {
    return fallbackImageData ? detectCandidateRegionsFromImageData(fallbackImageData) : [];
  }
}
