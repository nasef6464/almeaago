import type { questionBankClient } from '../api/questionbank-client';
import type { EditableImportItem } from '../utils/questionImportItemReview';
import { IMPORT_DRAFT_MAX_ITEMS, isImportDraftWithinBytes, isImportDraftWithinDepth } from './questionImportDraftLimits.ts';

export interface BankSimilarityMeta {
  totalQuestions: number;
  withDHashCount: number;
  missingDHashCount: number;
  scannedCount: number;
  hasMore: boolean;
}

export interface ImportPreview {
  items: EditableImportItem[];
  error: string | null;
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const optional = (value: unknown, test: (v: unknown) => boolean) =>
  value === undefined || value === null || test(value);
const isString = (value: unknown) => typeof value === 'string';
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const strings = (value: unknown) => Array.isArray(value) && value.every(slot => slot === null || isString(slot));
const fields = (value: Record<string, unknown>, keys: string[], test: (v: unknown) => boolean) =>
  keys.every(key => optional(value[key], test));

// Validate only fields the editor reads, not the academic/server schema.
// Unknown fields and incomplete draft objects remain unchanged for preflight.
function isEditableImportItem(value: unknown): value is EditableImportItem {
  if (!record(value) || !optional(value.questionCode, isString)) return false;
  if (!optional(value.version, record)) return false;
  if (!record(value.version)) return true;
  const v = value.version;
  if (!fields(v, ['difficulty','imageAssetId','explanation','hint','solvingStrategy'], isString) ||
      !optional(v.correctOptionIndex, finite)) return false;
  if (!optional(v.skillLinks, links => Array.isArray(links) && links.every(link =>
    record(link) && fields(link, ['skillId','relationType'], isString)))) return false;
  if (!optional(v.aiContext, ctx => record(ctx) &&
    fields(ctx, ['readableText','speechText','visualDescription'], isString) &&
    optional(ctx.optionTexts, strings))) return false;
  return optional(v.sourceMeta, meta => {
    if (!record(meta) ||
      !fields(meta, ['sourceItemId','dhash','detectedText','sourcePageAssetId'], isString) ||
      !fields(meta, ['printedPageNumber','printedQuestionNumber'], finite)) return false;
    if (!optional(meta.cropRect, crop => record(crop) && fields(crop, ['x','y','w','h'], finite))) return false;
    return optional(meta.learnerPresentation, presentation => record(presentation) &&
      fields(presentation, ['questionNumber','optionLabelStyle','mathDirection'], isString) &&
      optional(presentation.optionLabels, strings));
  });
}

export function inspectImportPreview(text: string): ImportPreview {
  const invalid = (error: string): ImportPreview => ({ items: [], error });
  if (!isImportDraftWithinBytes(text)) {
    return invalid('يتجاوز نص JSON الحد الأقصى (5 ميجابايت). قسّم الملف إلى دفعات أصغر؛ لن يُحفظ هذا النص تلقائيًا.');
  }
  if (!text.trim()) return { items: [], error: null };
  if (!isImportDraftWithinDepth(text)) {
    return invalid('تداخل حقول JSON عميق جدًا. بسّط البنية قبل معاينة الدفعة.');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch {
    return invalid('صيغة JSON غير صالحة. صحح النص قبل فحص الدفعة.');
  }
  if (!Array.isArray(parsed)) return invalid('أدخل قائمة عناصر JSON بين قوسين مربعين.');
  if (parsed.length > IMPORT_DRAFT_MAX_ITEMS) {
    return invalid('الحد الأقصى للدفعة 100 سؤال. قسّم القائمة؛ لم تُحذف الأسئلة.');
  }
  for (let index = 0; index < parsed.length; index++) {
    if (!isEditableImportItem(parsed[index])) {
      return invalid(`تعذر معاينة العنصر ${index + 1}: صيغة أحد حقول العرض غير صحيحة. صحح النص.`);
    }
  }
  return { items: parsed as EditableImportItem[], error: null };
}

export function parseImportItems(text: string): EditableImportItem[] {
  return inspectImportPreview(text).items;
}

function editableItemsForChange(text: string): EditableImportItem[] {
  const preview = inspectImportPreview(text);
  if (preview.error) throw new Error(preview.error);
  return preview.items;
}

export function applyBulkDifficultyToJson(
  text: string,
  difficulty: 'easy' | 'medium' | 'hard',
): string | null {
  const parsed = editableItemsForChange(text);
  if (parsed.length === 0) return null;
  const next = parsed.map((cur) => ({
    ...cur,
    version: { ...(cur.version || {}), difficulty },
  }));
  return JSON.stringify(next, null, 2);
}

type ImportSkill = { id: string; kind: string; parentSkillId?: string; status?: string };
export function applyBulkMainSkillToJson(text: string, mainSkillId: string, skills: ImportSkill[]): string | null {
  const active = skills.filter(skill => skill.status === undefined || skill.status === 'active');
  const byId = new Map(active.map(skill => [skill.id, skill]));
  if (byId.get(mainSkillId)?.kind !== 'main' || byId.get(mainSkillId)?.parentSkillId) throw new Error('اختر مهارة رئيسية صالحة من المادة الحالية.');
  const parsed = editableItemsForChange(text);
  if (parsed.length === 0) return null;
  const next = parsed.map((cur) => {
    const otherLinks = (
      Array.isArray(cur.version?.skillLinks) ? cur.version!.skillLinks : []
    ).filter((l) => l?.relationType !== 'main');
    const subLinks = otherLinks.filter(link => link?.relationType === 'sub');
    if (!subLinks.length && active.some(skill => skill.kind === 'sub' && skill.parentSkillId === mainSkillId)) {
      throw new Error('لم تُعدّل الدفعة: المهارة الرئيسية تتطلب مهارة فرعية. راجع تصنيف كل سؤال أولًا.');
    }
    if (subLinks.some(link => !link.skillId || byId.get(link.skillId)?.kind !== 'sub' || byId.get(link.skillId)?.parentSkillId !== mainSkillId)) {
      throw new Error('لم تُعدّل الدفعة: توجد مهارات فرعية لا تنتمي للمهارة المختارة. راجع تصنيف كل سؤال أولًا.');
    }
    if (otherLinks.some(link => !link.skillId || !byId.has(link.skillId) || link.skillId === mainSkillId)) {
      throw new Error('لم تُعدّل الدفعة: توجد روابط غير متوافقة مع المهارة الرئيسية المختارة.');
    }
    return {
      ...cur,
      version: {
        ...(cur.version || {}),
        skillLinks: [{ skillId: mainSkillId, relationType: 'main' }, ...otherLinks],
      },
    };
  });
  return JSON.stringify(next, null, 2);
}

export function updateImportItemInJson(
  text: string,
  index: number,
  updater: (item: EditableImportItem) => EditableImportItem,
): string | null {
  const parsed = editableItemsForChange(text);
  if (index < 0 || index >= parsed.length) return null;
  const next = [...parsed];
  next[index] = updater(next[index]);
  return JSON.stringify(next, null, 2);
}

export function removeImportItemInJson(text: string, index: number): string | null {
  const parsed = editableItemsForChange(text);
  if (index < 0 || index >= parsed.length) return null;
  const next = parsed.filter((_, i) => i !== index);
  return JSON.stringify(next, null, 2);
}

export async function fetchBankSimilarityCandidates(
  client: Pick<typeof questionBankClient, 'getImportSimilarityCandidates'>,
  pathId: string,
  subjectId: string,
  signal?: AbortSignal,
): Promise<{
  items: Array<{ questionId: string; questionCode: string; dhash?: string }>;
  meta: BankSimilarityMeta | null;
}> {
  const collected: Array<{ questionId: string; questionCode: string; dhash?: string }> = [];
  let offset = 0;
  let lastMeta: BankSimilarityMeta | null = null;
  const seen = new Set<string>();
  const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  for (let page = 0; page < 5; page++) {
    signal?.throwIfAborted();
    const res = await client.getImportSimilarityCandidates(pathId, subjectId, 100, offset, signal);
    signal?.throwIfAborted();
    const {items,totalQuestions,withDHashCount,missingDHashCount,scannedCount,hasMore,nextOffset} = res;
    // The current endpoint returns exact bounded page metadata. An inconsistent
    // live catalogue must not be displayed as an exhaustive visual comparison.
    if (!Array.isArray(items) || items.length > 100 ||
      !count(totalQuestions) || !count(withDHashCount) || !count(missingDHashCount) ||
      !count(scannedCount) || !count(nextOffset) || typeof hasMore !== 'boolean' ||
      totalQuestions !== withDHashCount + missingDHashCount ||
      scannedCount !== offset + items.length || scannedCount > withDHashCount ||
      nextOffset !== scannedCount || hasMore !== (scannedCount < withDHashCount) ||
      (hasMore && items.length !== 100) ||
      (lastMeta && (totalQuestions !== lastMeta.totalQuestions || withDHashCount !== lastMeta.withDHashCount))) {
      throw new Error('Inconsistent visual similarity page');
    }
    for (const item of items) {
      if (!item || typeof item.questionId !== 'string' || !item.questionId || seen.has(item.questionId) ||
        typeof item.questionCode !== 'string' || !item.questionCode ||
        typeof item.dhash !== 'string' || !/^[a-fA-F0-9]{16}$/.test(item.dhash)) {
        throw new Error('Inconsistent visual similarity candidate');
      }
      seen.add(item.questionId);
      collected.push(item);
    }
    lastMeta = {totalQuestions,withDHashCount,missingDHashCount,scannedCount,hasMore};
    if (!hasMore) break;
    offset = nextOffset;
  }
  return { items: collected, meta: lastMeta };
}
