import assert from 'node:assert/strict';
import test from 'node:test';
import { renderWhiteboardFormula } from './whiteboardFormula.ts';

test('whiteboard formula renders valid LaTeX through KaTeX', () => {
  const html = renderWhiteboardFormula('\\frac{1}{2}');
  assert.ok(html);
  assert.match(html, /class="katex"/);
});

test('whiteboard formula never injects raw markup from a malicious formula', () => {
  const html = renderWhiteboardFormula('<img src=x onerror=alert(1)>');
  assert.ok(html);
  assert.doesNotMatch(html, /<img\b/i);
  // KaTeX may echo the literal letters "onerror" inside escaped MathML text;
  // verify they never became an attribute on an actual rendered tag.
  const tags = html.match(/<[^>]+>/g) ?? [];
  assert.ok(tags.length > 0);
  assert.ok(tags.every(tag => !/\sonerror\s*=/i.test(tag)), 'onerror must not be an HTML attribute');
});

test('whiteboard formula rejects non-string, empty, and overlong input', () => {
  assert.equal(renderWhiteboardFormula(null), null);
  assert.equal(renderWhiteboardFormula(42), null);
  assert.equal(renderWhiteboardFormula('   '), null);
  assert.equal(renderWhiteboardFormula('x'.repeat(2001)), null);
});
