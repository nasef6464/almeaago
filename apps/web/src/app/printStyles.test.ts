import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Ctrl+P on any dashboard (teacher/director included) must use A4 and drop
// the app shell. Report routes additionally mount ReportPrintSheet, whose
// portal isolation stays authoritative there; this global layer must not
// hide main content or the sheet itself.
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
const printBlock = css.slice(css.indexOf('@media print'));

test('global print layer pins A4 and hides the shell, not the content', () => {
  assert.match(printBlock, /@page\s*\{\s*size:\s*A4/);
  for (const shell of ['#root > header', 'nav', 'aside', 'footer']) {
    assert.ok(printBlock.includes(shell), `print CSS must hide ${shell}`);
  }
  assert.doesNotMatch(printBlock, /(^|[\s,{])main\s*[,{]/);
});
