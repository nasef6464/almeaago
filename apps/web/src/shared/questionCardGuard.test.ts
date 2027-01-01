import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Existing manual surfaces not yet migrated; shrink this list, never grow it.
// New screens must render questions through QuestionDisplayContent.
const LEGACY_MANUAL = new Set([
  'features/questionbank/components/QuestionDraftPreview.tsx',
  'features/questionbank/components/QuestionReviewContent.tsx',
  'features/questionbank/components/QuestionReviewDetailModal.tsx',
  'features/questionbank/pages/QuizGeneratorPage.tsx',
  'features/questionbank/components/MathPhysicsToolbar.tsx',
]);

const root = fileURLToPath(new URL('../', import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

test('question cards are assembled only by the shared QuestionDisplayContent', () => {
  const offenders = walk(root)
    .filter((file) => /\.tsx$/.test(file))
    .map((file) => relative(root, file))
    .filter((file) => !file.startsWith('shared/components/'))
    .filter((file) => !LEGACY_MANUAL.has(file))
    .filter((file) => /AutomaticChoiceGrid|QuestionStemLayout/.test(readFileSync(join(root, file), 'utf8')));
  assert.deepEqual(offenders, []);
});
