import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  collectFileSizeViolations,
  collectFrontendViolations,
  collectGoViolations,
  collectMetrics,
  collectOversizedFiles,
  DEFAULT_ROOT,
  loadBaseline,
  scanRepository,
} from './architecture-guard.mjs';

const MODULE = 'github.com/nasef6464/almeaago/';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'almeaa-arch-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (rel, content) => {
    const file = join(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, 'utf8');
  };
  return { root, write };
}

function numberedLines(count) {
  return Array.from({ length: count }, (_, index) => '// line ' + (index + 1)).join('\n') + '\n';
}

test('exempts Go test files, which may wire real repositories', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/transport/http/integration_test.go', 'package http\nimport "' + MODULE + 'internal/demo/repository/postgres"\n');
  assert.deepEqual(collectGoViolations(root), []);
});

test('allows clean dependency directions', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/domain/item.go', 'package domain\nimport "time"\n');
  write('internal/demo/application/service.go', 'package application\nimport "github.com/nasef6464/almeaago/internal/demo/domain"\n');
  write('internal/demo/transport/http/handler.go', 'package http\nimport "github.com/nasef6464/almeaago/internal/demo/application"\n');
  write('internal/platform/config/config.go', 'package config\nimport "os"\n');
  assert.deepEqual(collectGoViolations(root), []);
});

test('rejects forbidden Go import directions', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/transport/http/handler.go', 'package http\nimport "' + MODULE + 'internal/demo/repository/postgres"\n');
  write('internal/demo/application/service.go', 'package application\nimport "' + MODULE + 'internal/demo/repository"\n');
  write('internal/demo/domain/item.go', 'package domain\nimport "' + MODULE + 'internal/demo/application"\n');
  write('internal/platform/httpserver/server.go', 'package httpserver\nimport "' + MODULE + 'internal/demo/domain"\n');
  const rules = collectGoViolations(root).map((item) => item.rule).sort();
  assert.deepEqual(rules, [
    'application-to-repository',
    'domain-dependency-direction',
    'platform-boundary',
    'transport-to-repository',
  ]);
});

test('fails on new direct fetch use inside features', (t) => {
  const { root, write } = fixture(t);
  write('apps/web/src/features/demo/api/client.ts', 'export const load = () => fetch("/api/v1/demo");\n');
  write('apps/web/src/features/demo/api/shared.ts', 'export const clean = () => 1;\n');
  write('apps/web/src/shared/api/http.ts', 'export const shared = () => fetch("/api/v1/demo");\n');
  const result = collectFrontendViolations(root, []);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].file, 'apps/web/src/features/demo/api/client.ts');
});

test('keeps existing direct fetch debt frozen through the baseline', (t) => {
  const { root, write } = fixture(t);
  write('apps/web/src/features/demo/api/client.ts', 'export const load = () => fetch("/api/v1/demo");\n');
  const existing = 'apps/web/src/features/demo/api/client.ts';
  assert.equal(collectFrontendViolations(root, [existing]).violations.length, 0);
  assert.deepEqual(collectFrontendViolations(root, [existing, 'apps/web/src/features/gone/api/client.ts']).stale, [
    'apps/web/src/features/gone/api/client.ts',
  ]);
});

test('reports trend metrics without thresholds', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/domain/item.go', 'package domain\n'.repeat(501));
  write('apps/web/src/features/demo/page.tsx', 'export const x = 1;\n'.repeat(501));
  const metrics = collectMetrics(root);
  assert.ok(metrics.go.over500 >= 1);
  assert.ok(metrics.web.over500 >= 1);
  assert.equal(metrics.go.over1000, 0);
});

test('rejects a new non-test web file over the 500-line cap', (t) => {
  const { root, write } = fixture(t);
  const file = 'apps/web/src/features/demo/pages/NewPanel.tsx';
  write(file, numberedLines(501));
  const result = collectFileSizeViolations(root, {});
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].file, file);
  assert.equal(result.violations[0].rule, 'fileSizeRatchet');
  assert.equal(result.violations[0].lines, 501);
  assert.equal(result.violations[0].cap, 500);
  assert.match(result.violations[0].message, /501 lines/);
  assert.deepEqual(result.stale, []);
});

test('rejects a new non-test internal Go file over the 700-line cap', (t) => {
  const { root, write } = fixture(t);
  const file = 'internal/demo/application/new_service.go';
  write(file, numberedLines(701));
  const result = collectFileSizeViolations(root, {});
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].file, file);
  assert.equal(result.violations[0].rule, 'fileSizeRatchet');
  assert.equal(result.violations[0].lines, 701);
  assert.equal(result.violations[0].cap, 700);
});

test('allows files at the cap and exempts test files from the size ratchet', (t) => {
  const { root, write } = fixture(t);
  write('apps/web/src/features/demo/pages/AtCap.tsx', numberedLines(500));
  write('internal/demo/application/at_cap.go', numberedLines(700));
  write('apps/web/src/features/demo/pages/AtCap.test.tsx', numberedLines(900));
  write('apps/web/src/features/demo/pages/AtCap.spec.ts', numberedLines(900));
  write('internal/demo/application/at_cap_test.go', numberedLines(900));
  assert.deepEqual(collectFileSizeViolations(root, {}), { violations: [], stale: [] });
  assert.deepEqual(collectOversizedFiles(root), {});
});

test('rejects growth in an allowlisted oversized file', (t) => {
  const { root, write } = fixture(t);
  const file = 'apps/web/src/features/demo/pages/LegacyPage.tsx';
  write(file, numberedLines(510));
  let result = collectFileSizeViolations(root, { [file]: 510 });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.stale, []);
  write(file, numberedLines(520));
  result = collectFileSizeViolations(root, { [file]: 510 });
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].file, file);
  assert.equal(result.violations[0].rule, 'fileSizeRatchet');
  assert.equal(result.violations[0].lines, 520);
  assert.equal(result.violations[0].recordedLines, 510);
  assert.equal(result.violations[0].cap, 500);
  assert.match(result.violations[0].message, /grew from 510 to 520/);
  assert.deepEqual(result.stale, []);
});

test('warns stale baseline when an allowlisted file drops below the cap', (t) => {
  const { root, write } = fixture(t);
  const file = 'apps/web/src/features/demo/pages/LegacyPage.tsx';
  write(file, numberedLines(480));
  const result = scanRepository(root, {
    directFetchAllowlist: [],
    oversizedAllowlist: { [file]: 520 },
  });
  assert.deepEqual(result.violations, []);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.warnings[0].file, file);
  assert.equal(result.warnings[0].rule, 'stale-baseline-entry');
  assert.equal(result.warnings[0].lines, 480);
  assert.equal(result.warnings[0].cap, 500);
  assert.match(result.warnings[0].message, /480 lines/);
});

test('prints a stale file-size warning with the current size in CLI output', (t) => {
  const { root, write } = fixture(t);
  const file = 'apps/web/src/features/demo/pages/LegacyPage.tsx';
  write(file, numberedLines(480));
  write(
    'scripts/engineering/architecture-baseline.json',
    JSON.stringify({
      version: 2,
      directFetchAllowlist: [],
      oversizedAllowlist: { [file]: 520 },
    }),
  );
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./architecture-guard.mjs', import.meta.url)), root],
    { encoding: 'utf8' },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.match(
    run.stdout,
    /WARN \[stale baseline\] apps\/web\/src\/features\/demo\/pages\/LegacyPage\.tsx \(current 480 lines; cap 500\)/,
  );
});

test('keeps the repository baseline valid', () => {
  const baseline = loadBaseline(DEFAULT_ROOT);
  const result = scanRepository(DEFAULT_ROOT, baseline);
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(collectOversizedFiles(DEFAULT_ROOT), baseline.oversizedAllowlist);
});

test('rejects a baseline without a valid oversizedAllowlist map', (t) => {
  const { root, write } = fixture(t);
  write('scripts/engineering/architecture-baseline.json', JSON.stringify({ directFetchAllowlist: [] }));
  assert.throws(() => loadBaseline(root), /oversizedAllowlist object/);
  write(
    'scripts/engineering/architecture-baseline.json',
    JSON.stringify({
      directFetchAllowlist: [],
      oversizedAllowlist: { 'apps/web/src/features/demo/pages/LegacyPage.tsx': '520' },
    }),
  );
  assert.throws(() => loadBaseline(root), /positive integer line count/);
});

test('exempts web test harnesses from the runtime direct-fetch rule', (t) => {
  const { root, write } = fixture(t);
  write('apps/web/src/features/demo/api/client.test.ts', 'export const fake = () => fetch("/api/v1/demo");\n');
  write('apps/web/src/features/demo/api/client.spec.ts', 'export const fake = () => fetch("/api/v1/demo");\n');
  assert.equal(collectFrontendViolations(root, []).violations.length, 0);
});

test('Go parser ignores comments and string literals and reads raw import paths', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/domain/item.go', [
    'package domain',
    '// import "' + MODULE + 'internal/demo/repository"',
    '/* import ("' + MODULE + 'internal/demo/transport") */',
    'import alias `' + MODULE + 'internal/demo/application`',
    'var _ = `import ("' + MODULE + 'internal/demo/repository")`',
  ].join('\n'));
  const violations = collectGoViolations(root);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].import, MODULE + 'internal/demo/application');
});

test('Go import parser fails closed on malformed import declarations', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/domain/item.go', 'package domain\nimport (\n');
  assert.throws(() => collectGoViolations(root), /Go import parser failed/);
});

test('reports deterministic domain coupling and cycles without changing blocking rules', (t) => {
  const { root, write } = fixture(t);
  write('internal/b/domain/b.go', 'package domain\nimport "' + MODULE + 'internal/a/domain"\n');
  write('internal/a/domain/a.go', 'package domain\nimport ("' + MODULE + 'internal/b/domain"; "' + MODULE + 'internal/c/domain")\n');
  write('internal/a/domain/other.go', 'package domain\nimport "' + MODULE + 'internal/b/domain"\n');
  write('internal/c/domain/c.go', 'package domain\n');
  write('internal/c/domain/ignored_test.go', 'package domain\nimport "' + MODULE + 'internal/a/domain"\n');
  const result = scanRepository(root, { directFetchAllowlist: [], oversizedAllowlist: {} });
  assert.deepEqual(result.violations, []);
  assert.deepEqual(result.metrics.dependencies, {
    domains: 3, edges: 3, graph: { a: ['b', 'c'], b: ['a'], c: [] }, cycles: [['a', 'b']],
  });
});

test('reports explicit decisions and direct interface methods as advisory metrics', (t) => {
  const { root, write } = fixture(t);
  write('internal/demo/domain/item.go', [
    'package domain',
    'type Contract interface { A(); B(); Embedded }',
    'func work(a, b bool) {',
    '  if a && b {}',
    '  for a {}',
    '  _ = func() { if b {} }',
    '}',
  ].join('\n'));
  const result = scanRepository(root, { directFetchAllowlist: [], oversizedAllowlist: {} });
  assert.deepEqual(result.violations, []);
  assert.equal(result.metrics.code.functions, 1);
  assert.equal(result.metrics.code.topComplexity[0].complexity, 4);
  assert.equal(result.metrics.code.topLength[0].lines, 5);
  assert.equal(result.metrics.code.topInterfaces[0].methods, 2);
  assert.equal(result.metrics.code.topInterfaces[0].embedded, 1);
});
