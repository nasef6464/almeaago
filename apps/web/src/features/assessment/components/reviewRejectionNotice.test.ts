import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Instinct review 2026-12-14: the rejection success notice must not claim
// the notes were sent/notified while no author notification is implemented.
// The notes are saved and visible to the author in the editor.
test('rejection notice does not claim an unimplemented notification', () => {
  const source = readFileSync(new URL('./AssessmentEditorPanel.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /أُرسلت ملاحظات المراجعة/);
  assert.match(source, /حُفظت ملاحظات المراجعة/);
});
