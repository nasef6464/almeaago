import assert from 'node:assert/strict';
import test from 'node:test';
import {isAdminNavHrefActive,pickAllowedSchoolId} from './adminNavActive.ts';
test('tab link wins over plain parent',()=>{
  assert.equal(isAdminNavHrefActive('/admin-dashboard/content','/admin-dashboard/content','?tab=lessons'),false);
  assert.equal(isAdminNavHrefActive('/admin-dashboard/content?tab=lessons','/admin-dashboard/content','?tab=lessons'),true);
  assert.equal(isAdminNavHrefActive('/admin-dashboard/content','/admin-dashboard/content',''),true);
  assert.equal(isAdminNavHrefActive('/admin-dashboard/assessments','/admin-dashboard/assessments','?tab=barcode'),false);
});
test('school from link only when allowed',()=>{
  assert.equal(pickAllowedSchoolId('b',['a','b']),'b');
  assert.equal(pickAllowedSchoolId('x',['a','b']),'a');
  assert.equal(pickAllowedSchoolId(null,[]),'');
});
