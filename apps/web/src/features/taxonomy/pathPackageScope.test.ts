import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminTaxonomySubject } from './api/taxonomy-admin-client';
import type { CommerceProduct } from '../commerce/api/commerce-types';
import { buildPathPackageItems, pathPackageFormFromProduct } from './pathPackageScope.ts';

const subjects = [
  {id:'a',pathId:'p',status:'active',name:'A'},
  {id:'b',pathId:'p',status:'active',name:'B'},
  {id:'c',pathId:'other',status:'active',name:'C'},
  {id:'d',pathId:'p',status:'archived',name:'D'},
] as AdminTaxonomySubject[];

test('a whole material combines with distinct partial rules and deduplicates repeated same-target scopes',()=>{
  const items=buildPathPackageItems('p',subjects,[
    {id:'1',subjectId:'a',contentTypes:['tests','tests']},
    {id:'2',subjectId:'b',contentTypes:['all']},
    {id:'3',subjectId:'a',contentTypes:['foundation']},
    {id:'4',subjectId:'',contentTypes:['mock_exams']},
  ]);
  assert.deepEqual(items,[
    {scopeType:'subject',courseId:'',pathId:'',subjectId:'a',contentType:'tests'},
    {scopeType:'subject',courseId:'',pathId:'',subjectId:'a',contentType:'foundation'},
    {scopeType:'subject',courseId:'',pathId:'',subjectId:'b',contentType:''},
    {scopeType:'path',courseId:'',pathId:'p',subjectId:'',contentType:'mock_exams'},
  ]);
});
test('an incomplete or out-of-path subject never silently becomes an all-path scope',()=>{
  for(const subjectId of ['c','d','missing']) assert.throws(()=>buildPathPackageItems('p',subjects,[{id:'x',subjectId,contentTypes:['all']}]),/مادة نشطة/);
  assert.throws(()=>buildPathPackageItems('p',subjects,[{id:'x',subjectId:'',contentTypes:[]}]),/نوع محتوى/);
});
test('the entire current path produces one exact path rule, never global all',()=>{
  assert.deepEqual(buildPathPackageItems('p',subjects,[{id:'x',subjectId:'',contentTypes:['all']}]),[{scopeType:'path',courseId:'',pathId:'p',subjectId:'',contentType:''}]);
});
test('copy does not mutate the old package or silently narrow global/cross-path terms',()=>{
  const product={id:'prod',revision:7,code:'PACK',name:'my pack',description:'desc',productType:'package',currency:'SAR',accessMode:'paid',priceMinor:1000,isVisible:true,package:{packageKind:'bundle',seatCapacity:null,validityDays:30,items:[{scopeType:'subject',courseId:'',pathId:'',subjectId:'a',contentType:'tests'}]}} as CommerceProduct;
  const copy=pathPackageFormFromProduct(product,'p',subjects,'copy')!;
  assert.equal(copy.mode,'copy');assert.deepEqual(copy.copySource,{id:product.id,revision:7});assert.equal(copy.isVisible,false);assert.equal(copy.validityDays,30);assert.notEqual(copy.code,product.code);
  assert.equal(product.isVisible,true);assert.deepEqual(buildPathPackageItems('p',subjects,copy.scopes),product.package!.items);
  const edit=pathPackageFormFromProduct(product,'p',subjects,'edit')!;
  assert.deepEqual(edit.expected,{id:product.id,revision:7});
  const foreign={...product,package:{...product.package!,items:[...product.package!.items!,{scopeType:'subject',courseId:'',pathId:'',subjectId:'c',contentType:'tests'} as const]}};
  assert.equal(pathPackageFormFromProduct(foreign,'p',subjects,'copy'),null);
  assert.equal(pathPackageFormFromProduct(foreign,'p',subjects,'edit'),null);
});

test('copy keeps an Arabic name within the API UTF-8 byte limit',()=>{
  const product={id:'prod',revision:1,code:'ARABIC',name:'م'.repeat(100),description:'',productType:'package',currency:'SAR',accessMode:'paid',priceMinor:1000,isVisible:true,package:{packageKind:'bundle',seatCapacity:null,validityDays:null,items:[{scopeType:'subject',courseId:'',pathId:'',subjectId:'a',contentType:'tests'}]}} as CommerceProduct;
  const copy=pathPackageFormFromProduct(product,'p',subjects,'copy')!;
  assert.ok(new TextEncoder().encode(copy.name).length<=200);
  assert.ok(copy.name.endsWith(' - نسخة جديدة'));
});
