import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url));
const ts=require('typescript');
function load(code,resolve=require){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(resolve,mod,mod.exports);return mod.exports;}
const visibility=load(readFileSync(new URL('../../apps/web/src/shared/pathCardVisibility.ts',import.meta.url),'utf8'));
const navigationRequire=specifier=>specifier==='../../../shared/pathCardVisibility'?visibility:require(specifier);
const path=new URL('../../apps/web/src/features/public/header/navigation.ts',import.meta.url);
const restored=existsSync(path)?load(readFileSync(path,'utf8'),navigationRequire):{};
const raw=readFileSync(new URL('../../docs/migration/baselines/legacy-Header.tsx.txt',import.meta.url),'utf8');
const begin=raw.indexOf('    const navSettings = homepageSettings?.navigation || {};');
const end=raw.indexOf('\n  }, [homepageSettings?.navigation',begin);
assert(begin>0&&end>begin);
const source=load(`export function original({homepageSettings,paths,levels,subjects,user,scope}:any){const text={main:'الرئيسية',blog:'المدونة',offersPrefix:'عروض وباقات'};${raw.slice(begin,end)}\n}`);
const scope={navigationPathVisible:()=>true};
const paths=Array.from({length:6},(_,i)=>({id:`p${i}`,name:`مسار ${i}`,isActive:i!==5}));
paths.push({id:'child',name:'مسار فرعي',parentPathId:'p0'});
const levels=[{id:'level',pathId:'p0',name:'مرحلة'}];
const subjects=Array.from({length:12},(_,i)=>({id:`s${i}`,pathId:'p0',levelId:i<10?'level':'',name:`مادة ${i}`,icon:'📘',color:'#123456'}));
const settings={navigation:{moreLabel:'روابط أخرى',items:[{id:'home',label:'البداية',visible:true,order:0},{id:'p0',order:10},{id:'mock-exams',order:20},{id:'more',order:90}]}};
function input(role='student',homepageSettings=settings){return {homepageSettings,paths,levels,subjects,user:{role},scope};}
// Exclude only the approved B2B addition and retired public membership link.
const INTENTIONAL_DIFFERENCES=new Set(['schools','pricing']);
function withoutIntentional(items){
 const kept=[];
 for(const item of items){
  if(INTENTIONAL_DIFFERENCES.has(item.id)||item.link==='/for-schools') continue;
  const copy={...item};
  if(item.children){
   const children=withoutIntentional(item.children);
   // A container that exists only to host the intentional entry disappears too.
   if(item.children.length>0&&children.length===0) continue;
   copy.children=children;
   if(item.id==='more') copy.link=children.length===1?children[0].link:'#';
  }
  kept.push(copy);
 }
 return kept;
}
function assertNavigation(actual,expected,message){
 assert.deepEqual(withoutIntentional(actual),withoutIntentional(expected),message);
}
test('restored navigation builder exists as the renderer data source',()=>assert.equal(typeof restored.buildHeaderNavigation,'function'));
test('original hierarchy, all paths and twelve subjects retain original links without truncation',()=>{
 assert.equal(typeof restored.buildHeaderNavigation,'function');
 const args=input();const actual=restored.buildHeaderNavigation(args);assertNavigation(actual,source.original(args));
 assert.equal(actual.filter(i=>/^p\d$/.test(i.id)).length,5);
 const first=actual.find(i=>i.id==='p0');assert.equal(first.link,'/category/p0');assert.equal(first.children.find(i=>i.isGroup).subjects.length,10);
 assert.equal(first.children.find(i=>i.id==='s11').link,'/category/p0?subject=s11');
 assert.equal(first.children.find(i=>i.id==='p0_mock_exams').link,'/category/p0?tab=mock-exams');
 assert.equal(first.children.find(i=>i.id==='child').link,'/category/child');
});
test('visibility/order/custom labels and privileged inactive paths match executed source',()=>{
 assert.equal(typeof restored.buildHeaderNavigation,'function');
 for(const role of ['student','admin','teacher','supervisor','school_admin','parent']){
  const args=input(role);assertNavigation(restored.buildHeaderNavigation(args),source.original(args),role);
 }
 for(const navigation of [{showAutoPaths:false},{items:[{id:'home',visible:false},{id:'pricing',visible:false},{id:'blog',visible:false}]},{items:[{id:'home',label:'',order:100},{id:'more',order:0}]}]){
  const args=input('student',{navigation});assertNavigation(restored.buildHeaderNavigation(args),source.original(args));
 }
 const args=input();args.paths=[...paths,{id:'hidden',name:'مخفي',showInNavbar:false}];args.scope={navigationPathVisible:p=>p.id!=='p1'};
 assertNavigation(restored.buildHeaderNavigation(args),source.original(args));
});

test('public header does not advertise retired memberships, even when legacy settings enable them',()=>{
 for (const navigation of [{},{items:[{id:'pricing',visible:true},{id:'schools',visible:false}]}]) {
  const actual=restored.buildHeaderNavigation(input('student',{navigation}));
  const more=actual.find(i=>i.id==='more');
  assert.ok(more);
  assert.ok(more.children.some(i=>i.link==='/blog'));
  assert.equal(more.children.some(i=>i.id==='pricing'||i.link==='/pricing'||i.link==='/memberships'),false);
  assert.equal(more.link,more.children.length===1?'/blog':'#');
 }
});

test('header applies the shared card visibility with canonical top-level precedence',()=>{
 const args=input();
 args.paths=[{...paths[0],showSubjectCards:false,showMockExamCard:false,showPackageCard:false,settings:{showMockExamCard:true,showPackageCard:true}}];
 const nav=restored.buildHeaderNavigation(args);
 assert.equal(nav.find(i=>i.id==='p0').children,undefined);
 assert.equal(nav.some(i=>i.id==='mock-exams'),false);
 args.paths=[{...paths[0],settings:{showSubjectCards:false,showMockExamCard:false,showPackageCard:true}}];
 const children=restored.buildHeaderNavigation(args).find(i=>i.id==='p0').children;
 assert.deepEqual(children.map(i=>i.id),['p0_packages']);
});
