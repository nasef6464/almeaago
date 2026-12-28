import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLicensedSchoolPath } from './schoolLicensePaths.ts';

const path = (id: string, code: string) => ({ id, code });

test('legacy school contract aliases resolve real taxonomy codes without broadening other pathways', () => {
  assert.equal(isLicensedSchoolPath(path('q','qudrat'), ['qudurat_general']), true);
  assert.equal(isLicensedSchoolPath(path('t','TAHSILI'), ['tahsili_science']), true);
  assert.equal(isLicensedSchoolPath(path('n','NAFES'), ['nafis_national']), true);
  assert.equal(isLicensedSchoolPath(path('t','TAHSILI'), ['tahsili_arts']), false);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), ['qudurat_general']), false);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), ['e']), true);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), ['english']), true);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), ['missing']), false);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), ['constructor', '__proto__']), false);
  assert.equal(isLicensedSchoolPath(path('e','ENGLISH'), []), true); // Existing unrestricted contracts retain their prior behavior.
});

test('parent school license includes only descendants of the authorized path',()=>{
 const root={id:'q',code:'qudrat'};
 const child={id:'quant',code:'quant',parentPathId:'q'};
 const outside={id:'e',code:'ENGLISH'};
 const all=[root,child,outside];
 assert.equal(isLicensedSchoolPath(child,['qudurat_general'],all),true);
 assert.equal(isLicensedSchoolPath(root,['quant'],all),false);
 assert.equal(isLicensedSchoolPath(outside,['qudurat_general'],all),false);
});
