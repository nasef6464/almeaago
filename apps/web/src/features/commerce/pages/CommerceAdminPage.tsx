import {BadgeDollarSign,CheckCircle2,Download,KeyRound,Layers,Loader2,PackagePlus,Percent,ReceiptText,RefreshCcw,Save,ShieldCheck,Sparkles,XCircle} from 'lucide-react';
import {useEffect,useMemo,useState} from 'react';
import {useAuth} from '../../auth/state/AuthProvider';
import {organizationsClient,type RosterMember,type SchoolClass,type SchoolSummary} from '../../organizations/api/organizations-client';
import {commerceClient} from '../api/commerce-client';
import type {CommerceAccessCode,CommerceContentType,CommerceDiscount,CommerceDiscountWrite,CommerceEntitlement,CommercePaymentRequest,CommerceProduct,CommerceProductWrite,CommerceRevenueEntry,CommerceSchoolSeat} from '../api/commerce-types';

const money=(minor:number,currency:string)=>new Intl.NumberFormat('ar-SA',{style:'currency',currency}).format(minor/100);

function TransferDetails({row}:{row:CommercePaymentRequest}) {
 if (row.paymentMethod !== 'transfer' || !(row.transferSenderName || row.transferSenderBank || row.transferReference || row.transferReceiptUrl)) return null;
 return <div className="mt-2 space-y-1 text-xs font-bold text-slate-700">{row.transferSenderName?<div>المحوّل: {row.transferSenderName}</div>:null}{row.transferSenderBank?<div>البنك: {row.transferSenderBank}</div>:null}{row.transferReference?<div>مرجع التحويل: {row.transferReference}</div>:null}{row.transferReceiptUrl?<a className="text-indigo-700 underline" href={row.transferReceiptUrl} target="_blank" rel="noopener noreferrer">عرض رابط الإيصال</a>:null}</div>;
}

const productWrite=(p:CommerceProduct,priceMinor:number,accessMode:'free'|'paid'):CommerceProductWrite=>({
 code:p.code,productType:p.productType,name:p.name,description:p.description,status:p.status,accessMode,
 priceMinor:accessMode==='free'?0:Math.max(1,Math.trunc(priceMinor)),currency:p.currency,courseId:p.courseId,isVisible:p.isVisible,
 package:p.package?{packageKind:p.package.packageKind,seatCapacity:p.package.seatCapacity,validityDays:p.package.validityDays,items:p.package.items||[]}:undefined,
});

export function CommerceAdminPage(){
 const{user,loading:authLoading,getCsrfToken}=useAuth();
 const[products,setProducts]=useState<CommerceProduct[]>([]);const[entitlements,setEntitlements]=useState<CommerceEntitlement[]>([]);
 const[discounts,setDiscounts]=useState<CommerceDiscount[]>([]);const[accessCodes,setAccessCodes]=useState<CommerceAccessCode[]>([]);const[seats,setSeats]=useState<CommerceSchoolSeat[]>([]);const[paymentRequests,setPaymentRequests]=useState<CommercePaymentRequest[]>([]);const[revenueEntries,setRevenueEntries]=useState<CommerceRevenueEntry[]>([]);
 const[busy,setBusy]=useState(true);const[saving,setSaving]=useState('');const[error,setError]=useState('');const[notice,setNotice]=useState('');
 const[prices,setPrices]=useState<Record<string,number>>({});
 const[pkgName,setPkgName]=useState('');const[pkgCode,setPkgCode]=useState('');const[pkgPrice,setPkgPrice]=useState(0);const[pkgContent,setPkgContent]=useState<CommerceContentType>('all');
 const[pkgKind,setPkgKind]=useState<'bundle'|'membership'|'school'>('bundle');const[pkgValidityDays,setPkgValidityDays]=useState<number|null>(null);
 const[subjectType,setSubjectType]=useState<'user'|'school'>('user');const[subjectId,setSubjectId]=useState('');const[grantProduct,setGrantProduct]=useState('');
 const[activationCode,setActivationCode]=useState('');const[activationProduct,setActivationProduct]=useState('');const[activationSchoolId,setActivationSchoolId]=useState('');const[activationUses,setActivationUses]=useState(1);const[activationExpires,setActivationExpires]=useState('');
 const[schools,setSchools]=useState<SchoolSummary[]>([]);const[seatClasses,setSeatClasses]=useState<SchoolClass[]>([]);const[seatStudents,setSeatStudents]=useState<RosterMember[]>([]);
 const[seatSchoolEntitlement,setSeatSchoolEntitlement]=useState('');const[seatClassId,setSeatClassId]=useState('');const[seatUser,setSeatUser]=useState('');
 const[discountCode,setDiscountCode]=useState('');const[discountPercent,setDiscountPercent]=useState(10);const[discountScope,setDiscountScope]=useState<'all'|'product'>('all');const[discountProduct,setDiscountProduct]=useState('');
 const[reload,setReload]=useState(0);
 const[bulkPrefix,setBulkPrefix]=useState('SCH');const[bulkCount,setBulkCount]=useState(10);const[bulkProduct,setBulkProduct]=useState('');const[bulkSchoolId,setBulkSchoolId]=useState('');const[bulkUses,setBulkUses]=useState(1);const[bulkExpires,setBulkExpires]=useState('');const[bulkBusy,setBulkBusy]=useState(false);const[isBulkOpen,setIsBulkOpen]=useState(false);

 useEffect(()=>{if(authLoading||!user||!user.roles.includes('admin'))return;const c=new AbortController();setBusy(true);setError('');
  Promise.all([commerceClient.products(1,100,'','',c.signal),commerceClient.entitlements(1,50,c.signal),commerceClient.discounts(1,50,'','',c.signal),commerceClient.paymentRequests(1,50,'',c.signal),commerceClient.accessCodes(1,50,c.signal),commerceClient.revenueEntries(1,50,'','',c.signal)]).then(([p,e,d,r,a,rev])=>{setProducts(p.items || []);setEntitlements(e.items || []);setDiscounts(d.items || []);setPaymentRequests(r.items || []);setAccessCodes(a.items || []);setRevenueEntries(rev.items || []);setPrices(Object.fromEntries((p.items || []).map(x=>[x.id,x.priceMinor])))}).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'تعذر تحميل Commerce')}).finally(()=>{if(!c.signal.aborted)setBusy(false)});return()=>c.abort()
 },[authLoading,reload,user]);

 useEffect(()=>{if(authLoading||!user||!user.roles.includes('admin'))return;const c=new AbortController();organizationsClient.schools(c.signal).then(r=>setSchools(r.schools || [])).catch(()=>{if(!c.signal.aborted)setSchools([])});return()=>c.abort()},[authLoading,user]);
 const activeProducts=useMemo(()=>(products || []).filter(x=>x.status==='active'),[products]);
 const schoolNameById=useMemo(()=>new Map((schools || []).map(x=>[x.id,x.name])),[schools]);
 const productNameById=useMemo(()=>new Map((products || []).map(x=>[x.id,x.name])),[products]);
 const selectedSeatEntitlement=useMemo(()=>(entitlements || []).find(x=>x.id===seatSchoolEntitlement)||null,[entitlements,seatSchoolEntitlement]);
 const selectedSeatSchoolId=selectedSeatEntitlement?.schoolId||'';
 useEffect(()=>{if(!seatSchoolEntitlement){setSeats([]);return}const c=new AbortController();commerceClient.schoolSeats(seatSchoolEntitlement,1,50,c.signal).then(r=>setSeats(r.items || [])).catch(()=>{if(!c.signal.aborted)setSeats([])});return()=>c.abort()},[reload,seatSchoolEntitlement]);
 useEffect(()=>{setSeatClassId('');setSeatUser('');setSeatClasses([]);setSeatStudents([]);if(!selectedSeatSchoolId)return;const c=new AbortController();organizationsClient.classes(selectedSeatSchoolId,c.signal).then(r=>setSeatClasses(r.classes || [])).catch(()=>{if(!c.signal.aborted)setSeatClasses([])});return()=>c.abort()},[selectedSeatSchoolId]);
 useEffect(()=>{setSeatUser('');setSeatStudents([]);if(!selectedSeatSchoolId||!seatClassId)return;const c=new AbortController();organizationsClient.students(selectedSeatSchoolId,seatClassId,c.signal).then(r=>setSeatStudents(r.members || [])).catch(()=>{if(!c.signal.aborted)setSeatStudents([])});return()=>c.abort()},[seatClassId,selectedSeatSchoolId]);
 async function savePolicy(row:CommerceProduct,mode:'free'|'paid'){
  setSaving(row.id);setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.updateProduct(row,productWrite(row,prices[row.id]??row.priceMinor,mode),csrf);setNotice('تم حفظ سياسة الوصول من الخادم.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر حفظ المنتج')}finally{setSaving('')}
 }
 async function createPackage(){
  const name=pkgName.trim(),code=pkgCode.trim().toUpperCase();if(!name||!code){setError('اكتب اسم الباقة وكودها.');return}
  setSaving('package');setError('');try{const csrf=await getCsrfToken();await commerceClient.createProduct({code,productType:pkgKind==='membership'?'membership':'package',name,description:'',status:'active',accessMode:'paid',priceMinor:Math.max(1,Math.trunc(pkgPrice)),currency:'SAR',courseId:'',isVisible:true,package:{packageKind:pkgKind,seatCapacity:null,validityDays:pkgValidityDays,items:[{scopeType:pkgContent==='all'?'all':'content_type',courseId:'',pathId:'',subjectId:'',contentType:pkgContent==='all'?'':pkgContent}]}},csrf);setPkgName('');setPkgCode('');setPkgPrice(0);setPkgKind('bundle');setPkgValidityDays(null);setNotice('تم إنشاء الباقة.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر إنشاء الباقة')}finally{setSaving('')}
 }
 async function grant(){
  if(!subjectId.trim()||!grantProduct){setError('حدد المستفيد والمنتج.');return}
  setSaving('grant');setError('');try{const csrf=await getCsrfToken();await commerceClient.grant({subjectType,userId:subjectType==='user'?subjectId.trim():'',schoolId:subjectType==='school'?subjectId.trim():'',productId:grantProduct,expiresAt:null,idempotencyKey:crypto.randomUUID()},csrf);setSubjectId('');setNotice('تم منح الوصول يدويًا مع سجل قابل للتدقيق.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر منح الوصول')}finally{setSaving('')}
 }
 async function revoke(row:CommerceEntitlement){
  setSaving(row.id);setError('');try{const csrf=await getCsrfToken();await commerceClient.revoke(row,'إلغاء يدوي من الإدارة',csrf);setNotice('تم إلغاء المنحة.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر إلغاء المنحة')}finally{setSaving('')}
 }

 function applyPackagePreset(presetId: 'foundation' | 'excellence' | 'diamond_vip' | 'school') {
   if (presetId === 'foundation') {
     setPkgCode('PKG-SMART_FOUNDATION-ANNUAL');
     setPkgName('باقة التأسيس الذكي (سنوي)');
     setPkgPrice(34900);
     setPkgContent('foundation');
     setPkgKind('membership');
     setPkgValidityDays(365);
   } else if (presetId === 'excellence') {
     setPkgCode('PKG-GOLDEN_EXCELLENCE-ANNUAL');
     setPkgName('باقة التميز والمحاكيات (+90) (سنوي)');
     setPkgPrice(37900);
     setPkgContent('all');
     setPkgKind('membership');
     setPkgValidityDays(365);
   } else if (presetId === 'diamond_vip') {
     setPkgCode('PKG-DIAMOND_VIP-ANNUAL');
     setPkgName('عضوية VIP الماسية (سنوي)');
     setPkgPrice(39900);
     setPkgContent('all');
     setPkgKind('membership');
     setPkgValidityDays(365);
   } else if (presetId === 'school') {
     setPkgCode('B2B-SCHOOL-CONTRACT');
     setPkgName('باقة العقد المدرسي الشامل');
     setPkgPrice(1500000);
     setPkgContent('all');
     setPkgKind('school');
     setPkgValidityDays(365);
   }
   setNotice('تم تطبيق قالب الباقة المعتمدة بنجاح.');
 }

 async function createBulkVouchers() {
   if (!bulkProduct || !bulkExpires) {
     setError('حدد باقة الأكواد المجمعة وتاريخ الانتهاء.');
     return;
   }
   const count = Math.max(1, Math.min(100, bulkCount));
   const prefix = (bulkPrefix.trim() || 'SCH').toUpperCase();
   setBulkBusy(true);
   setError('');
   setNotice('');
   try {
     const csrf = await getCsrfToken();
     let created = 0;
     for (let i = 1; i <= count; i++) {
       const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
       const code = `${prefix}-${String(i).padStart(3, '0')}-${randomPart}`;
       await commerceClient.createAccessCode({
         code,
         productId: bulkProduct,
         schoolId: bulkSchoolId,
         maxUses: Math.max(1, Math.trunc(bulkUses)),
         expiresAt: new Date(bulkExpires).toISOString(),
       }, csrf);
       created++;
     }
     setNotice(`تم توليد ${created} كود تفعيل مجمّع بنجاح.`);
     setReload((x) => x + 1);
   } catch (e) {
     setError(e instanceof Error ? e.message : 'تعذر توليد الأكواد المجمعة');
   } finally {
     setBulkBusy(false);
   }
 }

 function exportVouchersToCsv() {
   if (accessCodes.length === 0) {
     setError('لا توجد أكواد تفعيل لتصديرها.');
     return;
   }
   const headers = ['كود التفعيل', 'معرف الباقة', 'المدرسة', 'الاستخدام الحالي', 'الحد الأقصى', 'الحالة', 'تاريخ الانتهاء'];
   const rows = accessCodes.map((c) => [
     c.code,
     productNameById.get(c.productId) || c.productId,
     c.schoolId ? (schoolNameById.get(c.schoolId) || c.schoolId) : 'عام',
     c.currentUses,
     c.maxUses,
     c.status === 'active' ? 'نشط' : 'متوقف',
     c.expiresAt,
   ]);
   const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))].join('\r\n');
   const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
   const url = URL.createObjectURL(blob);
   const link = document.createElement('a');
   link.setAttribute('href', url);
   link.setAttribute('download', `almeaa-vouchers-${new Date().toISOString().slice(0, 10)}.csv`);
   document.body.appendChild(link);
   link.click();
   document.body.removeChild(link);
   URL.revokeObjectURL(url);
   setNotice('تم تصدير ملف CSV للأكواد بنجاح.');
 }

 function discountWrite(row:CommerceDiscount,status=row.status):CommerceDiscountWrite{return {code:row.code,label:row.label,discountType:row.discountType,percentageBps:row.percentageBps,fixedMinor:row.fixedMinor,status,minAmountMinor:row.minAmountMinor,maxRedemptions:row.maxRedemptions,startsAt:row.startsAt,expiresAt:row.expiresAt,scopes:row.scopes}}
 async function createActivationCode(){
  const code=activationCode.trim().toUpperCase();if(!code||!activationProduct||!activationExpires){setError('حدد كود التفعيل والباقة وتاريخ الانتهاء.');return}
  setSaving('access-code');setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.createAccessCode({code,productId:activationProduct,schoolId:activationSchoolId,maxUses:Math.max(1,Math.trunc(activationUses)),expiresAt:new Date(activationExpires).toISOString()},csrf);setActivationCode('');setActivationProduct('');setActivationSchoolId('');setActivationUses(1);setActivationExpires('');setNotice('تم إنشاء كود التفعيل.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر إنشاء كود التفعيل')}finally{setSaving('')}
 }
 async function toggleActivationCode(row:CommerceAccessCode){setSaving(row.id);setError('');try{const csrf=await getCsrfToken();await commerceClient.setAccessCodeStatus(row,row.status==='active'?'paused':'active',csrf);setNotice('تم تحديث حالة كود التفعيل.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر تحديث كود التفعيل')}finally{setSaving('')}}
 async function assignSeat(){if(!seatSchoolEntitlement||!seatClassId||!seatUser){setError('حدد منحة المدرسة والفصل والطالب.');return}setSaving('seat');setError('');try{const csrf=await getCsrfToken();await commerceClient.assignSchoolSeat(seatSchoolEntitlement,seatUser.trim(),csrf);setSeatUser('');setNotice('تم تخصيص المقعد وربط منحة مستخدم قابلة للتدقيق.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر تخصيص المقعد')}finally{setSaving('')}}
 async function revokeSeat(row:CommerceSchoolSeat){setSaving(row.id);setError('');try{const csrf=await getCsrfToken();await commerceClient.revokeSchoolSeat(row,'إلغاء مقعد من الإدارة',csrf);setNotice('تم إلغاء المقعد والمنحة المرتبطة.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر إلغاء المقعد')}finally{setSaving('')}}
 async function createDiscount(){
  const code=discountCode.trim().toUpperCase(),percent=Math.max(1,Math.min(100,discountPercent));if(!code||(discountScope==='product'&&!discountProduct)){setError('اكتب كود الخصم وحدد المنتج عند استخدام نطاق منتج.');return}
  setSaving('discount');setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.createDiscount({code,label:'',discountType:'percentage',percentageBps:Math.round(percent*100),fixedMinor:null,status:'active',minAmountMinor:0,maxRedemptions:0,startsAt:null,expiresAt:null,scopes:[discountScope==='all'?{scopeType:'all',productId:'',productType:''}:{scopeType:'product',productId:discountProduct,productType:''}]},csrf);setDiscountCode('');setDiscountProduct('');setNotice('تم إنشاء كود الخصم من Commerce.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر إنشاء كود الخصم')}finally{setSaving('')}
 }
 async function toggleDiscount(row:CommerceDiscount){setSaving(row.id);setError('');try{const csrf=await getCsrfToken();await commerceClient.updateDiscount(row,discountWrite(row,row.status==='active'?'paused':'active'),csrf);setNotice('تم تحديث حالة كود الخصم.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر تحديث كود الخصم')}finally{setSaving('')}}
 async function reviewPayment(row:CommercePaymentRequest,status:'paid'|'rejected'){
  const evidence=status==='paid'?(window.prompt('أدخل مرجع/دليل الاعتماد الإداري (6 أحرف على الأقل):','manual-review')||''):'';if(status==='paid'&&evidence.trim().length<6){setError('الاعتماد اليدوي يحتاج دليلًا واضحًا.');return}
  setSaving(row.id);setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.reviewPayment(row,status,status==='paid'?'اعتماد يدوي موثق':'رفض إداري',evidence.trim(),csrf);setNotice(status==='paid'?'تم اعتماد الطلب وإنشاء صلاحية الوصول من الخادم.':'تم رفض الطلب وإطلاق حجز الخصم.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر مراجعة طلب الدفع')}finally{setSaving('')}
 }
 async function recordReversal(row:CommercePaymentRequest,reversalType:'refund'|'chargeback'){
  const providerReference=(window.prompt(reversalType==='refund'?'مرجع الاسترداد الخارجي:':'مرجع/رقم حالة Chargeback:','provider-ref')||'').trim();
  const evidence=(window.prompt('الدليل الخارجي الذي يثبت أن الانعكاس تم فعليًا (6 أحرف على الأقل):','provider evidence')||'').trim();
  if(!providerReference||evidence.length<6){setError('تسجيل الانعكاس يحتاج مرجع مزود ودليلًا خارجيًا واضحًا.');return}
  setSaving(row.id);setError('');setNotice('');
  try{
   const csrf=await getCsrfToken();
   await commerceClient.recordPaymentReversal(row,reversalType,providerReference,evidence,csrf);
   setNotice(reversalType==='refund'?'تم تسجيل الاسترداد الكامل وإلغاء الوصول المرتبط بالدفع.':'تم تسجيل Chargeback كامل وإلغاء الوصول المرتبط بالدفع.');
   setReload(x=>x+1);
  }catch(e){setError(e instanceof Error?e.message:'تعذر تسجيل انعكاس الدفع')}
  finally{setSaving('')}
 }
 async function allocateRevenue(row:CommerceRevenueEntry){
  const fee=Number(window.prompt('رسوم مزود الدفع بالهللة:','0')||'');const trainer=Number(window.prompt('حصة المدرب الفعلية بالهللة:','0')||'');const platform=Number(window.prompt('حصة المنصة الفعلية بالهللة:',String(row.paidAmountMinor-Math.max(0,fee)-Math.max(0,trainer)))||'');const evidence=(window.prompt('مرجع التسوية/الدليل (6 أحرف على الأقل):','settlement-ref')||'').trim();
  if(!Number.isInteger(fee)||!Number.isInteger(trainer)||!Number.isInteger(platform)||fee<0||trainer<0||platform<0||fee+trainer+platform!==row.paidAmountMinor||evidence.length<6){setError('التسوية يجب أن تكون أرقام هللات صحيحة ومجموعها يساوي المبلغ المدفوع مع دليل واضح.');return}
  setSaving(row.id);setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.allocateRevenue(row,{providerFeeMinor:fee,trainerShareMinor:trainer,platformShareMinor:platform,evidence},csrf);setNotice('تم تسجيل التسوية الفعلية بدون تقدير آلي للإيراد.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر تسجيل تسوية الإيراد')}finally{setSaving('')}
 }
 async function markPayout(row:CommerceRevenueEntry){
  const evidence=(window.prompt('مرجع دفع حصة المدرب (6 أحرف على الأقل):','payout-ref')||'').trim();if(evidence.length<6){setError('تسجيل الصرف يحتاج مرجعًا واضحًا.');return}
  setSaving(row.id);setError('');setNotice('');try{const csrf=await getCsrfToken();await commerceClient.markPayoutPaid(row,evidence,csrf);setNotice('تم تسجيل صرف حصة المدرب في السجل.');setReload(x=>x+1)}catch(e){setError(e instanceof Error?e.message:'تعذر تسجيل صرف المدرب')}finally{setSaving('')}
 }

 if(authLoading)return <main className="p-10 text-center font-black">جاري التحقق...</main>;
 if(!user||!user.roles.includes('admin'))return <main className="p-10 text-center font-black text-rose-700">هذه الشاشة لمدير المنصة فقط.</main>;
 return <main dir="rtl" className="mx-auto max-w-6xl space-y-5">
  <header className="rounded-3xl bg-slate-950 p-5 text-white"><div className="flex items-center gap-2 text-amber-400"><BadgeDollarSign size={20}/><span className="text-xs font-black">COMMERCE CONTROL</span></div><h1 className="mt-2 text-2xl font-black">المنتجات والخصومات وطلبات الدفع</h1><p className="mt-2 text-sm leading-7 text-slate-300">السعر والخصم وقرار منح الوصول سلطة الخادم فقط. الاعتماد اليدوي يحتاج دليلًا، والـwebhook لا يُقبل إلا بتوقيع صحيح.</p></header>
  {error?<div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}{notice?<div className="rounded-xl bg-emerald-50 p-3 font-bold text-emerald-700">{notice}</div>:null}
  <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="flex items-center justify-between border-b p-4"><h2 className="font-black">سياسة Course access</h2><button type="button" onClick={()=>setReload(x=>x+1)} className="inline-flex items-center gap-1 text-sm font-black text-indigo-700"><RefreshCcw size={15}/>تحديث</button></div>{busy?<div className="p-8 text-center font-bold text-gray-500">جاري التحميل...</div>:<div className="divide-y">{products.filter(x=>x.productType==='course').map(row=><article key={row.id} className="grid gap-3 p-4 md:grid-cols-[1fr_140px_150px_auto] md:items-center"><div><div className="font-black text-gray-900">{row.name}</div><div className="mt-1 text-xs font-bold text-gray-400">{row.code} · {row.accessMode==='free'?'مجاني':'مدفوع'}</div></div><input aria-label={`سعر ${row.name}`} type="number" min={0} value={prices[row.id]??0} onChange={e=>setPrices(v=>({...v,[row.id]:Number(e.target.value)||0}))} className="rounded-xl border p-2 text-sm"/><div className="text-sm font-black">{money(row.priceMinor,row.currency)}</div><div className="flex gap-2"><button type="button" disabled={saving===row.id} onClick={()=>void savePolicy(row,'free')} className="rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-40">مجاني</button><button type="button" disabled={saving===row.id} onClick={()=>void savePolicy(row,'paid')} className="inline-flex items-center gap-1 rounded-xl bg-slate-950 px-3 py-2 text-xs font-black text-white disabled:opacity-40">{saving===row.id?<Loader2 size={14} className="animate-spin"/>:<Save size={14}/>}مدفوع</button></div></article>)}</div>}</section>

  <section className="grid gap-4 lg:grid-cols-2">
   <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm"><div className="flex items-center gap-2 font-black"><Percent size={18}/>إنشاء كود خصم</div><input aria-label="كود الخصم الإداري" value={discountCode} onChange={e=>setDiscountCode(e.target.value.toUpperCase())} placeholder="SAVE10" className="w-full rounded-xl border p-2.5 font-mono"/><input aria-label="نسبة الخصم" type="number" min={1} max={100} value={discountPercent} onChange={e=>setDiscountPercent(Number(e.target.value)||1)} className="w-full rounded-xl border p-2.5"/><select aria-label="نطاق الخصم" value={discountScope} onChange={e=>setDiscountScope(e.target.value as 'all'|'product')} className="w-full rounded-xl border p-2.5"><option value="all">كل المنتجات</option><option value="product">منتج محدد</option></select>{discountScope==='product'?<select aria-label="منتج الخصم" value={discountProduct} onChange={e=>setDiscountProduct(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر المنتج</option>{activeProducts.filter(x=>x.accessMode==='paid').map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>:null}<button type="button" disabled={saving==='discount'} onClick={()=>void createDiscount()} className="inline-flex items-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2.5 font-black text-white disabled:opacity-40"><Percent size={17}/>إنشاء الخصم</button></div>
   <div className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="border-b p-4 font-black">أكواد الخصم الحالية</div><div className="max-h-80 divide-y overflow-y-auto">{discounts.length===0?<div className="p-6 text-center text-sm font-bold text-gray-500">لا توجد أكواد خصم.</div>:discounts.map(row=><article key={row.id} className="flex items-center justify-between gap-3 p-3"><div><div className="font-black">{row.code}</div><div className="text-xs font-bold text-gray-400">{row.discountType==='percentage'?String((row.percentageBps||0)/100)+'%':String(row.fixedMinor||0)+' minor'} · محجوز {row.reservedCount} · مستخدم {row.redeemedCount}</div></div><button type="button" disabled={saving===row.id} onClick={()=>void toggleDiscount(row)} className="rounded-xl border px-3 py-2 text-xs font-black disabled:opacity-40">{row.status==='active'?'إيقاف':'تفعيل'}</button></article>)}</div></div>
  </section>

  <section className="grid gap-4 lg:grid-cols-2">
   <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between border-b pb-2">
        <div className="flex items-center gap-2 font-black"><KeyRound size={18}/>أكواد التفعيل والقسائم</div>
        <button
          type="button"
          onClick={exportVouchersToCsv}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-black text-slate-700 hover:bg-slate-100 cursor-pointer"
          title="تصدير كشف الأكواد لإكسل"
        >
          <Download size={13} />
          <span>تصدير CSV</span>
        </button>
      </div>

      <p className="text-xs font-bold leading-6 text-gray-500">
        يمكن تقييد الكود بمدرسة فعلية، أو توليد حزم أكواد مجمعة لمدارس الشراكة أو الحملات الترويجية.
      </p>

      {/* Single Code Creation */}
      <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-3 space-y-2">
        <div className="text-xs font-black text-slate-700">إنشاء كود تفعيل مفرد:</div>
        <input aria-label="كود التفعيل الإداري" value={activationCode} onChange={e=>setActivationCode(e.target.value.toUpperCase())} placeholder="SCHOOL-2026" className="w-full rounded-xl border bg-white p-2 font-mono text-xs font-bold"/>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label="باقة كود التفعيل" value={activationProduct} onChange={e=>setActivationProduct(e.target.value)} className="w-full rounded-xl border bg-white p-2 text-xs font-bold">
            <option value="">اختر باقة</option>
            {activeProducts.filter(x=>x.accessMode==='paid'&&Boolean(x.package)).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select aria-label="مدرسة كود التفعيل" value={activationSchoolId} onChange={e=>setActivationSchoolId(e.target.value)} className="w-full rounded-xl border bg-white p-2 text-xs font-bold">
            <option value="">عام — غير مقيّد بمدرسة</option>
            {schools.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="عدد استخدامات كود التفعيل" type="number" min={1} value={activationUses} onChange={e=>setActivationUses(Number(e.target.value)||1)} placeholder="مرات الاستخدام" className="w-full rounded-xl border bg-white p-2 text-xs font-bold"/>
          <input aria-label="انتهاء كود التفعيل" type="datetime-local" value={activationExpires} onChange={e=>setActivationExpires(e.target.value)} className="w-full rounded-xl border bg-white p-2 text-xs font-bold"/>
        </div>
        <button type="button" disabled={saving==='access-code'} onClick={()=>void createActivationCode()} className="w-full rounded-xl bg-amber-500 py-2 text-xs font-black text-white hover:bg-amber-600 disabled:opacity-40 cursor-pointer">
          إنشاء كود تفعيل
        </button>
      </div>

      {/* Bulk Voucher Generator Accordion */}
      <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-black text-indigo-900">
            <Layers size={14} className="text-indigo-600" />
            <span>توليد أكواد مجمعة للمدارس (Bulk Vouchers)</span>
          </div>
          <button
            type="button"
            onClick={()=>setIsBulkOpen(v=>!v)}
            className="text-[11px] font-black text-indigo-700 underline cursor-pointer"
          >
            {isBulkOpen ? 'إخفاء' : 'فتح المولد المجمع'}
          </button>
        </div>

        {isBulkOpen && (
          <div className="space-y-2 pt-2 border-t border-indigo-200/60">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">بادئة الكود (Prefix)</label>
                <input value={bulkPrefix} onChange={e=>setBulkPrefix(e.target.value.toUpperCase())} placeholder="SCH" className="w-full rounded-xl border bg-white p-1.5 font-mono text-xs font-bold"/>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">عدد الأكواد (حتى 100)</label>
                <input type="number" min={1} max={100} value={bulkCount} onChange={e=>setBulkCount(Number(e.target.value)||1)} className="w-full rounded-xl border bg-white p-1.5 text-xs font-bold"/>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={bulkProduct} onChange={e=>setBulkProduct(e.target.value)} className="w-full rounded-xl border bg-white p-1.5 text-xs font-bold">
                <option value="">اختر الباقة</option>
                {activeProducts.filter(x=>x.accessMode==='paid'&&Boolean(x.package)).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <select value={bulkSchoolId} onChange={e=>setBulkSchoolId(e.target.value)} className="w-full rounded-xl border bg-white p-1.5 text-xs font-bold">
                <option value="">عام — بدون تقييد</option>
                {schools.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} value={bulkUses} onChange={e=>setBulkUses(Number(e.target.value)||1)} placeholder="استخدامات كل كود" className="w-full rounded-xl border bg-white p-1.5 text-xs font-bold"/>
              <input type="datetime-local" value={bulkExpires} onChange={e=>setBulkExpires(e.target.value)} className="w-full rounded-xl border bg-white p-1.5 text-xs font-bold"/>
            </div>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={()=>void createBulkVouchers()}
              className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
            >
              {bulkBusy ? 'جارٍ توليد الأكواد...' : `توليد ${bulkCount} كود دفعة واحدة 🚀`}
            </button>
          </div>
        )}
      </div>

      {/* Access Codes List */}
      <div className="max-h-56 divide-y overflow-y-auto">
        {accessCodes.map(row=><div key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm"><div><strong>{row.code}</strong><div className="text-xs text-gray-500">{row.currentUses}/{row.maxUses} · {row.status} · {row.schoolId?(schoolNameById.get(row.schoolId)||'مدرسة محددة'):'عام'}</div></div><button type="button" onClick={()=>void toggleActivationCode(row)} className="rounded-lg border px-2 py-1 text-xs font-black cursor-pointer">{row.status==='active'?'إيقاف':'تفعيل'}</button></div>)}
      </div>
    </div>
   <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm"><div className="flex items-center gap-2 font-black"><ShieldCheck size={18}/>مقاعد المدارس المحدودة</div><p className="text-xs font-bold leading-6 text-gray-500">اختر الطالب من العضوية النشطة في المدرسة بدل إدخال UUID يدويًا؛ Commerce يرسل المعرّف فقط ثم يعيد الخادم التحقق من العضوية والسعة.</p><select aria-label="منحة المدرسة للمقاعد" value={seatSchoolEntitlement} onChange={e=>setSeatSchoolEntitlement(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر منحة مدرسة</option>{entitlements.filter(x=>x.subjectType==='school'&&x.status==='active').map(x=><option key={x.id} value={x.id}>{schoolNameById.get(x.schoolId)||x.schoolId} · {productNameById.get(x.productId)||x.productId}</option>)}</select><select aria-label="فصل المقعد" value={seatClassId} disabled={!selectedSeatSchoolId} onChange={e=>setSeatClassId(e.target.value)} className="w-full rounded-xl border p-2.5 disabled:opacity-50"><option value="">اختر الفصل</option>{seatClasses.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><select aria-label="طالب المقعد" value={seatUser} disabled={!seatClassId} onChange={e=>setSeatUser(e.target.value)} className="w-full rounded-xl border p-2.5 disabled:opacity-50"><option value="">اختر الطالب</option>{seatStudents.map(x=><option key={x.userId} value={x.userId}>{x.name}{x.email?` · ${x.email}`:''}</option>)}</select><button type="button" disabled={saving==='seat'||!seatUser} onClick={()=>void assignSeat()} className="rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white disabled:opacity-40">تخصيص مقعد</button><div className="max-h-56 divide-y overflow-y-auto">{seats.map(row=><div key={row.id} className="flex items-center justify-between py-2 text-sm"><div><strong>{seatStudents.find(x=>x.userId===row.userId)?.name||row.userId}</strong><div className="text-xs text-gray-500">{row.status}</div></div>{row.status==='active'?<button type="button" disabled={saving===row.id} onClick={()=>void revokeSeat(row)} className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-black text-rose-700">إلغاء</button>:null}</div>)}</div></div>
  </section>

  <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="flex items-center gap-2 border-b p-4 font-black"><ReceiptText size={18}/>طلبات الدفع المعلقة</div><div className="divide-y">{paymentRequests.filter(x=>x.status==='pending').length===0?<div className="p-6 text-center text-sm font-bold text-gray-500">لا توجد طلبات معلقة.</div>:paymentRequests.filter(x=>x.status==='pending').map(row=><article key={row.id} className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center"><div><div className="font-black">{row.productName}</div><div className="mt-1 text-xs font-bold text-gray-400">{row.userId} · {money(row.finalAmountMinor,row.currency)} · {row.paymentMethod} · {row.providerCode}</div>{row.discountCode?<div className="mt-1 text-xs font-black text-fuchsia-700">خصم {row.discountCode}: {money(row.discountAmountMinor,row.currency)}</div>:null}<TransferDetails row={row}/></div><div className="flex gap-2"><button type="button" disabled={saving===row.id} onClick={()=>void reviewPayment(row,'paid')} className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40"><CheckCircle2 size={15}/>اعتماد</button><button type="button" disabled={saving===row.id} onClick={()=>void reviewPayment(row,'rejected')} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-700 disabled:opacity-40"><XCircle size={15}/>رفض</button></div></article>)}</div></section>

  <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="border-b p-4 font-black">المدفوعات والانعكاسات الموثقة</div><div className="divide-y">{paymentRequests.filter(x=>x.status==='paid'||x.status==='refunded'||x.status==='chargeback').length===0?<div className="p-6 text-center text-sm font-bold text-gray-500">لا توجد مدفوعات نهائية ضمن الصفحة الحالية.</div>:paymentRequests.filter(x=>x.status==='paid'||x.status==='refunded'||x.status==='chargeback').map(row=><article key={row.id} className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center"><div><div className="font-black">{row.productName}</div><div className="mt-1 text-xs font-bold text-gray-500">{row.userId} · {money(row.finalAmountMinor,row.currency)} · {row.providerCode} · الحالة {row.status}</div><TransferDetails row={row}/></div><div className="flex flex-wrap gap-2">{row.status==='paid'?<><button type="button" disabled={saving===row.id} onClick={()=>void recordReversal(row,'refund')} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-black text-amber-900 disabled:opacity-40">تسجيل استرداد كامل</button><button type="button" disabled={saving===row.id} onClick={()=>void recordReversal(row,'chargeback')} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-700 disabled:opacity-40">تسجيل Chargeback كامل</button></>:<span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-700">تم عكس البيع: {row.status}</span>}</div></article>)}</div><div className="border-t bg-slate-50 p-3 text-xs font-bold text-slate-600">هذه الأزرار لا تنفذ استردادًا لدى مزود الدفع؛ تسجل فقط استردادًا/Chargeback كاملًا تم إثباته خارجيًا. الاسترداد الجزئي غير مفعل حتى توجد قاعدة عمل صريحة لأثره على الوصول والإيراد.</div></section>

  <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="flex items-center gap-2 border-b p-4 font-black"><BadgeDollarSign size={18}/>سجل الإيراد الفعلي وحصص المدربين</div><div className="divide-y">{revenueEntries.length===0?<div className="p-6 text-center text-sm font-bold text-gray-500">لا توجد مبيعات مدفوعة مسجلة بعد.</div>:revenueEntries.map(row=><article key={row.id} className="grid gap-3 p-4 lg:grid-cols-[1fr_auto] lg:items-center"><div><div className="font-black">{row.productType} · {money(row.paidAmountMinor,row.currency)}</div><div className="mt-1 text-xs font-bold text-gray-500">إجمالي {money(row.grossAmountMinor,row.currency)} · خصم {money(row.discountAmountMinor,row.currency)} · التسوية {row.allocationStatus} · الصرف {row.payoutStatus}</div>{row.trainerUserId?<div className="mt-1 text-xs font-black text-indigo-700">المدرب {row.trainerUserId} · نسبة السياسة {row.revenueSharePercentage==null?'غير محددة':row.revenueSharePercentage+'%'}</div>:<div className="mt-1 text-xs font-bold text-gray-400">لا توجد حصة مدرب مرتبطة بهذه المبيعة.</div>}{row.allocationStatus==='allocated'?<div className="mt-1 text-xs font-bold text-emerald-700">رسوم المزود {money(row.providerFeeMinor||0,row.currency)} · حصة المدرب {money(row.trainerShareMinor||0,row.currency)} · حصة المنصة {money(row.platformShareMinor||0,row.currency)}</div>:null}{row.reversalType?<div className="mt-1 text-xs font-black text-rose-700">انعكاس كامل: {row.reversalType} · {money(row.reversedAmountMinor||0,row.currency)} · المرجع {row.reversalReference}</div>:null}</div><div className="flex flex-wrap gap-2">{!row.reversalType&&row.allocationStatus==='pending'?<button type="button" disabled={saving===row.id} onClick={()=>void allocateRevenue(row)} className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40">تسجيل التسوية الفعلية</button>:null}{!row.reversalType&&row.payoutStatus==='pending'&&row.allocationStatus==='allocated'?<button type="button" disabled={saving===row.id} onClick={()=>void markPayout(row)} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40">تسجيل صرف المدرب</button>:null}{row.allocationStatus==='policy_missing'?<span className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-black text-amber-800">سياسة النسبة غير محددة وقت البيع</span>:null}</div></article>)}</div><div className="border-t bg-slate-50 p-3 text-xs font-bold text-slate-600">لا تُحسب حصة المدرب أو رسوم المزود كتقدير. يجب إدخال أرقام التسوية الفعلية مع مرجع. عند الاسترداد/Chargeback الكامل يُسجل الانعكاس ويُلغى الوصول المرتبط بالدفع؛ لا ينفذ النظام استردادًا خارجيًا أو استرجاعًا آليًا لمبلغ سبق صرفه للمدرب.</div></section>

  <section className="grid gap-4 lg:grid-cols-2">
    <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 font-black"><PackagePlus size={18}/>إنشاء باقة جديدة</div>
      <div className="space-y-1.5">
        <label className="block text-[11px] font-black text-slate-700">قوالب الباقات المعتمدة (Tier Presets):</label>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={()=>applyPackagePreset('foundation')} className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-black text-blue-800 hover:bg-blue-100 cursor-pointer">
            ⚡ التأسيس (149 ر.س)
          </button>
          <button type="button" onClick={()=>applyPackagePreset('excellence')} className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-800 hover:bg-indigo-100 cursor-pointer">
            ⭐ التميز (+90) (249 ر.س)
          </button>
          <button type="button" onClick={()=>applyPackagePreset('diamond_vip')} className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-900 hover:bg-amber-100 cursor-pointer">
            👑 VIP الماسية (399 ر.س)
          </button>
          <button type="button" onClick={()=>applyPackagePreset('school')} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-800 hover:bg-emerald-100 cursor-pointer">
            🏫 عقد مدرسة B2B
          </button>
        </div>
      </div>
      <input aria-label="كود الباقة" value={pkgCode} onChange={e=>setPkgCode(e.target.value.toUpperCase())} placeholder="QUDRAT-ALL" className="w-full rounded-xl border p-2.5 font-mono text-xs font-bold"/>
      <input aria-label="اسم الباقة" value={pkgName} onChange={e=>setPkgName(e.target.value)} placeholder="باقة القدرات" className="w-full rounded-xl border p-2.5 text-xs font-bold"/>
      <input aria-label="سعر الباقة بالهللة" type="number" min={1} value={pkgPrice} onChange={e=>setPkgPrice(Number(e.target.value)||0)} className="w-full rounded-xl border p-2.5 text-xs font-bold"/>
      <select aria-label="نوع الباقة" value={pkgKind} onChange={e=>setPkgKind(e.target.value as 'bundle'|'membership'|'school')} className="w-full rounded-xl border p-2.5 text-xs font-bold">
        <option value="bundle">حزمة محتوى (Bundle)</option>
        <option value="membership">عضوية أفراد (Membership)</option>
        <option value="school">عقد مدرسة (School)</option>
      </select>
      <select aria-label="مدة الصلاحية" value={pkgValidityDays===null?'':String(pkgValidityDays)} onChange={e=>setPkgValidityDays(e.target.value?Number(e.target.value):null)} className="w-full rounded-xl border p-2.5 text-xs font-bold">
        <option value="">دون انتهاء تلقائي</option>
        <option value="30">شهري (30 يوماً)</option>
        <option value="90">فصلي (90 يوماً)</option>
        <option value="180">نصف سنوي (180 يوماً)</option>
        <option value="365">سنوي (365 يوماً)</option>
      </select>
      <select aria-label="نطاق محتوى الباقة" value={pkgContent} onChange={e=>setPkgContent(e.target.value as CommerceContentType)} className="w-full rounded-xl border p-2.5 text-xs font-bold">
        <option value="all">كل المنصة</option>
        <option value="courses">الدورات</option>
        <option value="foundation">التأسيس</option>
        <option value="tests">الاختبارات</option>
        <option value="mock_exams">المحاكيات</option>
        <option value="library">المكتبة</option>
        <option value="banks">بنوك الأسئلة</option>
      </select>
      <button type="button" disabled={saving==='package'} onClick={()=>void createPackage()} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-black text-white hover:bg-indigo-700 disabled:opacity-40 cursor-pointer">
        <PackagePlus size={17}/>إنشاء الباقة
      </button>
    </div>
   <div className="space-y-3 rounded-2xl border bg-white p-4 shadow-sm"><div className="flex items-center gap-2 font-black"><KeyRound size={18}/>منحة وصول يدوية</div><select aria-label="نوع المستفيد" value={subjectType} onChange={e=>setSubjectType(e.target.value as 'user'|'school')} className="w-full rounded-xl border p-2.5"><option value="user">مستخدم</option><option value="school">مدرسة</option></select><input aria-label="معرف المستفيد" value={subjectId} onChange={e=>setSubjectId(e.target.value)} placeholder="UUID" className="w-full rounded-xl border p-2.5"/><select aria-label="المنتج الممنوح" value={grantProduct} onChange={e=>setGrantProduct(e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">اختر المنتج</option>{activeProducts.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><button type="button" disabled={saving==='grant'} onClick={()=>void grant()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white disabled:opacity-40"><ShieldCheck size={17}/>منح الوصول</button></div>
  </section>

  <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="border-b p-4 font-black">آخر المنح</div><div className="divide-y">{entitlements.length===0?<div className="p-6 text-center text-sm font-bold text-gray-500">لا توجد منح.</div>:entitlements.map(row=><article key={row.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-black">{row.subjectType==='user'?row.userId:row.schoolId}</div><div className="text-xs font-bold text-gray-400">{row.productId} · {row.status}</div></div>{row.status==='active'?<button type="button" disabled={saving===row.id} onClick={()=>void revoke(row)} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-700 disabled:opacity-40">إلغاء المنحة</button>:null}</article>)}</div></section>
 </main>;
}
