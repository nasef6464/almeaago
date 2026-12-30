import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { classifyVisualSimilarity, hammingDistance } from './smartQuestionFactory.ts';

export type EditableImportItem = {
  questionCode?: string;
  version?: {
    difficulty?: 'easy' | 'medium' | 'hard';
    correctOptionIndex?: number;
    imageAssetId?: string;
    explanation?: string;
    hint?: string;
    solvingStrategy?: string;
    aiContext?: {
      readableText?: string;
      speechText?: string;
      visualDescription?: string;
      optionTexts?: string[];
    };
    skillLinks?: Array<{ skillId?: string; relationType?: string }>;
    sourceMeta?: {
      learnerPresentation?: LearnerQuestionPresentation;
      sourceItemId?: string;
      printedPageNumber?: number;
      printedQuestionNumber?: number;
      dhash?: string;
      detectedText?: string;
      sourcePageAssetId?: string;
      cropRect?: { x: number; y: number; w: number; h: number };
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export function itemReviewKey(item: EditableImportItem, presentation?: LearnerQuestionPresentation, scope?: readonly string[]): string {
  // The current authoring contract binds readiness to the exact content,
  // effective presentation, and scope. No previous review survives an edit.
  return JSON.stringify([item, presentation ?? null, scope ?? []]);
}

export function findImportVisualMatches(
  parsedItems: EditableImportItem[],
  bankCandidates: Array<{ questionId: string; questionCode: string; dhash?: string }>,
) {
  return parsedItems.map((item,idx) => {
    const v = item.version || {};
    const itemDHash = typeof v.sourceMeta?.dhash === 'string' ? v.sourceMeta.dhash : '';
    let batchMatch: { idx: number; dist: number; tier: string } | null = null;
    let bankMatch: { questionCode: string; dist: number; tier: string } | null = null;
    if (itemDHash) {
      for (let j = 0; j < parsedItems.length; j++) {
        if (j === idx) continue;
        const otherDHash = typeof parsedItems[j]?.version?.sourceMeta?.dhash === 'string' ? parsedItems[j]!.version!.sourceMeta!.dhash! : '';
        if (!otherDHash) continue;
        const dist = hammingDistance(itemDHash, otherDHash);
        const tier = classifyVisualSimilarity(dist);
        if (tier !== 'distinct' && (!batchMatch || dist < batchMatch.dist)) {
          batchMatch = { idx: j, dist, tier };
        }
      }
      for (const bc of bankCandidates) {
        if (!bc.dhash || bc.questionCode === item.questionCode) continue;
        const dist = hammingDistance(itemDHash, bc.dhash);
        const tier = classifyVisualSimilarity(dist);
        if (tier !== 'distinct' && (!bankMatch || dist < bankMatch.dist)) {
          bankMatch = { questionCode: bc.questionCode, dist, tier };
        }
      }
    }
    return {batchMatch,bankMatch};
  });
}
