import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFactoryAuthoringRequest } from './factoryAuthoringRequest.ts';
import { parseAuthoringRequestMatch, matchAuthoringPackage, matchAuthoringManifest } from './factoryAuthoringMatch.ts';
import { adaptFactoryPackageToImportItems, type FactoryTaxonomyScope } from './factoryContract.ts';
import { buildQuestionFactoryKit } from './questionFactoryKit.ts';
const scope:FactoryTaxonomyScope={snapshot:'TAX-TEST',path:{id:'p',code:'QDR',name:'قدرات'},subject:{id:'s',code:'QNT',name:'كمي'},skills:[{id:'a',code:'ALG',name:'جبر',description:'',kind:'main'},{id:'b',code:'NUM',name:'أعداد',description:'',kind:'main'}]};
const kit=buildQuestionFactoryKit({scope,taxonomySnapshot:'TAX-TEST',presentationDefault:{optionLabelStyle:'arabic',mathDirection:'rtl'}});
const make=(count:number)=>{
 const request=buildFactoryAuthoringRequest(kit,{count,skillCodes:['ALG','NUM'],requestId:'0123456789ABCDEF0123456789ABCDEF',language:'ar',mathDirection:'rtl',optionLabelStyle:'arabic'});
 const pkg={schemaVersion:1,taxonomySnapshot:kit.taxonomySnapshot,items:request.slots.map((slot,i)=>({...slot,text:'سؤال '+i,options:['1','2'],correctOptionIndex:0,explanation:'شرح',presentation:request.presentation}))};
 return {request,pkg};
};
test('20/100 request matches one exact client/source/skill slot per item, even reordered',()=>{
 for(const count of [20,100]){
  const {request,pkg}=make(count);
  const expected=parseAuthoringRequestMatch(request,scope);
  assert.doesNotThrow(()=>matchAuthoringPackage(expected,pkg,scope));
  pkg.items.reverse();
  assert.doesNotThrow(()=>matchAuthoringPackage(expected,pkg,scope));
  const adapted=adaptFactoryPackageToImportItems(pkg,scope,kit.presentationDefault);
  assert.deepEqual(adapted.issues,[]);
  assert.doesNotThrow(()=>matchAuthoringManifest(expected,adapted.items,scope.path.id,scope.subject.id,scope.snapshot!));
 }
});
test('reject stale/tampered request and malformed allocations before applying to draft',()=>{
 const {request}=make(20);
 for(const bad of [{...request,taxonomySnapshot:'OLD'},{...request,count:101},{...request,allocation:[{skillCode:'ALG',count:20}]},{...request,slots:request.slots.slice(1)},{...request,skills:request.skills.map((s,i)=>i? s:{...s,id:'foreign'})}]){
  assert.throws(()=>parseAuthoringRequestMatch(bad,scope));
 }
});
test('reject wrong count, skill, missing/extra/duplicate IDs and fake provenance before adapter or dry run; reject edited manifest',()=>{
 const {request,pkg}=make(20);const expected=parseAuthoringRequestMatch(request,scope);
 const changed=structuredClone(pkg);changed.items[0].skillCode='NUM';
 const duplicate=structuredClone(pkg);duplicate.items[0]=duplicate.items[1];
 const source=structuredClone(pkg);source.items[0].source.sourceItemId='wrong';
 const fake=structuredClone(pkg);Object.assign(fake.items[0].source,{printedPageNumber:12});
 for(const p of [{...pkg,items:pkg.items.slice(1)},{...pkg,items:[...pkg.items,pkg.items[0]]},changed,duplicate,source,fake,{...pkg,taxonomySnapshot:'OLD'}])assert.throws(()=>matchAuthoringPackage(expected,p,scope));
 const manifest=adaptFactoryPackageToImportItems(pkg,scope,kit.presentationDefault).items;
 const bad=structuredClone(manifest);bad[0].version.skillLinks=[{skillId:'b',relationType:'main'}];
 assert.throws(()=>matchAuthoringManifest(expected,bad,'p','s','TAX-TEST'));
 assert.throws(()=>matchAuthoringManifest(expected,manifest,'p','s','OLD'));
});

test('attached request with intended bank rejects absent/wrong/renamed bank and keeps declared provenance out of package',()=>{
 const {request,pkg}=make(20);
 const bank={id:'bank-a',name:'بنك ألف'};
 const sourceDeclaration={mode:'authorized_reference',title:'مرجع',reference:'REF',rights:'operator_confirmed'};
 const named={...request,bank,sourceDeclaration};
 for(const b of [undefined,{id:'bank-b',name:bank.name},{id:bank.id,name:'اسم جديد'}]) assert.throws(()=>parseAuthoringRequestMatch(named,scope,b));
 const expected=parseAuthoringRequestMatch(named,scope,bank);
 assert.doesNotThrow(()=>matchAuthoringPackage(expected,pkg,scope,bank));
 assert.throws(()=>matchAuthoringPackage(expected,pkg,scope,{id:'bank-b',name:bank.name}));
 assert.throws(()=>parseAuthoringRequestMatch({...named,sourceDeclaration:{...sourceDeclaration,rights:'fake_verified'}},scope,bank));
});

test('ORIG manifest allows ordinary content edits but rejects invented page/ordinal, duplicate ordinal or rights metadata',()=>{
 const {request,pkg}=make(20);const expected=parseAuthoringRequestMatch(request,scope);
 const manifest=adaptFactoryPackageToImportItems(pkg,scope,kit.presentationDefault).items;
 const edited=structuredClone(manifest);edited[0].version.text='مراجعة النص';
 Object.assign((edited[0].version.sourceMeta as Record<string,object>).learnerPresentation,{mathDirection:'ltr',optionLabelStyle:'latin'});
 assert.doesNotThrow(()=>matchAuthoringManifest(expected,edited,'p','s','TAX-TEST'));
 for(const patch of [{printedPageNumber:12},{printedQuestionNumber:99},{printedQuestionNumber:2},{rights:'confirmed'}]){
  const bad=structuredClone(manifest);Object.assign(bad[0].version.sourceMeta as object,patch);
  assert.throws(()=>matchAuthoringManifest(expected,bad,'p','s','TAX-TEST'));
 }
 const nested=structuredClone(manifest);Object.assign((nested[0].version.sourceMeta as Record<string,object>).learnerPresentation,{rights:'invented'});
 assert.throws(()=>matchAuthoringManifest(expected,nested,'p','s','TAX-TEST'));
 const malformed=structuredClone(manifest);Object.assign((malformed[0].version.sourceMeta as Record<string,object>).learnerPresentation,{mathDirection:['rtl']});
 assert.throws(()=>matchAuthoringManifest(expected,malformed,'p','s','TAX-TEST'));
});

test('attached subskill request matches exact canonical main and sub links and rejects lost subskill', () => {
 const scoped:FactoryTaxonomyScope={...scope,skills:[...scope.skills,{id:'sub',code:'SUB',name:'فرعية',description:'',kind:'sub',parentSkillId:'a'}]};
 const subKit=buildQuestionFactoryKit({scope:scoped,taxonomySnapshot:'TAX-TEST'});
 const request=buildFactoryAuthoringRequest(subKit,{count:1,skillCodes:['SUB'],requestId:'0123456789ABCDEF0123456789ABCDEF',language:'ar',mathDirection:'ltr',optionLabelStyle:'arabic'});
 const pkg={schemaVersion:1,taxonomySnapshot:subKit.taxonomySnapshot,items:request.slots.map(slot=>({...slot,text:'سؤال',options:['1','2'],correctOptionIndex:0,explanation:'شرح',presentation:request.presentation}))};
 const expected=parseAuthoringRequestMatch(request,scoped);
 const adapted=adaptFactoryPackageToImportItems(pkg,scoped,subKit.presentationDefault);
 assert.deepEqual(adapted.issues,[]);
 assert.doesNotThrow(()=>matchAuthoringManifest(expected,adapted.items,'p','s','TAX-TEST'));
 adapted.items[0].version.skillLinks=[{skillId:'a',relationType:'main'}];
 assert.throws(()=>matchAuthoringManifest(expected,adapted.items,'p','s','TAX-TEST'));
});
