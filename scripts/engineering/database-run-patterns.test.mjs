import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Every `go test -run '<pattern>'` in database.yml must match at least one
// real Test function in the repo; a renamed/deleted test must not leave a
// green step that runs nothing.
test('database workflow -run patterns all match real tests', () => {
  const root = new URL('../..', import.meta.url).pathname;
  const workflow = readFileSync(join(root, '.github/workflows/database.yml'), 'utf8');
  const patterns = [...workflow.matchAll(/-run '([^']+)'/g)].map((m) => m[1]);
  assert.ok(patterns.length > 50, `expected many -run patterns, got ${patterns.length}`);

  const names = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('_test.go')) {
        const source = readFileSync(path, 'utf8');
        for (const match of source.matchAll(/^func (Test\w+)\(/gm)) names.push(match[1]);
      }
    }
  };
  walk(join(root, 'internal'));
  walk(join(root, 'cmd'));
  assert.ok(names.length > 500, `expected many tests, got ${names.length}`);

  const unmatched = patterns.filter((pattern) => {
    const regex = new RegExp(pattern);
    return !names.some((name) => regex.test(name));
  });
  assert.deepEqual(unmatched, [], `database.yml -run patterns matching no test: ${unmatched.join(', ')}`);
});
