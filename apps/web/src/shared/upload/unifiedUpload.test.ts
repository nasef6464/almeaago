import assert from 'node:assert/strict';
import test from 'node:test';
import {
  UPLOAD_POLICIES,
  acceptAttribute,
  createUploadSelectionGate,
  deliverLatestUploadSelection,
  inspectUploadFile,
  isSafeStaticSvg,
  validateUploadFile,
  type InspectedUpload,
} from './unifiedUpload.ts';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pdf = new TextEncoder().encode('%PDF-1.7\nbody');

test('every migrated surface has one named policy with size and type rules', () => {
  const ids = Object.keys(UPLOAD_POLICIES).sort();
  assert.deepEqual(ids, [
    'aiExamSource', 'announcementImage', 'backupJson', 'brandLogo', 'chatImage',
    'courseDocument', 'courseThumbnail', 'galleryImage', 'heroImage', 'lessonVideo',
    'libraryDocument', 'platformFont', 'profileImage', 'questionImage',
    'quizReference', 'schoolImport', 'schoolImportText', 'taxonomyIcon',
    'testimonialImage',
  ]);
  for (const policy of Object.values(UPLOAD_POLICIES)) {
    assert.ok(policy.maxBytes > 0, policy.id);
    assert.ok(policy.accept.length > 0, policy.id);
    assert.equal(acceptAttribute(policy), policy.accept.join(','));
  }
  // Server media ceiling (MEDIA_MAX_UPLOAD_BYTES default) is never exceeded client-side.
  assert.equal(UPLOAD_POLICIES.lessonVideo.maxBytes, 15 * 1024 * 1024);
  assert.equal(UPLOAD_POLICIES.platformFont.maxBytes, 500 * 1024);
  assert.equal(UPLOAD_POLICIES.announcementImage.maxBytes, 900 * 1024);
});

test('validate rejects empty, oversize and wrong declared type in Arabic', () => {
  const policy = UPLOAD_POLICIES.questionImage;
  assert.match(validateUploadFile({ name: 'a.png', type: 'image/png', size: 0 }, policy) ?? '', /فارغ/);
  assert.match(
    validateUploadFile({ name: 'a.png', type: 'image/png', size: policy.maxBytes + 1 }, policy) ?? '',
    /أكبر من الحد/,
  );
  // Renaming an executable to .png must not pass on extension alone.
  assert.match(
    validateUploadFile({ name: 'a.png', type: 'application/x-msdownload', size: 10 }, policy) ?? '',
    /غير مدعوم/,
  );
  // SVG is not a raster question image (script-bearing format stays out).
  assert.match(
    validateUploadFile({ name: 'a.svg', type: 'image/svg+xml', size: 10 }, policy) ?? '',
    /غير مدعوم/,
  );
  assert.equal(validateUploadFile({ name: 'a.png', type: 'image/png', size: 10 }, policy), null);
  // Browsers sometimes report no type; the extension then decides.
  assert.equal(validateUploadFile({ name: 'a.pdf', type: '', size: 10 }, UPLOAD_POLICIES.courseDocument), null);
  // An Excel roster gets the specific save-as-CSV guidance, not the generic
  // unsupported-type message.
  assert.equal(
    validateUploadFile({ name: 'school.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 10 }, UPLOAD_POLICIES.schoolImportText),
    'احفظ كشف Excel بصيغة CSV ثم ارفعه من جديد.',
  );
});

test('inspect computes the SHA-256 fingerprint and sniffs magic bytes', async () => {
  const file = new File([png], 'figure.png', { type: 'image/png' });
  const inspected = await inspectUploadFile(file, UPLOAD_POLICIES.questionImage);
  assert.match(inspected.sha256, /^[0-9a-f]{64}$/);
  assert.equal(inspected.sizeBytes, png.length);
  assert.equal(inspected.mimeType, 'image/png');
  const again = await inspectUploadFile(file, UPLOAD_POLICIES.questionImage);
  assert.equal(again.sha256, inspected.sha256);

  // Declared PNG whose bytes are a PDF: fingerprinting must fail closed.
  const lying = new File([pdf], 'figure.png', { type: 'image/png' });
  await assert.rejects(inspectUploadFile(lying, UPLOAD_POLICIES.questionImage), /لا يطابق نوعه/);

  const doc = new File([pdf], 'book.pdf', { type: 'application/pdf' });
  assert.equal((await inspectUploadFile(doc, UPLOAD_POLICIES.libraryDocument)).mimeType, 'application/pdf');
});

test('inspect accepts text imports and JSON without a binary signature', async () => {
  const csv = new File(['name,email\nأ,a@b.c\n'], 'roster.csv', { type: 'text/csv' });
  assert.match((await inspectUploadFile(csv, UPLOAD_POLICIES.schoolImport)).sha256, /^[0-9a-f]{64}$/);
  const json = new File(['{"kind":"almeaa-platform-backup"}'], 'backup.json', { type: 'application/json' });
  assert.match((await inspectUploadFile(json, UPLOAD_POLICIES.backupJson)).sha256, /^[0-9a-f]{64}$/);
  const binaryCsv = new File([png], 'roster.csv', { type: 'text/csv' });
  await assert.rejects(inspectUploadFile(binaryCsv, UPLOAD_POLICIES.schoolImport), /UTF-8/);
});

test('inspect stamps the verified mimeType onto the file handed to transport/data-URL consumers', async () => {
  // Browsers may report an empty (or generic) type; downstream handlers read
  // file.type for presign/Content-Type and FileReader data-URLs, so the
  // inspected file itself must carry the verified type, not just mimeType.
  const doc = new File([pdf], 'book.pdf', { type: '' });
  const inspectedDoc = await inspectUploadFile(doc, UPLOAD_POLICIES.courseDocument);
  assert.equal(inspectedDoc.mimeType, 'application/pdf');
  assert.equal(inspectedDoc.file.type, 'application/pdf');
  assert.equal(inspectedDoc.file.name, 'book.pdf');
  assert.equal(inspectedDoc.file.size, pdf.length);

  const image = new File([png], 'figure.png', { type: 'application/octet-stream' });
  const inspectedImage = await inspectUploadFile(image, UPLOAD_POLICIES.questionImage);
  assert.equal(inspectedImage.mimeType, 'image/png');
  assert.equal(inspectedImage.file.type, 'image/png');
});

test('a slower first selection never overwrites a newer second selection', async () => {
  const gate = createUploadSelectionGate();
  const delivered: string[] = [];
  const errors: string[] = [];
  const pending = new Map<string, { resolve: (value: InspectedUpload) => void; reject: (cause: Error) => void }>();
  const inspect = (file: File) => new Promise<InspectedUpload>((resolve, reject) => {
    pending.set(file.name, { resolve, reject });
  });
  const handlers = {
    onFile: (inspected: InspectedUpload) => delivered.push(inspected.file.name),
    onError: (message: string) => errors.push(message),
  };
  const inspected = (name: string): InspectedUpload => ({
    file: new File([png], name, { type: 'image/png' }),
    sha256: '0'.repeat(64), sizeBytes: png.length, mimeType: 'image/png', policyId: 'questionImage',
  });

  const first = deliverLatestUploadSelection(new File([png], 'first.png'), UPLOAD_POLICIES.questionImage, gate, handlers, inspect);
  const second = deliverLatestUploadSelection(new File([png], 'second.png'), UPLOAD_POLICIES.questionImage, gate, handlers, inspect);
  pending.get('second.png')!.resolve(inspected('second.png'));
  assert.equal(await second, true);
  // The stale first inspection finishing last must be dropped, success or error.
  pending.get('first.png')!.resolve(inspected('first.png'));
  assert.equal(await first, false);
  assert.deepEqual(delivered, ['second.png']);
  assert.deepEqual(errors, []);

  const third = deliverLatestUploadSelection(new File([png], 'third.png'), UPLOAD_POLICIES.questionImage, gate, handlers, inspect);
  const fourth = deliverLatestUploadSelection(new File([png], 'fourth.png'), UPLOAD_POLICIES.questionImage, gate, handlers, inspect);
  pending.get('fourth.png')!.resolve(inspected('fourth.png'));
  assert.equal(await fourth, true);
  pending.get('third.png')!.reject(new Error('stale failure'));
  assert.equal(await third, false);
  assert.deepEqual(delivered, ['second.png', 'fourth.png']);
  assert.deepEqual(errors, []);
});

test('script-bearing SVG is rejected while a static SVG logo passes', async () => {
  const safe = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>';
  assert.equal(isSafeStaticSvg(safe), true);
  assert.equal(isSafeStaticSvg('<svg xmlns="http://www.w3.org/2000/svg"><defs><rect id="r" width="1" height="1"/></defs><use href="#r"/><a href="https://example.com"><rect width="1" height="1"/></a></svg>'), true);
  const logo = new File([safe], 'logo.svg', { type: '' });
  const inspected = await inspectUploadFile(logo, UPLOAD_POLICIES.brandLogo);
  assert.equal(inspected.file.type, 'image/svg+xml');

  const active = [
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="1" height="1"/></a></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject></svg>',
    '<html><script>alert(1)</script></html>',
    '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/x.svg#y"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>',
  ];
  for (const source of active) {
    assert.equal(isSafeStaticSvg(source), false, source);
    await assert.rejects(
      inspectUploadFile(new File([source], 'logo.svg', { type: 'image/svg+xml' }), UPLOAD_POLICIES.brandLogo),
      /SVG/,
    );
  }
});
