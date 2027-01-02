import assert from 'node:assert/strict';
import test from 'node:test';
import { csvCell, csvRow } from './csvCell.ts';

test('csvCell neutralizes formula injection payloads', () => {
  for (const payload of [
    '=HYPERLINK("https://evil.example","x")',
    '+2+2',
    '-2+2',
    '@SUM(A1:A9)',
    '  =cmd',
    '\t=cmd',
    '\r=cmd',
    '\uFEFF=cmd',
    '\u0001=cmd',
  ]) {
    const cell = csvCell(payload);
    assert.ok(cell.startsWith("\"'"), `${JSON.stringify(payload)} -> ${cell}`);
  }
});

test('csvCell keeps ordinary text, quotes, and numbers intact', () => {
  assert.equal(csvCell('مدرسة النور'), '"مدرسة النور"');
  assert.equal(csvCell('SCH-001-ABCD'), '"SCH-001-ABCD"');
  assert.equal(csvCell('قال "مرحبا", ثم غادر'), '"قال ""مرحبا"", ثم غادر"');
  assert.equal(csvCell(0), '"0"');
  assert.equal(csvCell(-5), '"-5"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(undefined), '""');
  assert.equal(csvRow(['=x', 'عام', 3]), `"'=x","عام","3"`);
});
