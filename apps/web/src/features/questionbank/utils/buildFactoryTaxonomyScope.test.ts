import test from 'node:test';
import assert from 'node:assert/strict';
import type { AdminTaxonomyBootstrap } from '../../taxonomy/api/taxonomy-admin-client';
import { buildFactoryTaxonomyScope } from './buildFactoryTaxonomyScope.ts';

function fixture(): AdminTaxonomyBootstrap {
  return {
    paths: [{id:'p',code:'P',name:'مسار',description:'',sortOrder:0,status:'active'}],
    levels: [],
    subjects: [{id:'s',pathId:'p',code:'S',name:'رياضيات',sortOrder:0,status:'active'}],
    skills: [
      {id:'m',subjectId:'s',code:'M',name:'الجمع',description:'',kind:'main',sortOrder:0,status:'active'},
      {id:'c',subjectId:'s',parentSkillId:'m',code:'C',name:'جمع عددين',description:'',kind:'sub',sortOrder:1,status:'active'},
      {id:'x',subjectId:'other',code:'X',name:'Other',description:'',kind:'main',sortOrder:0,status:'active'},
      {id:'z',subjectId:'s',code:'Z',name:'Inactive',description:'',kind:'main',sortOrder:0,status:'inactive'},
    ],
  };
}
test('exports only active skills in selected subject, preserving ancestry',()=>{
  const data=fixture();
  const result=buildFactoryTaxonomyScope(data,'p','s');
  assert.deepEqual(result.skills.map(x=>x.id),['c','m']);
  assert.equal(result.skills[0].parentSkillId,'m');
  assert.equal(data.skills.length,4);
});
test('rejects cross-path and inactive subject',()=>{
  const data=fixture();
  assert.throws(()=>buildFactoryTaxonomyScope(data,'other','s'));
  data.subjects[0].status='inactive';
  assert.throws(()=>buildFactoryTaxonomyScope(data,'p','s'));
});
test('rejects duplicate codes',()=>{
  const data=fixture();data.skills[1].code='M';
  assert.throws(()=>buildFactoryTaxonomyScope(data,'p','s'),/Ambiguous/);
});
test('rejects missing parent and cycles',()=>{
  const data=fixture();data.skills[1].parentSkillId='missing';
  assert.throws(()=>buildFactoryTaxonomyScope(data,'p','s'));
  data.skills[1].parentSkillId='m';data.skills[0].parentSkillId='c';
  assert.throws(()=>buildFactoryTaxonomyScope(data,'p','s'));
});
