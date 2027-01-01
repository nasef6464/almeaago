import type { AdminTaxonomyBootstrap, AdminTaxonomySkill } from '../../taxonomy/api/taxonomy-admin-client';
import type { QuestionPresentationPreset } from './questionPresentationDefaults';

export type FactoryTaxonomyScope = {
  snapshot?: string;
  path: { id: string; code: string; name: string };
  subject: { id: string; code: string; name: string; levelId?: string };
  skills: Array<Pick<AdminTaxonomySkill, 'id' | 'code' | 'name' | 'description' | 'kind' | 'parentSkillId'>>;
};

export interface FactoryPackageSnapshot {
  id: string;
  skillCodes: Set<string>;
}

export interface FactoryPackageIssue {
  index: number;
  field: string;
  code: string;
  // Warnings (duplicate visible choices, book exception) never block import.
  severity?: 'warning';
}

export const FACTORY_PACKAGE_SCHEMA_VERSION = 1;
export const FACTORY_PACKAGE_MAX_ITEMS = 1000;
export const writtenFieldBytes = { clientKey: 128, skillCode: 128, text: 20000, explanation: 30000 } as const;
export const writtenOptionLimits = { min: 2, max: 12, bytes: 20000 } as const;
export const FACTORY_PACKAGE_BATCH_SIZE = 100;

/** Pure scoped projection; the caller must already be authorized to read admin taxonomy. */
export function buildFactoryTaxonomyScope(data: AdminTaxonomyBootstrap, pathId: string, subjectId: string): FactoryTaxonomyScope {
  const path = data.paths.find((entry) => entry.id === pathId && entry.status === 'active');
  const subject = data.subjects.find((entry) => entry.id === subjectId && entry.pathId === pathId && entry.status === 'active');
  if (!path || !subject) throw new Error('Invalid taxonomy scope');
  const skills = data.skills.filter((entry) => entry.subjectId === subjectId && entry.status === 'active');
  const byId = new Map(skills.map((entry) => [entry.id, entry]));
  const codes = new Set<string>();
  for (const skill of skills) {
    if (!skill.code.trim() || codes.has(skill.code)) throw new Error('Ambiguous skill code');
    codes.add(skill.code);
    const seen = new Set([skill.id]);
    let parent = skill.parentSkillId;
    if (skill.kind === 'sub' && !parent) throw new Error('Missing parent');
    while (parent) {
      const entry = byId.get(parent);
      if (!entry || seen.has(parent)) throw new Error('Invalid skill ancestry');
      seen.add(parent);
      parent = entry.parentSkillId;
    }
  }
  return {
    ...(typeof data.snapshot === 'string' && data.snapshot.trim() ? { snapshot: data.snapshot.trim() } : {}),
    path: { id: path.id, code: path.code, name: path.name },
    subject: { id: subject.id, code: subject.code, name: subject.name, levelId: subject.levelId },
    skills: skills
      .map(({ id, code, name, description, kind, parentSkillId }) => ({ id, code, name, description, kind, parentSkillId }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

function fnv1a64(value: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const char of value) {
    hash ^= BigInt(char.codePointAt(0) ?? 0);
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, '0');
}

/** Deterministic client-side scope fingerprint for a downloaded package; not an authorization token. */
export function buildFactoryTaxonomySnapshotId(scope: FactoryTaxonomyScope): string {
  if (scope.snapshot?.trim()) return scope.snapshot.trim();
  return 'ALMEAA-SCOPE-' + fnv1a64(JSON.stringify({
    path: scope.path.code,
    subject: scope.subject.code,
    skills: scope.skills.map((skill) => [skill.id, skill.code, skill.kind, skill.parentSkillId ?? '']),
  })).toUpperCase();
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnly = (value: Record<string, unknown>, allowed: readonly string[]) => Object.keys(value).every((key) => allowed.includes(key));
const validText = (value: unknown, maxBytes: number): value is string => typeof value === 'string' && value.trim().length > 0 && new TextEncoder().encode(value).length <= maxBytes;

const PACKAGE_KEYS = ['schemaVersion', 'taxonomySnapshot', 'items'] as const;
const ITEM_KEYS = ['clientKey', 'skillCode', 'text', 'options', 'correctOptionIndex', 'explanation', 'presentation', 'source'] as const;
const SOURCE_KEYS = ['documentCode', 'sourceItemId', 'printedPageNumber', 'printedQuestionNumber'] as const;
const PRESENTATION_KEYS = ['optionLabelStyle', 'mathDirection', 'numericStyle'] as const;

export function validateFactoryPackage(pkg: unknown, snapshot: FactoryPackageSnapshot): FactoryPackageIssue[] {
  const issues: FactoryPackageIssue[] = [];
  const add = (index: number, field: string, code: string) => issues.push({ index, field, code });
  if (!record(pkg) || pkg.schemaVersion !== FACTORY_PACKAGE_SCHEMA_VERSION || !hasOnly(pkg, PACKAGE_KEYS)) {
    add(-1, record(pkg) && pkg.kind === 'almeaa-original-authoring-guide/v1' ? 'resultTemplate' : 'package', 'invalid_package');
    return issues;
  }
  if (!validText(snapshot.id, 128) || !(snapshot.skillCodes instanceof Set) || pkg.taxonomySnapshot !== snapshot.id) {
    add(-1, 'taxonomySnapshot', 'snapshot_mismatch');
  }
  const items = pkg.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > FACTORY_PACKAGE_MAX_ITEMS) {
    add(-1, 'items', 'invalid_count');
    return issues;
  }
  const clients = new Set<string>();
  const sources = new Set<string>();
  items.forEach((value, index) => {
    if (!record(value) || !hasOnly(value, ITEM_KEYS)) {
      add(index, 'item', 'invalid_item');
      return;
    }
    for (const [field, max] of Object.entries(writtenFieldBytes)) {
      if (!validText(value[field], max)) add(index, field, 'invalid_text');
    }
    const clientKey = value.clientKey;
    if (validText(clientKey, 128)) {
      const key = clientKey.trim();
      if (clients.has(key)) add(index, 'clientKey', 'duplicate');
      clients.add(key);
    }
    if (!snapshot.skillCodes.has(String(value.skillCode ?? ''))) add(index, 'skillCode', 'unknown_skill');
    const options = value.options;
    const validOptions = Array.isArray(options) && options.length >= writtenOptionLimits.min && options.length <= writtenOptionLimits.max && options.every((option) => validText(option, writtenOptionLimits.bytes));
    if (!validOptions) add(index, 'options', 'invalid_options');
    else if (new Set(options.map((option: string) => option.trim())).size !== options.length) issues.push({ index, field: 'options', code: 'duplicate_options', severity: 'warning' });
    const correctOptionIndex = value.correctOptionIndex;
    if (typeof correctOptionIndex !== 'number' || !Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || !Array.isArray(options) || correctOptionIndex >= options.length) {
      add(index, 'correctOptionIndex', 'invalid_index');
    }
    if (value.presentation !== undefined) {
      const presentation = value.presentation;
      const validPresentation = record(presentation) && hasOnly(presentation, PRESENTATION_KEYS)
        && (!('optionLabelStyle' in presentation) || presentation.optionLabelStyle === 'arabic' || presentation.optionLabelStyle === 'latin')
        && (!('mathDirection' in presentation) || presentation.mathDirection === 'rtl' || presentation.mathDirection === 'ltr')
        && (!('numericStyle' in presentation) || ['context','preserve','arabic-indic','western'].some(mode=>mode===presentation.numericStyle));
      if (!validPresentation) add(index, 'presentation', 'invalid_presentation');
    }
    const source = value.source;
    if (!record(source) || !hasOnly(source, SOURCE_KEYS) || !validText(source.documentCode, 128) || !validText(source.sourceItemId, 256)) {
      add(index, 'source', 'invalid_source');
      return;
    }
    const sourceKey = source.sourceItemId.trim();
    if (sources.has(sourceKey)) add(index, 'source.sourceItemId', 'duplicate');
    sources.add(sourceKey);
    for (const field of ['printedPageNumber', 'printedQuestionNumber'] as const) {
      const coordinate = source[field];
      if (field in source && (typeof coordinate !== 'number' || !Number.isSafeInteger(coordinate) || coordinate < 1)) {
        add(index, 'source.' + field, 'invalid_coordinate');
      }
    }
  });
  return issues;
}

export function splitFactoryPackageBatches<T>(items: T[], size = FACTORY_PACKAGE_BATCH_SIZE): T[][] {
  if (!Array.isArray(items) || items.length < 1 || items.length > FACTORY_PACKAGE_MAX_ITEMS) throw new RangeError('Expected 1–1000 items');
  if (!Number.isInteger(size) || size < 1 || size > FACTORY_PACKAGE_BATCH_SIZE) throw new RangeError('Batch size must be 1–100');
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) batches.push(items.slice(index, index + size));
  return batches;
}


export interface FactoryPackageSource {
  documentCode: string;
  sourceItemId: string;
  printedPageNumber?: number;
  printedQuestionNumber?: number;
}

export interface FactoryPackageItem {
  clientKey: string;
  skillCode: string;
  text: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  presentation?: { optionLabelStyle?: 'arabic' | 'latin'; mathDirection?: 'rtl' | 'ltr'; numericStyle?: 'context'|'preserve'|'arabic-indic'|'western' };
  source: FactoryPackageSource;
}

export interface FactoryPackage {
  schemaVersion: 1;
  taxonomySnapshot: string;
  items: FactoryPackageItem[];
}

export interface FactoryImportManifestItem {
  questionCode: string;
  version: Record<string, unknown>;
}

export interface FactoryPackageAdaptResult {
  items: FactoryImportManifestItem[];
  issues: FactoryPackageIssue[];
}

export type FactorySkillLink = { skillId: string; relationType: 'main' | 'sub' };

/** Canonical direct main/sub branch; never treat a subskill as main. */
export function factorySkillLinks(scope: Pick<FactoryTaxonomyScope, 'skills'>, skillCode: string): FactorySkillLink[] | null {
  const skill = scope.skills.find(entry => entry.code === skillCode);
  if (!skill) return null;
  if (skill.kind === 'main' && !skill.parentSkillId) {
    if (scope.skills.some(child => child.kind === 'sub' && child.parentSkillId === skill.id)) return null;
    return [{ skillId: skill.id, relationType: 'main' }];
  }
  if (skill.kind !== 'sub' || !skill.parentSkillId) return null;
  const parent = scope.skills.find(entry => entry.id === skill.parentSkillId && entry.kind === 'main' && !entry.parentSkillId);
  return parent ? [{ skillId: parent.id, relationType: 'main' }, { skillId: skill.id, relationType: 'sub' }] : null;
}

const padNumber = (value: number, width: number) => String(value).padStart(width, '0');
const validDocumentCode = (value: string) => value.length > 0 && value.length <= 80 && /^[A-Z0-9_-]+$/.test(value);

/** Converts a structurally valid external package into the existing import manifest. No network or persistence. */
export function adaptFactoryPackageToImportItems(
  pkg: unknown,
  scope: FactoryTaxonomyScope,
  presentationDefault: QuestionPresentationPreset,
): FactoryPackageAdaptResult {
  const snapshot: FactoryPackageSnapshot = {
    id: buildFactoryTaxonomySnapshotId(scope),
    skillCodes: new Set(scope.skills.map((skill) => skill.code)),
  };
  const validationIssues = validateFactoryPackage(pkg, snapshot);
  if (validationIssues.some((issue) => issue.severity !== 'warning')) return { items: [], issues: validationIssues };
  const data = pkg as FactoryPackage;
  const pathId = scope.path.id;
  const subjectId = scope.subject.id;
  const prefix = [scope.path.code, scope.subject.code]
    .map((value) => value.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '_'))
    .filter(Boolean)
    .join('-') || 'QDR-QNT';
  const issues: FactoryPackageIssue[] = [];
  const codes = new Set<string>();
  const sourceIDs = new Set<string>();
  const items: FactoryImportManifestItem[] = [];

  data.items.forEach((item, index) => {
    const skillLinks = factorySkillLinks(scope, item.skillCode);
    if (!skillLinks) {
      const selected = scope.skills.find(entry => entry.code === item.skillCode);
      const needsSub = selected?.kind === 'main' && scope.skills.some(child => child.kind === 'sub' && child.parentSkillId === selected.id);
      issues.push({ index, field: 'skillCode', code: needsSub ? 'skill_requires_subskill' : 'invalid_skill_branch' });
      return;
    }
    const documentCode = item.source.documentCode.trim().toUpperCase();
    const sourceItemId = item.source.sourceItemId.trim().toUpperCase();
    if (!validDocumentCode(documentCode)) {
      issues.push({ index, field: 'source.documentCode', code: 'invalid_document_code' });
      return;
    }
    if (sourceItemId.length < 3 || sourceItemId.length > 200) {
      issues.push({ index, field: 'source.sourceItemId', code: 'invalid_source_item_id' });
      return;
    }
    const printedPageNumber = item.source.printedPageNumber ?? 1;
    const printedQuestionNumber = item.source.printedQuestionNumber ?? index + 1;
    if (!Number.isInteger(printedPageNumber) || printedPageNumber < 1 || !Number.isInteger(printedQuestionNumber) || printedQuestionNumber < 0) {
      issues.push({ index, field: 'source', code: 'invalid_coordinate' });
      return;
    }
    const questionCode = `${prefix}-${documentCode}-P${padNumber(printedPageNumber, 3)}-Q${padNumber(printedQuestionNumber, 2)}`;
    if (codes.has(questionCode)) {
      issues.push({ index, field: 'questionCode', code: 'duplicate_question_code' });
      return;
    }
    if (sourceIDs.has(sourceItemId)) {
      issues.push({ index, field: 'source.sourceItemId', code: 'duplicate' });
      return;
    }
    codes.add(questionCode);
    sourceIDs.add(sourceItemId);
    const learnerPresentation = {
      ...presentationDefault,
      ...(item.presentation?.optionLabelStyle ? { optionLabelStyle: item.presentation.optionLabelStyle } : {}),
      ...(item.presentation?.mathDirection ? { mathDirection: item.presentation.mathDirection } : {}),
      ...(item.presentation?.numericStyle ? { numericStyle: item.presentation.numericStyle } : {}),
    };
    items.push({
      questionCode,
      version: {
        pathId,
        subjectId,
        type: 'mcq',
        difficulty: 'medium',
        text: item.text,
        optionsEmbeddedInImage: false,
        correctOptionIndex: item.correctOptionIndex,
        options: item.options.map((text) => ({ text, assetId: '' })),
        explanation: item.explanation,
        skillLinks,
        sourceMeta: {
          documentCode,
          sourceItemId,
          printedPageNumber,
          printedQuestionNumber,
          externalClientKey: item.clientKey,
          learnerPresentation,
        },
      },
    });
  });
  const allIssues = [...validationIssues, ...issues];
  return { items: issues.length > 0 ? [] : items, issues: allIssues };
}

export function formatFactoryIssues(issues: FactoryPackageIssue[], currentSnapshot?: string): string {
  const fixes: Record<string,string> = {
    skill_requires_subskill: 'اختر مهارة فرعية نشطة من هذه الرئيسية',
    unknown_skill: 'اختر رمز مهارة من القالب الحالي',
    invalid_options: 'أدخل من ' + writtenOptionLimits.min + ' إلى ' + writtenOptionLimits.max + ' اختيارات نصية غير فارغة',
    invalid_index: 'أدخل رقم الاختيار الصحيح بدءًا من الصفر',
    duplicate: 'استخدم معرّفًا غير مكرر',
    duplicate_options: 'فيه اختياران ظاهران متطابقان؛ إن كانا كذلك في المصدر أبقهما كما هما',
    invalid_text: 'أدخل نصًا غير فارغ وراجع حد البايتات في القالب',
  };
  const details = issues
    .slice(0, 4)
    .map(({index,field,code}) => {
      const fix = field === 'resultTemplate'
        ? 'رفعت ملف التعليمات. احفظ محتوى resultTemplate بعد تعبئته في ملف JSON مستقل ثم ارفعه'
        : fixes[code];
      return (index >= 0 ? '#' + (index + 1) + ' ' : '') + field + ':' + code + (fix ? ' (' + fix + ')' : '');
    })
    .join('، ');
  if (currentSnapshot && issues.some(issue => issue.code === 'snapshot_mismatch')) {
    return details + ' — البصمة الحالية: ' + currentSnapshot + '. نزّل حزمة التأليف الجديدة وراجع رموز المهارات ثم أعد تجهيز الملف؛ لا تستبدل البصمة فقط.';
  }
  return details;
}
