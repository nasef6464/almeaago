import type { CommerceContentType, CommercePackageItem, CommerceProduct } from '../commerce/api/commerce-types';
import type { AdminTaxonomySubject } from './api/taxonomy-admin-client';
import type { TaxonomyPackageScope, TaxonomyPackageForm } from './taxonomyModalForms';

export const packageContentLabels: Record<CommerceContentType, string> = {
  all: 'جميع المحتويات', courses: 'الدورات', foundation: 'التأسيس',
  banks: 'التدريبات', tests: 'الاختبارات', mock_exams: 'المحاكيات', library: 'المكتبة',
};

// Map rules to the existing canonical access model without a path-wide fallback
// for an empty/foreign subject or an incomplete scope.
export function buildPathPackageItems(pathId: string, subjects: AdminTaxonomySubject[], rules: TaxonomyPackageScope[]): CommercePackageItem[] {
  if (!pathId || rules.length === 0) throw new Error('اختر نطاقًا واحدًا للباقة على الأقل.');
  const allowed = new Set(subjects.filter(s => s.pathId === pathId && s.status === 'active').map(s => s.id));
  const grouped = new Map<string, Set<CommerceContentType>>();
  for (const rule of rules) {
    if (rule.subjectId && !allowed.has(rule.subjectId)) throw new Error('اختر مادة نشطة داخل المسار الحالي.');
    if (!rule.contentTypes.length) throw new Error('اختر نوع محتوى واحدًا على الأقل لكل نطاق.');
    const kinds = grouped.get(rule.subjectId) ?? new Set<CommerceContentType>();
    for (const kind of rule.contentTypes) {
      if (!Object.prototype.hasOwnProperty.call(packageContentLabels, kind)) throw new Error('نوع محتوى غير صالح.');
      kinds.add(kind);
    }
    grouped.set(rule.subjectId, kinds);
  }
  const items: CommercePackageItem[] = [];
  for (const [subjectId, kinds] of grouped) {
    for (const kind of kinds.has('all') ? ['all'] as const : kinds) {
      items.push({scopeType:subjectId?'subject':'path',courseId:'',pathId:subjectId?'':pathId,subjectId,contentType:kind==='all'?'':kind});
    }
  }
  if (items.length > 200) throw new Error('تتجاوز الباقة الحد المسموح به من النطاقات.');
  return items;
}

// The path editor may only represent path/subject bundle rules it can preserve
// exactly. Global/mixed/cross-path or school terms are not silently narrowed.
export function pathPackageFormFromProduct(product: CommerceProduct, pathId:string, subjects:AdminTaxonomySubject[], mode:'edit'|'copy'):TaxonomyPackageForm|null {
  const pack=product.package;
  if(product.productType!=='package'||product.currency!=='SAR'||product.accessMode!=='paid'||product.priceMinor<=0||pack?.packageKind!=='bundle'||pack.seatCapacity!==null||!pack.items?.length)return null;
  const active=new Set(subjects.filter(s=>s.pathId===pathId&&s.status==='active').map(s=>s.id));
  const groups=new Map<string,Set<CommerceContentType>>();
  for(const item of pack.items){
    if(item.courseId || !(item.scopeType==='path'&&item.pathId===pathId&&!item.subjectId || item.scopeType==='subject'&&!item.pathId&&active.has(item.subjectId)))return null;
    const kind=item.contentType||'all';
    if(!Object.prototype.hasOwnProperty.call(packageContentLabels,kind))return null;
    const subjectId=item.scopeType==='subject'?item.subjectId:'';
    const values=groups.get(subjectId)??new Set<CommerceContentType>();
    values.add(kind);groups.set(subjectId,values);
  }
  const copy=mode==='copy';
  return {
    mode, expected:copy?undefined:{id:product.id,revision:product.revision},copySource:copy?{id:product.id,revision:product.revision}:undefined,
    code:copy?product.code.slice(0,62)+'-V'+Date.now().toString(36).toUpperCase():product.code,
    name:copy?copyPackageName(product.name):product.name,
    priceMinor:product.priceMinor,description:product.description,validityDays:pack.validityDays,
    isVisible:copy?false:product.isVisible,
    scopes:[...groups.entries()].map(([subjectId,kinds],index)=>({id:'existing-'+index,subjectId,contentTypes:kinds.has('all')?['all']:[...kinds]})),
  };
}

function copyPackageName(name:string):string {
  const suffix=' - نسخة جديدة';
  const bytes=new TextEncoder();
  const limit=200-bytes.encode(suffix).length;
  let result='', used=0;
  for(const char of name){
    const length=bytes.encode(char).length;
    if(used+length>limit)break;
    result+=char;used+=length;
  }
  return result+suffix;
}
