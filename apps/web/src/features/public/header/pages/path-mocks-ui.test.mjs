import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {readFileSync,existsSync} from 'node:fs';import ts from 'typescript';import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);const cache=new Map();
function load(file){if(cache.has(file))return cache.get(file);const module={exports:{}};cache.set(file,module.exports);const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText.replaceAll('import.meta.env','({})');const relative=(name)=>{if(!name.startsWith('.'))return require(name);const base=fileURLToPath(new URL(name,new URL('file://'+file)));return load(existsSync(base+'.tsx')?base+'.tsx':base+'.ts')};new Function('require','module','exports',code)(relative,module,module.exports);return module.exports;}
const {PathMockExamsView}=load(fileURLToPath(new URL('./PathMockExamsView.tsx',import.meta.url)));
const {MemoryRouter}=require('react-router-dom');const React=require('react');const {renderToStaticMarkup}=require('react-dom/server');
const render=props=>renderToStaticMarkup(React.createElement(MemoryRouter,null,React.createElement(PathMockExamsView,props)));
const base={path:{id:'p',name:'القدرات'},subjects:[],catalogView:{items:[{id:'canonical',pathId:'p',title:'محاكاة منشورة',questionCount:120,sectionCount:4,timeLimitSeconds:7200}],totals:{count:1,questions:120,sections:4,minutes:120}},guest:true,isStudent:false,returnTo:'/category/p?tab=mock-exams',starting:'',startError:'',onStart(){},onBack(){},accessById:{canonical:{status:'allowed',reason:'user_entitlement'}}};
test('path selector renders original cards and real login destination without global path self-loop',()=>{const html=render(base);assert.match(html,/الاختبارات المحاكية - القدرات/);assert.match(html,/محاكاة منشورة/);assert.match(html,/120 سؤال/);assert.match(html,/href="\/category\/p\?tab=mock-exams&amp;auth=login"/);assert.doesNotMatch(html,/href="\/mock-exams"/);assert.doesNotMatch(html,/مفتوح مجاني|ضمن باقة الاختبارات/)});
test('student start control and genuine empty state stay distinct',()=>{const html=render({...base,guest:false,isStudent:true});assert.match(html,/ابدأ الاختبار/);assert.doesNotMatch(html,/تسجيل الدخول لبدء الاختبار/);const empty=render({...base,catalogView:{items:[],totals:{count:0,questions:0,sections:0,minutes:0}}});assert.match(empty,/لا توجد اختبارات محاكية منشورة بعد/);assert.doesNotMatch(empty,/محاكاة منشورة<\/span>/)});

test('student mock access is fail-closed while checking and shows lock CTA only for paid denials',()=>{
  const checking=render({...base,guest:false,isStudent:true,accessById:{}});
  assert.match(checking,/جارٍ التحقق من الأهلية/);
  assert.doesNotMatch(checking,/ابدأ الاختبار/);
  const locked=render({...base,guest:false,isStudent:true,accessById:{canonical:{status:'locked',reason:'paid_required'}}});
  assert.match(locked,/هذا النموذج يتطلب تفعيل باقة أو صلاحية/);
  assert.match(locked,/عرض الباقات/);
  assert.match(locked,/contentType=mock_exams/);
  assert.doesNotMatch(locked,/ابدأ الاختبار/);
  const directed=render({...base,guest:false,isStudent:true,accessById:{canonical:{status:'locked',reason:'directed_assignment_required'}}});
  assert.match(directed,/خاص بتكليف مباشر/);
  assert.doesNotMatch(directed,/عرض الباقات/);
  const retry=render({...base,guest:false,isStudent:true,accessById:{canonical:{status:'error',httpStatus:500}}});
  assert.match(retry,/إعادة التحقق من الأهلية/);
  assert.doesNotMatch(retry,/ابدأ الاختبار/);
});
