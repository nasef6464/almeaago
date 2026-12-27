import assert from 'node:assert/strict';
import test from 'node:test';
import {reserveSelfQuizKey,retireSelfQuizKey} from './selfQuizStartKeys.ts';
const storage=()=>{const values=new Map<string,string>();return{getItem:(k:string)=>values.get(k)||null,setItem:(k:string,v:string)=>{values.set(k,v);},removeItem:(k:string)=>{values.delete(k);}}};
const req=(actor:string,n:number,skills=['b','a'])=>JSON.stringify([actor,{questionCount:n,skillIds:skills}]);
test('uncertain A-B-A and reordered skills preserve actor-scoped keys',()=>{
 const mem=storage();let n=0;const key=()=>String(++n);
 const a=reserveSelfQuizKey(mem,'A',req('A',1),key),b=reserveSelfQuizKey(mem,'A',req('A',2),key),other=reserveSelfQuizKey(mem,'B',req('B',1),key);
 assert.notEqual(a,b);assert.notEqual(a,other);assert.equal(reserveSelfQuizKey(mem,'A',req('A',1,['a','b']),key),a);
 retireSelfQuizKey(mem,'A',req('A',1),'other');assert.equal(reserveSelfQuizKey(mem,'A',req('A',1),key),a);
 retireSelfQuizKey(mem,'A',req('A',1),a);assert.notEqual(reserveSelfQuizKey(mem,'A',req('A',1),key),a);assert.equal(reserveSelfQuizKey(mem,'A',req('A',2),key),b);assert.equal(reserveSelfQuizKey(mem,'B',req('B',1),key),other);
});
test('legacy key kept and capacity never silently evicts unresolved key',()=>{
 const mem=storage();mem.setItem('self-quiz-start:A',JSON.stringify({fingerprint:req('A',1),key:'legacy'}));
 for(let i=2;i<=32;i++)reserveSelfQuizKey(mem,'A',req('A',i),()=>String(i));
 assert.throws(()=>reserveSelfQuizKey(mem,'A',req('A',33),()=> 'new'));assert.equal(reserveSelfQuizKey(mem,'A',req('A',1,['a','b']),()=> 'new'),'legacy');
});
