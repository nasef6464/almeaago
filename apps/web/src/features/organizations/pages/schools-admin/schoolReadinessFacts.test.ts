import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSchoolFacts} from './schoolReadinessFacts.ts';
const stats={factsKnown:true,contractEffective:false,contractStatus:'active',classesCount:3,studentsCount:5,teachersCount:1,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0};
const school={id:'s',name:'مدرسة',code:'SCH',status:'active',stats};
test('read school facts without treating nominal active as effective',()=>{
 const out=parseSchoolFacts('s',{school});
 assert.equal(out.contractEffective,false);
 assert.equal(out.contractStatus,'active');
 assert.equal(out.studentsCount,5);
});
test('unknown, foreign, archived or malformed facts cannot fabricate a readiness snapshot',()=>{
 assert.throws(()=>parseSchoolFacts('other',{school}));
 assert.throws(()=>parseSchoolFacts('s',{school:{...school,status:'archived'}}));
 assert.throws(()=>parseSchoolFacts('s',{school:{...school,stats:{...stats,factsKnown:false}}}));
 assert.throws(()=>parseSchoolFacts('s',{school:{...school,stats:{...stats,contractEffective:true,contractStatus:'inactive'}}}));
 assert.throws(()=>parseSchoolFacts('s',{school:{...school,stats:{...stats,teachersCount:-1}}}));
});
