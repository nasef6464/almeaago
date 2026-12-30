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

test('preview and board share strict syntax and bounded trust checks', () => {
  for (const source of ['\\frac{1}', '\\href{https://example.invalid}{x}', '\\def\\loop{\\loop}\\loop']) {
    assert.equal(renderWhiteboardFormula(source), null);
  }
  assert.ok(renderWhiteboardFormula('س+١=٢'));
  assert.ok(renderWhiteboardFormula('\\int_{0}^{1}x^2\\,dx'));
});

test('the limit counts original codepoints, including whitespace, as Go does', () => {
  assert.ok(renderWhiteboardFormula(' '.repeat(1999)+'x'));
  assert.equal(renderWhiteboardFormula(' '.repeat(2000)+'x'), null);
});
