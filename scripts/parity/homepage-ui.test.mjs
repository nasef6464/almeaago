import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url));const ts=require('typescript');
function load(source,resolve=require){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.React,esModuleInterop:true,module:ts.ModuleKind.CommonJS}}).outputText)(resolve,mod,mod.exports);return mod.exports;}
test('homepage adapter sends same-origin credentials, real CSRF and preserves false/empty payload',async()=>{
 const helper=load(readFileSync(new URL('../../apps/web/src/shared/api/http.ts',import.meta.url),'utf8').replace('import.meta.env?.VITE_API_BASE_URL',"''"));
 const source=readFileSync(new URL('../../apps/web/src/features/presentation/api.ts',import.meta.url),'utf8');
 const {api}=load(source,id=>id==='../../shared/api/http'?helper:require(id));assert.equal(typeof api.getHomepageSettings,'function');
 const old=globalThis.fetch;const calls=[];globalThis.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,json:async()=>({brand:{logoText:''},navigation:{showAutoPaths:false}})}};
 try{await api.getHomepageSettings();await api.updateHomepageSettings({brand:{logoText:''},navigation:{showAutoPaths:false}},'real-csrf');assert.equal(calls[0].url,'/api/v1/content/homepage-settings');assert.equal(new Headers(calls[1].init.headers).get('X-CSRF-Token'),'real-csrf');assert.equal(calls[1].init.credentials,'include');assert.equal(JSON.parse(calls[1].init.body).navigation.showAutoPaths,false);}finally{globalThis.fetch=old;}
});
test('hero restores original gallery fallback, duplicate-primary handling and bounded rotation',()=>{
 const {heroGallery,heroRotateSeconds}=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageHero.ts',import.meta.url),'utf8'));
 const presets=[{url:'/a',alt:'a'},{url:'/b',alt:'b'}];assert.deepEqual(heroGallery({imageUrl:'/a',galleryImages:[]},presets).map(x=>x.url),['/a','/b']);assert.deepEqual(heroGallery({imageUrl:'/a',galleryImages:['/a','/c']},presets).map(x=>x.url),['/a','/c']);assert.equal(heroRotateSeconds(1),3);assert.equal(heroRotateSeconds(100),60);assert.equal(heroRotateSeconds(0),6);
});
test('saved homepage event wins over an older bootstrap read',async()=>{
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();let effect;let state={};let resolve;
 const pending=new Promise(r=>resolve=r);
 const hooks={useState:()=>[{},v=>{state=typeof v==='function'?v(state):v;}],useEffect:fn=>effect=fn};
 const sanitizer=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageSanitizer.ts',import.meta.url),'utf8'));
 const {useHomepageSettings,HOMEPAGE_SETTINGS_UPDATED}=load(readFileSync(new URL('../../apps/web/src/features/presentation/useHomepageSettings.ts',import.meta.url),'utf8'),id=>id==='react'?hooks:id==='./api'?{api:{getHomepageSettings:()=>pending}}:id==='./homepageSanitizer'?sanitizer:require(id));
 try{useHomepageSettings();const cleanup=effect();window.dispatchEvent(new CustomEvent(HOMEPAGE_SETTINGS_UPDATED,{detail:{hero:{},brand:{logoText:'saved'}}}));resolve({hero:{},brand:{logoText:'stale'}});await pending;await Promise.resolve();assert.equal(state.brand.logoText,'saved');cleanup();}finally{globalThis.window=oldWindow;}
});
test('original legacy hero-image recovery replaces historical image hints',()=>{
 const {resolveHomepageHeroImage}=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageHero.ts',import.meta.url),'utf8'));
 assert.equal(typeof resolveHomepageHeroImage,'function');assert.equal(resolveHomepageHeroImage(' /images/girl-student.png '),'/images/homepage-hero-boy-platform.webp?v=20260512');assert.equal(resolveHomepageHeroImage(' /images/new.png '),'/images/new.png');
});


test('partial homepage save events preserve omitted fields and explicit clears without breaking Arabic text', async () => {
 const oldWindow=globalThis.window;globalThis.window=new EventTarget();
 let effect;let state={};let resolveRead;
 const pending=new Promise(resolve=>{resolveRead=resolve;});
 const hooks={useState:initial=>[initial,update=>{state=typeof update==='function'?update(state):update;}],useEffect:fn=>{effect=fn;}};
 const sanitizer=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageSanitizer.ts',import.meta.url),'utf8'));
 const {useHomepageSettings,HOMEPAGE_SETTINGS_UPDATED}=load(readFileSync(new URL('../../apps/web/src/features/presentation/useHomepageSettings.ts',import.meta.url),'utf8'),id=>id==='react'?hooks:id==='./api'?{api:{getHomepageSettings:()=>pending}}:id==='./homepageSanitizer'?sanitizer:require(id));
 try {
  useHomepageSettings();const cleanup=effect();
  resolveRead({hero:{titlePrefix:'محفوظ',titleSuffix:'في الاختبارات'},brand:{logoText:'قبل'},navigation:{moreLabel:'المزيد',showAutoPaths:false,items:[{id:'home',label:'الرئيسية'}]},sections:{featuredCoursesTitle:'الدورات'},stats:[{id:'courses',label:'دورات',mode:'manual',source:'courses',manualValue:'0'}],testimonials:[]});
  await pending;await Promise.resolve();
  assert.equal(state.hero.titlePrefix,'محفوظ');
  window.dispatchEvent(new CustomEvent(HOMEPAGE_SETTINGS_UPDATED,{detail:{brand:{logoText:'بعد'}}}));
  assert.equal(state.brand.logoText,'بعد');
  assert.equal(state.hero.titlePrefix,'محفوظ','brand-only update must not erase saved hero');
  assert.equal(state.sections.featuredCoursesTitle,'الدورات');
  assert.equal(state.stats[0].manualValue,'0');
  window.dispatchEvent(new CustomEvent(HOMEPAGE_SETTINGS_UPDATED,{detail:{hero:{titlePrefix:''},navigation:{items:[],showAutoPaths:false}}}));
  assert.equal(state.hero.titlePrefix,'','explicit empty hero text must clear');
  assert.equal(state.hero.titleSuffix,'في الاختبارات','unmentioned nested hero fields must survive');
  assert.equal(state.navigation.moreLabel,'المزيد','unmentioned nested navigation fields must survive');
  assert.deepEqual(state.navigation.items,[],'explicit empty navigation list must clear');
  assert.equal(state.navigation.showAutoPaths,false);
  window.dispatchEvent(new CustomEvent(HOMEPAGE_SETTINGS_UPDATED,{detail:null}));
  assert.equal(state.brand.logoText,'بعد','malformed event must not wipe settings');
  cleanup();
 } finally {globalThis.window=oldWindow;}
});

test('extracted homepage defaults preserve preset images, Arabic branding and merge semantics', () => {
 const sanitizer=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageSanitizer.ts',import.meta.url),'utf8'));
 const links=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageLinks.ts',import.meta.url),'utf8'));
 const stats=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepageStats.ts',import.meta.url),'utf8'));
 const copy=load(readFileSync(new URL('../../apps/web/src/features/presentation/homepagePublicCopy.ts',import.meta.url),'utf8'));
 const source=readFileSync(new URL('../../apps/web/src/features/presentation/homepageManagerDefaults.ts',import.meta.url),'utf8');
 const {defaultHomepageSettings,mergeHomepageSettings,PLATFORM_PRESET_IMAGES}=load(source,id=>{
  if(id==='./StudentExperienceSettings')return {defaultStudentSiteExperience:{visibilityMode:'all',promptEnrollment:true}};
  if(id==='./homepageSanitizer')return sanitizer;
  if(id==='./homepageLinks')return links;
  if(id==='./homepageStats')return stats;
  if(id==='./homepagePublicCopy')return copy;
  return require(id);
 });
 assert.equal(defaultHomepageSettings.brand.logoAccentText,'المئة');
 assert.equal(defaultHomepageSettings.hero.imageUrl,'/images/homepage-hero-boy-platform.webp?v=20260512');
 assert.equal(defaultHomepageSettings.hero.secondaryCtaLabel,'تصفح الدورات');
 assert.equal(defaultHomepageSettings.hero.secondaryCtaLink,'/courses');
 const goDefaults=JSON.parse(readFileSync(new URL('../../internal/content/domain/homepage_defaults.json',import.meta.url),'utf8'));
 assert.deepEqual({
  badgeText:goDefaults.hero.badgeText,
  description:goDefaults.hero.description,
  whyChooseDescription:goDefaults.sections.whyChooseDescription,
  testimonialsSubtitle:goDefaults.sections.testimonialsSubtitle,
 },copy.homepagePublicCopy);
 assert.deepEqual(goDefaults.testimonials,[]);
 assert.equal(PLATFORM_PRESET_IMAGES.length,13);
 const incoming={
  ...defaultHomepageSettings,
  brand:{...defaultHomepageSettings.brand,logoText:''},
  hero:{...defaultHomepageSettings.hero,titlePrefix:'اختبر'},
  navigation:{...defaultHomepageSettings.navigation,showAutoPaths:false,items:[]},
  stats:[],testimonials:[],
 };
 const merged=mergeHomepageSettings(incoming);
 assert.equal(merged.brand.logoText,'','an explicitly cleared brand must remain empty');
 assert.equal(merged.hero.titlePrefix,'اختبر');
 assert.equal(merged.navigation.showAutoPaths,false);
 assert.deepEqual(merged.navigation.items,defaultHomepageSettings.navigation.items,'legacy default navigation fallback must remain unchanged');
 assert.deepEqual(merged.stats,defaultHomepageSettings.stats,'legacy stat fallback must remain unchanged');
});
