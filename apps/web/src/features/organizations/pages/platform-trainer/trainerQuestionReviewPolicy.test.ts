import assert from 'node:assert/strict';
import test from 'node:test';
import {canDecideTrainerQuestion as canDecide} from './trainerQuestionReviewPolicy.ts';
import type {TaxonomyCore,TrainerScope} from '../../../content/api/content-types';

const taxonomy: TaxonomyCore = {paths:[{id:'p',name:'p',code:'p',sortOrder:0}],
  subjects:['s1','s2'].map(id=>({id,name:id,code:id,pathId:'p',sortOrder:0}))};
const scope:TrainerScope={userId:'r',pathIds:[],subjectIds:['s1'],
  permissions:{manageTaxonomy:false,manageSkills:false,manageFoundation:false,manageCourses:true,
    manageLessons:true,manageLibrary:false,manageQuestions:true,manageAssessments:false,canDelete:false,canPublish:true}};
const row:Parameters<typeof canDecide>[3]={assignedReviewerId:'r',assignedTeacherId:'a',ownerType:'platform',
  ownerId:'',workflowStatus:'pending_review',pathId:'p',subjectId:'s1'};

test('trainer question decisions require the active actor, both grants and independent assignment',()=>{
  assert.ok(canDecide('r',scope,taxonomy,row));
  for(const id of [undefined,'','a','different']) assert.equal(canDecide(id,scope,taxonomy,row),false);
  for(const key of ['manageQuestions','canPublish']) {
    assert.equal(canDecide('r',{...scope,permissions:{...scope.permissions,[key]:false}},taxonomy,row),false);
  }
  assert.equal(canDecide('r',null,taxonomy,row),false);
  assert.equal(canDecide('r',{...scope,userId:'previous'},taxonomy,row),false);
  for(const changed of [{assignedReviewerId:'other'},{assignedTeacherId:'r'},{ownerType:'teacher',ownerId:'r'},
    {workflowStatus:'draft'},{workflowStatus:'approved'},{workflowStatus:'rejected'},{workflowStatus:'archived'}] as const) {
    assert.equal(canDecide('r',scope,taxonomy,{...row,...changed}),false);
  }
});
test('a subject grant does not grant a sibling; a path grant still requires matching taxonomy',()=>{
  const other={...row,subjectId:'s2'};
  assert.equal(canDecide('r',scope,taxonomy,other),false);
  assert.equal(canDecide('r',scope,taxonomy,{...row,pathId:'another'}),false);
  assert.equal(canDecide('r',scope,null,row),false);
  const global={...scope,subjectIds:[],pathIds:['p']};
  assert.ok(canDecide('r',global,taxonomy,other));
  assert.equal(canDecide('r',global,taxonomy,{...row,subjectId:'unknown'}),false);
});
