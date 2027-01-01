#!/usr/bin/env node
// Reads `go test -json` events on stdin, reports skipped tests, and fails
// only when a skip is new or increased versus the committed baseline
// (ratchet). A green run must never hide silent skips again.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export function collectSkips(events) {
  const outputs = new Map();
  const skips = [];
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    const key = `${event.Package || ''}\u0000${event.Test || ''}`;
    if (event.Action === 'output' && event.Test) {
      outputs.set(key, (outputs.get(key) || '') + (event.Output || ''));
    }
    if (event.Action === 'skip' && event.Test) {
      const raw = (outputs.get(key) || '').replace(/\s+/g, ' ').trim();
      const reason = raw.replace(/^=== RUN\s+\S+\s*/, '').replace(/--- SKIP:.*$/, '')
        .replace(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}/g, '<time>')
        .replace(/redis: connection pool:[^ ]*(?: [^ ]*){0,12}/g, 'redis unavailable')
        .trim().slice(0, 160) || 'no reason recorded';
      skips.push({ package: event.Package || '', test: event.Test, reason });
    }
  }
  return skips;
}

export function summarize(skips) {
  const counts = {};
  for (const skip of skips) {
    const key = `${skip.package} :: ${skip.test} :: ${skip.reason}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

export function newSkips(current, baseline) {
  const added = [];
  for (const [key, count] of Object.entries(current)) {
    const allowed = baseline[key] || 0;
    if (count > allowed) added.push({ key, count, allowed });
  }
  return added;
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const baselinePath = process.env.GO_TEST_SKIP_BASELINE || join(here, 'go-test-skip-baseline.json');
  const writeBaseline = process.argv.includes('--write-baseline');
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const events = input.split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  });
  const skips = collectSkips(events);
  const counts = summarize(skips);
  const total = skips.length;
  const lines = [
    `## Go test skips: ${total}`,
    '',
    ...Object.entries(counts).sort().map(([key, count]) => `- ${count} × ${key}`),
  ];
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  if (process.env.GO_TEST_SKIP_REPORT) {
    writeFileSync(process.env.GO_TEST_SKIP_REPORT, JSON.stringify({ total, counts, skips }, null, 2));
  }
  if (writeBaseline) {
    writeFileSync(baselinePath, JSON.stringify(counts, null, 2) + '\n');
    console.log(`baseline written: ${baselinePath}`);
    return;
  }
  let baseline = {};
  try { baseline = JSON.parse(readFileSync(baselinePath, 'utf8')); } catch { /* missing baseline = empty */ }
  const added = newSkips(counts, baseline);
  if (added.length) {
    console.error('New or increased test skips versus baseline:');
    for (const item of added) console.error(`- ${item.key}: ${item.count} > baseline ${item.allowed}`);
    console.error('Fix the skip or update the baseline deliberately in the same change with a reason.');
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
