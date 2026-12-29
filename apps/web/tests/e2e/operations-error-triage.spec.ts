import{expect,test,type Page,type Route}from'@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const student={id:'student-1',email:'student@example.com',name:'سارة',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};

function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})}
async function auth(page:Page,user:typeof admin|typeof student){await page.route('**/api/v1/auth/me',route=>json(route,{user}))}

test('error triage displays sampled groups, empty and unavailable states without audit-filter reload',async({page})=>{
 await auth(page,admin);
 await page.route('**/api/v1/operations/readiness',route=>json(route,{
  checkedAt:'2026-09-27T08:30:00Z',status:'ready_with_notes',
  dependencies:{postgres:true,redis:true},
  integrations:[
   {id:'r2',configured:true,required:false,detail:'Cloudflare R2 media storage'},
   {id:'tap',configured:false,required:false,detail:'Tap payment provider'},
  ],
  counts:{notificationPending:2,notificationRetrying:1,notificationFailed:0,auditBlocked24h:1,auditFailed24h:0,liveClassrooms:2,enabledAiProviders:1},
  releaseIdentity:{environment:'staging',commitSha:'abc123def456',deploymentProvider:'render',proof:'declared',detail:'Runtime declares an exact release SHA; external deployment verification is still required before certification.'},
  releaseEvidence:[
   {id:'release_identity',status:'declared',detail:'Runtime declares an exact release SHA; external deployment verification is still required before certification.'},
   {id:'observability',status:'configured_not_verified',detail:'Observability export is configured, but live event/trace ingestion and alert routing still require external verification.'},
   {id:'backup_restore',status:'external_proof_required',detail:'A dated isolated restore drill with measured RPO/RTO is not recorded by the application.'},
   {id:'performance_load',status:'external_proof_required',detail:'Production-equivalent performance evidence is external.'},
   {id:'governance',status:'external_proof_required',detail:'Repository protection requires external evidence.'},
  ],
  releaseDecision:'internal_ready_external_evidence_pending',
  backupRestoreProof:'external_proof_required',
  backupRestoreDetail:'The application records no verified backup/restore drill yet; deployment infrastructure must supply dated restore evidence.',
 }));
 let auditUnavailable=false;
 await page.route('**/api/v1/operations/audit?**',route=>auditUnavailable?json(route,{message:'Audit unavailable'},503):json(route,{
  items:[{id:'audit-1',actorUserId:'admin-1',actorName:'مدير المنصة',action:'commerce.payment.reversal',resourceType:'payment_request',resourceId:'pay-1',status:'success',metadata:{source:'provider_webhook'},createdAt:'2026-09-27T08:00:00Z'}],
  page:1,limit:50,total:1,hasMore:false,blockedCount24h:1,failedCount24h:0,
 }));


 let obsRequests=0;
 let state:'populated'|'empty'|'unavailable'='populated';
 await page.route('**/api/v1/operations/observability',route=>{
  obsRequests++;
  if(state==='unavailable')return json(route,{message:'unavailable'},503);
  return json(route,{checkedAt:'2026-09-27T08:30:00Z',uptimeSeconds:100,
   http:{totalRequests:10,inFlight:0,status2xx:5,status4xx:3,status5xx:2,errorRatePercent:20,avgMs:10,p50Ms:8,p95Ms:20,p99Ms:20,recentErrors:[],
    errorTriage:{sampleCount:10,capacity:512,oldestAt:'2026-09-27T08:20:00Z',newestAt:'2026-09-27T08:30:00Z',
       clientResponses:state==='empty'?0:2,rateLimitedResponses:state==='empty'?0:1,serverResponses:state==='empty'?0:2,omittedGroups:0,
       groups:state==='empty'?[]:[{method:'GET',path:'/items/{id}',status:503,count:2,latestAt:'2026-09-27T08:30:00Z'}]}},
   runtime:{goroutines:10,allocMb:20},dependencies:{postgres:true,redis:true},countsAvailable:!auditUnavailable,sentryConfigured:false,otelConfigured:false});
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/admin-dashboard/operations');
 const panel=page.getByTestId('operations-error-triage');
 await expect(panel).toContainText('503 GET /items/{id}');
 await expect(panel).toContainText('التكرار: 2');
 await expect(panel).toContainText('10 / 512');
 const beforeFilter=obsRequests;
 expect(beforeFilter).toBeGreaterThan(0);
 await page.getByLabel('حالة التدقيق').selectOption('failed');
 await expect(panel).toContainText('503 GET /items/{id}');
 expect(obsRequests).toBe(beforeFilter);
 auditUnavailable=true;
 await page.getByRole('button',{name:'تحديث',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('Audit unavailable');
 await expect(panel).toContainText('503 GET /items/{id}');
 await expect(page.getByTestId('operations-observability')).toContainText('تعذر تحميل عدادات قاعدة البيانات');
 await expect(page.getByTestId('release-evidence')).toHaveCount(0);
 auditUnavailable=false;
 state='empty'; await page.getByRole('button',{name:'تحديث',exact:true}).click();
 await expect(panel).toContainText('لم تظهر استجابات 4xx أو 5xx في هذه العينة فقط.');
 state='unavailable'; await page.getByRole('button',{name:'تحديث',exact:true}).click();
 await expect(panel).toContainText('بيانات تجميع الأخطاء غير متاحة');
 await expect(panel).not.toContainText('لم تظهر استجابات');
});
