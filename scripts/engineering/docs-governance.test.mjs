import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkDocsAndLinks,
  checkLedgers,
  checkProgressiveDisclosure,
  computeMaturity,
} from './docs-governance.mjs';

function makeFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'almeaa-gov-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tracked = [];
  const put = (rel, content) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), content, 'utf8');
    if (!tracked.includes(rel)) tracked.push(rel);
  };

  put('AGENTS.md', '# Agents\n\nSee [handbook](docs/engineering/AGENT_ENGINEERING_HANDBOOK.md).\n');
  put('docs/engineering/AGENT_ENGINEERING_HANDBOOK.md', '# Handbook\n\n| Area | Skill |\n|---|---|\n| test | almeaa-test |\n');
  put('docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md', '# Standard\n\nUses 28 skills.\n');
  put('.agents/skills/almeaa-test/SKILL.md', '---\nname: almeaa-test\ndescription: Test skill\n---\n\n# Test\n');
  put('.agents/rules/sample.md', '---\ntrigger: always_on\n---\n\n# Rule\n');
  put('docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md', '# Checkpoint\n\n## 2026-12-20 — Test (`ec0b9c23`)\n- ok\n');
  put('docs/migration/owner-handoff/2026-11-01/gap-register.json', JSON.stringify({
    schemaVersion: 2,
    canonicalSnapshot20261220: {
      dateRiyadh: '2026-12-20',
      targetBaselineSha: 'ec0b9c23b19c0fe09e84d4faf679c63a5fc69cda',
      items: [{ id: 'G1', status: 'LOCAL_VERIFIED', ownedFiles: ['AGENTS.md'] }],
    },
  }));
  put('docs/migration/owner-handoff/2026-11-01/verification.json', JSON.stringify({
    schemaVersion: 2,
    canonicalSnapshot20261220: {
      dateRiyadh: '2026-12-20',
      targetBaselineSha: 'ec0b9c23b19c0fe09e84d4faf679c63a5fc69cda',
      checks: [{ command: 'node --test', result: 'PASS' }],
    },
  }));
  put('docs/migration/owner-handoff/2026-11-01/role-workflows.json', JSON.stringify({
    schemaVersion: 1,
    roles: [{ id: 'visitor', targetAnchors: ['AGENTS.md'] }],
  }));
  put('scripts/engineering/architecture-baseline.json', JSON.stringify({
    version: 2,
    directFetchAllowlist: [],
    oversizedAllowlist: {},
  }));
  put('internal/platform/x.go', 'package platform\n');
  put('apps/web/src/app/App.tsx', 'export const App = () => null;\n');
  put('migrations/000001_init.up.sql', 'SELECT 1;\n');
  put('migrations/000001_init.down.sql', 'SELECT 1;\n');
  put('api/openapi/openapi.yaml', 'openapi: 3.1.0\npaths:\n  /health:\n    get:\n      summary: ok\n  /rewards/me:\n    get: { summary: flow }\n');
  return { root, tracked, put };
}

test('checkDocsAndLinks passes valid relative links and ignores code fences', (t) => {
  const f = makeFixture(t);
  f.put('docs/guide.md', '```md\n[ignored](missing.md)\n```\n\n`[also-ignored](file:///C:/x)`\n\n[ok](../AGENTS.md)\n');
  const res = checkDocsAndLinks(f.root, f.tracked);
  assert.equal(res.issues.length, 0, JSON.stringify(res.issues));
  assert.equal(res.validLinks, 2);
});

test('checkDocsAndLinks rejects broken relative links, file:/// links, stale 14-skill count, and missing checkpoint SHA', (t) => {
  const f = makeFixture(t);
  f.put('docs/bad.md', '[broken](./nope.md)\n[local](file:///C:/tmp/a.png)\n');
  f.put('docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md', 'عبر المهارات الـ14 الحالية.');
  f.put('docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md', '# Checkpoint\n\n## Latest without commit hash\n- ok\n');
  const res = checkDocsAndLinks(f.root, f.tracked);
  const rules = new Set(res.issues.map((i) => i.rule));
  assert.ok(rules.has('broken-relative-link'));
  assert.ok(rules.has('local-machine-link'));
  assert.ok(rules.has('stale-skill-count'));
  assert.ok(rules.has('checkpoint-missing-sha'));
});

test('checkLedgers validates JSON syntax, canonicalSnapshot schema, ownedFiles, and role targetAnchors', (t) => {
  const f = makeFixture(t);
  const ok = checkLedgers(f.root, f.tracked);
  assert.equal(ok.issues.length, 0, JSON.stringify(ok.issues));

  f.put('docs/bad.json', '{not-json');
  f.put('docs/migration/owner-handoff/2026-11-01/gap-register.json', JSON.stringify({
    schemaVersion: 2,
    canonicalSnapshot20261220: {
      dateRiyadh: 'bad-date',
      targetBaselineSha: 'not-a-sha',
      items: [{ id: 'G1', status: 'BOGUS', ownedFiles: ['missing.txt'] }],
    },
  }));
  const bad = checkLedgers(f.root, f.tracked);
  const rules = new Set(bad.issues.map((i) => i.rule));
  assert.ok(rules.has('invalid-json'));
  assert.ok(rules.has('invalid-date'));
  assert.ok(rules.has('invalid-sha'));
  assert.ok(rules.has('invalid-status'));
  assert.ok(rules.has('missing-owned-file'));
});

test('checkProgressiveDisclosure rejects oversized checkpoint and missing handbook skills', (t) => {
  const f = makeFixture(t);
  assert.equal(checkProgressiveDisclosure(f.root, f.tracked).issues.length, 0);

  f.put('docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md', '# CP\n' + 'x'.repeat(26000));
  f.put('docs/engineering/AGENT_ENGINEERING_HANDBOOK.md', '# Handbook without skill listing\n');
  const bad = checkProgressiveDisclosure(f.root, f.tracked);
  assert.ok(bad.issues.some((x) => x.includes('CHECKPOINT_AR.md')));
  assert.ok(bad.issues.some((x) => x.includes('handbook omits skill almeaa-test')));
});

test('computeMaturity emits honest non-runtime classification and exact denominators', (t) => {
  const f = makeFixture(t);
  const mat = computeMaturity(f.root, f.tracked);
  assert.equal(mat.kind, 'OBJECTIVE_STATIC_MATURITY_NOT_RUNTIME_PARITY');
  assert.equal(mat.productRuntimeParityStatus, 'PARTIAL');
  assert.equal(mat.gates.docsLinks.status, 'VERIFIED');
  assert.equal(mat.gates.ledgers.status, 'VERIFIED');
  assert.equal(mat.inventory.migrations.paired, 1);
  assert.equal(mat.inventory.openApi.paths, 2);
  assert.equal(mat.inventory.openApi.operations, 2);
  assert.equal(mat.gates.ledgers.schemaIssues, 0);
  assert.equal(mat.executionLedgerBreakdown.gapRegisterStatuses.LOCAL_VERIFIED, 1);
  assert.equal(mat.executionLedgerBreakdown.verificationResults.PASS, 1);
});
