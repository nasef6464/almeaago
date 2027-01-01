import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Every manual table has been migrated to the shared DataTable. This list
// must stay empty: new screens render tabular data through
// shared/components/DataTable (sorting, pagination, loading/empty/error
// states, group rows, table footer, row click, accessibility, RTL and
// mobile scrolling live there once), never a hand-written <table>.
const LEGACY_MANUAL_TABLES = new Set<string>([]);

const root = fileURLToPath(new URL('../', import.meta.url));
function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}
const hasManualTable = (file: string) => /<table[\s>]/.test(readFileSync(join(root, file), 'utf8'));

test('zero manual <table> markup outside the shared DataTable', () => {
  const offenders = walk(root)
    .filter((file) => /\.tsx$/.test(file))
    .map((file) => relative(root, file))
    .filter((file) => !file.startsWith('shared/components/'))
    .filter((file) => !LEGACY_MANUAL_TABLES.has(file))
    .filter(hasManualTable);
  assert.deepEqual(offenders, []);
});

test('legacy manual-table list stays empty', () => {
  assert.equal(LEGACY_MANUAL_TABLES.size, 0);
  const stale = [...LEGACY_MANUAL_TABLES].filter(
    (file) => !existsSync(join(root, file)) || !hasManualTable(file),
  );
  assert.deepEqual(stale, [], 'migrate the table to DataTable instead of listing it here');
});

test('shared DataTable keeps sorting, pagination, states and accessibility hooks', () => {
  const source = readFileSync(join(root, 'shared/components/DataTable.tsx'), 'utf8');
  for (const hook of ['aria-sort', 'aria-busy', 'role="status"', 'role="alert"', 'scope="col"', 'scope="row"', '<caption', '<tfoot', 'colSpan={columns.length}', 'overflow-x-auto', 'aria-label="تنقل بين الصفحات"', 'defaultScrollLabel(caption)', 'tabIndex={onRowClick ? 0', 'isRowActivationKey(event.key)', 'rowClickLabel']) {
    assert.ok(source.includes(hook), `DataTable lost ${hook}`);
  }
});
