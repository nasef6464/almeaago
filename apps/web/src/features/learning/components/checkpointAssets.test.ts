import assert from 'node:assert/strict';
import test from 'node:test';
import { checkpointMediaAssetId, checkpointNeedsSignIn } from './checkpointAssets.ts';

test('guest protected media detection covers canonical and existing metadata references', () => {
  const asset = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  assert.equal(checkpointMediaAssetId(`/api/v1/media/assets/${asset}`), asset);
  assert.equal(checkpointMediaAssetId('https://other.example/image.png'), '');
  assert.equal(checkpointNeedsSignIn({ imageAssetId: asset }), true);
  assert.equal(checkpointNeedsSignIn({ optionAssetIds: ['', asset] }), true);
  assert.equal(checkpointNeedsSignIn({ imageUrl: `/api/v1/media/assets/${asset}` }), true);
  assert.equal(checkpointNeedsSignIn({ optionAssetIds: ['', ''] }), false);
  assert.equal(checkpointNeedsSignIn({}), false);
});
