import type { QuestionFactoryKit } from './questionFactoryKit';
import { factorySkillLinks } from './factoryContract.ts';

export type AuthoringSourceDeclaration = {
  mode: 'original' | 'authorized_reference';
  title: string;
  reference: string;
  rights: 'unknown' | 'operator_confirmed';
};
export type AuthoringRequestOptions = {
  count: number;
  skillCodes: string[];
  language: 'ar' | 'en';
  mathDirection: 'rtl' | 'ltr';
  optionLabelStyle: 'arabic' | 'latin';
  requestId: string;
  bankId?: string;
  sourceDeclaration?: AuthoringSourceDeclaration;
};

export function allocateAuthoringRequest(count: number, skillCodes: string[]) {
  if (!Number.isInteger(count) || count < 1 || count > 100 || skillCodes.length < 1 ||
    skillCodes.length > count || skillCodes.some(code => !code.trim()) || new Set(skillCodes).size !== skillCodes.length) {
    throw new Error('invalid_authoring_allocation');
  }
  const codes = [...skillCodes].sort();
  const each = Math.floor(count / codes.length);
  const remainder = count % codes.length;
  return codes.map((skillCode, index) => ({ skillCode, count: each + (index < remainder ? 1 : 0) }));
}

// This is an instruction manifest, deliberately not an import package.
// Never supply placeholder question content or a guessed answer index.
export function buildFactoryAuthoringRequest(kit: QuestionFactoryKit, options: AuthoringRequestOptions) {
  if (!/^[A-F0-9]{32}$/.test(options.requestId) || !kit.taxonomySnapshot ||
    !['ar', 'en'].includes(options.language) || !['rtl', 'ltr'].includes(options.mathDirection) ||
    !['arabic', 'latin'].includes(options.optionLabelStyle)) throw new Error('invalid_authoring_request');
  const bank=options.bankId?kit.collections.find(collection=>collection.id===options.bankId):undefined;
  if(options.bankId&&!bank)throw new Error('unknown_bank');
  const sourceDeclaration=options.sourceDeclaration??{mode:'original',title:'',reference:'',rights:'unknown'};
  if(!['original','authorized_reference'].includes(sourceDeclaration.mode)||!['unknown','operator_confirmed'].includes(sourceDeclaration.rights)||
    typeof sourceDeclaration.title!=='string'||typeof sourceDeclaration.reference!=='string'||sourceDeclaration.title.length>200||sourceDeclaration.reference.length>400||
    (sourceDeclaration.mode==='authorized_reference'&&!sourceDeclaration.title.trim()&&!sourceDeclaration.reference.trim()))throw new Error('invalid_source_declaration');
  const skills = new Map(kit.skills.map(skill => [skill.code, skill]));
  if (skills.size !== kit.skills.length || options.skillCodes.some(code => !skills.has(code))) throw new Error('unknown_skill');
  if (options.skillCodes.some(code => !factorySkillLinks(kit, code))) throw new Error('اختر المهارة الفرعية النشطة بدلًا من الرئيسية المتفرعة.');
  const allocation = allocateAuthoringRequest(options.count, options.skillCodes);
  const documentCode = 'ORIG-' + options.requestId;
  const slots = allocation.flatMap(({ skillCode, count }) => Array.from({ length: count }, () => ({ skillCode })))
    .map(({ skillCode }, index) => {
      const clientKey = documentCode + '-' + String(index + 1).padStart(3, '0');
      return { clientKey, skillCode, source: { documentCode, sourceItemId: clientKey } };
    });
  return {
    kind: 'almeaa-authoring-request/v1' as const,
    requestSchemaVersion: 1,
    requestId: options.requestId,
    requestType: 'original-questions-human-review-required' as const,
    taxonomySnapshot: kit.taxonomySnapshot,
    scope: kit.scope,
    bank: bank ? {id:bank.id,name:bank.name} : null,
    sourceDeclaration: {...sourceDeclaration,title:sourceDeclaration.title.trim(),reference:sourceDeclaration.reference.trim()},
    questionType: 'mcq' as const,
    difficultyGuidance: 'medium (the current package v1 adapter default; not an item field)',
    count: options.count,
    language: options.language,
    presentation: { mathDirection: options.mathDirection, optionLabelStyle: options.optionLabelStyle },
    allocation,
    skills: allocation.map(({ skillCode }) => {
      const skill = skills.get(skillCode)!;
      return { id: skill.id, code: skill.code, name: skill.name, description: skill.description, kind: skill.kind, parentSkillId: skill.parentSkillId ?? null };
    }),
    slots,
    output: {
      filename: 'questions.json',
      schemaVersion: 1,
      schema: 'questions.schema.json',
      validator: 'node validate-package.mjs questions.json',
      requiredFields: ['clientKey', 'skillCode', 'text', 'options', 'correctOptionIndex', 'explanation', 'source'],
      optionalFields: ['presentation'],
    },
    instructions: [
      'Return one JSON object containing ONLY schemaVersion:1, taxonomySnapshot exactly as provided, and items. The request itself is not importable.',
      'Fill exactly one question per slot; preserve clientKey, skillCode and source exactly. Preserve all allocation counts; do not invent skill codes or substitute other skills.',
      'Every question must be original, independently solved, with 2–12 distinct options, one zero-based correctOptionIndex and an accurate explanation. Review correctness, originality, level and rights before import.',
      'Use the requested language. Apply presentation mathDirection and optionLabelStyle independently. Include explicit presentation on each item.',
      'Use plain UTF-8 text and KaTeX-compatible math delimiters: $...$ or \\(...\\). In JSON escape every LaTeX backslash, for example "$\\\\frac{1}{2}$". No external images, HTML scripts, URLs or answer hints within the question text.',
      'The optional bank and source/rights declaration are operator guidance in this request only, not fields accepted by package v1. Never invent or claim rights. Unknown rights require human review before use. An authorized reference may guide original authoring; do not transcribe source questions into ORIG slots. Use the verified PDF/source import workflow for existing book questions.',
      'ORIG identifiers are synthetic source tracking, not a real exam, book, publication or printed page. Do not invent printed coordinates, ownership, licensing or approval. The importer uses default P001/Qnn as synthetic ordinals.',
      'No workflowStatus, owner, reviewerId, image asset IDs, PDF coordinates or extra fields. Validate with the canonical validator; human review is mandatory. Do not upload or publish automatically.',
    ],
  };
}
export type FactoryAuthoringRequest = ReturnType<typeof buildFactoryAuthoringRequest>;
