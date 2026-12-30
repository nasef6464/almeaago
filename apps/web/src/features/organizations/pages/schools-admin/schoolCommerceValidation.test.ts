import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSchoolAccessCodePage,validateSchoolAccessCodeSummary} from './schoolCommerceValidation.ts';
import type {CommerceAccessCode} from '../../../commerce/api/commerce-types';

const code:CommerceAccessCode={id:'code1',code:'CODE-1',productId:'p1',schoolId:'school1',status:'active',maxUses:5,currentUses:1,
 startsAt:'2020-01-01T00:00:00Z',expiresAt:'2099-01-01T00:00:00Z',revision:1,createdAt:'2020-01-01T00:00:00Z',updatedAt:'2020-01-01T00:00:00Z'};

test('school access code summary validates whole-school scope, counts and timestamp',()=>{
 const summary={schoolId:'school1',totalCodes:120,availableCodes:1,totalRegisteredUses:239,asOf:'2026-12-30T00:00:00Z'};
 assert.equal(validateSchoolAccessCodeSummary(summary,'school1'),summary);
 for(const bad of [{...summary,schoolId:'foreign'},{...summary,totalCodes:NaN},{...summary,availableCodes:121},{...summary,totalRegisteredUses:Number.MAX_SAFE_INTEGER+1},{...summary,asOf:'invalid'}]){
  assert.throws(()=>validateSchoolAccessCodeSummary(bad,'school1'));
 }
});

test('school access code pagination rejects wrong scope, revision, malformed dates and incomplete nonfinal pages',()=>{
 const result={items:[code],page:2,limit:25,hasMore:false};
 assert.equal(validateSchoolAccessCodePage(result,'school1',2,25),result);
 for(const bad of [{...result,page:1},{...result,hasMore:true},{...result,items:[code,code]},{...result,items:[{...code,schoolId:'foreign'}]},
  {...result,items:[{...code,expiresAt:'invalid'}]},{...result,items:[{...code,revision:0}]},{...result,items:[{...code,currentUses:-1}]}]){
  assert.throws(()=>validateSchoolAccessCodePage(bad,'school1',2,25));
 }
});
