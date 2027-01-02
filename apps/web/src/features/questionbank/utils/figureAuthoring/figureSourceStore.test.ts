import assert from 'node:assert/strict';
import test from 'node:test';
import { cachedScene, rememberScene } from './figureSourceStore.ts';
import { readScene, sceneFile } from './figureFiles.ts';
import type { FigureShape } from './figureScene.ts';

const line: FigureShape = {mode:'line', x1:10, y1:20, x2:100, y2:200, color:'#112233', width:2};

test('the source is a snapshot of the drawing at insert time', async () => {
  const shape = {...line};
  const remember = rememberScene(null, [], [shape]);
  assert.ok(remember);
  shape.x2 = 321;
  assert.equal(cachedScene('draft'), undefined);
  await remember('draft');
  const file = cachedScene('draft');
  assert.ok(file);
  const {scene, base} = await readScene(file);
  assert.equal(base, null);
  assert.deepEqual(scene.shapes, [line]);
});

test('a vector-only scene reloads without a bitmap and rejects invalid files', async () => {
  const file = sceneFile(null, [], [line]);
  assert.equal(file.type, 'application/json');
  assert.ok(file.size < 256);
  assert.deepEqual((await readScene(file)).scene.shapes, [line]);
  await assert.rejects(readScene(new File(['{}'], 'invalid.json')));
});

test('the tab keeps at most 32 recent sources', async () => {
  const remember = rememberScene(null, [], [line]);
  assert.ok(remember);
  for (let i=0;i<33;i++) await remember('asset-'+i);
  assert.equal(cachedScene('asset-0'), undefined);
  assert.ok(cachedScene('asset-1'));
  assert.ok(cachedScene('asset-32'));
});

test('a failed server source save does not block keeping the local scene', async () => {
  const remember = rememberScene(null, [], [line]);
  assert.ok(remember);
  // No server in this test: saveFigureSource rejects, remember must still
  // resolve and cache the scene so drawing insertion is not blocked, and
  // report false so the caller can warn that restore-after-close is lost
  // instead of failing silently.
  assert.equal(await remember('asset-offline', 'csrf-token'), false);
  assert.ok(cachedScene('asset-offline'));
});
