import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Browser-native confirmation/alert/prompt is banned: use ConfirmDialog /
// useConfirmDialog and InputDialog / useInputDialog from shared/components.
// The first batch migrated 5 sites (cart x2, assessment admin x2,
// announcement delete x1); the second batch migrated the remaining 19
// window.confirm sites in 11 files plus the one window.alert in PathsTab;
// the third migrated the commerce window.prompt sites, so the legacy list
// is empty and must stay empty: any new browser dialog call fails this test.
const LEGACY_BROWSER_CONFIRM: Record<string, number> = {};

// window./globalThis. confirm/alert/prompt, or a bare confirm/alert/prompt
// with an argument. Member calls on injected callbacks (input.confirm,
// deferredPrompt.prompt) and local zero-argument helpers named confirm are
// not the browser dialog.
const BROWSER_CONFIRM =
  /(?:window|globalThis)\.(?:confirm|alert|prompt)\s*\(|(?<![\w.])(?:confirm|alert|prompt)\s*\(\s*(?!\))/g;

const root = fileURLToPath(new URL('../', import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

test('no browser confirmation, alert or prompt anywhere in the web source', () => {
  const actual: Record<string, number> = {};
  for (const file of walk(root)) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const count = readFileSync(file, 'utf8').match(BROWSER_CONFIRM)?.length ?? 0;
    if (count > 0) actual[relative(root, file)] = count;
  }
  assert.deepEqual(actual, LEGACY_BROWSER_CONFIRM);
});

test('migrated flows use the shared ConfirmDialog hook and render it', () => {
  // Files that own a useConfirmDialog instance and render {confirmDialog}
  // (directly, or through the hook result they pass down).
  for (const file of [
    'features/public/header/commerce/CartPage.tsx',
    'features/assessment/pages/AssessmentAdminPage.tsx',
    'features/presentation/AnnouncementAdsAdminPage.tsx',
    'features/learning/pages/dashboard/PathsTab.tsx',
    'features/organizations/pages/platform-trainer/tabs/TrainerQuestionReview.tsx',
    'features/questionbank/components/QuestionContentEditor.tsx',
    'features/taxonomy/pages/SkillsAdminPage.tsx',
    'features/taxonomy/pages/taxonomy-admin/path-tabs/PathPackagesTab.tsx',
    'features/organizations/components/DirectorNoorImportModal.tsx',
  ]) {
    const source = readFileSync(join(root, file), 'utf8');
    assert.match(source, /useConfirmDialog/, file);
    assert.match(source, /\{confirmDialog\}/, file);
  }
  // Hook owners whose dialog is rendered by their page/panel.
  for (const [hook, renderer, rendered] of [
    [
      'features/assessment/components/assessment-editor/useAssessmentEditorActions.ts',
      'features/assessment/components/AssessmentEditorPanel.tsx',
      /\{actions\.confirmDialog\}/,
    ],
    [
      'features/content/hooks/useContentAdminData.ts',
      'features/content/pages/ContentAdminPage.tsx',
      /\{confirmDialog\}/,
    ],
    [
      'features/organizations/hooks/useSupervisorDashboard.ts',
      'features/organizations/pages/SupervisorDashboardPage.tsx',
      /\{vm\.confirmDialog\}/,
    ],
    [
      'features/questionbank/hooks/useQuestionBankMutations.ts',
      'features/questionbank/pages/QuestionBankAdminPage.tsx',
      /\{mutations\.confirmDialog\}/,
    ],
    [
      'features/questionbank/hooks/useQuestionImportBatch.ts',
      'features/questionbank/components/QuestionImportPanel.tsx',
      /\{batch\.confirmDialog\}/,
    ],
  ] as const) {
    assert.match(readFileSync(join(root, hook), 'utf8'), /useConfirmDialog/, hook);
    assert.match(readFileSync(join(root, renderer), 'utf8'), rendered, renderer);
  }
  // Injected-confirm sites: bulk actions receive askConfirm from mutations,
  // and the authoring-warning helpers receive an async confirm callback.
  assert.match(
    readFileSync(join(root, 'features/questionbank/hooks/useQuestionBankBulkActions.ts'), 'utf8'),
    /askConfirm/,
  );
  assert.match(
    readFileSync(join(root, 'features/questionbank/utils/questionAuthoringMathWarnings.ts'), 'utf8'),
    /askConfirm: \(message: string\) => Promise<boolean>/,
  );
  assert.match(
    readFileSync(join(root, 'features/questionbank/utils/questionAuthoringSaveCheck.ts'), 'utf8'),
    /await input\.confirm\(/,
  );
});

// A dialog is async where window.confirm was blocking: the scope (school,
// list filters, question filter, selected path) can change while it is open,
// so every migrated write must capture a scope generation BEFORE the dialog
// and re-check it after, writing nothing on a mismatch (the pattern the
// question bulk actions already use).
function assertGenerationFence(file: string, captures: number) {
  const source = readFileSync(join(root, file), 'utf8');
  const captureAt = [...source.matchAll(/generationBeforeConfirm = scopeGeneration\.current/g)].map((m) => m.index);
  assert.equal(captureAt.length, captures, `${file}: generation captures before dialog`);
  for (const at of captureAt) {
    const dialogAt = source.indexOf('await askConfirm', at);
    const recheckAt = source.indexOf('scopeGeneration.current !== generationBeforeConfirm', at);
    assert.ok(dialogAt > at, `${file}: capture precedes dialog`);
    assert.ok(recheckAt > dialogAt, `${file}: re-check follows dialog`);
  }
  return source;
}

test('confirm writes re-check scope generation after the dialog', () => {
  // Supervisor student move: generation fences user + school.
  const supervisor = assertGenerationFence('features/organizations/hooks/useSupervisorDashboard.ts', 1);
  assert.match(supervisor, /useLayoutEffect\(\(\) => \{\s*scopeGeneration\.current \+= 1;[\s\S]*?\}, \[user\?\.id, schoolId\]\)/);
  // Content delete, single and bulk: generation fences the list scope.
  const content = assertGenerationFence('features/content/hooks/useContentAdminData.ts', 2);
  assert.match(content, /useLayoutEffect\(\(\) => \{\s*scopeGeneration\.current \+= 1;[\s\S]*?\}, \[listScope\]\)/);
  // Single question archive (archive-only; no hard delete from the bank UI).
  const mutations = assertGenerationFence('features/questionbank/hooks/useQuestionBankMutations.ts', 1);
  assert.match(mutations, /useLayoutEffect\(\(\) => \{\s*scopeGeneration\.current \+= 1;[\s\S]*?\}, \[filterScopeKey, userId\]\)/);
  assert.match(mutations, /await askConfirm\(\{\s*title: 'تأكيد أرشفة السؤال'[\s\S]*?scopeGeneration\.current !== generationBeforeConfirm/);
});

test('path package visibility captures generation before the dialog, not after', () => {
  const tab = readFileSync(
    join(root, 'features/taxonomy/pages/taxonomy-admin/path-tabs/PathPackagesTab.tsx'),
    'utf8',
  );
  const captureAt = tab.indexOf('packageScopeGeneration()');
  const dialogAt = tab.indexOf('await askConfirm');
  assert.ok(captureAt >= 0 && captureAt < dialogAt, 'generation captured before dialog');
  assert.match(tab, /togglePackageVisibility\(pkg, generationBeforeConfirm\)/);
  const linked = readFileSync(
    join(root, 'features/taxonomy/pages/taxonomy-admin/useTaxonomyLinkedResources.ts'),
    'utf8',
  );
  assert.match(linked, /packageScopeGeneration = \(\) => scopeRef\.current\.generation/);
  // A stale expected generation returns before any run/write.
  assert.match(
    linked,
    /togglePackageVisibility = async \(pkg: CommerceProduct, expectedGeneration\?: number\) => \{\s*if \(expectedGeneration !== undefined && expectedGeneration !== scopeRef\.current\.generation\) return;/,
  );
});

test('commerce evidence entry uses the shared InputDialog with the same defaults', () => {
  const commerce = readFileSync(join(root, 'features/commerce/pages/CommerceAdminPage.tsx'), 'utf8');
  assert.match(commerce, /useInputDialog/);
  assert.match(commerce, /\{inputDialog\}/);
  assert.doesNotMatch(commerce, /window\.prompt/);
  // Same labels/defaults/order as the window.prompt calls they replace, so
  // validation and payloads are unchanged; cancel resolves null -> ''.
  for (const text of [
    'أدخل مرجع/دليل الاعتماد الإداري (6 أحرف على الأقل):',
    'manual-review',
    'مرجع الاسترداد الخارجي:',
    'provider-ref',
    'الدليل الخارجي الذي يثبت أن الانعكاس تم فعليًا (6 أحرف على الأقل):',
    'provider evidence',
    'رسوم مزود الدفع بالهللة:',
    'حصة المدرب الفعلية بالهللة:',
    'حصة المنصة الفعلية بالهللة:',
    'مرجع التسوية/الدليل (6 أحرف على الأقل):',
    'settlement-ref',
    'مرجع دفع حصة المدرب (6 أحرف على الأقل):',
    'payout-ref',
  ]) {
    assert.ok(commerce.includes(text), `commerce keeps ${text}`);
  }
  assert.equal(commerce.match(/await askInput\(/g)?.length, 8, 'all 8 prompt calls migrated');
});
