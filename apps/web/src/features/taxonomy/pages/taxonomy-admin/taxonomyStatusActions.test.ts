import assert from 'node:assert/strict';
import test from 'node:test';

import {
  executeArchiveDeleteTarget,
  executeConfirmDeleteTarget,
  executePatchStatus,
  executeTogglePathSetting,
  executeToggleVisibility,
  type TaxonomyDeleteConfirm,
  type TaxonomyStatusActionClient,
  type TaxonomyStatusActionDeps,
} from './taxonomyStatusActionExecutor.ts';
import { resolveSetStateAction } from './taxonomyStateUtils.ts';

function createFixture(options?: {
  deleteConfirm?: TaxonomyDeleteConfirm | null;
  runResult?: boolean;
  onRun?: (key: string, action: (csrf: string) => Promise<void>, success: string) => Promise<boolean>;
}) {
  const calls: string[] = [];
  const notices: string[] = [];
  const selectedSubjects: Array<string | null> = [];
  const confirmHistory: Array<TaxonomyDeleteConfirm | null> = [];

  const client: TaxonomyStatusActionClient = {
    async updatePath(id, input) {
      calls.push(`updatePath:${id}:${JSON.stringify(input)}`);
    },
    async updateLevel(id, input) {
      calls.push(`updateLevel:${id}:${JSON.stringify(input)}`);
    },
    async updateSubject(id, input) {
      calls.push(`updateSubject:${id}:${JSON.stringify(input)}`);
    },
    async updateSkill(id, input) {
      calls.push(`updateSkill:${id}:${JSON.stringify(input)}`);
    },
    async deleteRecord(type, id) {
      calls.push(`deleteRecord:${type}:${id}`);
    },
  };

  const deps: TaxonomyStatusActionDeps = {
    client,
    run: options?.onRun ?? (async (key, action, success) => {
      calls.push(`run:${key}:${success}`);
      await action('csrf-token');
      return options?.runResult ?? true;
    }),
    labels: {
      statusLabels: { active: 'نشط', inactive: 'غير نشط', archived: 'مؤرشف' },
      deleteTypeLabel: (type) =>
        type === 'path' ? 'المسار' : type === 'level' ? 'المرحلة' : type === 'subject' ? 'المادة' : 'المهارة',
    },
    inFlight: { current: false },
    deleteConfirm: options?.deleteConfirm ?? null,
    setDeleteConfirm: (next) => { confirmHistory.push(next); },
    setNotice: (msg) => { notices.push(msg); },
    setSelectedSubjectId: (next) => { selectedSubjects.push(next); },
  };

  return { deps, calls, notices, selectedSubjects, confirmHistory };
}

test('executeArchiveDeleteTarget prevents double execution while in flight', async () => {
  const { deps, calls, notices, confirmHistory } = createFixture({
    deleteConfirm: { open: true, type: 'subject', id: 'sub-1', name: 'الكمي' },
  });
  deps.inFlight.current = true;

  const result = await executeArchiveDeleteTarget(deps);

  assert.equal(result, false);
  assert.deepEqual(calls, []);
  assert.deepEqual(notices, []);
  assert.deepEqual(confirmHistory, []);
  assert.equal(deps.inFlight.current, true);
});

test('executeConfirmDeleteTarget prevents concurrent duplicate execution and resets inFlight in finally', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });

  const { deps, calls, confirmHistory } = createFixture({
    deleteConfirm: { open: true, type: 'subject', id: 'sub-1', name: 'الكمي', action: 'delete' },
    onRun: async (key, action) => {
      calls.push(`start:${key}`);
      await gate;
      await action('csrf');
      return true;
    },
  });

  const firstPromise = executeConfirmDeleteTarget(deps);
  assert.equal(deps.inFlight.current, true);

  const secondResult = await executeConfirmDeleteTarget(deps);
  assert.equal(secondResult, false);

  release();
  const firstResult = await firstPromise;
  assert.equal(firstResult, true);
  assert.equal(deps.inFlight.current, false);
  assert.deepEqual(calls, ['start:delete-subject-sub-1', 'deleteRecord:subject:sub-1']);
  assert.deepEqual(confirmHistory, [null]);
});

test('executeConfirmDeleteTarget archives when action is omitted and keeps dialog open on failure', async () => {
  const successCase = createFixture({
    deleteConfirm: { open: true, type: 'path', id: 'p-1', name: 'القدرات' },
  });
  const ok = await executeConfirmDeleteTarget(successCase.deps);
  assert.equal(ok, true);
  assert.deepEqual(successCase.calls, [
    'run:status-path-p-1:تم تحديث الحالة إلى «مؤرشف».',
    'updatePath:p-1:{"status":"archived"}',
  ]);
  assert.deepEqual(successCase.confirmHistory, [null]);
  assert.deepEqual(successCase.notices, ['تمت أرشفة المسار بنجاح']);
  assert.deepEqual(successCase.selectedSubjects, []);

  const failCase = createFixture({
    deleteConfirm: { open: true, type: 'subject', id: 'sub-2', name: 'اللفظي' },
    runResult: false,
  });
  const failOk = await executeArchiveDeleteTarget(failCase.deps);
  assert.equal(failOk, false);
  assert.equal(failCase.deps.inFlight.current, false);
  assert.deepEqual(failCase.confirmHistory, []);
  assert.deepEqual(failCase.notices, []);
});

test('executeConfirmDeleteTarget clears selectedSubjectId only when permanently deleting a subject', async () => {
  const subjectDelete = createFixture({
    deleteConfirm: { open: true, type: 'subject', id: 'sub-9', name: 'الكمي', action: 'delete' },
  });
  await executeConfirmDeleteTarget(subjectDelete.deps);
  assert.deepEqual(subjectDelete.selectedSubjects, [null]);

  const pathDelete = createFixture({
    deleteConfirm: { open: true, type: 'path', id: 'p-9', name: 'التحصيلي', action: 'delete' },
  });
  await executeConfirmDeleteTarget(pathDelete.deps);
  assert.deepEqual(pathDelete.selectedSubjects, []);
});

test('executeConfirmDeleteTarget clears inFlight even if run throws unexpectedly', async () => {
  const { deps } = createFixture({
    deleteConfirm: { open: true, type: 'skill', id: 'sk-1', name: 'الجبر', action: 'delete' },
    onRun: async () => { throw new Error('boom'); },
  });

  await assert.rejects(() => executeConfirmDeleteTarget(deps), /boom/);
  assert.equal(deps.inFlight.current, false);
});

test('executePatchStatus, executeToggleVisibility, and executeTogglePathSetting dispatch to typed methods', async () => {
  const { deps, calls } = createFixture();
  await executePatchStatus(deps, 'path', 'p1', 'active');
  await executePatchStatus(deps, 'level', 'l1', 'inactive');
  await executePatchStatus(deps, 'subject', 's1', 'archived');
  await executePatchStatus(deps, 'skill', 'k1', 'active');
  await executeToggleVisibility(deps, 'subject', 's2', false);
  await executeToggleVisibility(deps, 'path', 'p2', true);
  await executeTogglePathSetting(deps, 'p3', 'showInNavbar', false);
  await executeTogglePathSetting(deps, 'p3', 'showPackageCard', undefined);

  assert.deepEqual(calls.filter((c) => !c.startsWith('run:')), [
    'updatePath:p1:{"status":"active"}',
    'updateLevel:l1:{"status":"inactive"}',
    'updateSubject:s1:{"status":"archived"}',
    'updateSkill:k1:{"status":"active"}',
    'updateSubject:s2:{"isVisible":true}',
    'updatePath:p2:{"isVisible":false}',
    'updatePath:p3:{"showInNavbar":true}',
    'updatePath:p3:{"showPackageCard":false}',
  ]);
});

test('resolveSetStateAction handles direct values and updater callbacks', () => {
  assert.equal(resolveSetStateAction(10, 25), 25);
  assert.equal(resolveSetStateAction(10, (prev) => prev + 5), 15);
});

test('display setting confirms the exact committed path and skips unrelated refresh', async () => {
  const {deps,calls}=createFixture();
  const committed:Array<[string,string,boolean]>=[];
  let optionsSeen=false;
  const client={...deps.client,async updatePath(id:string,input:Parameters<TaxonomyStatusActionClient['updatePath']>[1]){
    calls.push('patch:'+id+':'+JSON.stringify(input));return {path:{id}};
  }};
  const run:TaxonomyStatusActionDeps['run']=async(key,action,_success,options)=>{
    assert.equal(key,'toggle-p-a-showInHome');
    await action('csrf-token');
    assert.equal(options?.refresh,false);
    options?.onConfirmed?.();optionsSeen=true;return true;
  };
  await executeTogglePathSetting({client,run,isCurrentPath:()=>true,applyConfirmed:(id,key,value)=>committed.push([id,key,value])},'p-a','showInHome',true);
  assert.equal(optionsSeen,true);assert.deepEqual(committed,[['p-a','showInHome',false]]);
  assert.deepEqual(calls,['patch:p-a:{"showInHome":false}']);
});

test('display setting with a superseded path scope never sends a request after CSRF',async()=>{
  const {deps,calls}=createFixture();
  await assert.rejects(executeTogglePathSetting({...deps,isCurrentPath:()=>false},'p-old','showInNavbar',true),/تغير المسار/);
  assert.equal(calls.filter(c=>c.startsWith('updatePath:')).length,0);
});
