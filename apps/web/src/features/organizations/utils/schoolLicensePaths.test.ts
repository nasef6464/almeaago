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
