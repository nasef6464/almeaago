import{expect,test,type Page,type Route}from'@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const student={id:'student-1',email:'student@example.com',name:'طالب',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};

const product={
 id:'product-course-1',code:'COURSE-1',productType:'course',name:'دورة الكمي',description:'دورة مدفوعة',
 status:'active',accessMode:'paid',priceMinor:12000,currency:'SAR',courseId:'course-1',isVisible:true,revision:4,
 createdAt:'2026-09-26T11:00:00Z',updatedAt:'2026-09-26T11:00:00Z'
};
const preview={
 valid:true,code:'SAVE10',label:'خصم 10%',originalAmountMinor:12000,discountAmountMinor:1200,
 finalAmountMinor:10800,currency:'SAR',message:''
};
const pending={
 id:'payment-1',userId:'student-1',productId:'product-course-1',productRevision:4,productName:'دورة الكمي',
 originalAmountMinor:12000,discountAmountMinor:1200,finalAmountMinor:10800,currency:'SAR',
 discountId:'discount-1',discountCode:'SAVE10',paymentMethod:'card',gatewayMode:'manual_review',
 providerCode:'manual_card',status:'pending',idempotencyKey:'checkout-key',providerTransactionId:'',
 paidAt:null,reviewedBy:'',reviewedAt:null,reviewerNotes:'',approvalEvidence:'',revision:1,
 createdAt:'2026-09-26T11:01:00Z',updatedAt:'2026-09-26T11:01:00Z'
};

function json(r:Route,b:unknown,s=200){return r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)})}
// Commerce evidence entry is the shared in-page InputDialog, not a browser prompt.
async function answerInputDialogs(page:Page,answers:string[]){
 for(const answer of answers){
  await page.getByTestId('input-dialog-field').fill(answer);
  await page.getByTestId('input-dialog-confirm').click();
 }
}
async function auth(page:Page,user:typeof admin|typeof student){
 await page.route('**/api/v1/commerce/catalog/payment-options',r=>json(r,{methods:['card','transfer','wallet'],gatewayMode:'manual_review'}));
 await page.route('**/api/v1/auth/me',r=>json(r,{user}));
 await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
}

test('learner checkout uses server price and creates pending request without browser amount authority',async({page})=>{
 await auth(page,student);
 await page.setViewportSize({width:390,height:844});

 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/commerce/discounts/preview',async r=>{
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toEqual({productId:'product-course-1',code:'SAVE10'});
   return json(r,{preview});
 });
 await page.route('**/api/v1/commerce/access-codes/redeem',async r=>{
   const body=JSON.parse(r.request().postData()||'{}');expect(body).toEqual({code:'ACCESS-2026'});expect(r.request().headers()['x-csrf-token']).toBe('csrf');
   return json(r,{accessCode:{id:'code-1',code:'ACCESS-2026',productId:'package-1',schoolId:'',status:'active',maxUses:10,currentUses:1,startsAt:'2026-09-01T00:00:00Z',expiresAt:'2026-12-01T00:00:00Z',revision:1,createdAt:'2026-09-01T00:00:00Z',updatedAt:'2026-09-26T00:00:00Z'},entitlement:{id:'ent-1'}});
 });
 await page.route('**/api/v1/commerce/checkout/requests',async r=>{
   expect(r.request().method()).toBe('POST');
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body.productId).toBe('product-course-1');
   expect(body.discountCode).toBe('SAVE10');
   expect(body.paymentMethod).toBe('card');
   expect(typeof body.idempotencyKey).toBe('string');
   expect(body.idempotencyKey.length).toBeGreaterThan(8);
   expect(body).not.toHaveProperty('priceMinor');
   expect(body).not.toHaveProperty('amount');
   expect(body).not.toHaveProperty('amountMinor');
   expect(body).not.toHaveProperty('currency');
   expect(body).not.toHaveProperty('productName');
   return json(r,{request:{...pending,idempotencyKey:body.idempotencyKey}},201);
 });

 await page.goto('/checkout?productId=product-course-1');
 await expect(page.getByRole('heading',{name:'طلب شراء دورة الكمي'})).toBeVisible();
 await expect(page.getByText('السعر الأصلي')).toBeVisible();
 await page.getByTestId('payment-access-code-input').fill('access-2026');
 await page.getByTestId('payment-redeem-access-code').click();
 await expect(page.getByText('تم تفعيل كود الوصول بنجاح! يمكنك الآن بدء دراسة المحتوى.')).toBeVisible();
 await page.getByLabel('كود الخصم').fill('save10');
 await page.getByRole('button',{name:'تطبيق'}).click();
 await expect(page.getByText('تم تطبيق الكوبون (SAVE10)', {exact:false})).toBeVisible();
 await expect(page.getByText('المبلغ الإجمالي المستحق')).toBeVisible();

 await page.getByRole('button',{name:'إنشاء طلب للمراجعة'}).click();
 const statusCard=page.getByTestId('payment-request-status');
 await expect(statusCard).toBeVisible();
 await expect(statusCard).toContainText('يتم تفعيل صلاحيات وصول الدورة');
 await expect(statusCard).toContainText('طلب الدفع قيد المراجعة والاعتماد');
 await page.screenshot({path:'test-results/commerce-checkout-mobile.png',fullPage:true});
});

test('admin creates discount and approves pending payment with evidence',async({page})=>{
 await auth(page,admin);

 let discounts:any[]=[];
 let requests:any[]=[{...pending,paymentMethod:'transfer',transferSenderName:'طالب تجريبي',transferSenderBank:'بنك تجريبي',transferReference:'REF-123',transferReceiptUrl:'https://example.invalid/receipt'}];

 await page.route('**/api/v1/commerce/products?**',r=>json(r,{items:[product],page:1,limit:100,hasMore:false}));
 await page.route('**/api/v1/commerce/entitlements?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/discounts?**',r=>json(r,{items:discounts,page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/payment-requests?**',r=>json(r,{items:requests,page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/access-codes?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/revenue?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));

 await page.route('**/api/v1/commerce/admin/discounts',async r=>{
   expect(r.request().method()).toBe('POST');
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toMatchObject({
     code:'SAVE20',discountType:'percentage',percentageBps:2000,status:'active',
     scopes:[{scopeType:'all',productId:'',productType:''}]
   });
   const discount={
     id:'discount-2',...body,reservedCount:0,redeemedCount:0,revision:1,
     createdAt:'2026-09-26T11:02:00Z',updatedAt:'2026-09-26T11:02:00Z'
   };
   discounts=[discount];
   return json(r,{discount},201);
 });

 await page.route('**/api/v1/commerce/admin/payment-requests/payment-1/review',async r=>{
   expect(r.request().method()).toBe('PATCH');
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body.expectedRevision).toBe(1);
   expect(body.status).toBe('paid');
   expect(body.approvalEvidence.length).toBeGreaterThanOrEqual(6);
   requests=[{...requests[0],status:'paid',revision:2,paidAt:'2026-09-26T11:03:00Z',reviewedBy:'admin-1',reviewedAt:'2026-09-26T11:03:00Z',reviewerNotes:body.reviewerNotes,approvalEvidence:body.approvalEvidence}];
   return json(r,{request:requests[0]});
 });

 await page.goto('/admin-dashboard/commerce');
 await expect(page.getByRole('heading',{name:'المنتجات والخصومات وطلبات الدفع'})).toBeVisible();
 await expect(page.getByText('مرجع التحويل: REF-123')).toBeVisible();
 await expect(page.getByRole('link',{name:'عرض رابط الإيصال'})).toHaveAttribute('href','https://example.invalid/receipt');

 await page.getByLabel('كود الخصم الإداري').fill('SAVE20');
 await page.getByLabel('نسبة الخصم').fill('20');
 await page.getByRole('button',{name:'إنشاء الخصم'}).click();
 await expect(page.getByText('تم إنشاء كود الخصم من Commerce.')).toBeVisible();
 await expect(page.getByText('SAVE20')).toBeVisible();

 const approve=page.getByRole('button',{name:'اعتماد',exact:true});
 await expect(approve).toBeVisible();
 await approve.click();
 await answerInputDialogs(page,['bank-ref-7788']);
 await expect(page.getByText('تم اعتماد الطلب وإنشاء صلاحية الوصول من الخادم.')).toBeVisible();
 await expect(page.getByText('لا توجد طلبات معلقة.')).toBeVisible();
 await expect(page.getByText('مرجع التحويل: REF-123')).toBeVisible();
});

test('admin records factual trainer revenue allocation and payout evidence',async({page})=>{
 await auth(page,admin);
 let entry:any={id:'rev-1',paymentRequestId:'payment-paid-1',productId:'product-course-1',productType:'course',courseId:'course-1',buyerUserId:'student-1',trainerUserId:'trainer-1',revenueSharePercentage:35,grossAmountMinor:12000,discountAmountMinor:1200,paidAmountMinor:10800,currency:'SAR',providerFeeMinor:null,trainerShareMinor:null,platformShareMinor:null,allocationStatus:'pending',payoutStatus:'pending',allocationEvidence:'',allocatedBy:'',allocatedAt:null,payoutEvidence:'',paidBy:'',payoutPaidAt:null,revision:1,createdAt:'2026-09-26T11:05:00Z',updatedAt:'2026-09-26T11:05:00Z'};

 await page.route('**/api/v1/commerce/products?**',r=>json(r,{items:[product],page:1,limit:100,hasMore:false}));
 await page.route('**/api/v1/commerce/entitlements?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/discounts?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/payment-requests?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/access-codes?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/revenue?**',r=>json(r,{items:[entry],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/revenue/rev-1/allocation',async r=>{
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toEqual({expectedRevision:1,providerFeeMinor:300,trainerShareMinor:3500,platformShareMinor:7000,evidence:'settlement-7788'});
   entry={...entry,providerFeeMinor:300,trainerShareMinor:3500,platformShareMinor:7000,allocationStatus:'allocated',allocationEvidence:body.evidence,allocatedBy:'admin-1',allocatedAt:'2026-09-26T11:06:00Z',revision:2};
   return json(r,{entry});
 });
 await page.route('**/api/v1/commerce/admin/revenue/rev-1/payout',async r=>{
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toEqual({expectedRevision:2,evidence:'payout-7788'});
   entry={...entry,payoutStatus:'paid',payoutEvidence:body.evidence,paidBy:'admin-1',payoutPaidAt:'2026-09-26T11:07:00Z',revision:3};
   return json(r,{entry});
 });

 await page.goto('/admin-dashboard/commerce');
 await expect(page.getByText('سجل الإيراد الفعلي وحصص المدربين')).toBeVisible();
 await expect(page.getByText('نسبة السياسة 35%')).toBeVisible();
 await page.getByRole('button',{name:'تسجيل التسوية الفعلية'}).click();
 await answerInputDialogs(page,['300','3500','7000','settlement-7788']);
 await expect(page.getByText('تم تسجيل التسوية الفعلية بدون تقدير آلي للإيراد.')).toBeVisible();
 await expect(page.getByText(/^رسوم المزود .* حصة المدرب .* حصة المنصة/)).toBeVisible();
 await page.getByRole('button',{name:'تسجيل صرف المدرب'}).click();
 await answerInputDialogs(page,['payout-7788']);
 await expect(page.getByText('تم تسجيل صرف حصة المدرب في السجل.')).toBeVisible();
 await expect(page.getByText('الصرف paid', {exact:false})).toBeVisible();
 await page.screenshot({path:'test-results/commerce-revenue-ledger.png',fullPage:true});
});

test('learner receives only a trusted Tap redirect after server-authoritative checkout',async({page})=>{
 await auth(page,student);
 await page.route('**/api/v1/commerce/catalog/payment-options',r=>json(r,{methods:['card'],gatewayMode:'payment_link'}));
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/commerce/checkout/requests',async r=>{
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toMatchObject({productId:'product-course-1',discountCode:'',paymentMethod:'card'});
   expect(body).not.toHaveProperty('amount');
   expect(body).not.toHaveProperty('amountMinor');
   expect(body).not.toHaveProperty('currency');
   return json(r,{request:{
     ...pending,discountId:'',discountCode:'',discountAmountMinor:0,finalAmountMinor:12000,
     gatewayMode:'payment_link',providerCode:'tap',providerSessionId:'chg_test_1',
     providerRedirectUrl:'https://tap.example/pay/chg_test_1',providerSessionStatus:'initiated',
     idempotencyKey:body.idempotencyKey
   }},201);
 });
 await page.goto('/checkout?productId=product-course-1');
 await page.getByRole('button',{name:'متابعة الدفع الآمن'}).click();
 const link=page.getByTestId('payment-provider-redirect');
 await expect(link).toBeVisible();
 await expect(link).toHaveAttribute('href','https://tap.example/pay/chg_test_1');
 await expect(page.getByText('لن يتم منح الوصول من الواجهة.',{exact:false})).toBeVisible();
});

test('admin records a factual full refund and revenue/access reversal state',async({page})=>{
 await auth(page,admin);
 let paid:any={...pending,id:'payment-paid-2',discountId:'',discountCode:'',discountAmountMinor:0,finalAmountMinor:12000,gatewayMode:'payment_link',providerCode:'tap',providerSessionId:'chg-refund-1',providerRedirectUrl:'https://tap.example/pay/1',providerSessionStatus:'initiated',status:'paid',paidAt:'2026-09-26T12:00:00Z',revision:2};
 let entry:any={id:'rev-refund-1',paymentRequestId:'payment-paid-2',productId:'product-course-1',productType:'course',courseId:'course-1',buyerUserId:'student-1',trainerUserId:'trainer-1',revenueSharePercentage:35,grossAmountMinor:12000,discountAmountMinor:0,paidAmountMinor:12000,currency:'SAR',providerFeeMinor:300,trainerShareMinor:4000,platformShareMinor:7700,allocationStatus:'allocated',payoutStatus:'pending',allocationEvidence:'settlement-1',allocatedBy:'admin-1',allocatedAt:'2026-09-26T12:01:00Z',payoutEvidence:'',paidBy:'',payoutPaidAt:null,reversalType:'',reversedAmountMinor:null,reversalReference:'',reversedAt:null,revision:2,createdAt:'2026-09-26T12:00:00Z',updatedAt:'2026-09-26T12:01:00Z'};

 await page.route('**/api/v1/commerce/products?**',r=>json(r,{items:[product],page:1,limit:100,hasMore:false}));
 await page.route('**/api/v1/commerce/entitlements?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/discounts?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/payment-requests?**',r=>json(r,{items:[paid],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/access-codes?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/revenue?**',r=>json(r,{items:[entry],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/payment-requests/payment-paid-2/reversal',async r=>{
   expect(r.request().method()).toBe('PATCH');
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toEqual({expectedRevision:2,reversalType:'refund',providerReference:'re_7788',evidence:'tap dashboard refund 7788'});
   paid={...paid,status:'refunded',revision:3};
   entry={...entry,reversalType:'refund',reversedAmountMinor:12000,reversalReference:'re_7788',reversedAt:'2026-09-26T12:02:00Z',revision:3};
   return json(r,{result:{paymentRequest:paid,reversal:{id:'reverse-1',paymentRequestId:paid.id,reversalType:'refund',amountMinor:12000,currency:'SAR',providerCode:'tap',providerReference:'re_7788',source:'admin_evidence',evidence:body.evidence,occurredAt:null,createdAt:'2026-09-26T12:02:00Z'},duplicate:false}});
 });

 await page.goto('/admin-dashboard/commerce');
 await expect(page.getByText('المدفوعات والانعكاسات الموثقة')).toBeVisible();
 await page.getByRole('button',{name:'تسجيل استرداد كامل'}).click();
 await answerInputDialogs(page,['re_7788','tap dashboard refund 7788']);
 await expect(page.getByText('تم تسجيل الاسترداد الكامل وإلغاء الوصول المرتبط بالدفع.')).toBeVisible();
 await expect(page.getByText('تم عكس البيع: refunded')).toBeVisible();
 await expect(page.getByText(/انعكاس كامل: refund/)).toBeVisible();
 await expect(page.getByRole('button',{name:'تسجيل صرف المدرب'})).toHaveCount(0);
 await page.screenshot({path:'test-results/commerce-payment-refund-reversal.png',fullPage:true});
});



test('admin uses canonical school context for scoped access codes and capped seats without mutating membership',async({page})=>{
 await auth(page,admin);
 await page.setViewportSize({width:1280,height:900});
 const schoolPackage={id:'product-school-1',code:'SCHOOL-PKG',productType:'package',name:'باقة المدرسة',description:'',status:'active',accessMode:'paid',priceMinor:50000,currency:'SAR',courseId:'',isVisible:true,revision:1,package:{id:'package-school-1',productId:'product-school-1',packageKind:'school',seatCapacity:2,validityDays:90,items:[{scopeType:'all',courseId:'',pathId:'',subjectId:'',contentType:''}]},createdAt:'2026-09-28T04:00:00Z',updatedAt:'2026-09-28T04:00:00Z'};
 const schoolEntitlement={id:'school-entitlement-1',subjectType:'school',userId:'',schoolId:'school-1',productId:'product-school-1',sourceType:'admin_manual',sourceId:'',status:'active',grantedByUserId:'admin-1',startsAt:'2026-09-28T04:00:00Z',expiresAt:null,revokedAt:null,revokeReason:'',idempotencyKey:'school-entitlement-key',revision:1,createdAt:'2026-09-28T04:00:00Z',updatedAt:'2026-09-28T04:00:00Z'};
 let orgMutations=0,codeCreates=0,seatCreates=0;
 page.on('request',req=>{if(req.url().includes('/api/v1/schools/')&&req.method()!=='GET')orgMutations++});
 await page.route('**/api/v1/commerce/products?**',r=>json(r,{items:[schoolPackage],page:1,limit:100,hasMore:false}));
 await page.route('**/api/v1/commerce/entitlements?**',r=>json(r,{items:[schoolEntitlement],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/discounts?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/payment-requests?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/access-codes?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/commerce/admin/revenue?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>json(r,{schools:[{id:'school-1',code:'SCH1',name:'مدرسة الإبداع',status:'active'}],pagination:{page:1,limit:100,total:1,totalPages:1}}));
 await page.route('**/api/v1/schools/school-1/classes?**',r=>json(r,{classes:[{id:'class-1',schoolId:'school-1',code:'1A',name:'الأول أ',status:'active'}],pagination:{page:1,limit:100,total:1,totalPages:1}}));
 await page.route('**/api/v1/schools/school-1/roster?**',r=>json(r,{members:[{userId:'student-1',name:'طالب المدرسة',email:'student@school.test',status:'active',roles:['student'],classIds:['class-1']}],pagination:{page:1,limit:20,total:1,totalPages:1}}));
 await page.route('**/api/v1/commerce/admin/access-codes',async r=>{
   expect(r.request().method()).toBe('POST');expect(r.request().headers()['x-csrf-token']).toBe('csrf');
   const body=JSON.parse(r.request().postData()||'{}');
   expect(body).toMatchObject({code:'SCHOOL2026',productId:'product-school-1',schoolId:'school-1',maxUses:2});
   codeCreates++;
   return json(r,{accessCode:{id:'code-school-1',code:body.code,productId:body.productId,schoolId:body.schoolId,status:'active',maxUses:body.maxUses,currentUses:0,startsAt:'2026-09-28T04:00:00Z',expiresAt:body.expiresAt,revision:1,createdAt:'2026-09-28T04:00:00Z',updatedAt:'2026-09-28T04:00:00Z'}},201);
 });
 await page.route('**/api/v1/commerce/admin/school-entitlements/school-entitlement-1/seats**',async r=>{
   if(r.request().method()==='GET')return json(r,{items:[],page:1,limit:50,hasMore:false});
   expect(r.request().method()).toBe('POST');expect(r.request().headers()['x-csrf-token']).toBe('csrf');
   expect(JSON.parse(r.request().postData()||'{}')).toEqual({userId:'student-1'});
   seatCreates++;
   return json(r,{seat:{id:'seat-1',schoolEntitlementId:'school-entitlement-1',userId:'student-1',userEntitlementId:'user-entitlement-1',status:'active',revision:1,revokedAt:null,revokeReason:'',createdAt:'2026-09-28T04:05:00Z',updatedAt:'2026-09-28T04:05:00Z'}},201);
 });

 await page.goto('/admin-dashboard/commerce');
 await expect(page.getByRole('heading',{name:'المنتجات والخصومات وطلبات الدفع'})).toBeVisible();
 await page.getByLabel('كود التفعيل الإداري').fill('SCHOOL2026');
 await page.getByLabel('باقة كود التفعيل').selectOption('product-school-1');
 await page.getByLabel('مدرسة كود التفعيل').selectOption('school-1');
 await page.getByLabel('عدد استخدامات كود التفعيل').fill('2');
 await page.getByLabel('انتهاء كود التفعيل').fill('2026-12-31T18:00');
 await page.getByRole('button',{name:'إنشاء كود تفعيل'}).click();
 await expect.poll(()=>codeCreates).toBe(1);

 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('school-entitlement-1');
 await page.getByLabel('فصل المقعد').selectOption('class-1');
 await page.getByLabel('طالب المقعد').selectOption('student-1');
 await page.getByRole('button',{name:'تخصيص مقعد'}).click();
 await expect.poll(()=>seatCreates).toBe(1);
 expect(orgMutations).toBe(0);
 await page.screenshot({path:'test-results/commerce-school-access-admin.png',fullPage:true});
});


test('transfer details are sent and remain visible in the pending request',async({page})=>{
 await auth(page,student);
 let saved:any=null;
 await page.route('**/api/v1/commerce/checkout/requests/by-key',r=>saved?json(r,{request:saved}):json(r,{message:'not found'},404));
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:saved?[saved]:[],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/commerce/checkout/requests',r=>{
  const body=r.request().postDataJSON();
  expect(body).toMatchObject({productId:product.id,paymentMethod:'transfer',transferSenderName:'طالب تجريبي',transferSenderBank:'بنك الرياض',transferReference:'REF-123',transferReceiptUrl:'https://example.invalid/receipt'});
  saved={...pending,...body,providerCode:'manual_transfer',discountCode:'',status:'pending'};
  return json(r,{request:saved},201);
 });
 await page.goto('/checkout?productId=product-course-1');
 await page.getByLabel('وسيلة الدفع').selectOption('transfer');
 await expect(page.getByText('SA03 8000 0456 6080 1234 5678')).toHaveCount(0);
 await page.getByPlaceholder('اسم صاحب الحساب المحول منه (اختياري)').fill('طالب تجريبي');
 await page.getByLabel('بنك المحوّل').selectOption('بنك الرياض');
 await page.getByPlaceholder('رقم مرجع التحويل أو آخر 4 أرقام من الحساب (اختياري)').fill('REF-123');
 await page.getByPlaceholder('https://...').fill('https://example.invalid/receipt');
 await page.getByRole('button',{name:'تأكيد إرسال طلب التحويل البنكي'}).click();
 await expect(page.getByTestId('payment-request-status')).toContainText('REF-123');
 await page.reload();
 await expect(page.getByTestId('payment-request-status')).toContainText('REF-123');
});

test('checkout recovers a request after the response is lost without a second purchase',async({page})=>{
 await auth(page,student);
 let saved:any=null; let sends=0;
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/commerce/checkout/requests/by-key',r=>saved?json(r,{request:saved}):json(r,{message:'not found'},404));
 await page.route('**/api/v1/commerce/checkout/requests',async r=>{sends++;saved={...pending,idempotencyKey:r.request().postDataJSON().idempotencyKey};await r.abort('failed')});
 await page.goto('/checkout?productId=product-course-1');
 await page.getByRole('button',{name:'إنشاء طلب للمراجعة'}).click();
 await expect.poll(()=>sends).toBe(1);
 await page.reload();
 await expect(page.getByTestId('payment-request-status')).toBeVisible();
 expect(sends).toBe(1);
});


test('checkout offers only server-enabled payment methods',async({page})=>{
 await auth(page,student);
 await page.route('**/api/v1/commerce/catalog/payment-options',r=>json(r,{methods:['transfer'],gatewayMode:'manual_review'}));
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.goto('/checkout?productId=product-course-1');
 await expect(page.getByLabel('وسيلة الدفع')).toHaveValue('transfer');
 await expect(page.getByLabel('وسيلة الدفع').locator('option')).toHaveCount(1);
 await expect(page.getByPlaceholder('اسم صاحب الحساب المحول منه (اختياري)')).toBeVisible();
});


test('checkout refuses an unsafe receipt link before sending',async({page})=>{
 await auth(page,student);
 let sends=0;
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.route('**/api/v1/commerce/checkout/requests',r=>{sends++;return json(r,{},500)});
 await page.goto('/checkout?productId=product-course-1');
 await page.getByLabel('وسيلة الدفع').selectOption('transfer');
 await page.getByPlaceholder('https://...').fill('http://example.invalid/receipt');
 await page.getByRole('button',{name:'تأكيد إرسال طلب التحويل البنكي'}).click();
 await expect(page.getByText('أدخل رابط إيصال صالحًا يبدأ بـ HTTPS دون بيانات دخول.')).toBeVisible();
 expect(sends).toBe(0);
});
test('checkout fails closed when payment options cannot be loaded',async({page})=>{
 await auth(page,student);
 await page.route('**/api/v1/commerce/catalog/payment-options',r=>json(r,{message:'unavailable'},503));
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[],page:1,limit:20,hasMore:false}));
 await page.goto('/checkout?productId=product-course-1');
 await expect(page.getByText('تعذر تحميل وسائل الدفع المتاحة. أعد تحميل الصفحة.')).toBeVisible();
 await expect(page.getByRole('button',{name:'إنشاء طلب للمراجعة'})).toBeDisabled();
});

test('checkout restores paid request status from requestId on Tap paymentReturn without local key',async({page})=>{
 await auth(page,student);
 const paidRequest={...pending,id:'payment-tap-paid',status:'paid',gatewayMode:'payment_link',providerCode:'tap',paidAt:'2026-09-26T11:05:00Z'};
 await page.route('**/api/v1/commerce/catalog/products/product-course-1',r=>json(r,{product}));
 await page.route('**/api/v1/commerce/checkout/requests?**',r=>json(r,{items:[paidRequest],page:1,limit:20,hasMore:false}));
 await page.goto('/checkout?productId=product-course-1&requestId=payment-tap-paid&paymentReturn=1');
 await expect(page.getByText('تم إتمام عملية الدفع وتفعيل اشتراكك بنجاح!')).toBeVisible();
 const statusCard=page.getByTestId('payment-request-status');
 await expect(statusCard).toBeVisible();
 await expect(statusCard).toContainText('تم اعتماد طلب الدفع');
 await expect(statusCard).toContainText('payment-tap-paid');
});

async function seatPanelFixture(page:Page){
 await auth(page,admin);
 const schoolPackage={id:'product-school-1',code:'SCHOOL-PKG',productType:'package',name:'باقة المدرسة الأولى',description:'',status:'active',accessMode:'paid',priceMinor:50000,currency:'SAR',courseId:'',isVisible:true,revision:1,package:{id:'package-school-1',productId:'product-school-1',packageKind:'school',seatCapacity:200,validityDays:90,items:[{scopeType:'all',courseId:'',pathId:'',subjectId:'',contentType:''}]},createdAt:'2026-09-28T04:00:00Z',updatedAt:'2026-09-28T04:00:00Z'};
 const second={...schoolPackage,id:'product-school-2',code:'SCHOOL-PKG-2',name:'باقة المدرسة الثانية'};
 const entitlement={id:'entitlement-a',subjectType:'school',userId:'',schoolId:'school-1',productId:schoolPackage.id,status:'active',revision:1};
 const entitlementB={...entitlement,id:'entitlement-b',productId:second.id};
 let productReads=0,entitlementReads=0;
 await page.route('**/api/v1/commerce/products?**',r=>{productReads++;return json(r,{items:[schoolPackage,second],page:1,limit:100,hasMore:false})});
 await page.route('**/api/v1/commerce/entitlements?**',r=>{entitlementReads++;return json(r,{items:[entitlement,entitlementB],page:1,limit:50,hasMore:false})});
 for(const path of ['discounts','payment-requests','access-codes','revenue'])await page.route('**/api/v1/commerce/admin/'+path+'?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 await page.route('**/api/v1/schools?page=1&limit=100&status=active',r=>json(r,{schools:[{id:'school-1',code:'SCH1',name:'مدرسة الإبداع',status:'active'}],pagination:{page:1,limit:100,total:1,totalPages:1}}));
 await page.route('**/api/v1/schools/school-1/classes?**',r=>json(r,{classes:[{id:'class-1',schoolId:'school-1',code:'1A',name:'الأول أ',status:'active'}],pagination:{page:1,limit:100,total:1,totalPages:1}}));
 const rosterReads:{page:number;limit:number;search:string;classId:string}[]=[];
 await page.route('**/api/v1/schools/school-1/roster?**',r=>{
  const q=new URL(r.request().url()).searchParams,n=Number(q.get('page')),limit=Number(q.get('limit')),search=q.get('search')||'',classId=q.get('classId')||'';
  rosterReads.push({page:n,limit,search,classId});
  const rows=Array.from({length:130},(_,i)=>({userId:'student-'+(i+1),name:'طالب مدرسة '+(i+1),email:'test-'+(i+1)+'@example.invalid',status:'active',roles:['student'],classIds:['class-1']})).filter(x=>x.name.includes(search));
  return json(r,{members:rows.slice((n-1)*limit,n*limit),pagination:{page:n,limit,total:rows.length,totalPages:Math.ceil(rows.length/limit)}});
 });
 const seatReads:{entitlement:string;page:number;limit:number}[]=[];const seatWrites:{entitlement:string;body:unknown}[]=[];
 let seats=Array.from({length:52},(_,i)=>({id:'seat-'+(i+1),schoolEntitlementId:entitlement.id,userId:'existing-'+(i+1),userName:'اسم مقعد '+(i+1),userEntitlementId:'user-grant-'+(i+1),status:'active',revision:1,revokedAt:null,revokeReason:'',createdAt:'2026-09-28T04:05:00Z',updatedAt:'2026-09-28T04:05:00Z'}));
 for(const e of [entitlement,entitlementB])await page.route('**/api/v1/commerce/admin/school-entitlements/'+e.id+'/seats**',r=>{
  if(r.request().method()==='POST'){seatWrites.push({entitlement:e.id,body:r.request().postDataJSON()});const created={...seats[0],id:'new-seat',schoolEntitlementId:e.id,userId:'student-121',userName:'طالب مدرسة 121'};seats=[created,...seats];return json(r,{seat:created},201)}
  const q=new URL(r.request().url()).searchParams,n=Number(q.get('page')),limit=Number(q.get('limit'));seatReads.push({entitlement:e.id,page:n,limit});const items=seats.filter(s=>s.schoolEntitlementId===e.id);return json(r,{items:items.slice((n-1)*limit,n*limit),page:n,limit,hasMore:items.length>n*limit});
 });
 return {rosterReads,seatReads,seatWrites,get productReads(){return productReads},get entitlementReads(){return entitlementReads}};
}

test('school seats page server-bounded records and reach student beyond first hundred by name',async({page})=>{
 const f=await seatPanelFixture(page);
 await page.goto('/admin-dashboard/commerce');
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-a');
 await expect(page.getByText('اسم مقعد 50',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'الصفحة التالية للمقاعد'}).click();
 await expect(page.getByText('اسم مقعد 52',{exact:true})).toBeVisible();
 await expect(page.getByText('اسم مقعد 50',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'الصفحة التالية للمقاعد'})).toBeDisabled();
 await page.getByLabel('فصل المقعد').selectOption('class-1');
 await page.getByLabel('بحث عن طالب للمقعد').fill('طالب مدرسة 121');
 await page.getByLabel('طالب المقعد').selectOption('student-121');
 expect(f.rosterReads.every(r=>r.limit===20&&r.classId==='class-1')).toBe(true);
 await expect(page.getByText(/الطالب المحدد: طالب مدرسة 121/)).toBeVisible();
 const productsBefore=f.productReads;
 await page.getByRole('button',{name:'تخصيص مقعد'}).click();
 await expect.poll(()=>f.seatWrites.length).toBe(1);
 expect(f.seatWrites[0]).toEqual({entitlement:'entitlement-a',body:{userId:'student-121'}});
 await expect(page.getByRole('region',{name:'المقاعد المخصصة'}).getByText('طالب مدرسة 121',{exact:true})).toBeVisible();
 await expect(page.getByText('اسم مقعد 52',{exact:true})).toHaveCount(0);
 expect(f.seatReads.at(-1)).toEqual({entitlement:'entitlement-a',page:1,limit:50});
 expect(f.productReads).toBe(productsBefore);
});

test('switching between entitlements of same school during CSRF never assigns the previous seat target',async({page})=>{
 const f=await seatPanelFixture(page);
 let csrfSent=false;let release!:()=>void;const held=new Promise<void>(r=>release=r);
 await page.route('**/api/v1/auth/csrf',async r=>{csrfSent=true;await held;try{return await json(r,{csrfToken:'csrf'})}catch{return}});
 await page.goto('/admin-dashboard/commerce');
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-a');
 await page.getByLabel('فصل المقعد').selectOption('class-1');
 await page.getByLabel('طالب المقعد').selectOption('student-1');
 await page.getByRole('button',{name:'تخصيص مقعد'}).click();
 await expect.poll(()=>csrfSent).toBe(true);
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-b');
 try{
  release();await expect(page.getByLabel('طالب المقعد')).toHaveValue('');
  await expect(page.getByRole('button',{name:'تخصيص مقعد'})).toBeDisabled();
  await expect(page.getByText('اسم مقعد 1',{exact:true})).toHaveCount(0);
  await page.waitForTimeout(100);
  expect(f.seatWrites).toHaveLength(0);
 }finally{release()}
});

test('seats stay locked when the parent grant list changes during CSRF verification',async({page})=>{
 const f=await seatPanelFixture(page);
 let csrfSent=false;let releaseCsrf!:()=>void;const csrfHold=new Promise<void>(r=>releaseCsrf=r);
 await page.route('**/api/v1/auth/csrf',async r=>{csrfSent=true;await csrfHold;try{return await json(r,{csrfToken:'csrf'})}catch{return}});
 await page.goto('/admin-dashboard/commerce');
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-a');
 await page.getByLabel('فصل المقعد').selectOption('class-1');
 await page.getByLabel('طالب المقعد').selectOption('student-1');
 await page.getByRole('button',{name:'تخصيص مقعد'}).click();
 await expect.poll(()=>csrfSent).toBe(true);
 let refreshing=false;let releaseRefresh!:()=>void;const held=new Promise<void>(r=>releaseRefresh=r);
 await page.route('**/api/v1/commerce/entitlements?**',async r=>{refreshing=true;await held;try{return await r.fallback()}catch{return}});
 try{
  await page.getByRole('button',{name:'تحديث',exact:true}).click();
  await expect.poll(()=>refreshing).toBe(true);
  releaseCsrf();
  await expect(page.getByRole('button',{name:'تخصيص مقعد'})).toBeDisabled();
  await expect(page.getByText(/تغيّرت قائمة المنح أثناء التحقق/)).toBeVisible();
  expect(f.seatWrites).toHaveLength(0);
  releaseRefresh();
 }finally{releaseCsrf();releaseRefresh()}
});

test('a malformed seat name is a retryable directory error rather than a page crash',async({page})=>{
 await seatPanelFixture(page);
 await page.route('**/api/v1/commerce/admin/school-entitlements/entitlement-a/seats**',r=>json(r,{items:[{id:'bad-seat',schoolEntitlementId:'entitlement-a',userId:'student-1',userName:123,userEntitlementId:'grant-1',status:'active',revision:1,createdAt:'2026-09-28T04:05:00Z'}],page:1,limit:50,hasMore:false}));
 await page.goto('/admin-dashboard/commerce');
 await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-a');
 await expect(page.getByRole('region',{name:'المقاعد المخصصة'}).getByRole('alert')).toContainText('تعذر التحقق من قائمة المقاعد');
 await expect(page.getByRole('heading',{name:'المنتجات والخصومات وطلبات الدفع'})).toBeVisible();
});

test('school seat grants are independently scoped and paged beyond the recent global grant list',async({page})=>{
  const f=await seatPanelFixture(page);
  const directoryReads:Array<{page:number;limit:number;search:string}>=[];
  const grantReads:Array<{page:number;limit:number;school:string}>=[];
  await page.route('**/api/v1/schools?**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(q.get('limit')!=='20')return r.fallback();
    const n=Number(q.get('page')),search=q.get('search')||'';
    directoryReads.push({page:n,limit:20,search});
    expect(q.get('status')).toBe('active');
    const schools=search==='الإبداع'?[{id:'school-1',code:'SCH1',name:'مدرسة الإبداع',status:'active'}]:[];
    return json(r,{schools,pagination:{page:n,limit:20,total:schools.length,totalPages:schools.length?1:0}});
  });
  await page.route('**/api/v1/commerce/entitlements?**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(!q.has('subjectType'))return json(r,{items:[{id:'entitlement-a',subjectType:'school',schoolId:'school-1',userId:'',productId:'product-school-1',status:'active',revision:1,startsAt:'2020-01-01T00:00:00Z',expiresAt:null}],page:1,limit:50,hasMore:true});
    expect(q.get('subjectType')).toBe('school');
    const n=Number(q.get('page')),school=q.get('subjectId')||'';
    grantReads.push({page:n,limit:Number(q.get('limit')),school});
    expect(school).toBe('school-1');
    const rows=n===1?Array.from({length:20},(_,i)=>({id:'older-inactive-'+i,subjectType:'school',schoolId:school,userId:'',productId:'product-school-1',status:'revoked',revision:1,startsAt:'2020-01-01T00:00:00Z',expiresAt:null})):
      [{id:'entitlement-b',subjectType:'school',schoolId:school,userId:'',productId:'product-school-2',status:'active',revision:1,startsAt:'2020-01-01T00:00:00Z',expiresAt:null}];
    return json(r,{items:rows,page:n,limit:20,hasMore:n===1});
  });
  await page.goto('/admin-dashboard/commerce');
  await expect(page.getByLabel('منحة المدرسة للمقاعد')).toBeVisible();
  await expect(page.getByLabel('منحة المدرسة للمقاعد').locator('option[value=entitlement-b]')).toHaveCount(0);
  expect(directoryReads).toHaveLength(0);expect(grantReads).toHaveLength(0);
  await page.getByRole('button',{name:'البحث في منح مدرسة محددة'}).click();
  await page.getByLabel('بحث المدرسة الممنوحة').fill('الإبداع');
  await page.getByRole('button',{name:'بحث المدارس الممنوحة'}).click();
  await page.getByRole('button',{name:'مدرسة الإبداع (SCH1)'}).click();
  await expect(page.getByText('لا توجد منح نشطة في هذه الصفحة.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'الصفحة التالية للمنح'}).click();
  await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-b');
  await expect(page.getByLabel('فصل المقعد')).toBeVisible();
  expect(grantReads).toEqual([{page:1,limit:20,school:'school-1'},{page:2,limit:20,school:'school-1'}]);
  expect(directoryReads.at(-1)).toEqual({page:1,limit:20,search:'الإبداع'});
  expect(f.seatWrites).toHaveLength(0);
});

test('scoped school grant directory rejects a mismatched school response and retries only that page',async({page})=>{
  const f=await seatPanelFixture(page);
  await page.route('**/api/v1/schools?**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(q.get('limit')!=='20')return r.fallback();
    return json(r,{schools:[{id:'school-1',name:'مدرسة الإبداع',code:'SCH1',status:'active'}],pagination:{page:1,limit:20,total:1,totalPages:1}});
  });
  const scopedReads:string[]=[];
  await page.route('**/api/v1/commerce/entitlements?**',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(!q.has('subjectType'))return r.fallback();
    scopedReads.push(r.request().url());
    const row={id:'entitlement-a',subjectType:'school',schoolId:scopedReads.length===1?'foreign-school':'school-1',userId:'',productId:'product-school-1',status:'active',revision:1,startsAt:'2020-01-01T00:00:00Z',expiresAt:null};
    return json(r,{items:[row],page:1,limit:20,hasMore:false});
  });
  await page.goto('/admin-dashboard/commerce');
  await page.getByRole('button',{name:'البحث في منح مدرسة محددة'}).click();
  await page.getByRole('button',{name:'مدرسة الإبداع (SCH1)'}).click();
  await expect(page.getByRole('region',{name:'مقاعد المدارس المحدودة'}).getByRole('alert')).toContainText('تعذر التحقق من منح المدرسة.');
  await expect(page.getByLabel('منحة المدرسة للمقاعد')).toBeDisabled();
  expect(f.seatReads).toHaveLength(0);
  await page.getByRole('button',{name:'إعادة تحميل منح المدرسة'}).click();
  await page.getByLabel('منحة المدرسة للمقاعد').selectOption('entitlement-a');
  await expect(page.getByLabel('فصل المقعد')).toBeVisible();
  expect(scopedReads).toHaveLength(2);
  expect(scopedReads[0]).toEqual(scopedReads[1]);
  expect(f.seatWrites).toHaveLength(0);
});
