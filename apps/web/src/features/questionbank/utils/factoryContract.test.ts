import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FACTORY_PACKAGE_VALIDATOR_CORE_SOURCE } from './factoryPackageDocuments.ts';
import test from 'node:test';
import {
  adaptFactoryPackageToImportItems,
  buildFactoryTaxonomyScope,
  buildFactoryTaxonomySnapshotId,
  formatFactoryIssues,
  splitFactoryPackageBatches,
  validateFactoryPackage,
  type FactoryTaxonomyScope,
} from './factoryContract.ts';

const sample = JSON.parse(readFileSync(new URL('./factoryPackage.example.json', import.meta.url), 'utf8')) as Record<string, any>;
const snapshot = { id: 'DEMO-NOT-LIVE', skillCodes: new Set(['DEMO-ADDITION']) };

function taxonomy() {
  return {
    paths: [{ id: 'p', code: 'P', name: 'مسار', description: '', sortOrder: 0, status: 'active' }],
    levels: [],
    subjects: [{ id: 's', pathId: 'p', code: 'S', name: 'رياضيات', sortOrder: 0, status: 'active' }],
    skills: [
      { id: 'm', subjectId: 's', code: 'M', name: 'الجمع', description: '', kind: 'main', sortOrder: 0, status: 'active' },
      { id: 'c', subjectId: 's', parentSkillId: 'm', code: 'C', name: 'جمع عددين', description: '', kind: 'sub', sortOrder: 1, status: 'active' },
      { id: 'x', subjectId: 'other', code: 'X', name: 'Other', description: '', kind: 'main', sortOrder: 0, status: 'active' },
      { id: 'z', subjectId: 's', code: 'Z', name: 'Inactive', description: '', kind: 'main', sortOrder: 0, status: 'inactive' },
    ],
  } as unknown as Parameters<typeof buildFactoryTaxonomyScope>[0];
}

test('factory scope exports only active skills in the selected subject with valid ancestry', () => {
  const data = taxonomy();
  const result = buildFactoryTaxonomyScope(data, 'p', 's');
  assert.deepEqual(result.skills.map((skill) => skill.id), ['c', 'm']);
  assert.equal(result.skills[0].parentSkillId, 'm');
  assert.equal(data.skills.length, 4);
});

test('factory scope rejects cross-path, inactive subject, duplicate codes, missing parents and cycles', () => {
  assert.throws(() => buildFactoryTaxonomyScope(taxonomy(), 'other', 's'));
  const inactive = taxonomy();
  inactive.subjects[0].status = 'inactive';
  assert.throws(() => buildFactoryTaxonomyScope(inactive, 'p', 's'));
  const duplicate = taxonomy();
  duplicate.skills[1].code = 'M';
  assert.throws(() => buildFactoryTaxonomyScope(duplicate, 'p', 's'), /Ambiguous/);
  const missing = taxonomy();
  missing.skills[1].parentSkillId = 'missing';
  assert.throws(() => buildFactoryTaxonomyScope(missing, 'p', 's'));
  const cycle = taxonomy();
  cycle.skills[0].parentSkillId = 'c';
  assert.throws(() => buildFactoryTaxonomyScope(cycle, 'p', 's'));
});

test('factory snapshot id is deterministic and changes with scope', () => {
  const result = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const same = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  assert.equal(buildFactoryTaxonomySnapshotId(result), buildFactoryTaxonomySnapshotId(same));
  const changed: FactoryTaxonomyScope = { ...result, skills: result.skills.map((skill, index) => index === 0 ? { ...skill, code: 'C2' } : skill) };
  assert.notEqual(buildFactoryTaxonomySnapshotId(result), buildFactoryTaxonomySnapshotId(changed));
});

test('sample package passes local structural checks', () => assert.deepEqual(validateFactoryPackage(sample, snapshot), []));
test('rejects stale snapshot', () => assert.ok(validateFactoryPackage(sample, { ...snapshot, id: 'old' }).some((x) => x.code === 'snapshot_mismatch')));
test('rejects invalid index', () => { const p = structuredClone(sample); p.items[0].correctOptionIndex = 4; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_index')); });
test('rejects duplicate source and client keys', () => { const p = structuredClone(sample); p.items.push(structuredClone(p.items[0])); assert.equal(validateFactoryPackage(p, snapshot).filter((x) => x.code === 'duplicate').length, 2); });
test('rejects unknown skill and unexpected ownership', () => { const p = structuredClone(sample); p.items[0].skillCode = 'unknown'; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'unknown_skill')); p.items[0].owner = 'admin'; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_item')); });
test('rejects invalid presentation', () => { const p = structuredClone(sample); p.items[0].presentation.mathDirection = 'auto'; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_presentation')); });
test('malformed packages fail without throwing', () => { for (const x of [null, [], {}, false, 42, 'bad']) assert.ok(validateFactoryPackage(x, snapshot).length); });
test('UTF-8 byte limits match server text limit', () => { const p = structuredClone(sample); p.items[0].text = 'س'.repeat(10001); assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.field === 'text')); });
test('rejects invalid source coordinates', () => { const p = structuredClone(sample); p.items[0].source.printedPageNumber = 0; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_coordinate')); });
test('rejects blank choices', () => { const p = structuredClone(sample); p.items[0].options[0] = ' '; assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_options')); });
test('rejects oversized package', () => { const p = structuredClone(sample); p.items = Array(1001).fill(p.items[0]); assert.ok(validateFactoryPackage(p, snapshot).some((x) => x.code === 'invalid_count')); assert.throws(() => splitFactoryPackageBatches(p.items)); });
test('does not mutate input', () => { const p = structuredClone(sample), before = structuredClone(p); validateFactoryPackage(p, snapshot); splitFactoryPackageBatches(p.items); assert.deepEqual(p, before); });
test('batch boundaries preserve order and cap at 100', () => { const a = Array.from({ length: 1000 }, (_, i) => i); assert.equal(splitFactoryPackageBatches(a).length, 10); assert.deepEqual(splitFactoryPackageBatches(a).flat(), a); assert.deepEqual(splitFactoryPackageBatches(a.slice(0, 101)).map((x) => x.length), [100, 1]); assert.throws(() => splitFactoryPackageBatches([])); assert.throws(() => splitFactoryPackageBatches([1, 2], 101)); });

test('adapter converts a valid external package to a text-only import manifest', () => {
  const full = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const scope = { ...full, skills: full.skills.filter(skill => skill.id !== 'c') };
  const pkg = structuredClone(sample);
  pkg.taxonomySnapshot = buildFactoryTaxonomySnapshotId(scope);
  pkg.items[0].skillCode = 'M';
  pkg.items[0].source = { documentCode: 'demo', sourceItemId: 'demo-001', printedPageNumber: 2, printedQuestionNumber: 3 };
  pkg.items[0].presentation = { mathDirection: 'rtl' };
  const result = adaptFactoryPackageToImportItems(pkg, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' });
  assert.deepEqual(result.issues, []);
  assert.equal(result.items.length, 1);
  const item = result.items[0];
  assert.equal(item.questionCode, 'P-S-DEMO-P002-Q03');
  const version = item.version as Record<string, any>;
  assert.equal(version.pathId, 'p');
  assert.equal(version.subjectId, 's');
  assert.equal(version.options.length, 4);
  assert.deepEqual(version.skillLinks, [{ skillId: 'm', relationType: 'main' }]);
  assert.deepEqual(version.sourceMeta.learnerPresentation, { optionLabelStyle: 'arabic', mathDirection: 'rtl' });
  assert.equal(version.sourceMeta.sourceItemId, 'DEMO-001');
  assert.equal(version.sourceMeta.externalClientKey, 'demo-001');
  assert.equal(version.sourceMeta.imageHash, undefined);
  assert.equal(version.sourceMeta.pdfPageIndex, undefined);
  assert.equal(version.optionsEmbeddedInImage, false);
});

test('adapter requires valid snapshot and taxonomy skill and coherent question codes', () => {
  const full = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const scope = { ...full, skills: full.skills.filter(skill => skill.id !== 'c') };
  const stale = structuredClone(sample);
  stale.taxonomySnapshot = 'old';
  assert.ok(adaptFactoryPackageToImportItems(stale, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' }).issues.some((x) => x.code === 'snapshot_mismatch'));
  const badSkill = structuredClone(sample);
  badSkill.taxonomySnapshot = buildFactoryTaxonomySnapshotId(scope);
  badSkill.items[0].skillCode = 'UNKNOWN';
  assert.ok(adaptFactoryPackageToImportItems(badSkill, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' }).issues.some((x) => x.code === 'unknown_skill'));
  const duplicateCode = structuredClone(sample);
  duplicateCode.taxonomySnapshot = buildFactoryTaxonomySnapshotId(scope);
  duplicateCode.items[0].skillCode = 'M';
  duplicateCode.items[0].source = { documentCode: 'DEMO', sourceItemId: 'demo-a', printedPageNumber: 1, printedQuestionNumber: 1 };
  duplicateCode.items.push({ ...structuredClone(duplicateCode.items[0]), clientKey: 'demo-2', source: { documentCode: 'DEMO', sourceItemId: 'demo-b', printedPageNumber: 1, printedQuestionNumber: 1 } });
  const result = adaptFactoryPackageToImportItems(duplicateCode, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' });
  assert.ok(result.issues.some((x) => x.code === 'duplicate_question_code'));
  assert.deepEqual(result.items, []);
  assert.match(formatFactoryIssues(result.issues), /duplicate_question_code/);
});

test('adapter supplies sequence coordinates when the package omits printed numbers', () => {
  const full = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const scope = { ...full, skills: full.skills.filter(skill => skill.id !== 'c') };
  const pkg = structuredClone(sample);
  pkg.taxonomySnapshot = buildFactoryTaxonomySnapshotId(scope);
  pkg.items[0].skillCode = 'M';
  pkg.items[0].source = { documentCode: 'DEMO', sourceItemId: 'demo-001' };
  const result = adaptFactoryPackageToImportItems(pkg, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' });
  assert.deepEqual(result.issues, []);
  const version = result.items[0].version as Record<string, any>;
  assert.equal(result.items[0].questionCode, 'P-S-DEMO-P001-Q01');
  assert.equal(version.sourceMeta.printedPageNumber, 1);
  assert.equal(version.sourceMeta.printedQuestionNumber, 1);
});

test('factory snapshot prefers the server-issued taxonomy snapshot', () => {
  const data = taxonomy();
  (data as { snapshot?: string }).snapshot = 'tax-v1-server-test';
  const scoped = buildFactoryTaxonomyScope(data, 'p', 's');
  assert.equal(scoped.snapshot, 'tax-v1-server-test');
  assert.equal(buildFactoryTaxonomySnapshotId(scoped), 'tax-v1-server-test');
  const clientFallback = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  assert.equal(clientFallback.snapshot, undefined);
  assert.match(buildFactoryTaxonomySnapshotId(clientFallback), /^ALMEAA-SCOPE-/);
});

test('factory adapter uses the active parent as main and selected subskill as sub', () => {
  const scope = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const pkg = structuredClone(sample);
  pkg.taxonomySnapshot = buildFactoryTaxonomySnapshotId(scope);
  pkg.items[0].skillCode = 'C';
  const result = adaptFactoryPackageToImportItems(pkg, scope, { optionLabelStyle: 'arabic', mathDirection: 'ltr' });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.items[0].version.skillLinks, [{ skillId: 'm', relationType: 'main' }, { skillId: 'c', relationType: 'sub' }]);
  const bad = { ...scope, skills: scope.skills.filter(skill => skill.id !== 'm') };
  pkg.taxonomySnapshot = buildFactoryTaxonomySnapshotId(bad);
  const rejected = adaptFactoryPackageToImportItems(pkg, bad, { optionLabelStyle: 'arabic', mathDirection: 'ltr' });
  assert.equal(rejected.items.length, 0);
  assert.ok(rejected.issues.some(issue => issue.field === 'skillCode'));
});

test('stale package error reports fresh fingerprint but does not mutate package or allow import', () => {
  const scope = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const pkg = structuredClone(sample);
  pkg.taxonomySnapshot = 'old';
  pkg.items[0].skillCode = 'C';
  const result=adaptFactoryPackageToImportItems(pkg,scope,{optionLabelStyle:'arabic', mathDirection:'ltr'});
  assert.deepEqual(result.items,[]);
  assert.ok(formatFactoryIssues(result.issues,buildFactoryTaxonomySnapshotId(scope)).includes(buildFactoryTaxonomySnapshotId(scope)));
  assert.equal(pkg.taxonomySnapshot,'old');
});

test('factory adapter rejects a main with active child and accepts a main leaf', () => {
  const scope = buildFactoryTaxonomyScope(taxonomy(), 'p', 's');
  const pkg=structuredClone(sample);
  pkg.taxonomySnapshot=buildFactoryTaxonomySnapshotId(scope);
  pkg.items[0].skillCode='M';
  const rejected=adaptFactoryPackageToImportItems(pkg,scope,{optionLabelStyle:'arabic',mathDirection:'ltr'});
  assert.deepEqual(rejected.items,[]);
  assert.ok(rejected.issues.some(issue=>issue.code==='skill_requires_subskill'));
  assert.match(formatFactoryIssues(rejected.issues),/فرعية/);
  const leaf={...scope,skills:scope.skills.filter(skill=>skill.id!=='c')};
  pkg.taxonomySnapshot=buildFactoryTaxonomySnapshotId(leaf);
  const accepted=adaptFactoryPackageToImportItems(pkg,leaf,{optionLabelStyle:'arabic',mathDirection:'ltr'});
  assert.deepEqual(accepted.issues,[]);
  assert.deepEqual(accepted.items[0].version.skillLinks,[{skillId:'m',relationType:'main'}]);
});

test('offline and browser checks warn (not reject) duplicate trimmed options without changing the source', async () => {
  const offline = await import('data:text/javascript;base64,' + Buffer.from(FACTORY_PACKAGE_VALIDATOR_CORE_SOURCE).toString('base64'));
  for (const validate of [offline.validatePackage, validateFactoryPackage]) {
    const pkg = structuredClone(sample);
    pkg.items[0].options = ['٤', ' ٤ ', '٥', '٦'];
    assert.deepEqual(validate(pkg, snapshot), [{ index: 0, field: 'options', code: 'duplicate_options', severity: 'warning' }]);
    assert.equal(pkg.items[0].options[1], ' ٤ ');
    pkg.items[0].options = ['a', 'A', '٥', '٦'];
    assert.deepEqual(validate(pkg, snapshot), []);
  }
});
