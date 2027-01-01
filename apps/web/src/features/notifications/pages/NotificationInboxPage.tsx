import{Bell,CheckCheck,Loader2,RefreshCcw}from'lucide-react';
import{useEffect,useLayoutEffect,useRef,useState}from'react';
import{useAuth}from'../../auth/state/AuthProvider';
import{notificationClient}from'../api/notification-client';
import type{NotificationPreferences}from'../api/notification-types';
import{useNotificationSession}from'../state/NotificationProvider';

export function NotificationInboxPage(){
 const{user,loading:authLoading}=useAuth();
 if(authLoading)return <main dir="rtl" className="p-10 text-center font-black">جاري التحقق من الحساب...</main>;
 if(!user)return <main dir="rtl" className="p-10 text-center font-black text-rose-700">سجّل الدخول لعرض الإشعارات.</main>;
 return <NotificationInbox key={JSON.stringify([user.id,user.role,user.status,[...user.roles].sort()])} userId={user.id} isParent={user.roles.includes('parent')}/>;
}

function NotificationInbox({userId,isParent}:{userId:string;isParent:boolean}){
 const{getCsrfToken}=useAuth();
 const session=useNotificationSession(50);
 const {unreadCount:unread,isConnected,loading,saving,savingId,error,loadedLimit,hasMore}=session.snapshot;
 const items=session.snapshot.notifications;
 const busy=loading||(!loadedLimit&&!error);
 const[preferences,setPreferences]=useState<NotificationPreferences|null>(null);
 const[preferenceSaving,setPreferenceSaving]=useState(false);
 const[preferenceError,setPreferenceError]=useState('');
 const active=useRef(false);

 useLayoutEffect(()=>{
  active.current=true;
  return()=>{active.current=false};
 },[]);
 useEffect(()=>{
  if(!isParent)return;
  const c=new AbortController();
  notificationClient.preferences(c.signal)
   .then(row=>{if(!c.signal.aborted&&row.preferences.userId===userId)setPreferences(row.preferences)})
   .catch(()=>{if(!c.signal.aborted)setPreferences(null)});
  return()=>c.abort();
 },[isParent,userId]);

 async function toggleParentDigest(){
  if(!preferences||preferenceSaving)return;
  setPreferenceSaving(true);setPreferenceError('');
  try{
   const csrf=await getCsrfToken();
   if(!active.current)return;
   const out=await notificationClient.updatePreferences({
    parentWhatsAppDigestEnabled:!preferences.parentWhatsAppDigestEnabled,
    expectedRevision:preferences.revision,
   },csrf);
   if(active.current&&out.preferences.userId===userId)setPreferences(out.preferences);
  }catch(e){if(active.current)setPreferenceError(e instanceof Error?e.message:'تعذر تحديث تفضيل تقرير واتساب')}
  finally{if(active.current)setPreferenceSaving(false)}
 }

 return <main dir="rtl" data-testid="learner-notification-inbox" className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6"><div className="mx-auto max-w-3xl space-y-4">
  <header className="rounded-3xl border bg-white p-5 shadow-sm"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3"><div className="rounded-2xl bg-indigo-50 p-3 text-indigo-700"><Bell size={22}/></div><div><div className="flex flex-wrap items-center gap-2"><div className="text-[11px] font-black text-indigo-600">لوحة الطالب / الدعم والمتابعة</div><h1 className="text-2xl font-black text-gray-900">الإشعارات</h1><span data-testid="notification-live-state" className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-black text-emerald-700">{isConnected?'تحديث لحظي':'إعادة اتصال تلقائية'}</span></div><p className="mt-1 text-sm font-bold text-gray-500">{unread===null?'عدد غير المقروء غير متاح':unread>0?`${unread} جديد`:'لا توجد إشعارات جديدة'}</p></div></div><div className="flex gap-2"><button type="button" onClick={()=>void session.refresh()} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-black"><RefreshCcw size={15}/>تحديث</button><button type="button" onClick={()=>void session.markAllRead()} disabled={saving||unread===null||unread===0} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-black text-white disabled:opacity-40">{savingId==='all'?<Loader2 size={15} className="animate-spin"/>:<CheckCheck size={15}/>}تعليم الكل مقروء</button></div></div></header>
  {error?<div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{error}</div>:null}
  {preferenceError?<div role="alert" className="rounded-xl bg-rose-50 p-3 font-bold text-rose-700">{preferenceError}</div>:null}
  {preferences?<section className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-black text-emerald-950">تقرير ولي الأمر الأسبوعي عبر واتساب</div><p className="mt-1 text-xs font-bold leading-6 text-emerald-800">اشتراك اختياري محدد لهذا التقرير فقط. يتطلب رقم هاتف ومزود واتساب مهيأ؛ تفعيل الخيار لا يعني نجاح إرسال خارجي.</p></div><button type="button" aria-pressed={preferences.parentWhatsAppDigestEnabled} disabled={preferenceSaving} onClick={()=>void toggleParentDigest()} className={`rounded-xl px-4 py-2 text-sm font-black disabled:opacity-40 ${preferences.parentWhatsAppDigestEnabled?'bg-emerald-700 text-white':'border border-emerald-300 bg-white text-emerald-800'}`}>{preferences.parentWhatsAppDigestEnabled?'مفعّل — إيقاف':'غير مفعّل — تفعيل'}</button></div></section>:null}
  <section aria-label="قائمة الإشعارات" className="overflow-hidden rounded-3xl border bg-white shadow-sm">{busy?<div className="flex items-center justify-center gap-2 p-10 font-bold text-gray-500"><Loader2 size={18} className="animate-spin"/>جاري التحميل...</div>:items.length===0&&error?<p className="p-5 text-sm text-slate-600">تعذر قراءة القائمة؛ أعد المحاولة.</p>:items.length===0?<div className="p-10 text-center"><Bell className="mx-auto text-gray-300" size={38}/><h2 className="mt-3 font-black text-gray-800">لا توجد إشعارات</h2><p className="mt-1 text-sm text-gray-500">ستظهر هنا الإشعارات الداخلية المرسلة إلى حسابك.</p></div>:<div className="divide-y">{items.map(item=><button key={item.id} type="button" disabled={saving||Boolean(item.readAt)} onClick={()=>void session.markRead(item.id)} className={`block w-full p-4 text-right transition hover:bg-gray-50 ${item.readAt?'bg-white':'bg-indigo-50/50'}`}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="font-black text-gray-900">{item.title}</div><p className="mt-1 text-sm leading-7 text-gray-600">{item.body}</p><div className="mt-2 text-[11px] font-bold text-gray-400">{new Date(item.createdAt).toLocaleString('ar-SA')}</div></div><span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.readAt?'bg-gray-200':'bg-indigo-600'}`}/></div>{savingId===item.id?<Loader2 size={14} className="mt-2 animate-spin text-indigo-600"/>:null}</button>)}</div>}{hasMore?<div className="flex items-center justify-between gap-3 border-t p-3"><p className="text-sm text-slate-600">يعرض الصندوق أحدث {items.length} إشعارًا، وتوجد إشعارات أقدم.</p><button type="button" disabled={busy||saving} onClick={()=>void session.loadMore()} className="shrink-0 rounded-xl border px-3 py-2 text-sm font-black disabled:opacity-40">{loading?'جارٍ التحميل...':'عرض الأقدم'}</button></div>:null}</section>
 </div></main>;
}
