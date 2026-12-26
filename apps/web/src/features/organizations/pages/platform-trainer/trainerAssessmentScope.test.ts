import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveTrainerAssessmentScope} from './trainerAssessmentScope.ts';
import type {TaxonomyCore,TrainerScope} from '../../../content/api/content-types';
const data:TaxonomyCore={
 paths:[{id:'p1',name:'p1',code:'p1',sortOrder:0},{id:'p2',name:'p2',code:'p2',sortOrder:1}],
 subjects:[{id:'s1',pathId:'p1',name:'s1',code:'s1',sortOrder:0},{id:'s2',pathId:'p2',name:'s2',code:'s2',sortOrder:0},{id:'s3',pathId:'p2',name:'s3',code:'s3',sortOrder:1}]
};
const grants=(pathIds:string[],subjectIds:string[]):TrainerScope=>({userId:'u',pathIds,subjectIds,permissions:{manageTaxonomy:false,manageSkills:false,manageFoundation:false,manageCourses:false,manageLessons:false,manageLibrary:false,manageQuestions:false,manageAssessments:true,canDelete:false,canPublish:false}});
test('subject grant resolves the actual path and never exposes another subject or path mock',()=>{
 const choice=resolveTrainerAssessmentScope(data,grants([],['s2']));
 assert.deepEqual(choice.paths.map(p=>p.id),['p2']);assert.deepEqual(choice.subjects.map(s=>s.id),['s2']);
 assert.deepEqual(resolveTrainerAssessmentScope(data,grants([],['s2']),true),{paths:[],subjects:[]});
});
test('path grant includes its subjects; combined subject grant does not widen mock scope',()=>{
 const normal=resolveTrainerAssessmentScope(data,grants(['p1'],['s2']));
 assert.deepEqual(normal.subjects.map(s=>s.id),['s1','s2']);
 assert.deepEqual(resolveTrainerAssessmentScope(data,grants(['p1'],['s2']),true).subjects.map(s=>s.id),['s1']);
 for(const scope of [null,grants([],[]),grants(['missing'],['missing'])]) assert.deepEqual(resolveTrainerAssessmentScope(data,scope),{paths:[],subjects:[]});
});
