// Read-only governance validation: links, JSON ledgers, progressive-disclosure budgets,
// and objective static maturity scoring. Reuses architecture-guard, skill-router, and pr-overlap-audit.
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { loadBaseline, scanRepository } from './architecture-guard.mjs';
import { catalogSkills, checkSkillBudgets } from './skill-router.mjs';
import { ownerForPath } from '../parity/pr-overlap-audit.mjs';

export const DOC_BUDGETS = Object.freeze({
  agentsMaxLines: 180,
  agentsMaxBytes: 36000,
  checkpointMaxLines: 250,
  checkpointMaxBytes: 25000,
  handbookMaxLines: 100,
  handbookMaxBytes: 14000,
});

const GAP_STATUS_ENUM = new Set([
  'LOCAL_VERIFIED', 'MERGED', 'IN_FLIGHT_PR', 'PARTIAL', 'UNVERIFIED',
  'BLOCKED', 'FAILED', 'MISSING', 'GAP_PROVEN_CODE', 'CI_VERIFIED',
]);

const VERIFICATION_RESULT_ENUM = new Set([
  'PASS', 'FAIL', 'SKIPPED', 'BLOCKED', 'UNVERIFIED', 'EXPECTED_FAIL', 'NOT_TRIGGERED',
]);

const CORE_WORKFLOWS = [
  'backend.yml',
  'frontend.yml',
  'database.yml',
  'frontend-e2e.yml',
  'docs-engineering-ci.yml',
  'pr-overlap-audit.yml',
];

const CHECKPOINT_PATH = 'docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md';
const GAP_REGISTER_PATH = 'docs/migration/owner-handoff/2026-11-01/gap-register.json';
const VERIFICATION_PATH = 'docs/migration/owner-handoff/2026-11-01/verification.json';
const ROLE_WORKFLOWS_PATH = 'docs/migration/owner-handoff/2026-11-01/role-workflows.json';
const HANDBOOK_PATH = 'docs/engineering/AGENT_ENGINEERING_HANDBOOK.md';

function stripCodeBlocksAndInlineCode(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let fenceMarker = null;
  return lines.map((line) => {
    const trimmed = line.trimStart();
    const fence = trimmed.match(/^(`{3,}|~{3,})/);
    if (fence) {
      if (!fenceMarker) fenceMarker = fence[1][0].repeat(fence[1].length);
      else if (trimmed.startsWith(fenceMarker[0].repeat(fenceMarker.length))) fenceMarker = null;
      return '';
    }
    if (fenceMarker) return '';
    return line.replace(/`[^`]*`/g, '');
  });
}

function countPhysicalLines(buf) {
  const text = buf.toString('utf8').replace(/\r\n/g, '\n');
  if (!text.length) return 0;
  const normalized = text.endsWith('\n') ? text.slice(0, -1) : text;
  return normalized.split('\n').length;
}

function isRegularPathInsideRoot(root, absPath) {
  const resolvedRoot = resolve(root);
  const resolvedTarget = resolve(absPath);
  const rel = relative(resolvedRoot, resolvedTarget);
  if (rel.startsWith('..') || (rel === '' && resolvedTarget !== resolvedRoot)) {
    return false;
  }
  if (!existsSync(resolvedTarget)) return false;
  if (rel) {
    let cursor = resolvedRoot;
    for (const segment of rel.split(sep)) {
      if (!segment) continue;
      cursor = join(cursor, segment);
      if (!existsSync(cursor) || lstatSync(cursor).isSymbolicLink()) return false;
    }
  }
  const st = lstatSync(resolvedTarget);
  return st.isFile() || st.isDirectory();
}

function latestSnapshot(obj) {
  const keys = Object.keys(obj || {}).filter((k) => k.startsWith('canonicalSnapshot')).sort();
  return keys.length ? { key: keys[keys.length - 1], data: obj[keys[keys.length - 1]] } : null;
}

export function checkDocsAndLinks(root, tracked) {
  const mdFiles = tracked.filter((p) => {
    if (!p.endsWith('.md')) return false;
    if (p.startsWith('docs/archive/')) return false;
    return !p.includes('/') || p.startsWith('docs/') || p.startsWith('.agents/') || p.startsWith('.github/');
  });
  const issues = [];
  let checkedLinks = 0;
  let validLinks = 0;
  let localMachineLinks = 0;

  for (const rel of mdFiles) {
    const abs = join(root, rel);
    if (!existsSync(abs)) {
      issues.push({ file: rel, line: 1, rule: 'missing-file', message: 'tracked markdown file missing on disk' });
      continue;
    }
    const lines = stripCodeBlocksAndInlineCode(readFileSync(abs, 'utf8'));
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const match of line.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        const rawTarget = match[1].trim();
        if (!rawTarget || /^(https?:|mailto:|tel:|data:)/i.test(rawTarget) || rawTarget.startsWith('#')) {
          continue;
        }
        checkedLinks++;
        if (/^file:\/\//i.test(rawTarget) || /^\/[A-Za-z]:\//.test(rawTarget) || /^[A-Za-z]:[\\/]/.test(rawTarget)) {
          localMachineLinks++;
          issues.push({ file: rel, line: i + 1, rule: 'local-machine-link', target: rawTarget });
          continue;
        }
        const noAnchor = rawTarget.split('#')[0].split('?')[0];
        if (!noAnchor) { validLinks++; continue; }
        let decoded = noAnchor;
        try { decoded = decodeURIComponent(noAnchor); } catch { /* leave raw */ }
        const resolved = resolve(dirname(abs), decoded);
        if (isRegularPathInsideRoot(root, resolved)) {
          validLinks++;
        } else {
          issues.push({ file: rel, line: i + 1, rule: 'broken-relative-link', target: rawTarget });
        }
      }
    }
  }

  // Consistency check: reject obsolete "المهارات الـ14" count in active governance docs
  for (const rel of ['AGENTS.md', 'docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md', HANDBOOK_PATH]) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    const text = readFileSync(abs, 'utf8');
    if (/المهارات\s+الـ?\s*14/.test(text)) {
      issues.push({ file: rel, line: 1, rule: 'stale-skill-count', message: 'references obsolete 14-skill count instead of 28 canonical skills' });
    }
  }

  // Checkpoint ordering/freshness contract: top ## section must carry a valid 7-40 hex SHA
  const cpAbs = join(root, CHECKPOINT_PATH);
  if (existsSync(cpAbs)) {
    const cpText = readFileSync(cpAbs, 'utf8').replace(/\r\n/g, '\n');
    const topSection = cpText.split(/^## /m)[1] || '';
    if (!topSection) {
      issues.push({ file: CHECKPOINT_PATH, line: 1, rule: 'checkpoint-missing-section', message: 'missing top ## entry for agent-toolchain resume' });
    } else if (!/\b[a-f0-9]{7,40}\b/i.test(topSection)) {
      issues.push({ file: CHECKPOINT_PATH, line: 1, rule: 'checkpoint-missing-sha', message: 'top ## entry must record a 7-40 hex commit SHA' });
    }
  }

  return {
    scannedFiles: mdFiles.length,
    checkedLinks,
    validLinks,
    localMachineLinks,
    issues,
  };
}

export function checkLedgers(root, tracked) {
  const jsonFiles = tracked.filter((p) => p.endsWith('.json') && !/(^|\/)package(-lock)?\.json$/.test(p));
  const issues = [];
  const parsed = new Map();

  for (const rel of jsonFiles) {
    const abs = join(root, rel);
    if (!existsSync(abs)) {
      issues.push({ file: rel, rule: 'missing-json', message: 'tracked json file missing on disk' });
      continue;
    }
    try {
      parsed.set(rel, JSON.parse(readFileSync(abs, 'utf8')));
    } catch (err) {
      issues.push({ file: rel, rule: 'invalid-json', message: err.message });
    }
  }

  const gap = parsed.get(GAP_REGISTER_PATH);
  let gapSnapshot = null;
  if (gap) {
    gapSnapshot = latestSnapshot(gap);
    if (!gapSnapshot) {
      issues.push({ file: GAP_REGISTER_PATH, rule: 'missing-canonical-snapshot', message: 'expected canonicalSnapshot* object' });
    } else {
      const snap = gapSnapshot.data;
      if (!/^[a-f0-9]{7,40}$/i.test(snap.targetBaselineSha || '')) {
        issues.push({ file: GAP_REGISTER_PATH, rule: 'invalid-sha', message: `${gapSnapshot.key}.targetBaselineSha invalid` });
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(snap.dateRiyadh || '')) {
        issues.push({ file: GAP_REGISTER_PATH, rule: 'invalid-date', message: `${gapSnapshot.key}.dateRiyadh must be YYYY-MM-DD` });
      }
      const ids = new Set();
      if (!Array.isArray(snap.items) || !snap.items.length) {
        issues.push({ file: GAP_REGISTER_PATH, rule: 'empty-items', message: `${gapSnapshot.key}.items must be non-empty array` });
      } else {
        for (const item of snap.items) {
          if (!item?.id || ids.has(item.id)) {
            issues.push({ file: GAP_REGISTER_PATH, rule: 'duplicate-or-missing-id', message: String(item?.id || 'missing') });
          }
          ids.add(item?.id);
          if (!GAP_STATUS_ENUM.has(item?.status)) {
            issues.push({ file: GAP_REGISTER_PATH, rule: 'invalid-status', message: `${item?.id}: ${item?.status}` });
          }
          if (Array.isArray(item?.ownedFiles)) {
            for (const f of item.ownedFiles) {
              if (!isRegularPathInsideRoot(root, join(root, f))) {
                issues.push({ file: GAP_REGISTER_PATH, rule: 'missing-owned-file', message: `${item.id}: ${f}` });
              }
            }
          }
        }
      }
    }
  } else {
    issues.push({ file: GAP_REGISTER_PATH, rule: 'missing-ledger', message: 'gap-register.json not found' });
  }

  const ver = parsed.get(VERIFICATION_PATH);
  let verSnapshot = null;
  if (ver) {
    verSnapshot = latestSnapshot(ver);
    if (!verSnapshot) {
      issues.push({ file: VERIFICATION_PATH, rule: 'missing-canonical-snapshot', message: 'expected canonicalSnapshot* object' });
    } else {
      const snap = verSnapshot.data;
      if (!/^[a-f0-9]{7,40}$/i.test(snap.targetBaselineSha || '')) {
        issues.push({ file: VERIFICATION_PATH, rule: 'invalid-sha', message: `${verSnapshot.key}.targetBaselineSha invalid` });
      }
      if (!Array.isArray(snap.checks) || !snap.checks.length) {
        issues.push({ file: VERIFICATION_PATH, rule: 'empty-checks', message: `${verSnapshot.key}.checks must be non-empty array` });
      } else {
        for (const c of snap.checks) {
          if (!VERIFICATION_RESULT_ENUM.has(c?.result)) {
            issues.push({ file: VERIFICATION_PATH, rule: 'invalid-result', message: String(c?.result) });
          }
        }
      }
    }
  } else {
    issues.push({ file: VERIFICATION_PATH, rule: 'missing-ledger', message: 'verification.json not found' });
  }

  const rw = parsed.get(ROLE_WORKFLOWS_PATH);
  if (rw) {
    if (!Array.isArray(rw.roles) || !rw.roles.length) {
      issues.push({ file: ROLE_WORKFLOWS_PATH, rule: 'empty-roles', message: 'roles array missing' });
    } else {
      for (const role of rw.roles) {
        for (const anchor of role.targetAnchors || []) {
          if (!isRegularPathInsideRoot(root, join(root, anchor))) {
            issues.push({ file: ROLE_WORKFLOWS_PATH, rule: 'missing-target-anchor', message: `${role.id}: ${anchor}` });
          }
        }
      }
    }
  } else {
    issues.push({ file: ROLE_WORKFLOWS_PATH, rule: 'missing-ledger', message: 'role-workflows.json not found' });
  }

  return {
    totalJsonFiles: jsonFiles.length,
    validJsonFiles: parsed.size,
    gapSnapshotKey: gapSnapshot?.key ?? null,
    verificationSnapshotKey: verSnapshot?.key ?? null,
    issues,
  };
}

export function checkProgressiveDisclosure(root, tracked) {
  const issues = [];
  const docMetrics = [];
  const targets = [
    ['AGENTS.md', DOC_BUDGETS.agentsMaxLines, DOC_BUDGETS.agentsMaxBytes],
    [CHECKPOINT_PATH, DOC_BUDGETS.checkpointMaxLines, DOC_BUDGETS.checkpointMaxBytes],
    [HANDBOOK_PATH, DOC_BUDGETS.handbookMaxLines, DOC_BUDGETS.handbookMaxBytes],
  ];

  for (const [rel, maxLines, maxBytes] of targets) {
    const abs = join(root, rel);
    if (!existsSync(abs)) {
      issues.push(`${rel}: missing`);
      continue;
    }
    const buf = readFileSync(abs);
    const lines = countPhysicalLines(buf);
    docMetrics.push({ file: rel, lines, maxLines, bytes: buf.length, maxBytes });
    if (lines > maxLines) issues.push(`${rel}: ${lines} lines exceeds cap ${maxLines}`);
    if (buf.length > maxBytes) issues.push(`${rel}: ${buf.length} bytes exceeds cap ${maxBytes}`);
  }

  const skills = checkSkillBudgets(root, tracked);
  issues.push(...skills.issues);
  return { docs: docMetrics, skills, issues };
}

function countOpenApi(root) {
  const abs = join(root, 'api/openapi/openapi.yaml');
  if (!existsSync(abs)) return { paths: 0, operations: 0, methods: {} };
  const lines = readFileSync(abs, 'utf8').replace(/\r\n/g, '\n').split('\n');
  let inPaths = false, paths = 0, operations = 0;
  const methods = {};
  for (const line of lines) {
    if (/^paths:\s*$/.test(line)) { inPaths = true; continue; }
    if (inPaths && /^[a-zA-Z]/.test(line)) break;
    if (!inPaths) continue;
    if (/^  \/[^:]*:\s*$/.test(line)) paths++;
    const m = line.match(/^    (get|post|put|patch|delete|options|head):\s*(\{|$)/);
    if (m) { operations++; methods[m[1]] = (methods[m[1]] || 0) + 1; }
  }
  return { paths, operations, methods };
}

function countMigrations(root) {
  const dir = join(root, 'migrations');
  if (!existsSync(dir)) return { up: 0, down: 0, paired: 0, highest: null };
  const files = readdirSync(dir);
  const ups = files.filter((x) => x.endsWith('.up.sql')).sort();
  const downs = new Set(files.filter((x) => x.endsWith('.down.sql')).map((x) => x.replace(/\.down\.sql$/, '')));
  const paired = ups.filter((x) => downs.has(x.replace(/\.up\.sql$/, ''))).length;
  return { up: ups.length, down: downs.size, paired, highest: ups.length ? ups[ups.length - 1] : null };
}

function tallyBy(items, field) {
  const counts = {};
  for (const item of items || []) {
    const key = String(item?.[field] ?? 'UNKNOWN');
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export function computeMaturity(root, tracked) {
  const docs = checkDocsAndLinks(root, tracked);
  const ledgers = checkLedgers(root, tracked);
  const budget = checkProgressiveDisclosure(root, tracked);
  const skillNames = tracked.filter((p) => /^\.agents\/skills\/[^/]+\/SKILL\.md$/.test(p)).map((p) => p.split('/')[2]).sort();
  const catalog = catalogSkills();
  const routedCount = skillNames.filter((n) => catalog.includes(n)).length;

  let assignedFiles = 0;
  const unassignedSamples = [];
  for (const rel of tracked) {
    if (ownerForPath(rel) !== 'unassigned') assignedFiles++;
    else if (unassignedSamples.length < 20) unassignedSamples.push(rel);
  }
  const unassignedFiles = tracked.length - assignedFiles;

  const arch = scanRepository(root, loadBaseline(root));
  const baseline = loadBaseline(root);
  const migrations = countMigrations(root);
  const openApi = countOpenApi(root);

  const workflowFiles = tracked.filter((p) => /^\.github\/workflows\/[^/]+\.(yml|yaml)$/.test(p));
  const workflowNames = new Set(workflowFiles.map((p) => p.split('/').pop()));
  const missingCoreWorkflows = CORE_WORKFLOWS.filter((w) => !workflowNames.has(w));

  const internalGoTests = tracked.filter((p) => /^internal\/.*_test\.go$/.test(p));
  const internalGoIntegration = internalGoTests.filter((p) => p.endsWith('_integration_test.go'));
  const webUnitTests = tracked.filter((p) => /^apps\/web\/src\/.*\.test\.(ts|tsx|js|jsx|mjs)$/.test(p));
  const webE2eSpecs = tracked.filter((p) => /^apps\/web\/tests\/e2e\/.*\.spec\.(ts|tsx|js|mjs)$/.test(p));

  const gapJson = existsSync(join(root, GAP_REGISTER_PATH)) ? JSON.parse(readFileSync(join(root, GAP_REGISTER_PATH), 'utf8')) : {};
  const verJson = existsSync(join(root, VERIFICATION_PATH)) ? JSON.parse(readFileSync(join(root, VERIFICATION_PATH), 'utf8')) : {};
  const rwJson = existsSync(join(root, ROLE_WORKFLOWS_PATH)) ? JSON.parse(readFileSync(join(root, ROLE_WORKFLOWS_PATH), 'utf8')) : {};
  const gapSnap = latestSnapshot(gapJson)?.data;
  const verSnap = latestSnapshot(verJson)?.data;

  const gates = {
    docsLinks: {
      status: docs.issues.length === 0 ? 'VERIFIED' : 'FAILED',
      measured: docs.validLinks,
      denominator: docs.checkedLinks,
      ratio: docs.checkedLinks ? Number((docs.validLinks / docs.checkedLinks).toFixed(4)) : 1,
      localMachineLinks: docs.localMachineLinks,
      issueCount: docs.issues.length,
      evidenceClass: 'STATIC',
    },
    ledgers: {
      status: ledgers.issues.length === 0 ? 'VERIFIED' : 'FAILED',
      measured: ledgers.validJsonFiles,
      denominator: ledgers.totalJsonFiles,
      syntaxRatio: ledgers.totalJsonFiles ? Number((ledgers.validJsonFiles / ledgers.totalJsonFiles).toFixed(4)) : 1,
      schemaIssues: ledgers.issues.filter((i) => i.rule !== 'invalid-json' && i.rule !== 'missing-json').length,
      issueCount: ledgers.issues.length,
      evidenceClass: 'STATIC',
    },
    skillsAndRouting: {
      status: routedCount === skillNames.length && budget.skills.handbookMissing.length === 0 ? 'VERIFIED' : 'PARTIAL',
      measured: routedCount,
      denominator: skillNames.length,
      handbookCovered: budget.skills.handbookCovered,
      evidenceClass: 'STATIC',
    },
    progressiveDisclosure: {
      status: budget.issues.length === 0 ? 'VERIFIED' : 'FAILED',
      measured: budget.docs.filter((d) => d.lines <= d.maxLines && d.bytes <= d.maxBytes).length,
      denominator: budget.docs.length,
      issueCount: budget.issues.length,
      evidenceClass: 'STATIC',
    },
    ownershipCoverage: {
      status: unassignedFiles === 0 ? 'VERIFIED' : 'PARTIAL',
      measured: assignedFiles,
      denominator: tracked.length,
      ratio: tracked.length ? Number((assignedFiles / tracked.length).toFixed(4)) : 1,
      unassignedFiles,
      unassignedSamples,
      evidenceClass: 'STATIC',
    },
    architectureGuard: {
      status: arch.violations.length === 0 ? 'VERIFIED' : 'FAILED',
      violations: arch.violations.length,
      staleWarnings: arch.warnings.length,
      directFetchAllowlist: baseline.directFetchAllowlist.length,
      oversizedAllowlist: Object.keys(baseline.oversizedAllowlist).length,
      evidenceClass: 'STATIC',
    },
  };

  const governanceAllVerified = Object.values(gates).every((g) => g.status === 'VERIFIED');
  return {
    kind: 'OBJECTIVE_STATIC_MATURITY_NOT_RUNTIME_PARITY',
    note: 'Derived solely from tracked repository artifacts with exact denominators. No invented weights or runtime parity claims.',
    governanceStatus: governanceAllVerified ? 'VERIFIED_STATIC_GATES_PASS' : 'PARTIAL',
    productRuntimeParityStatus: 'PARTIAL',
    gates,
    inventory: {
      trackedFiles: tracked.length,
      migrations,
      openApi,
      ciWorkflows: { total: workflowFiles.length, missingCoreWorkflows },
      tests: {
        internalGoTests: internalGoTests.length,
        internalGoIntegrationTests: internalGoIntegration.length,
        webUnitTests: webUnitTests.length,
        webE2eSpecs: webE2eSpecs.length,
      },
      architectureMetrics: { go: arch.metrics.go, web: arch.metrics.web },
    },
    executionLedgerBreakdown: {
      gapRegisterStatuses: tallyBy(gapSnap?.items, 'status'),
      verificationResults: tallyBy(verSnap?.checks, 'result'),
      roleWorkflowsCount: Array.isArray(rwJson.roles) ? rwJson.roles.length : 0,
    },
  };
}
