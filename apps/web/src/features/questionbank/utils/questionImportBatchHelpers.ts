import type { questionBankClient } from '../api/questionbank-client';
import type { EditableImportItem } from '../components/QuestionImportItemReview';

export interface BankSimilarityMeta {
  totalQuestions: number;
  withDHashCount: number;
  missingDHashCount: number;
  scannedCount: number;
  hasMore: boolean;
}

export function parseImportItems(text: string): EditableImportItem[] {
  try {
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as EditableImportItem[]) : [];
  } catch {
    return [];
  }
}

export function applyBulkDifficultyToJson(
  text: string,
  difficulty: 'easy' | 'medium' | 'hard',
): string | null {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const next = (parsed as EditableImportItem[]).map((cur) => ({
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
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  const next = (parsed as EditableImportItem[]).map((cur) => {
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
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || index < 0 || index >= parsed.length) return null;
  const next = [...(parsed as EditableImportItem[])];
  next[index] = updater(next[index]);
  return JSON.stringify(next, null, 2);
}

export function removeImportItemInJson(text: string, index: number): string | null {
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed) || index < 0 || index >= parsed.length) return null;
  const next = (parsed as EditableImportItem[]).filter((_, i) => i !== index);
  return JSON.stringify(next, null, 2);
}

export async function fetchBankSimilarityCandidates(
  client: Pick<typeof questionBankClient, 'getImportSimilarityCandidates'>,
  pathId: string,
  subjectId: string,
): Promise<{
  items: Array<{ questionId: string; questionCode: string; dhash?: string }>;
  meta: BankSimilarityMeta | null;
}> {
  const collected: Array<{ questionId: string; questionCode: string; dhash?: string }> = [];
  let offset = 0;
  let lastMeta: BankSimilarityMeta | null = null;
  for (let page = 0; page < 5; page++) {
    const res = await client.getImportSimilarityCandidates(pathId, subjectId, 100, offset);
    collected.push(...(res.items || []));
    lastMeta = {
      totalQuestions: res.totalQuestions ?? collected.length,
      withDHashCount: res.withDHashCount ?? collected.length,
      missingDHashCount: res.missingDHashCount ?? 0,
      scannedCount: res.scannedCount ?? collected.length,
      hasMore: Boolean(res.hasMore),
    };
    if (!res.hasMore || (res.nextOffset ?? 0) <= offset) break;
    offset = res.nextOffset ?? offset + 100;
  }
  return { items: collected, meta: lastMeta };
}
