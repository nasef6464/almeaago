import test from 'node:test';
import assert from 'node:assert/strict';
import { readNoorRoster, rosterAccept, rosterMaxMiB } from './noorRosterFile.ts';

test('preview size cap precedes disk read and includes the exact limit', async () => {
  let reads = 0;
  const file = { name: 'كشف.TSV', size: rosterMaxMiB * 1024 * 1024,
    arrayBuffer: async () => { reads++; return new TextEncoder().encode('اسم الطالب').buffer; } };
  await assert.rejects(readNoorRoster({ ...file, size: file.size + 1 } as File), /حد المعاينة/);
  assert.equal(reads, 0);
  assert.equal(await readNoorRoster(file as File), 'اسم الطالب');
  assert.equal(reads, 1);
});

test('binary data, unsupported extensions and disk errors have actionable messages', async () => {
  await assert.rejects(readNoorRoster(new File(['hello\0'], 'test.csv')), /UTF-8/);
  await assert.rejects(readNoorRoster(new File(['hello'], 'test.xlsx')), /احفظ كشف Excel/);
  await assert.rejects(readNoorRoster({ name: 'test.txt', size: 10,
    arrayBuffer: async () => { throw Error(); } } as File), /تعذر فتح الملف/);
});

test('accepts UTF-8 CSV, TSV and TXT rosters', async () => {
  assert.equal(rosterAccept, '.csv,.tsv,.txt');
  for (const name of ['noor.csv', 'noor.tsv', 'noor.txt', 'NOOR.CSV']) {
    // A UTF-8 BOM (Excel CSV export) is accepted and stripped by the decoder.
    assert.equal(await readNoorRoster(new File(['\uFEFFname,email\nطالب,s@example.test'], name)),
      'name,email\nطالب,s@example.test');
  }
  // Truncated UTF-8 and stray high bytes must not be silently replaced or
  // guessed into a roster.
  for (const bytes of [new Uint8Array([0xd8, 0x28]), new Uint8Array([0xff, 0x80])]) {
    await assert.rejects(readNoorRoster(new File([bytes as BlobPart], 'noor.csv')), /UTF-8/);
  }
  await assert.rejects(readNoorRoster(new File(['name,email'], 'noor.pdf')), /صيغة غير مدعومة/);
});


test('decodes a synthetic Windows-1256 Noor roster exactly', async () => {
  // "اسم الطالب,الفصل\nطالبة مثال,أول ثانوي\n" encoded as Windows-1256,
  // the usual encoding of Noor/Excel exports from Arabic Windows.
  const bytes = new Uint8Array([199, 211, 227, 32, 199, 225, 216, 199, 225, 200, 44, 199, 225, 221, 213, 225, 10,
    216, 199, 225, 200, 201, 32, 227, 203, 199, 225, 44, 195, 230, 225, 32, 203, 199, 228, 230, 237, 10]);
  assert.equal(await readNoorRoster(new File([bytes], 'noor.csv')),
    'اسم الطالب,الفصل\nطالبة مثال,أول ثانوي\n');
});

test('decodes UTF-16 only with its BOM (Excel Unicode text)', async () => {
  const text = 'اسم الطالب\tالفصل\nطالبة مثال\tأول ثانوي\n';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes.set([0xff, 0xfe]);
  [...text].forEach((ch, i) => {
    const code = ch.charCodeAt(0);
    bytes[2 + i * 2] = code & 0xff;
    bytes[3 + i * 2] = code >> 8;
  });
  assert.equal(await readNoorRoster(new File([bytes], 'noor.tsv')), text);
  // The same bytes without a BOM are binary-looking and rejected.
  await assert.rejects(readNoorRoster(new File([bytes.slice(2)], 'noor.tsv')), /UTF-8/);
});
