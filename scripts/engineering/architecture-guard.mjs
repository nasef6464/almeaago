#!/usr/bin/env node
// Deterministic architecture checks using Node and the Go standard library for ALMEAA.
// It enforces a small set of dependency-direction rules that are already true
// on main and freezes the existing direct-fetch debt with an explicit baseline.

import { domainGraph } from './domain-graph.mjs';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULE_PREFIX = 'github.com/nasef6464/almeaago/';
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = resolve(SCRIPT_DIR, '..', '..');

const SKIPPED_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'test-results', 'playwright-report', '.next']);

export const FILE_SIZE_CAPS = Object.freeze({ web: 500, go: 700 });

export function toPosix(filePath) {
  return filePath.split(sep).join('/');
}

function walkFiles(dir, visited = []) {
  if (!existsSync(dir)) return visited;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIPPED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, visited);
    else if (entry.isFile()) visited.push(full);
  }
  return visited;
}

function readGoReport(files) {
  if (files.length === 0) return {};
  const run = spawnSync('go', ['run', join(SCRIPT_DIR, 'go-imports', 'main.go')], {
    cwd: SCRIPT_DIR,
    env: { ...process.env, GO111MODULE: 'off', GOTOOLCHAIN: 'local' },
    input: JSON.stringify(files),
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (run.error || run.status !== 0) {
    throw new Error('Go import parser failed: ' + (run.error || run.stderr || run.status));
  }
  const result = JSON.parse(run.stdout);
  for (const file of files) {
    if (!Array.isArray(result[file]?.imports) || !Array.isArray(result[file]?.functions) || !Array.isArray(result[file]?.interfaces)) throw new Error('Missing Go import report: ' + file);
  }
  return result;
}

function ruleForGoFile(relPath, importPath) {
  if (!importPath.startsWith(MODULE_PREFIX)) return null;
  const target = importPath.slice(MODULE_PREFIX.length);
  if (relPath.startsWith('internal/platform/') && target.startsWith('internal/') && !target.startsWith('internal/platform/')) {
    return {
      rule: 'platform-boundary',
      message: 'internal/platform must not import an application domain',
    };
  }

  const source = relPath.match(/^internal\/([^/]+)\/([^/]+)(?:\/|$)/);
  if (!source) return null;

  const sourceLayer = source[2];
  const targetParts = target.match(/^internal\/([^/]+)\/([^/]+)(?:\/|$)/);
  if (!targetParts) return null;
  const targetLayer = targetParts[2];

  if (sourceLayer === 'transport' && targetLayer === 'repository') {
    return {
      rule: 'transport-to-repository',
      message: 'transport must not import a repository package',
    };
  }
  if (sourceLayer === 'application' && targetLayer === 'repository') {
    return {
      rule: 'application-to-repository',
      message: 'application must not import a repository package',
    };
  }
  if (sourceLayer === 'domain' && ['application', 'repository', 'transport'].includes(targetLayer)) {
    return {
      rule: 'domain-dependency-direction',
      message: 'domain must not import application, repository, or transport packages',
    };
  }
  // Acyclic cross-module contracts are permitted. Check cycles on the full graph.
  return null;
}

function collectGoArchitecture(root) {
  const goFiles = [
    ...walkFiles(join(root, 'internal')),
    ...walkFiles(join(root, 'cmd')),
  ].filter((file) => extname(file) === '.go' && !file.endsWith('_test.go'));

  const reports = readGoReport(goFiles);
  const violations = [];
  for (const file of goFiles) {
    const relPath = toPosix(relative(root, file));
    for (const importPath of new Set(reports[file].imports)) {
      const rule = ruleForGoFile(relPath, importPath);
      if (rule) {
        violations.push({ file: relPath, import: importPath, ...rule });
      }
    }
  }
  const groups = new Map();
  const functions = goFiles.flatMap(file => reports[file].functions.map(({bodyHash, ...metric}) => {
    const location = { ...metric, file: toPosix(relative(root, file)) };
    if (bodyHash) {
      if (!groups.has(bodyHash)) groups.set(bodyHash, []);
      groups.get(bodyHash).push(location);
    }
    return location;
  }));
  const interfaces = goFiles.flatMap(file => reports[file].interfaces.map(m => ({ ...m, file: toPosix(relative(root, file)) })));
  const rank = (items, key) => [...items].sort((a,b) => b[key]-a[key] || a.file.localeCompare(b.file, 'en') || a.line-b.line).slice(0, 10);
  const code = { functions: functions.length, interfaces: interfaces.length, complexFunctions: functions.filter(m => m.complexity >= 15).length, longFunctions: functions.filter(m => m.lines >= 100).length, wideInterfaces: interfaces.filter(m => m.methods >= 8).length, topComplexity: rank(functions, 'complexity'), topLength: rank(functions, 'lines'), topInterfaces: rank(interfaces, 'methods') };
  code.duplicateBodies = [...groups.values()].filter(group => group.length > 1);
  const dependencies = domainGraph(goFiles.map(file => [toPosix(relative(root, file)), reports[file].imports]), MODULE_PREFIX);
  for (const cycle of dependencies.cycles) {
    violations.push({ file: 'internal', rule: 'module-cycle', message: 'Mutually dependent modules: ' + cycle.join(', ') });
  }
  return { violations, code, dependencies };
}

export function collectGoViolations(root) {
  return collectGoArchitecture(root).violations;
}

const FETCH_CALL = /\bfetch\s*\(/;

function featureFiles(root) {
  return walkFiles(join(root, 'apps', 'web', 'src', 'features'))
    .filter((file) => ['.ts', '.tsx', '.js', '.jsx', '.mjs'].includes(extname(file)))
    // Unit/parity test harnesses are not runtime feature code; they are
    // allowed to inject fakes (including a fake apiFetch) for their tests.
    .filter((file) => !/\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs)$/.test(file));
}

export function collectFrontendViolations(root, allowlist) {
  const allow = new Set(allowlist);
  const violations = [];
  const stale = [];
  const seen = new Set();

  for (const file of featureFiles(root)) {
    const relPath = toPosix(relative(root, file));
    if (!FETCH_CALL.test(readFileSync(file, 'utf8'))) continue;
    seen.add(relPath);
    if (!allow.has(relPath)) {
      violations.push({
        file: relPath,
        rule: 'direct-fetch-in-feature',
        message: 'feature code must use a shared API client instead of calling fetch directly',
      });
    }
  }
  for (const entry of allow) {
    if (!seen.has(entry)) stale.push(entry);
  }
  return { violations, stale };
}

// Physical line count: a trailing newline terminates the final line instead of
// adding an empty one. Metrics and the file-size ratchet share this definition.
export function countFileLines(file) {
  const source = readFileSync(file, 'utf8');
  if (source.length === 0) return 0;
  const lines = source.split(/\r?\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines.length;
}

const WEB_SIZE_EXTENSIONS = new Set(['.ts', '.tsx']);
const WEB_TEST_FILE = /\.(?:test|spec)\.(?:ts|tsx)$/;

function fileSizeCapFor(relPath) {
  if (
    relPath.startsWith('apps/web/src/') &&
    WEB_SIZE_EXTENSIONS.has(extname(relPath)) &&
    !WEB_TEST_FILE.test(relPath)
  ) {
    return FILE_SIZE_CAPS.web;
  }
  if (relPath.startsWith('internal/') && extname(relPath) === '.go' && !relPath.endsWith('_test.go')) {
    return FILE_SIZE_CAPS.go;
  }
  return null;
}

export function collectOversizedFiles(root) {
  const candidates = [
    ...walkFiles(join(root, 'apps', 'web', 'src')),
    ...walkFiles(join(root, 'internal')),
  ].map((file) => ({ file, relPath: toPosix(relative(root, file)) }));
  candidates.sort((a, b) => (a.relPath < b.relPath ? -1 : a.relPath > b.relPath ? 1 : 0));

  const oversized = {};
  for (const { file, relPath } of candidates) {
    const cap = fileSizeCapFor(relPath);
    if (cap === null) continue;
    const lines = countFileLines(file);
    if (lines > cap) oversized[relPath] = lines;
  }
  return oversized;
}

export function collectFileSizeViolations(root, oversizedAllowlist = {}) {
  const allow = new Map(Object.entries(oversizedAllowlist || {}));
  const oversized = collectOversizedFiles(root);
  const violations = [];
  const stale = [];

  for (const [relPath, lines] of Object.entries(oversized)) {
    if (allow.has(relPath)) continue;
    const cap = fileSizeCapFor(relPath);
    violations.push({
      file: relPath,
      rule: 'fileSizeRatchet',
      message:
        'non-test source is ' + lines + ' lines, over the ' + cap +
        '-line cap; split it or get an approved oversizedAllowlist entry',
      lines,
      cap,
    });
  }

  for (const [relPath, recorded] of allow) {
    const fullPath = join(root, relPath);
    const exists = existsSync(fullPath) && statSync(fullPath).isFile();
    const cap = fileSizeCapFor(relPath);
    if (!exists) {
      stale.push({ file: relPath, recordedLines: recorded, lines: 0, cap, missing: true });
      continue;
    }
    const lines = countFileLines(fullPath);
    if (cap === null) {
      stale.push({ file: relPath, recordedLines: recorded, lines, cap, missing: false });
      continue;
    }
    if (Number.isFinite(recorded) && lines > recorded) {
      violations.push({
        file: relPath,
        rule: 'fileSizeRatchet',
        message:
          'allowlisted file grew from ' + recorded + ' to ' + lines + ' lines, over the ' +
          cap + '-line cap; reduce it to at most ' + recorded + ' lines',
        lines,
        cap,
        recordedLines: recorded,
      });
      continue;
    }
    if (lines <= cap) {
      stale.push({ file: relPath, recordedLines: recorded, lines, cap, missing: false });
    }
  }

  violations.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  stale.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  return { violations, stale };
}

export function collectMetrics(root) {
  const goFiles = [
    ...walkFiles(join(root, 'internal')),
    ...walkFiles(join(root, 'cmd')),
  ].filter((file) => extname(file) === '.go');
  const webFiles = walkFiles(join(root, 'apps', 'web', 'src'))
    .filter((file) => ['.ts', '.tsx'].includes(extname(file)));

  const summarize = (files) => {
    const sizes = files.map(countFileLines);
    return {
      files: files.length,
      over500: sizes.filter((n) => n > 500).length,
      over1000: sizes.filter((n) => n > 1000).length,
    };
  };
  return {
    note: 'These metrics are trend information, not pass/fail thresholds.',
    go: summarize(goFiles),
    web: summarize(webFiles),
  };
}

export function loadBaseline(root) {
  const baselinePath = join(root, 'scripts', 'engineering', 'architecture-baseline.json');
  if (!existsSync(baselinePath)) {
    throw new Error('Architecture baseline not found: ' + baselinePath);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  if (!Array.isArray(baseline.directFetchAllowlist)) {
    throw new Error('Architecture baseline must contain a directFetchAllowlist array.');
  }
  if (
    baseline.oversizedAllowlist === null ||
    typeof baseline.oversizedAllowlist !== 'object' ||
    Array.isArray(baseline.oversizedAllowlist)
  ) {
    throw new Error('Architecture baseline must contain an oversizedAllowlist object mapping file paths to line counts.');
  }
  for (const [file, lines] of Object.entries(baseline.oversizedAllowlist)) {
    if (!Number.isInteger(lines) || lines <= 0) {
      throw new Error('Architecture baseline oversizedAllowlist entry for ' + file + ' must be a positive integer line count.');
    }
  }
  return baseline;
}

export function scanRepository(root, baseline) {
  const go = collectGoArchitecture(root);
  const frontend = collectFrontendViolations(root, baseline.directFetchAllowlist || []);
  const fileSizes = collectFileSizeViolations(root, baseline.oversizedAllowlist || {});
  return {
    violations: [...go.violations, ...frontend.violations, ...fileSizes.violations],
    warnings: [
      ...frontend.stale.map((file) => ({
        file,
        rule: 'stale-baseline-entry',
        message: 'baseline entry no longer calls fetch directly; remove it to keep the ratchet tight',
      })),
      ...fileSizes.stale.map((entry) => ({
        file: entry.file,
        rule: 'stale-baseline-entry',
        lines: entry.lines,
        cap: entry.cap,
        recordedLines: entry.recordedLines,
        missing: entry.missing,
        message: entry.missing
          ? 'oversizedAllowlist entry file no longer exists; remove it to keep the ratchet tight'
          : entry.cap === null
            ? 'oversizedAllowlist entry is no longer an eligible non-test source file (' + entry.lines + ' lines); remove it to keep the ratchet tight'
            : 'oversizedAllowlist entry is no longer over the ' + entry.cap + '-line cap (current ' + entry.lines + ' lines); remove it to keep the ratchet tight',
      })),
    ],
    metrics: { ...collectMetrics(root), dependencies: go.dependencies, code: go.code },
  };
}

function parseArguments(argv) {
  let root = DEFAULT_ROOT;
  let json = false;
  let metrics = false;
  for (const arg of argv) {
    if (arg === '--json') json = true;
    else if (arg === '--metrics') metrics = true;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/engineering/architecture-guard.mjs [--json] [--metrics] [repo-root]');
      process.exit(0);
    } else root = resolve(arg);
  }
  return { root, json, metrics };
}

function validateCheckout(root) {
  const missing = ['go.mod', 'cmd/api/main.go', 'apps/web/package.json'].filter(file => !existsSync(join(root, file)));
  if (!walkFiles(join(root, 'internal')).some(file => file.endsWith('.go') && !file.endsWith('_test.go'))) missing.push('internal');
  if (!featureFiles(root).length) missing.push('apps/web/src/features');
  if (missing.length) throw new Error('Incomplete checkout: ' + missing.join(', '));
  if (!/^module\s+github\.com\/nasef6464\/almeaago\s*$/m.test(readFileSync(join(root, 'go.mod'), 'utf8'))) {
    throw new Error('Unexpected Go module; cannot verify internal import boundaries');
  }
}

function main() {
  const { root, json, metrics } = parseArguments(process.argv.slice(2));
  validateCheckout(root);
  const baseline = loadBaseline(root);
  const result = scanRepository(root, baseline);
  if (baseline.directFetchAllowlist.length || Object.keys(baseline.oversizedAllowlist).length) {
    result.violations.push({file: 'scripts/engineering/architecture-baseline.json', rule: 'baseline-expansion',
      message: 'The zero-debt baseline cannot be expanded to bypass a guardrail.'});
  }

  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log('ALMEAA architecture guardrails');
    console.log('Root: ' + root);
    if (result.violations.length === 0) {
      console.log('PASS: no new dependency-direction, direct-fetch, or file-size violations.');
    } else {
      console.log('FAIL: ' + result.violations.length + ' architecture violation(s):');
      for (const violation of result.violations) {
        console.log('  - [' + violation.rule + '] ' + violation.file);
        console.log('    ' + violation.message + (violation.import ? ' (' + violation.import + ')' : ''));
      }
    }
    for (const warning of result.warnings) {
      let sizeDetail = '';
      if (typeof warning.lines === 'number') {
        sizeDetail = warning.missing
          ? ' (missing)'
          : ' (current ' + warning.lines + ' lines' +
            (typeof warning.cap === 'number' ? '; cap ' + warning.cap : '') + ')';
      }
      console.log('WARN [stale baseline] ' + warning.file + sizeDetail);
    }
    if (metrics) {
      console.log('Metrics (informational only):');
      console.log('  go: ' + JSON.stringify(result.metrics.go));
      console.log('  web: ' + JSON.stringify(result.metrics.web));
      console.log('  domain dependencies: ' + JSON.stringify(result.metrics.dependencies));
      console.log('  code metrics (advisory): ' + JSON.stringify(result.metrics.code));
    }
  }
  process.exitCode = result.violations.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error('Architecture guard failed to run: ' + error.message);
    process.exitCode = 2;
  }
}
