import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_COMMITS_AHEAD,
  MAX_PIN_AGE_DAYS,
  SOURCES,
  evaluateFreshness,
  extractPin,
} from './source-of-truth-freshness.mjs';

const PIN = 'e63bf408f48b0da9285de076c7cd8b9be6ef4178';
const HEAD = 'd7be0cb4715736692f6247d4578a337206acb922';

test('extractPin reads the map and Plan03 pin formats', () => {
  assert.equal(extractPin(`**مرجع مثبت:** \`${PIN}\`, rest`, SOURCES[0].pinPattern), PIN);
  assert.equal(extractPin(`آخر رأس مثبت \`${PIN}\`، rest`, SOURCES[1].pinPattern), PIN);
  assert.equal(extractPin('no pin here', SOURCES[0].pinPattern), null);
});

test('fresh when pins agree, pin is an ancestor, and distance is within limits', () => {
  const verdict = evaluateFreshness({
    pins: [
      { label: 'project map', pin: PIN },
      { label: 'Plan03', pin: PIN },
    ],
    head: HEAD,
    pinIsAncestor: true,
    commitsAhead: MAX_COMMITS_AHEAD,
    pinAgeDays: MAX_PIN_AGE_DAYS,
  });
  assert.deepEqual(verdict, { ok: true, problems: [] });
});

test('stale when a pin is missing or the pins disagree', () => {
  const missing = evaluateFreshness({
    pins: [
      { label: 'project map', pin: PIN },
      { label: 'Plan03', pin: null },
    ],
    head: HEAD,
    pinIsAncestor: true,
    commitsAhead: 1,
    pinAgeDays: 1,
  });
  assert.equal(missing.ok, false);
  assert.match(missing.problems.join('\n'), /Plan03: no pinned SHA/);

  const disagree = evaluateFreshness({
    pins: [
      { label: 'project map', pin: PIN },
      { label: 'Plan03', pin: HEAD },
    ],
    head: HEAD,
    pinIsAncestor: true,
    commitsAhead: 1,
    pinAgeDays: 1,
  });
  assert.equal(disagree.ok, false);
  assert.match(disagree.problems.join('\n'), /disagree/);
});

test('stale when the pin is not an ancestor of HEAD', () => {
  const verdict = evaluateFreshness({
    pins: [{ label: 'project map', pin: PIN }],
    head: HEAD,
    pinIsAncestor: false,
    commitsAhead: null,
    pinAgeDays: null,
  });
  assert.equal(verdict.ok, false);
  assert.match(verdict.problems.join('\n'), /not an ancestor/);
});

test('stale when HEAD runs too far or too long past the pin', () => {
  const far = evaluateFreshness({
    pins: [{ label: 'project map', pin: PIN }],
    head: HEAD,
    pinIsAncestor: true,
    commitsAhead: MAX_COMMITS_AHEAD + 1,
    pinAgeDays: 1,
  });
  assert.equal(far.ok, false);
  assert.match(far.problems.join('\n'), /commits past the pin/);

  const old = evaluateFreshness({
    pins: [{ label: 'project map', pin: PIN }],
    head: HEAD,
    pinIsAncestor: true,
    commitsAhead: 1,
    pinAgeDays: MAX_PIN_AGE_DAYS + 1,
  });
  assert.equal(old.ok, false);
  assert.match(old.problems.join('\n'), /days older/);
});
