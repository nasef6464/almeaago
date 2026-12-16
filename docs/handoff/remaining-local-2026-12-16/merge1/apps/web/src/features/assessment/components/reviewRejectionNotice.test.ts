import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The rejection success notice may claim an author notification only when
// the server reports one was actually delivered (authorNotified); without
// it, the notice says the notes are saved and visible in the editor.
test('rejection notice claims notification only when the server sent one', () => {
  const source = readFileSync(new URL('./AssessmentEditorPanel.tsx', import.meta.url), 'utf8');
  assert.match(source, /response\.authorNotified/);
  assert.match(source, /أُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات/);
  assert.match(source, /حُفظت ملاحظات المراجعة، ويراها المؤلف في محرر الاختبار/);
});

// If the rejection saved but its notification failed, the editor must say
// exactly that and offer resending the notification alone.
test('saved rejection with failed notification is explicit and resendable', () => {
  const source = readFileSync(new URL('./AssessmentEditorPanel.tsx', import.meta.url), 'utf8');
  assert.match(source, /الرفض اتحفظ، والإشعار ما اتبعتش/);
  assert.match(source, /إعادة إرسال إشعار الرفض/);
  assert.match(source, /resendRejectionNotification/);
});
