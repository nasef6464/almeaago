import { factorySkillLinks, type FactorySkillLink, type FactoryTaxonomyScope } from './factoryContract.ts';

type Bank = { id: string; name: string };
type MatchSlot = { clientKey: string; skillCode: string; skillLinks: FactorySkillLink[]; documentCode: string; sourceItemId: string };
export type AuthoringMatch = { count: number; pathId: string; subjectId: string; snapshot: string; prefix: string; bank: Bank | null; slots: MatchSlot[] };
const obj = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const exact = (value: unknown, keys: string[]): value is Record<string, unknown> => obj(value) && Object.keys(value).length === keys.length && Object.keys(value).every(key => keys.includes(key));
const fail = (message: string): never => { throw new Error(message); };
const nonempty = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 256;

export function parseAuthoringRequestMatch(raw: unknown, scope: FactoryTaxonomyScope, currentBank?: Bank): AuthoringMatch {
  if (!obj(raw) || raw.kind !== 'almeaa-authoring-request/v1' || raw.requestSchemaVersion !== 1 ||
    typeof raw.requestId !== 'string' || !/^[A-F0-9]{32}$/.test(raw.requestId) ||
    !Number.isInteger(raw.count) || Number(raw.count) < 1 || Number(raw.count) > 100 ||
    !obj(raw.scope) || raw.scope.pathId !== scope.path.id || raw.scope.subjectId !== scope.subject.id ||
    !scope.snapshot || raw.taxonomySnapshot !== scope.snapshot) return fail('طلب التأليف لا يطابق المسار والمادة والتصنيف الحالي.');
  if(raw.sourceDeclaration!==undefined){
    const source=raw.sourceDeclaration;
    if(!exact(source,['mode','title','reference','rights'])||!['original','authorized_reference'].includes(String(source.mode))||
      !['unknown','operator_confirmed'].includes(String(source.rights))||typeof source.title!=='string'||source.title.length>200||
      typeof source.reference!=='string'||source.reference.length>400||(source.mode==='authorized_reference'&&!source.title.trim()&&!source.reference.trim()))return fail('بيانات المصدر والحقوق في الطلب غير صالحة.');
  }
  let bank: Bank|null=null;
  if(raw.bank!==undefined&&raw.bank!==null){
    if(!exact(raw.bank,['id','name'])||!nonempty(raw.bank.id)||!nonempty(raw.bank.name))return fail('بيانات البنك في الطلب غير صالحة.');
    bank={id:raw.bank.id,name:raw.bank.name};
    if(currentBank?.id!==bank.id||currentBank.name!==bank.name)return fail('اختر البنك المحدد في طلب التأليف ثم أرفق الطلب مرة أخرى.');
  }
  if (!Array.isArray(raw.slots) || raw.slots.length !== raw.count || !Array.isArray(raw.skills) || !Array.isArray(raw.allocation)) return fail('عدد خانات طلب التأليف غير صالح.');
  const skills = new Map(scope.skills.map(skill => [skill.code, skill.id]));
  const chosen = new Set<string>();
  for (const s of raw.skills) {
    if (!obj(s) || typeof s.code !== 'string' || chosen.has(s.code) || !skills.has(s.code) || skills.get(s.code)!==s.id) return fail('مهارات طلب التأليف غير صالحة.');
    chosen.add(s.code);
  }
  const allocation=new Map<string,number>();
  for(const a of raw.allocation){
    if(!exact(a,['skillCode','count'])||typeof a.skillCode!=='string'||!chosen.has(a.skillCode)||allocation.has(a.skillCode)||!Number.isInteger(a.count)||Number(a.count)<1)return fail('توزيع المهارات في الطلب غير صالح.');
    allocation.set(a.skillCode,Number(a.count));
  }
  if(allocation.size!==chosen.size || [...allocation.values()].reduce((a,b)=>a+b,0)!==raw.count)return fail('مجموع توزيع المهارات لا يطابق العدد.');
  const documentCode='ORIG-'+raw.requestId, actual=new Map<string,number>();
  const slots:MatchSlot[]=raw.slots.map((s,index)=>{
    const clientKey=documentCode+'-'+String(index+1).padStart(3,'0');
    if(!exact(s,['clientKey','skillCode','source'])||s.clientKey!==clientKey||typeof s.skillCode!=='string'||!allocation.has(s.skillCode)||
      !exact(s.source,['documentCode','sourceItemId'])||s.source.documentCode!==documentCode||s.source.sourceItemId!==clientKey)return fail('معرفات خانات الطلب أو مصادرها غير صالحة.');
    actual.set(s.skillCode,(actual.get(s.skillCode)??0)+1);
    const skillLinks=factorySkillLinks(scope,s.skillCode);
    if(!skillLinks)return fail('فرع المهارة في طلب التأليف غير صالح.');
    return {clientKey,skillCode:s.skillCode,skillLinks,documentCode,sourceItemId:clientKey};
  });
  if([...allocation].some(([code,count])=>actual.get(code)!==count))return fail('خانات طلب التأليف لا تطابق توزيع المهارات.');
  const prefix=[scope.path.code,scope.subject.code].map(value=>value.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g,'_')).filter(Boolean).join('-')||'QDR-QNT';
  return {count:Number(raw.count),pathId:scope.path.id,subjectId:scope.subject.id,snapshot:scope.snapshot,prefix,bank,slots};
}

function current(expected:AuthoringMatch,pathId:string,subjectId:string,snapshot:string,currentBank?:Bank) {
  if(expected.pathId!==pathId||expected.subjectId!==subjectId||expected.snapshot!==snapshot)return fail('تغيّر نطاق التصنيف؛ أعد تنزيل الطلب وإرفاقه.');
  if(expected.bank&&(currentBank?.id!==expected.bank.id||currentBank.name!==expected.bank.name))return fail('اختر البنك المحدد في طلب التأليف.');
}
function matchItems(expected:AuthoringMatch,items:unknown,read:(item:unknown)=>{key:unknown;matches:(slot:MatchSlot)=>boolean}) {
  if(!Array.isArray(items)||items.length!==expected.count)return fail('عدد الأسئلة لا يطابق طلب التأليف: المطلوب '+expected.count+'.');
  const slots=new Map(expected.slots.map(s=>[s.clientKey,s]));
  for(const item of items){
    const {key,matches}=read(item);
    const slot=typeof key==='string'?slots.get(key):undefined;
    if(!slot||!matches(slot))return fail('يوجد سؤال مكرر أو مهارة أو مصدر لا يطابق خانات طلب التأليف.');
    slots.delete(slot.clientKey);
  }
  if(slots.size)return fail('توجد خانات ناقصة من طلب التأليف.');
}

export function matchAuthoringPackage(expected:AuthoringMatch,pkg:unknown,scope:FactoryTaxonomyScope,currentBank?:Bank) {
  current(expected,scope.path.id,scope.subject.id,scope.snapshot??'',currentBank);
  if(!obj(pkg)||pkg.schemaVersion!==1||pkg.taxonomySnapshot!==expected.snapshot)return fail('أرفق ملف الأسئلة الناتج بصيغة الحزمة، وليس طلب التأليف.');
  matchItems(expected,pkg.items,item=>{
    const q=obj(item)?item:{};
    return {key:q.clientKey,matches:slot=>q.skillCode===slot.skillCode&&exact(q.source,['documentCode','sourceItemId'])&&q.source.documentCode===slot.documentCode&&q.source.sourceItemId===slot.sourceItemId};
  });
}

export function matchAuthoringManifest(expected:AuthoringMatch,items:unknown,pathId:string,subjectId:string,snapshot:string,currentBank?:Bank) {
  current(expected,pathId,subjectId,snapshot,currentBank);
  const ordinals=new Set<number>();
  matchItems(expected,items,item=>{
    const v=obj(item)&&obj(item.version)?item.version:{};
    const source=obj(v.sourceMeta)?v.sourceMeta:{};
    const ordinal=source.printedQuestionNumber;
    const sourceKeys=['documentCode','sourceItemId','printedPageNumber','printedQuestionNumber','externalClientKey','learnerPresentation'];
    const presentation=source.learnerPresentation;
    if(!exact(source,sourceKeys)||!(exact(presentation,['optionLabelStyle','mathDirection'])||(exact(presentation,['optionLabelStyle','mathDirection','numericStyle'])&&['context','preserve','arabic-indic','western'].includes(String(presentation.numericStyle))))||
      (presentation.optionLabelStyle!=='arabic'&&presentation.optionLabelStyle!=='latin')||(presentation.mathDirection!=='rtl'&&presentation.mathDirection!=='ltr')||
      source.printedPageNumber!==1||typeof ordinal!=='number'||!Number.isInteger(ordinal)||ordinal<1||ordinal>expected.count||ordinals.has(ordinal))
      return fail('بيانات المصدر أو الترتيب الاصطناعي لا تطابق الطلب. أزل الطلب إذا أردت الاستيراد المعتاد بمصدر مختلف.');
    ordinals.add(ordinal);
    return {key:source.externalClientKey,matches:slot=>obj(item)&&item.questionCode===expected.prefix+'-'+slot.documentCode+'-P001-Q'+String(ordinal).padStart(2,'0')&&v.pathId===pathId&&v.subjectId===subjectId&&v.type==='mcq'&&!v.imageAssetId&&v.optionsEmbeddedInImage===false&&
      source.documentCode===slot.documentCode&&source.sourceItemId===slot.sourceItemId&&Array.isArray(v.skillLinks)&&v.skillLinks.length===slot.skillLinks.length&&
      slot.skillLinks.every(expectedLink=>(v.skillLinks as unknown[]).some(link=>exact(link,['skillId','relationType'])&&link.skillId===expectedLink.skillId&&link.relationType===expectedLink.relationType))};
  });
}
