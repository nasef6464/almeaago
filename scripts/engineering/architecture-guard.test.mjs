import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectFrontendViolations,
  collectGoViolations,
  collectMetrics,
  DEFAULT_ROOT,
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

test('keeps the repository baseline valid', () => {
  const result = scanRepository(DEFAULT_ROOT, {
    directFetchAllowlist: JSON.parse(
      readFileSync(new URL('architecture-baseline.json', import.meta.url), 'utf8'),
    ).directFetchAllowlist,
  });
  assert.deepEqual(result.violations, []);
});

test('exempts web test harnesses from the runtime direct-fetch rule', (t) => {
  const { root, write } = fixture(t);
  write('apps/web/src/features/demo/api/client.test.ts', 'export const fake = () => fetch("/api/v1/demo");\n');
  write('apps/web/src/features/demo/api/client.spec.ts', 'export const fake = () => fetch("/api/v1/demo");\n');
  assert.equal(collectFrontendViolations(root, []).violations.length, 0);
});
