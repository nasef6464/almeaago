import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { expect, test, type Route } from '@playwright/test';

const admin={id:'admin-1',email:'admin@example.com',name:'مدير المنصة',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
function json(route:Route,body:unknown,status=200){return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
const taxonomy={
  paths:[{id:'path-1',code:'TAH',name:'التحصيلي',description:'',sortOrder:1}],
  subjects:[{id:'subject-1',pathId:'path-1',code:'MTH',name:'الرياضيات',sortOrder:1}],
  skills:[
    {id:'skill-1',subjectId:'subject-1',code:'ALG',name:'الجبر',description:'العمليات الجبرية',kind:'main',sortOrder:1},
    {id:'skill-2',subjectId:'subject-1',parentSkillId:'skill-1',code:'ALG-LIN',name:'المعادلات الخطية',description:'حل المعادلات',kind:'sub',sortOrder:2},
  ],
};
const adminTaxonomy={...taxonomy,snapshot:'TAX-SNAPSHOT-TEST-1',levels:[],paths:taxonomy.paths.map((p)=>({...p,status:'active'})),subjects:taxonomy.subjects.map((s)=>({...s,status:'active'})),skills:taxonomy.skills.map((s)=>({...s,status:'active'}))};
const collection={id:'col-1',pathId:'path-1',subjectId:'subject-1',name:'بنك الجبر',description:'أسئلة أساسية',color:'blue',showPractice:true,showSkills:false,showExams:false,showMocks:false,sortOrder:1};


function pdf():Buffer{
 const stream='BT\n/F1 12 Tf\n24 205 Td (Q1: What is 2 + 3?) Tj\n0 -16 Td (A 5) Tj\n0 -16 Td (B 6) Tj\nET\n';
 const objects=['1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n','2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n','3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 240] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n','4 0 obj\n<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream\nendobj\n','5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'];
 let document='%PDF-1.4\n'; const offsets:number[]=[];
 for(const obj of objects){offsets.push(Buffer.byteLength(document));document+=obj;}
 const xref=Buffer.byteLength(document); document+='xref\n0 6\n0000000000 65535 f \n';
 for(const o of offsets)document+=String(o).padStart(10,'0')+' 00000 n \n';
 return Buffer.from(document+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}

test('book packet and returned suggestion are local review only; rejects wrong source',async({page})=>{
 test.setTimeout(90_000);
 await page.route('**/api/v1/auth/me',r=>json(r,{user:admin}));
 await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
 await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>json(r,taxonomy));
 await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>json(r,adminTaxonomy));
 await page.route('**/api/v1/questions/coverage?**',r=>json(r,{questionsTotal:0,approved:0,pendingReview:0,unlinked:0,mainSkillCoverage:0,subSkillCoverage:0,skills:[],skillPage:1,skillLimit:50,skillsHasMore:false}));
 await page.route('**/api/v1/questions/collections?**',r=>json(r,{items:[collection]}));
 await page.route('**/api/v1/questions?**',r=>json(r,{items:[],page:1,limit:50,hasMore:false}));
 const writes:string[]=[];page.on('request',r=>{if(r.method()==='POST'&&/media\/uploads|questions\/import/.test(r.url()))writes.push(r.url());});
 await page.goto('/admin-dashboard/questions',{waitUntil:'domcontentloaded'});
 await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
 await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
 await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
 await page.getByRole('button',{name:'مصنع الكتب'}).click();
 const source=pdf();
 await page.getByLabel('اختيار ملف كتاب PDF').setInputFiles({name:'synthetic.pdf',mimeType:'application/pdf',buffer:source});
 await expect(page.getByTestId('book-analysis-summary')).toContainText('1 مرشح');
 const panel=page.getByRole('region',{name:'مساعد مراجعة النص المحلي'});
 const button=panel.getByRole('button',{name:'تنزيل حزمة المرشح النصي'});
 await expect(button).toBeDisabled();
 await panel.getByLabel('المرشح').selectOption({index:1});
 await panel.getByLabel('أؤكد أن لدي الإذن بتحليل هذا النص محليًا، مع مراجعة حقوق النشر قبل الاستيراد.').check();
 const [download]=await Promise.all([page.waitForEvent('download'),button.click()]);
 const packet=JSON.parse(await readFile((await download.path())!,'utf8'));
 expect(packet.sourcePdfSha256).toBe(createHash('sha256').update(source).digest('hex'));
 expect(packet.unknown).toEqual({printedPageNumber:null,printedQuestionNumber:null,correctOptionIndex:null});
 expect(packet.spans.map((s:{text:string})=>s.text)).toEqual(['Q1: What is 2 + 3?','A 5','B 6']);
 const suggestion={schemaVersion:1,kind:'almeaa-book-suggestion/v1',packetId:packet.packetId,sourcePdfSha256:packet.sourcePdfSha256,taxonomySnapshot:packet.scope.taxonomySnapshot,model:'qwen2.5:7b',modelDigest:'a'.repeat(64),suggestion:{status:'suggested',stemSpanIds:[packet.spans[0].id],optionSpanIds:[[packet.spans[1].id],[packet.spans[2].id]],skillCode:'ALG'}};
 const input=panel.getByLabel('فتح ملف suggestions.json للمراجعة فقط');
 await input.setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...suggestion,sourcePdfSha256:'b'.repeat(64)}))});
 await expect(panel.getByRole('alert')).toContainText('تعذر مطابقة');
 await input.setInputFiles({name:'suggestions.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(suggestion))});
 await expect(panel.getByText('اقتراح للمراجعة فقط — الإجابة غير معروفة')).toBeVisible();
 await expect(panel.getByText('المهارة المقترحة: ALG')).toBeVisible();
 expect(writes).toEqual([]);
});
