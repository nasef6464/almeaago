import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const path=new URL('./destination-model.ts',import.meta.url);
const transpile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const visibilityURL=moduleURL(transpile(readFileSync(new URL('../../../../shared/pathCardVisibility.ts',import.meta.url),'utf8')));
const load=()=>import(moduleURL(transpile(readFileSync(path,'utf8')).replace('../../../../shared/pathCardVisibility',visibilityURL)));
test('mock summaries preserve original visibility, path sorting and section/time fallback',async()=>{
 const {visibleMockPaths,mockPathSummary}=await load();
 const paths=[{id:'hidden',name:'مخفي',showInNavbar:false},{id:'t',name:'التحصيلي'},{id:'q',name:'القدرات'},{id:'off',name:'غير نشط',isActive:false},{id:'mockoff',name:'معطل',settings:{showMockExamCard:false}},{id:'topoff',name:'معطل أعلى',showMockExamCard:false,settings:{showMockExamCard:true}}];
 assert.deepEqual(visibleMockPaths(paths,'student').map(x=>x.id),['q','t']);assert.equal(visibleMockPaths(paths,'teacher').length,3);
 assert.deepEqual(mockPathSummary([{pathId:'q',questionCount:120,sectionCount:4,timeLimitSeconds:7200},{pathId:'q',questionCount:10,sectionCount:0,timeLimitSeconds:3600}], 'q'),{count:2,totalQuestions:130,totalSections:5,nearestTime:120});
});
