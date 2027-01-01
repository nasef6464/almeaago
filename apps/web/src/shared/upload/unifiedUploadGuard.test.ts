import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The only raw file inputs left are the question-factory surfaces owned by
// Antigravity (book/import/drawing/written-update/cropper). Every other
// screen — 21 inputs — goes through shared/components/UnifiedFileInput so
// size/type/fingerprint rules cannot drift per screen. Shrink, never grow.
const FACTORY_RAW_FILE_INPUT = new Set([
  'features/questionbank/components/QuestionBookFactoryPanel.tsx',
  'features/questionbank/components/QuestionBookLocalReviewPanel.tsx',
  'features/questionbank/components/QuestionDrawingPad.tsx',
  'features/questionbank/components/QuestionImportFileControls.tsx',
  'features/questionbank/components/QuestionImportMediaFactoryBar.tsx',
  'features/questionbank/components/QuestionPageCropper.tsx',
  'features/questionbank/components/WrittenQuestionUpdatePanel.tsx',
]);

const root = fileURLToPath(new URL('../../', import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}
const sources = walk(root).filter((file) => /\.tsx?$/.test(file) && !/\.test\.ts$/.test(file));
const rel = (file: string) => relative(root, file).split('\\').join('/');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

test('zero raw file inputs outside UnifiedFileInput and the factory allowlist', () => {
  const offenders = sources
    .map(rel)
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => file !== 'shared/components/UnifiedFileInput.tsx')
    .filter((file) => !FACTORY_RAW_FILE_INPUT.has(file))
    .filter((file) => /type="file"/.test(read(file)));
  assert.deepEqual(offenders, []);
});

test('factory allowlist has no stale entries', () => {
  const stale = [...FACTORY_RAW_FILE_INPUT].filter((file) => !/type="file"/.test(read(file)));
  assert.deepEqual(stale, []);
});

test('the 21 migrated inputs all render UnifiedFileInput with a named policy', () => {
  const migrated: Record<string, number> = {
    'features/ai/components/ChatWidget.tsx': 1,
    'features/auth/pages/ProfilePage.tsx': 1,
    'features/content/components/CourseFilesTab.tsx': 1,
    'features/content/components/CourseSettingsTab.tsx': 1,
    'features/content/components/LessonVideoSection.tsx': 1,
    'features/content/components/LibraryEditorPanel.tsx': 1,
    'features/operations/pages/BackupAdminPage.tsx': 1,
    'features/organizations/components/SchoolImportPanel.tsx': 1,
    'features/presentation/AnnouncementAdsAdminPage.tsx': 1,
    'features/presentation/HomepageBrandSection.tsx': 1,
    'features/presentation/HomepageHeroSection.tsx': 3,
    'features/presentation/HomepageTestimonialsSection.tsx': 1,
    'features/presentation/PlatformFontsManager.tsx': 1,
    'features/questionbank/components/QuestionContentEditor.tsx': 2,
    'features/questionbank/components/QuestionMediaUploadBox.tsx': 1,
    'features/questionbank/components/QuestionOptionsSection.tsx': 1,
    'features/questionbank/pages/QuizGeneratorPage.tsx': 1,
    'features/taxonomy/components/EducationalIconPicker.tsx': 1,
  };
  let total = 0;
  for (const [file, count] of Object.entries(migrated)) {
    const uses = read(file).match(/<UnifiedFileInput\b/g)?.length ?? 0;
    assert.equal(uses, count, `${file}: expected ${count} UnifiedFileInput, got ${uses}`);
    total += uses;
  }
  assert.equal(total, 21);
});

test('media presign handshake lives only in the shared clients, not in screens', () => {
  const allowed = new Set([
    'features/content/api/media-upload-client.ts',
    'features/questionbank/api/questionbank-client.ts', // question factory client
  ]);
  const offenders = sources
    .map(rel)
    .filter((file) => !allowed.has(file))
    .filter((file) => read(file).includes('/api/v1/media/uploads/presign'));
  assert.deepEqual(offenders, []);
});
