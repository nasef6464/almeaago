import test from 'node:test';
import assert from 'node:assert/strict';
import {validQuestionSkillLinks,replacePrimarySkillLinks,sameQuestionSkillLinks} from './questionSkillClassification.ts';
const skills=[
 {id:'main-a',subjectId:'subject',kind:'main'},{id:'main-b',subjectId:'subject',kind:'main'},
 {id:'sub-a',subjectId:'subject',kind:'sub',parentSkillId:'main-a'},
 {id:'sub-b',subjectId:'subject',kind:'sub',parentSkillId:'main-b'},
 {id:'foreign',subjectId:'other',kind:'main'},
];
test('classification requires exactly one subject-owned main and its valid subskills',()=>{
 assert.equal(validQuestionSkillLinks('subject',[{skillId:'main-a',relationType:'main'},{skillId:'sub-a',relationType:'sub'}],skills),true);
 assert.equal(validQuestionSkillLinks('subject',[{skillId:'main-a',relationType:'main'}],skills),false);
 assert.equal(validQuestionSkillLinks('subject',[{skillId:'main-a',relationType:'main'},{skillId:'sub-b',relationType:'sub'}],skills),false);
 assert.equal(validQuestionSkillLinks('subject',[{skillId:'foreign',relationType:'main'}],skills),false);
 assert.equal(validQuestionSkillLinks('subject',[{skillId:'main-a',relationType:'main'},{skillId:'main-b',relationType:'main'}],skills),false);
});
test('secondary links survive primary change, deduplicated if explicitly promoted',()=>{
 const old=[{skillId:'main-a',relationType:'main' as const},{skillId:'sub-a',relationType:'sub' as const},{skillId:'main-b',relationType:'secondary' as const},{skillId:'sub-b',relationType:'secondary' as const}];
 const desired=[{skillId:'main-b',relationType:'main' as const},{skillId:'sub-b',relationType:'sub' as const}];
 assert.deepEqual(replacePrimarySkillLinks(old,desired),desired);
 assert.equal(sameQuestionSkillLinks(old,[...old].reverse()),true);
 assert.equal(sameQuestionSkillLinks(old,desired),false);
});

import {validClassificationSelection} from './questionClassificationRevision.ts';
import type {QuestionSummary} from '../api/questionbank-client';
test('quick and bulk preflight excludes duplicate, archived, nonplatform, mixed path or subject selections',()=>{
 const summary={id:'a',ownerType:'platform',workflowStatus:'approved',pathId:'p',subjectId:'s'} as QuestionSummary;
 assert.equal(validClassificationSelection([summary,{...summary,id:'b'}]),true);
 for(const other of [{id:'a'},{id:'b',pathId:'other'},{id:'b',subjectId:'other'},{id:'b',workflowStatus:'archived'},{id:'b',ownerType:'teacher'}])assert.equal(validClassificationSelection([summary,{...summary,...other} as QuestionSummary]),false);
});

import {classificationRevision,sameClassificationHead,unchangedClassificationHead} from './questionClassificationRevision.ts';
import type {QuestionDetail} from '../api/questionbank-client';
test('native quick revision copies authored content and assets without reconstructing or rewriting them',()=>{
 const oldLinks=[{skillId:'main-a',relationType:'main' as const}];
 const old={id:'x',ownerType:'platform',workflowStatus:'approved',currentVersion:7,pathId:'p',subjectId:'s',skillLinks:oldLinks,options:[{index:0,text:'$a&lt;b$',assetId:'choice-asset'},{index:1,text:'ب',assetId:''}],version:{type:'mcq',text:'<b>نص $a&lt;b$</b>',imageAssetId:'stem-private',imageAlt:'شكل',optionsEmbeddedInImage:false,correctOptionIndex:1,explanation:'شرح',hint:'تلميح',solvingStrategy:'استراتيجية',videoUrl:'https://example.invalid/video',sourceMeta:{learnerPresentation:{mathDirection:'rtl'},documentCode:'BOOK'},aiContext:{readableText:'نص'},voiceExplanation:{text:'صوت'},difficulty:'medium',examType:'tahsili',source:'كتاب',year:2026}} as QuestionDetail;
 const target=[{skillId:'main-b',relationType:'main' as const}];
 const next=classificationRevision(old,target);
 assert.ok(next);assert.equal(next.text,old.version.text);assert.equal(next.correctOptionIndex,1);
 assert.deepEqual(next.sourceMeta,old.version.sourceMeta);assert.deepEqual(next.aiContext,old.version.aiContext);assert.deepEqual(next.voiceExplanation,old.version.voiceExplanation);
 assert.equal(next.imageAssetId,'stem-private');assert.deepEqual(next.options,old.options.map(({text,assetId})=>({text,assetId})));
 assert.deepEqual(next.skillLinks,target);assert.deepEqual(old.skillLinks,oldLinks);
 assert.equal(sameClassificationHead(old,{...old,currentVersion:8}),false);
 assert.equal(unchangedClassificationHead(old,{...old,skillLinks:target}),false);
 assert.equal(classificationRevision({...old,version:{...old.version,aiContext:'legacy'}},target),null);
});
