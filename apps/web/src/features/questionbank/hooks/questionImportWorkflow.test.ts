import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readSavedImportDraft,
  removeSavedImportDraft,
  writeSavedImportDraft,
  type SavedImportDraft,
  type StorageLike,
} from '../utils/questionImportDraftStorage.ts';
import {
  executeBatchImageUpload,
  revokeTrackedBlobUrls,
  type ImportPendingKind,
} from '../utils/questionImportUploadExecutor.ts';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

test('draft storage helpers persist, resume, ignore empty defaults, and discard cleanly', () => {
  const storage = createMemoryStorage();
  const key = 'qbank_import_draft_v1:test';

  writeSavedImportDraft(
    key,
    {
      docCode: 'DOC01',
      batchId: '',
      pdfPage: 1,
      printedPage: 1,
      startQuestionNum: 1,
      skillId: '',
      defaultDifficulty: 'medium',
      defaultCorrectIndex: '',
      text: '[]',
      archivedSources: [],
    },
    storage,
  );
  assert.equal(readSavedImportDraft(key, storage), null);

  const populated: SavedImportDraft = {
    docCode: 'QDR99',
    batchId: 'BATCH_QDR99_P003',
    pdfPage: 3,
    printedPage: 14,
    startQuestionNum: 5,
    skillId: 'skill-main',
    defaultDifficulty: 'hard',
    defaultCorrectIndex: '2',
    text: '[{"questionCode":"Q1"}]',
    archivedSources: [['pdf-sha', { id: 'asset-src', sha256: 'pdf-sha' }]],
    sourcePdfSha256: 'pdf-sha',
    sourcePdfName: 'book.pdf',
    pdfPageCount: 20,
  };
  assert.equal(writeSavedImportDraft(key, populated, storage), true);
  assert.deepEqual(readSavedImportDraft(key, storage), populated);

  const identityOnly = { ...populated, batchId: '', text: '[]', archivedSources: [], sourcePdfSha256: 'a'.repeat(64) };
  writeSavedImportDraft(key, identityOnly, storage);
  assert.deepEqual(readSavedImportDraft(key, storage), identityOnly);
  writeSavedImportDraft(key, { ...identityOnly, pdfPage: 21 }, storage);
  assert.equal(readSavedImportDraft(key, storage), null);
  writeSavedImportDraft(key, { ...identityOnly, sourcePdfSha256: 'invalid' }, storage);
  assert.equal(readSavedImportDraft(key, storage), null);

  removeSavedImportDraft(key, storage);
  assert.equal(readSavedImportDraft(key, storage), null);
});

test('executeBatchImageUpload freezes input fields and prevents concurrent uploads via uploadLockRef', async () => {
  const uploadLockRef = { current: false };
  const mountedRef = { current: true };
  const sourceArchiveCacheRef = { current: new Map<string, { id: string; sha256: string }>() };

  let textState = '[]';
  let startNumState = 1;
  let batchIdState = '';
  let pendingState: ImportPendingKind = null;
  let errorState = '';
  let releaseFirstUpload!: () => void;
  const firstUploadGate = new Promise<void>((resolve) => {
    releaseFirstUpload = resolve;
  });

  const uploadedCalls: Array<{ code: string; purpose: string }> = [];
  const mockClient = {
    async uploadAsset(
      _file: File,
      code: string,
      purpose: 'question_import_image' | 'question_source_page',
    ) {
      uploadedCalls.push({ code, purpose });
      if (uploadedCalls.length === 1) {
        await firstUploadGate;
      }
      return { id: `asset-${uploadedCalls.length}`, sha256: `sha-${uploadedCalls.length}` };
    },
  };

  const fakeFile = { name: 'q1.png' } as File;
  const inFlight = executeBatchImageUpload({
    files: [fakeFile],
    questionNumStart: 4,
    pending: pendingState,
    uploadLockRef,
    mountedRef,
    sourceArchiveCacheRef,
    text: textState,
    docCode: 'doc07',
    pdfPage: 2,
    printedPage: 15,
    skillId: 'skill-9',
    defaultPathId: 'path-1',
    defaultSubjectId: 'subj-1',
    defaultDifficulty: 'hard',
    defaultCorrectIndex: '1',
    questionCodePrefix: 'TAH-MTH',
    batchPresentation: {optionLabelStyle:'latin', mathDirection:'ltr', numericStyle:'context'},
    batchId: batchIdState,
    getCsrfToken: async () => 'csrf-1',
    clearReport: () => {},
    setPending: (next) => {
      pendingState = next;
    },
    setError: (msg) => {
      errorState = msg;
    },
    setUploadStatus: () => {},
    setPreviewUrls: () => {},
    setText: (next) => {
      textState = next;
    },
    setStartQuestionNum: (next) => {
      startNumState = next;
    },
    setBatchId: (next) => {
      batchIdState = next;
    },
    client: mockClient,
    createObjectUrl: () => 'blob:mock-1',
  });

  // Yield microtask so getCsrfToken finishes and uploadLockRef is acquired
  await Promise.resolve();
  assert.equal(uploadLockRef.current, true);

  // Concurrent attempt must be rejected immediately
  await assert.rejects(
    executeBatchImageUpload({
      files: [fakeFile],
      questionNumStart: 1,
      pending: pendingState,
      uploadLockRef,
      mountedRef,
      sourceArchiveCacheRef,
      text: '[]',
      docCode: 'OTHER',
      pdfPage: 99,
      printedPage: 99,
      skillId: 'other-skill',
      defaultPathId: 'other',
      defaultSubjectId: 'other',
      defaultDifficulty: 'easy',
      defaultCorrectIndex: '0',
      batchId: '',
      getCsrfToken: async () => 'csrf-2',
      clearReport: () => {},
      setPending: () => {},
      setError: () => {},
      setUploadStatus: () => {},
      setPreviewUrls: () => {},
      setText: () => {},
      setStartQuestionNum: () => {},
      setBatchId: () => {},
      client: mockClient,
      createObjectUrl: () => 'blob:mock-2',
    }),
    /عملية رفع أخرى قيد التنفيذ حاليًا/,
  );

  releaseFirstUpload();
  await inFlight;

  assert.equal(uploadLockRef.current, false);
  assert.equal(pendingState, null);
  assert.equal(errorState, '');
  assert.equal(startNumState, 5);
  assert.equal(batchIdState, 'BATCH_DOC07_P015');

  const items = JSON.parse(textState) as Array<{
    questionCode: string;
    version: { pathId: string; subjectId: string; difficulty: string; correctOptionIndex: number; options: Array<{text: string}>; sourceMeta: {learnerPresentation?: unknown} };
  }>;
  assert.equal(items.length, 1);
  assert.equal(items[0].questionCode, 'TAH-MTH-DOC07-P015-Q04');
  assert.equal(uploadedCalls[0].code, 'TAH-MTH-DOC07-P015-Q04');
  assert.equal(items[0].version.pathId, 'path-1');
  assert.equal(items[0].version.subjectId, 'subj-1');
  assert.equal(items[0].version.difficulty, 'hard');
  assert.equal(items[0].version.correctOptionIndex, 1);
  assert.deepEqual(items[0].version.options.map(o => o.text), ['A','B','C','D']);
  // Keep the item inheriting the chosen batch defaults until explicit review/import.
  assert.equal(items[0].version.sourceMeta.learnerPresentation, undefined);
});

test('revokeTrackedBlobUrls revokes only blob URLs and clears the tracked set', () => {
  const revoked: string[] = [];
  const tracked = new Set<string>([
    'blob:https://example.test/1',
    'https://cdn.example.test/image.webp',
    'blob:https://example.test/2',
  ]);

  revokeTrackedBlobUrls(tracked, (url) => revoked.push(url));

  assert.deepEqual(revoked, [
    'blob:https://example.test/1',
    'blob:https://example.test/2',
  ]);
  assert.equal(tracked.size, 0);
});

test('unmounted batch during delayed CSRF or storage response starts no further storage or state writes',async()=>{
  for(const unmountAt of ['csrf','first-upload'] as const){
    const mountedRef={current:true},uploadLockRef={current:false};
    const stateWrites:string[]=[];
    let storageCalls=0, release!:()=>void, started!:()=>void;
    const gate=new Promise<void>(r=>release=r),begun=new Promise<void>(r=>started=r);
    const job=executeBatchImageUpload({
      files:[{name:'q1.webp'} as File,{name:'q2.webp'} as File],questionNumStart:1,pending:null,
      uploadLockRef,mountedRef,sourceArchiveCacheRef:{current:new Map()},
      text:'[]',docCode:'DOC01',pdfPage:1,printedPage:1,skillId:'skill-1',defaultPathId:'path-1',defaultSubjectId:'subject-1',
      defaultDifficulty:'medium',defaultCorrectIndex:'1',batchId:'',
      getCsrfToken:async()=>{if(unmountAt==='csrf'){started();await gate;}return 'csrf';},
      clearReport:()=>stateWrites.push('clear'),setPending:()=>stateWrites.push('pending'),setError:()=>stateWrites.push('error'),
      setUploadStatus:()=>stateWrites.push('status'),setPreviewUrls:()=>stateWrites.push('preview'),setText:()=>stateWrites.push('text'),
      setStartQuestionNum:()=>stateWrites.push('start'),setBatchId:()=>stateWrites.push('batch'),
      client:{async uploadAsset(){storageCalls++;if(storageCalls===1&&unmountAt==='first-upload'){started();await gate;}return {id:'asset-'+storageCalls,sha256:'hash'};}},
      createObjectUrl:()=> 'blob:synthetic',
    });
    await begun;
    mountedRef.current=false;
    const before=stateWrites.length;
    release();
    await job;
    assert.equal(storageCalls,unmountAt==='csrf'?0:1);
    assert.equal(stateWrites.length,before);
    assert.equal(uploadLockRef.current,false);
  }
});
