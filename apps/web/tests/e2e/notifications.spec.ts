import{expect,test,type Page,type Route}from'@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const student={id:'student-1',email:'student@example.com',name:'سارة',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};
const parent={id:'parent-1',email:'parent@example.com',name:'ولي أمر',status:'active',avatarUrl:'',emailVerified:true,role:'parent',roles:['parent']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page,user:typeof admin|typeof student|typeof parent){
 await page.route('**/api/v1/auth/me',route=>json(route,{user}));
 await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'csrf-token'}));
}
async function fakeNotificationStream(page:Page){
 await page.addInitScript(()=>{
  const streams = new Set<any>();
  let peak=0;
  class FakeEventSource{
   listeners:Record<string,Array<()=>void>>={};
   constructor(){streams.add(this);peak=Math.max(peak,streams.size);setTimeout(()=>this.emit('connected'),0)}
   addEventListener(type:string,listener:()=>void){(this.listeners[type]??=[]).push(listener)}
   removeEventListener(type:string,listener:()=>void){this.listeners[type]=(this.listeners[type]||[]).filter(row=>row!==listener)}
   emit(type:string){for(const listener of this.listeners[type]||[])listener()}
   close(){streams.delete(this)}
  }
  Object.defineProperty(window,'EventSource',{configurable:true,value:FakeEventSource});
  (window as any).__emitNotification=()=>{for(const s of streams)s.emit('notification')};
  (window as any).__streamCount=()=>({active:streams.size,peak});
  (window as any).__streamError=()=>{for(const s of streams)s.onerror?.(new Event('error'))};
  (window as any).__streamReconnect=()=>{for(const s of streams)s.emit('connected')};
 });
}

test('admin creates notification template and bounded in-app campaign',async({page})=>{
 await auth(page,admin);
 let sentPayload:any=null;
 let templatePayload:any=null;
 await page.route('**/api/v1/notifications/admin/templates?**',route=>json(route,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/notifications/admin/deliveries?**',route=>json(route,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/notifications/admin/templates',async route=>{
  if(route.request().method()==='POST'){templatePayload=route.request().postDataJSON();return json(route,{template:{id:'tpl-1',...templatePayload,revision:1,createdAt:'2026-09-27T00:00:00Z',updatedAt:'2026-09-27T00:00:00Z'}})}
  return route.fallback();
 });
 await page.route('**/api/v1/notifications/admin/preview',async route=>{
  const body=route.request().postDataJSON();
  return json(route,{preview:{recipientCount:1,maxRecipients:10000,exceedsLimit:false,templateKey:body.templateKey||'',title:body.title,subject:body.subject||'',body:body.body,channels:body.channels,previewToken:'v1.9999999999.mock'}});
 });
 await page.route('**/api/v1/notifications/admin/send',async route=>{
  sentPayload=route.request().postDataJSON();
  return json(route,{campaign:{campaignId:'campaign-1',recipients:1,created:1,pending:0,sent:1},maxRecipients:10000},202);
 });

 await page.goto('/admin-dashboard/notifications');
 await expect(page.getByRole('heading',{name:'مركز الإشعارات'})).toBeVisible();
 await page.getByLabel('مفتاح القالب').fill('exam.reminder');
 await page.getByLabel('اسم القالب').fill('تذكير اختبار');
 await page.getByLabel('عنوان القالب').fill('تذكير {{name}}');
 await page.getByLabel('محتوى القالب').fill('موعد الاختبار قريب');
 await page.getByLabel('متغيرات القالب').fill('name');
 await page.getByRole('button',{name:'حفظ القالب'}).click();
 await expect.poll(()=>templatePayload?.key).toBe('exam.reminder');

 await page.getByLabel('عنوان الحملة').fill('تنبيه للطلاب');
 await page.getByLabel('محتوى الحملة').fill('ابدأ استعدادك الآن');
 await page.getByRole('button',{name:'طالب'}).click();
 await expect(page.getByRole('button',{name:'إنشاء الحملة'})).toBeDisabled();
 await page.getByRole('button',{name:'معاينة الجمهور والرسالة'}).click();
 await page.getByTestId('notification-preview-confirm').check();
 await page.getByRole('button',{name:'إنشاء الحملة'}).click();
 await expect.poll(()=>sentPayload?.roles?.[0]).toBe('student');
 expect(sentPayload.channels).toEqual(['in_app']);
 expect(sentPayload).not.toHaveProperty('recipientEmail');
 expect(sentPayload).not.toHaveProperty('recipientPhone');
 await expect(page.getByText(/تم إنشاء الحملة لـ 1 مستلم/)).toBeVisible();
 await expect(page.getByText(/10,000 مستلم/)).toBeVisible();
});

test('user inbox is self-scoped, realtime-refreshed and read mutations require csrf',async({page})=>{
 await fakeNotificationStream(page);
 await auth(page,student);
 let readOneHeader='';let readAllHeader='';let unread=2;let fail=false;let invalidCount=false;const limits:number[]=[];
 let rows=[{id:'delivery-1',campaignId:'campaign-1',templateKey:'',channel:'in_app',status:'sent',title:'نتيجتك جاهزة',subject:'',body:'راجع المهارة الأضعف اليوم',recipientUserId:'student-1',provider:'internal',providerMessageId:'',failureReason:'',retryCount:0,nextAttemptAt:null,sentAt:'2026-09-27T00:00:00Z',readAt:null,createdAt:'2026-09-27T00:00:00Z',updatedAt:'2026-09-27T00:00:00Z'}];
 await page.route((url)=>url.pathname==='/api/v1/notifications/me',route=>{
  const limit=Number(new URL(route.request().url()).searchParams.get('limit'));limits.push(limit);
  return fail?json(route,{message:'تعذر القراءة مؤقتًا'},503):json(route,{items:rows.slice(0,limit),page:1,limit,hasMore:rows.length>limit});
 });
 await page.route('**/api/v1/notifications/me/unread-count',route=>json(route,{unreadCount:invalidCount?-1:unread}));
 await page.route('**/api/v1/notifications/delivery-1/read',route=>{readOneHeader=route.request().headers()['x-csrf-token']||'';unread--;const index=rows.findIndex(row=>row.id==='delivery-1');rows[index]={...rows[index],readAt:'2026-09-27T01:00:00Z'} as typeof rows[number];return json(route,{notification:rows[index]})});
 await page.route('**/api/v1/notifications/me/read-all',route=>{readAllHeader=route.request().headers()['x-csrf-token']||'';unread=0;rows=rows.map(row=>({...row,readAt:'2026-09-27T03:00:00Z'})) as typeof rows;return json(route,{modifiedCount:2})});

 await page.goto('/notifications');
 await expect(page.getByRole('heading',{name:'الإشعارات'})).toBeVisible();
 await expect(page.getByText('نتيجتك جاهزة')).toBeVisible();
 await expect(page.getByTestId('notification-live-state')).toContainText('تحديث لحظي');
 const inbox=page.getByTestId('learner-notification-inbox');
 const bell=page.getByRole('button',{name:'الإشعارات',exact:true}).first();
 await expect(bell).toContainText('2');
 await expect.poll(()=>page.evaluate(()=>(window as any).__streamCount())).toEqual({active:1,peak:1});
 expect(limits).toContain(50);
 fail=true;
 await page.evaluate(()=>(window as any).__streamError());
 await expect(page.getByTestId('notification-live-state')).toContainText('إعادة اتصال');
 await page.evaluate(()=>(window as any).__emitNotification());
 await expect(inbox.getByRole('alert')).toContainText('تعذر القراءة مؤقتًا');
 fail=false;
 await page.evaluate(()=>(window as any).__streamReconnect());
 await expect(page.getByTestId('notification-live-state')).toContainText('تحديث لحظي');
 await expect(inbox.getByRole('alert')).toHaveCount(0);
 rows=[{...rows[0],id:'delivery-2',title:'وصل تحديث جديد',createdAt:'2026-09-27T02:00:00Z'},...rows];
 unread=3;
 await page.evaluate(()=>(window as any).__emitNotification());
 await expect(page.getByText('وصل تحديث جديد')).toBeVisible();
 await expect(inbox.getByText('3 جديد')).toBeVisible();
 await expect(bell).toContainText('3');
 invalidCount=true;
 await page.getByText('نتيجتك جاهزة').click();
 await expect.poll(()=>readOneHeader).toBe('csrf-token');
 await expect(inbox.getByText('عدد غير المقروء غير متاح')).toBeVisible();
 await expect(inbox.getByRole('alert')).toContainText('تعذر قراءة العدد الحالي');
 await expect(bell).toHaveAttribute('title','عدد غير المقروء غير متاح');
 await expect(inbox.getByRole('button',{name:/نتيجتك جاهزة/})).toBeDisabled();
 invalidCount=false;
 await inbox.getByRole('button',{name:'تحديث',exact:true}).click();
 await expect(inbox.getByText('2 جديد')).toBeVisible();
 await expect(bell).toContainText('2');

 await page.getByRole('button',{name:'تعليم الكل مقروء'}).click();
 await expect.poll(()=>readAllHeader).toBe('csrf-token');
 await expect(inbox.getByText('لا توجد إشعارات جديدة')).toBeVisible();
 await expect(bell).not.toContainText('2');
 await expect.poll(()=>page.evaluate(()=>(window as any).__streamCount())).toEqual({active:1,peak:1});
});


test('parent explicitly opts into weekly WhatsApp digest without generic consent inference',async({page})=>{
 await fakeNotificationStream(page);
 await auth(page,parent);
 await page.setViewportSize({width:390,height:844});
 let preferenceBody:any=null;let preferenceCSRF='';
 await page.route((url)=>url.pathname==='/api/v1/notifications/me',route=>json(route,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/notifications/me/unread-count',route=>json(route,{unreadCount:0}));
 await page.route('**/api/v1/notifications/me/preferences',async route=>{
  if(route.request().method()==='PATCH'){
   preferenceCSRF=route.request().headers()['x-csrf-token']||'';
   preferenceBody=route.request().postDataJSON();
   return json(route,{preferences:{userId:'parent-1',parentWhatsAppDigestEnabled:true,revision:1,updatedAt:'2026-09-28T05:00:00Z'}});
  }
  return json(route,{preferences:{userId:'parent-1',parentWhatsAppDigestEnabled:false,revision:0,updatedAt:'0001-01-01T00:00:00Z'}});
 });
 await page.goto('/notifications');
 await expect(page.getByText('تقرير ولي الأمر الأسبوعي عبر واتساب')).toBeVisible();
 await expect(page.getByText(/اشتراك اختياري محدد لهذا التقرير فقط/)).toBeVisible();
 await page.getByRole('button',{name:'غير مفعّل — تفعيل'}).click();
 await expect.poll(()=>preferenceCSRF).toBe('csrf-token');
 expect(preferenceBody).toEqual({parentWhatsAppDigestEnabled:true,expectedRevision:0});
 await expect(page.getByRole('button',{name:'مفعّل — إيقاف'})).toBeVisible();
 await page.screenshot({path:'test-results/notifications-parent-whatsapp-opt-in-mobile.png',fullPage:true});
});

test('account switch drops prior notification state and connection, including a delayed read',async({page})=>{
 await fakeNotificationStream(page);
 const second={...student,id:'student-2',name:'حساب ثان',email:'b@example.invalid'};
 let current=student;let delay=false;let pending=false;
 let release!:()=>void;const delayed=new Promise<void>(resolve=>{release=resolve});
 await page.route('**/api/v1/auth/me',route=>json(route,{user:current}));
 await page.route('**/api/v1/auth/csrf',route=>json(route,{csrfToken:'csrf-token'}));
 await page.route('**/api/v1/auth/login',route=>{current=route.request().postDataJSON().email==='status@example.invalid'?{...second,status:'suspended'}:second;return json(route,{user:current,csrfToken:'csrf-b'})});
 await page.route('**/api/v1/auth/logout',route=>route.fulfill({status:204}));
 await page.route((url)=>url.pathname==='/api/v1/notifications/me',async route=>{
  if(current.status==='suspended')return json(route,{message:'نطاق الحساب غير متاح'},403);
  const account=current.id;const wait=delay&&account===student.id;
  if(wait){pending=true;await delayed}
  try{await json(route,{items:[{id:'item-'+account,recipientUserId:account,title:account===student.id?'قديم للحساب الأول':'خاص بالحساب الثاني',body:'اختبار',createdAt:'2026-01-01T00:00:00Z',readAt:null}],page:1,limit:50,hasMore:false})}catch{ /* aborted on scope change */ }
 });
 await page.route('**/api/v1/notifications/me/unread-count',route=>current.status==='suspended'?json(route,{message:'نطاق الحساب غير متاح'},403):json(route,{unreadCount:current.id===student.id?7:1}));
 await page.goto('/tests/e2e/fixtures/notification-account-scope.html');
 const inbox=page.getByTestId('learner-notification-inbox'),bell=page.getByRole('button',{name:'الإشعارات',exact:true});
 await expect(inbox.getByText('قديم للحساب الأول')).toBeVisible();
 await expect(bell).toContainText('7');
 delay=true;
 await page.evaluate(()=>(window as any).__emitNotification());
 await expect.poll(()=>pending).toBe(true);
 await page.getByRole('button',{name:'بدّل الحساب'}).click();
 await expect(page.getByTestId('account')).toHaveText('student-2');
 await expect(inbox.getByText('خاص بالحساب الثاني')).toBeVisible();
 release();
 await expect(inbox.getByText('قديم للحساب الأول')).toHaveCount(0);
 await expect(bell).toContainText('1');
 await expect.poll(()=>page.evaluate(()=>(window as any).__streamCount())).toEqual({active:1,peak:1});
 await page.getByRole('button',{name:'تغيير الحالة',exact:true}).click();
 await expect(page.getByTestId('account-status')).toHaveText('suspended');
 await expect(inbox.getByText('خاص بالحساب الثاني')).toHaveCount(0);
 await expect(inbox.getByText('عدد غير المقروء غير متاح')).toBeVisible();
 await expect(inbox.getByRole('alert')).toContainText('نطاق الحساب غير متاح');
 await expect(bell).toHaveAttribute('title','عدد غير المقروء غير متاح');
 await expect.poll(()=>page.evaluate(()=>(window as any).__streamCount())).toEqual({active:1,peak:1});
 await page.getByRole('button',{name:'خروج',exact:true}).click();
 await expect(page.getByTestId('account')).toHaveText('guest');
 await expect(bell).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>(window as any).__streamCount())).toEqual({active:0,peak:1});
});
