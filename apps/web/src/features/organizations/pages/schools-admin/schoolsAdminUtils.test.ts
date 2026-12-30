import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_CONTRACT_PATHS} from './schoolsAdminUtils.ts';

test('contract path catalog remains the four approved paths',()=>{
 assert.deepEqual(ALL_CONTRACT_PATHS.map(p=>p.id),['qudurat_general','tahsili_science','tahsili_arts','nafis_national']);
});
