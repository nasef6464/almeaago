import { formatFactoryIssues } from './factoryContract.ts';
import { buildAuthoringGuide } from './factoryAuthoringGuide.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFactoryAuthoringRequest, allocateAuthoringRequest } from './factoryAuthoringRequest.ts';
import { adaptFactoryPackageToImportItems, splitFactoryPackageBatches, validateFactoryPackage, type FactoryTaxonomyScope } from './factoryContract.ts';
import { buildQuestionFactoryKit } from './questionFactoryKit.ts';
const scope:FactoryTaxonomyScope={snapshot:'TAX-TEST',path:{id:'path-1',code:'QDR',name:'قدرات'},subject:{id:'subject-1',code:'QNT',name:'كمي'},skills:[
 {id:'skill-1',code:'ALG',name:'جبر',description:'حل معادلات',kind:'main'},
 {id:'skill-2',code:'GEO',name:'هندسة',description:'مساحة',kind:'main'},
 {id:'skill-3',code:'NUM',name:'أعداد',description:'عمليات',kind:'main'},
]};
const kit=buildQuestionFactoryKit({scope,taxonomySnapshot:'TAX-TEST',presentationDefault:{optionLabelStyle:'arabic',mathDirection:'rtl'}});
const options={skillCodes:['NUM','ALG','GEO'],language:'ar' as const,mathDirection:'rtl' as const,optionLabelStyle:'arabic' as const,requestId:'0123456789ABCDEF0123456789ABCDEF'};
test('single JSON guide isolates the template, scope and synthetic MCQ result',()=>{
  const snapshot={id:kit.taxonomySnapshot,skillCodes:new Set(['ALG'])};
  for(const language of ['ar','en'] as const){
    const request=buildFactoryAuthoringRequest(kit,{...options,count:1,skillCodes:['ALG'],language,
      mathDirection:language==='ar'?'rtl':'ltr',optionLabelStyle:language==='ar'?'arabic':'latin',
      sourceDeclaration:{mode:'authorized_reference',rights:'unknown',title:'book',reference:'private-reference'}});
    const encoded=JSON.stringify(buildAuthoringGuide(kit,request));
    assert.ok(!encoded.includes('private-reference'));
    const guide=JSON.parse(encoded);
    assert.deepEqual(guide.skills.map((s:{code:string})=>s.code),['ALG']);
    assert.match(formatFactoryIssues(validateFactoryPackage(guide,snapshot)),/resultTemplate/);
    const pkg=guide.resultTemplate;
    assert.ok(validateFactoryPackage(pkg,snapshot).length);
    const text=language==='ar'?'احسب $\\sqrt{49}$':'Evaluate $\\sqrt{49}$';
    Object.assign(pkg.items[0],{text,options:['7','8'],correctOptionIndex:0,explanation:'$7^2=49$'});
    assert.deepEqual(validateFactoryPackage(pkg,snapshot),[]);
    const result=adaptFactoryPackageToImportItems(pkg,scope,kit.presentationDefault);
    assert.deepEqual(result.issues,[]);
    assert.equal(result.items[0].version.text,text);
    assert.throws(()=>buildAuthoringGuide({...kit,taxonomySnapshot:'other'},request));
  }
});
test('20 and 100 original request slots preserve scope, exact allocation, stable identifiers, and no invented questions or answers',()=>{
 for(const count of [20,100]){
  const request=buildFactoryAuthoringRequest(kit,{...options,count});
  assert.equal(request.slots.length,count);
  assert.equal(request.taxonomySnapshot,'TAX-TEST');
  assert.deepEqual(request.allocation.map(a=>a.count),count===20?[7,7,6]:[34,33,33]);
  assert.equal(new Set(request.slots.map(s=>s.clientKey)).size,count);
  assert.equal(new Set(request.slots.map(s=>s.source.sourceItemId)).size,count);
  assert.ok(request.slots.every(s=>!('text' in s)&&!('correctOptionIndex' in s)&&!('printedPageNumber' in s.source)));
  const snapshot={id:'TAX-TEST',skillCodes:new Set(scope.skills.map(s=>s.code))};
  assert.ok(validateFactoryPackage(request,snapshot).some(x=>x.code==='invalid_package'));
  const pkg={schemaVersion:1,taxonomySnapshot:request.taxonomySnapshot,items:request.slots.map((slot,i)=>({...slot,text:'قيمة $\\frac{'+(2*(i+1))+'}{2}$',options:[String(i+1),String(i+2)],correctOptionIndex:0,explanation:'$'+(i+1)+'$',presentation:request.presentation}))};
  assert.deepEqual(validateFactoryPackage(pkg,snapshot),[]);
  const adapted=adaptFactoryPackageToImportItems(pkg,scope,kit.presentationDefault);
  assert.deepEqual(adapted.issues,[]);assert.equal(adapted.items.length,count);
  assert.deepEqual(splitFactoryPackageBatches(adapted.items).map(x=>x.length),[count]);
  assert.ok(adapted.items.every((item,i)=>item.version.text===pkg.items[i].text));
 }
});
test('reject empty or excess skill subset, foreign/duplicate skills, malformed count and 101 single batch',()=>{
 for(const input of [{...options,count:2},{...options,count:101},{...options,count:0},{...options,count:1.5},{...options,count:20,skillCodes:[]},{...options,count:20,skillCodes:['UNKNOWN']},{...options,count:20,skillCodes:['ALG','ALG']}])
  assert.throws(()=>buildFactoryAuthoringRequest(kit,input));
 assert.throws(()=>allocateAuthoringRequest(101,['ALG']));
 assert.throws(()=>splitFactoryPackageBatches(new Array(101).fill({}),101));
});

test('bank must be present and nonarchived in scoped kit; source and rights are bounded declaration only',()=>{
 const bankKit={...kit,collections:[{id:'bank-1',name:'بنك الجبر'}]};
 const sourceDeclaration={mode:'authorized_reference' as const,title:'مرجع مأذون',reference:'REF-A',rights:'operator_confirmed' as const};
 const req=buildFactoryAuthoringRequest(bankKit,{...options,count:20,bankId:'bank-1',sourceDeclaration});
 assert.deepEqual(req.bank,{id:'bank-1',name:'بنك الجبر'});
 assert.deepEqual(req.sourceDeclaration,sourceDeclaration);
 assert.ok(req.slots.every(slot=>!('bank' in slot)&&!('sourceDeclaration' in slot)&&!('rights' in slot)));
 assert.equal(req.questionType,'mcq');
 assert.throws(()=>buildFactoryAuthoringRequest(kit,{...options,count:20,bankId:'removed-bank'}));
 assert.throws(()=>buildFactoryAuthoringRequest(bankKit,{...options,count:20,bankId:'other-bank'}));
 assert.throws(()=>buildFactoryAuthoringRequest(bankKit,{...options,count:20,sourceDeclaration:{...sourceDeclaration,title:'',reference:''}}));
 assert.throws(()=>buildFactoryAuthoringRequest(bankKit,{...options,count:20,sourceDeclaration:{...sourceDeclaration,title:'x'.repeat(201)}}));
});

test('authoring request refuses parent-only allocation and accepts its active subskill',()=>{
 const branched=buildQuestionFactoryKit({scope:{...scope,skills:[...scope.skills,{id:'sub',code:'SUB',name:'فرعية',description:'',kind:'sub',parentSkillId:'skill-1'}]},taxonomySnapshot:'TAX-TEST'});
 assert.throws(()=>buildFactoryAuthoringRequest(branched,{...options,count:1,skillCodes:['ALG']}),/فرعية/);
 const req=buildFactoryAuthoringRequest(branched,{...options,count:1,skillCodes:['SUB']});
 assert.equal(req.slots[0].skillCode,'SUB');
});
