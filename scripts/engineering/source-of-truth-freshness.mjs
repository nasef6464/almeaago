// Source-of-truth freshness guard (read-only).
//
// The project map and Plan03 each pin the commit they were last verified
// against. This guard fails when that pin stops describing HEAD:
//   - either document has no pinned SHA, or the two pins disagree;
//   - the pinned commit is missing from this clone or is not an ancestor of
//     HEAD (diverged / rewritten history);
//   - HEAD is more than MAX_COMMITS_AHEAD commits past the pin, or the pin is
//     more than MAX_PIN_AGE_DAYS older than HEAD's commit date.
// A document cannot contain the SHA of the commit that introduces it, so a
// small distance is expected and reported, not hidden. Refresh the pin (and
// the claims that depend on it) in the map and Plan03 to clear a failure;
// never raise the limits just to make this pass.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_COMMITS_AHEAD = 10;
export const MAX_PIN_AGE_DAYS = 14;

export const SOURCES = Object.freeze([
  {
    path: 'docs/architecture/PROJECT_MAP.md',
    label: 'project map',
    pinPattern: /مرجع مثبت:\*\*\s*`([0-9a-f]{40})`/,
  },
  {
    path: 'docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md',
    label: 'Plan03',
    pinPattern: /آخر رأس مثبت\s*`([0-9a-f]{40})`/,
  },
]);

export function extractPin(markdown, pinPattern) {
  const match = markdown.match(pinPattern);
  return match ? match[1] : null;
}

// Pure verdict so the limits are unit-testable without a git repository.
// input: { pins: [{label, pin}], head, pinIsAncestor, commitsAhead, pinAgeDays }
export function evaluateFreshness(input) {
  const problems = [];
  const pins = input.pins ?? [];
  for (const { label, pin } of pins) {
    if (!pin) problems.push(`${label}: no pinned SHA found`);
  }
  const present = pins.filter(({ pin }) => pin);
  if (present.length > 1 && new Set(present.map(({ pin }) => pin)).size > 1) {
    problems.push(
      `pinned SHAs disagree: ${present.map(({ label, pin }) => `${label}=${pin.slice(0, 12)}`).join(', ')}`,
    );
  }
  if (present.length && input.pinIsAncestor === false) {
    problems.push(
      `pinned SHA ${present[0].pin.slice(0, 12)} is not an ancestor of HEAD ${String(input.head).slice(0, 12)} (missing, diverged, or shallow clone)`,
    );
  }
  if (typeof input.commitsAhead === 'number' && input.commitsAhead > MAX_COMMITS_AHEAD) {
    problems.push(
      `HEAD is ${input.commitsAhead} commits past the pin (limit ${MAX_COMMITS_AHEAD}); refresh the map and Plan03`,
    );
  }
  if (typeof input.pinAgeDays === 'number' && input.pinAgeDays > MAX_PIN_AGE_DAYS) {
    problems.push(
      `pin is ${input.pinAgeDays} days older than HEAD (limit ${MAX_PIN_AGE_DAYS}); refresh the map and Plan03`,
    );
  }
  return { ok: problems.length === 0, problems };
}

function git(root, args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

export function checkFreshness(root) {
  const pins = SOURCES.map((source) => ({
    label: source.label,
    pin: extractPin(readFileSync(join(root, source.path), 'utf8'), source.pinPattern),
  }));
  const head = git(root, ['rev-parse', 'HEAD']);
  const pin = pins.find(({ pin: value }) => value)?.pin ?? null;
  let pinIsAncestor = null;
  let commitsAhead = null;
  let pinAgeDays = null;
  if (pin) {
    try {
      execFileSync('git', ['merge-base', '--is-ancestor', pin, 'HEAD'], { cwd: root });
      pinIsAncestor = true;
    } catch {
      pinIsAncestor = false;
    }
    if (pinIsAncestor) {
      commitsAhead = Number(git(root, ['rev-list', '--count', `${pin}..HEAD`]));
      const pinTime = Number(git(root, ['show', '-s', '--format=%ct', pin]));
      const headTime = Number(git(root, ['show', '-s', '--format=%ct', 'HEAD']));
      pinAgeDays = Math.floor((headTime - pinTime) / 86400);
    }
  }
  const verdict = evaluateFreshness({ pins, head, pinIsAncestor, commitsAhead, pinAgeDays });
  return { ...verdict, pins, head, commitsAhead, pinAgeDays };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const result = checkFreshness(root);
  const pin = result.pins.find(({ pin: value }) => value)?.pin ?? 'none';
  console.log(
    `source-of-truth: pin=${pin.slice(0, 12)} head=${result.head.slice(0, 12)} ` +
      `commitsAhead=${result.commitsAhead ?? 'unknown'} pinAgeDays=${result.pinAgeDays ?? 'unknown'} ` +
      `(limits ${MAX_COMMITS_AHEAD} commits / ${MAX_PIN_AGE_DAYS} days)`,
  );
  if (!result.ok) {
    for (const problem of result.problems) console.error(`STALE: ${problem}`);
    process.exit(1);
  }
  console.log('source-of-truth: fresh');
}
