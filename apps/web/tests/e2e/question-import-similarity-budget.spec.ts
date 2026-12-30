import { expect, test, type Page, type Route } from '@playwright/test';
const admin={id:'similarity-admin',name:'مدير اختبار',email:'similarity@school.test',status:'active',emailVerified:true,role:'admin',roles:['admin']};
const taxonomy={paths:[{id:'path-1',code:'SYNTH',name:'مسار تجريبي'}],subjects:[{id:'subject-1',pathId:'path-1',code:'M1',name:'مادة أولى'},{id:'subject-2',pathId:'path-1',code:'M2',name:'مادة أخرى'}],skills:[]};
const reply=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
async function setup(page:Page){
  await page.route('**/api/v1/**',r=>reply(r,{},404));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/admin/users?**',r=>reply(r,{users:[],pagination:{page:1,limit:20,total:0,totalPages:0}}));
  await page.route('**/api/v1/taxonomy/bootstrap?phase=full',r=>reply(r,taxonomy));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>reply(r,{...taxonomy,snapshot:'TAX-SYNTH',levels:[]}));
  await page.route('**/api/v1/questions?**',r=>reply(r,{items:[],page:1,limit:50,hasMore:false}));
  await page.goto('/admin-dashboard/questions');
  await page.getByRole('tab',{name:'مصنع الأسئلة'}).click();
  await page.getByRole('button',{name:'الاستيراد الجماعي'}).click();
  await page.getByLabel('مسار فلتر الأسئلة').selectOption('path-1');
  await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-1');
  await page.getByLabel('عناصر الدفعة بصيغة JSON').fill(JSON.stringify([{questionCode:'SYNTH-DH',version:{sourceMeta:{dhash:'0000000000000000'}}}]));
}
function sample(offset:number,hasMore=true){
  const items=Array.from({length:100},(_,i)=>({questionId:'synthetic-'+(offset+i),questionCode:'SYNTH-'+(offset+i),dhash:'ffffffffffffffff'}));
  return {items,totalQuestions:700,withDHashCount:650,missingDHashCount:50,scannedCount:offset+items.length,hasMore,nextOffset:offset+items.length};
}

test('T5d one visual similarity scan at a time, partial sample disclosed at five pages',async({page})=>{
  const calls:number[]=[];let release!:()=>void;const held=new Promise<void>(r=>release=r);
  await setup(page);
  await page.route('**/api/v1/questions/import-similarity-candidates?**',async r=>{
    const query=new URL(r.request().url()).searchParams,offset=Number(query.get('offset')||0);
    expect(query.get('limit')).toBe('100');calls.push(offset);
    if(offset===0)await held;
    return reply(r,sample(offset));
  });
  const check=page.getByTestId('check-bank-similarity-btn');
  try{
    await check.click();await expect.poll(()=>calls.length).toBe(1);
    await expect(check).toBeDisabled();
  }finally{release()}
  await expect(page.getByText(/فحص جزئي.*500.*650/)).toBeVisible();
  expect(calls).toEqual([0,100,200,300,400]);
});

test('T5d changing the subject cancels remaining pages of the previous visual scan',async({page})=>{
  const calls:string[]=[];let release!:()=>void;const held=new Promise<void>(r=>release=r);
  await setup(page);
  await page.route('**/api/v1/questions/import-similarity-candidates?**',async r=>{
    const query=new URL(r.request().url()).searchParams,subject=query.get('subjectId'),offset=Number(query.get('offset')||0);
    calls.push(subject+':'+offset);
    if(offset===0)await held;
    try {await reply(r,sample(offset));} catch { /* canceled navigation */ }
  });
  try{
    await page.getByTestId('check-bank-similarity-btn').click();
    await expect.poll(()=>calls.length).toBe(1);
    await page.getByLabel('مادة فلتر الأسئلة').selectOption('subject-2');
    await expect(page.getByLabel('عناصر الدفعة بصيغة JSON')).toHaveValue('[]');
  }finally{release();}
  await page.waitForTimeout(400);
  expect(calls).toEqual(['subject-1:0']);
});
