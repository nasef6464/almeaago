import fs from 'node:fs';
import http from 'node:http';
import pg from '/home/hatch/workspace/tools/almeaa-stack/node_modules/pg/lib/index.js';
import { launch, newPage, BASE, sleep, login } from './lib.mjs';

const API='http://127.0.0.1:8080';
const PASS='Almeaa@2026';
const stamp=Date.now().toString(36);
const out={stamp,steps:[]};
const step=(name,ok,detail='')=>{out.steps.push({name,ok:!!ok,detail:String(detail).slice(0,400)});console.log(`${ok?'PASS':'FAIL'} ${name} ${String(detail).slice(0,220)}`);};
let providerCalls=0;
const fake=http.createServer((req,res)=>{
  let body='';req.on('data',c=>body+=c);req.on('end',()=>{
    providerCalls++;
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({response:'شرح وهمي محلي للكسور: قسّم الكل إلى أجزاء متساوية.',prompt_eval_count:3,eval_count:4}));
  });
});
await new Promise(r=>fake.listen(19111,'127.0.0.1',r));

const env=Object.fromEntries(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/stack.env','utf8').split(/\n/).filter(x=>x.includes('=')).map(x=>{const i=x.indexOf('=');return[x.slice(0,i),x.slice(i+1)];}));
const db=new pg.Client({connectionString:env.DATABASE_URL});
await db.connect();
const part1=JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-main-part1.json','utf8'));
const schoolId=part1.ids.school1, studentId=part1.ids.stuTarget, independentId=part1.ids.independent;
const beforeProvider=(await db.query(`SELECT enabled,model,priority,max_output_tokens FROM ai_provider_settings WHERE provider='ollama'`)).rows[0];
const beforeQuota=(await db.query(`SELECT token_limit,tokens_used FROM ai_school_quotas WHERE school_id=$1`,[schoolId])).rows[0]||null;
async function session(email){
  const jar=new Map();
  const call=async(method,path,body,csrf)=>{
    const r=await fetch(API+path,{method,headers:{'Content-Type':'application/json',...(csrf?{'X-CSRF-Token':csrf}:{}),...(jar.size?{Cookie:[...jar].map(([k,v])=>`${k}=${v}`).join('; ')}:{})},body:body?JSON.stringify(body):undefined});
    for(const x of r.headers.getSetCookie?.()||[]){const[kv]=x.split(';');const i=kv.indexOf('=');jar.set(kv.slice(0,i),kv.slice(i+1));}
    const text=await r.text();let json=null;try{json=JSON.parse(text);}catch{}
    return{status:r.status,json,text:text.slice(0,500)};
  };
  const loginRes=await call('POST','/api/v1/auth/login',{email,password:PASS});
  const csrfRes=await call('GET','/api/v1/auth/csrf');
  return{call,csrf:csrfRes.json?.csrfToken||loginRes.json?.csrfToken,loginStatus:loginRes.status};
}
try{
  await db.query(`UPDATE ai_provider_settings SET enabled=(provider='ollama'),model=CASE WHEN provider='ollama' THEN 'fake-local' ELSE model END,priority=CASE WHEN provider='ollama' THEN 1 ELSE priority END,max_output_tokens=CASE WHEN provider='ollama' THEN 450 ELSE max_output_tokens END`);
  await db.query(`INSERT INTO ai_school_quotas(school_id,token_limit,tokens_used) VALUES($1,649,0) ON CONFLICT(school_id) DO UPDATE SET token_limit=649,tokens_used=0`,[schoolId]);
  const student=await session(part1.emails.stuTarget);
  step('login school student',student.loginStatus===200,student.loginStatus);
  const requestId=`ai-acct-${stamp}-1`;
  const first=await student.call('POST','/api/v1/ai/chat',{requestId,message:'اشرح الكسور'},student.csrf);
  step('fake provider success recorded usage',first.status===200&&first.json?.provider==='ollama'&&first.json?.usage?.schoolTokensRemaining===642,`${first.status} ${JSON.stringify(first.json?.usage||{})}`);
  step('provider called once',providerCalls===1,providerCalls);
  const duplicate=await student.call('POST','/api/v1/ai/chat',{requestId,message:'اشرح الكسور'},student.csrf);
  step('duplicate request same response no provider call',duplicate.status===200&&duplicate.json?.text===first.json?.text&&providerCalls===1,`${duplicate.status} calls=${providerCalls}`);
  const blocked=await student.call('POST','/api/v1/ai/chat',{requestId:`ai-acct-${stamp}-2`,message:'اشرح الكسور'},student.csrf);
  step('school quota blocks before provider',blocked.status===200&&blocked.json?.usedFallback===true&&blocked.json?.usage?.blockedScope==='school'&&providerCalls===1,`${blocked.status} ${JSON.stringify(blocked.json?.usage||{})} calls=${providerCalls}`);
  const rows=await db.query(`SELECT status,count(*)::int n,COALESCE(sum(total_tokens),0)::int tokens FROM ai_interactions WHERE user_id=$1 AND idempotency_key LIKE $2 GROUP BY status ORDER BY status`,[studentId,`ai-acct-${stamp}-%`]);
  step('db one success one blocked fallback tokens once',rows.rows.length===2&&rows.rows.find(r=>r.status==='success')?.tokens===7,JSON.stringify(rows.rows));
  const quota=await db.query(`SELECT tokens_used FROM ai_school_quotas WHERE school_id=$1`,[schoolId]);
  step('school quota used exactly actual tokens',Number(quota.rows[0].tokens_used)===7,quota.rows[0].tokens_used);
  const independent=await session(part1.emails.independent);
  const ind=await independent.call('POST','/api/v1/ai/chat',{requestId:`ai-acct-${stamp}-ind`,message:'اشرح الكسور'},independent.csrf);
  step('independent student isolated from school quota',ind.status===200&&ind.json?.provider==='ollama'&&ind.json?.usage?.schoolTokensRemaining===undefined,`${ind.status} ${JSON.stringify(ind.json?.usage||{})}`);
  step('provider second call only independent',providerCalls===2,providerCalls);

  const browser=await launch();
  try{
    const {page}=await newPage(browser,'ai-accounting');
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    await page.goto(BASE+'/login',{waitUntil:'domcontentloaded'});await sleep(1500);
    await page.locator('input[placeholder*="example.com"]').first().fill(part1.emails.stuTarget);
    await page.locator('input[type=password]').first().fill(PASS);
    await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).last().click();await sleep(3000);
    await page.goto(BASE+'/dashboard',{waitUntil:'domcontentloaded'});await sleep(2500);
    const open=page.getByRole('button',{name:/المساعد الذكي/}).last();
    if(await open.count()) await open.click();
    await sleep(800);
    const input=page.getByLabel('سؤالك');
    await input.fill('اشرح الكسور');
    await page.getByRole('button',{name:'إرسال السؤال'}).click();
    await sleep(3000);
    const text=await page.locator('body').innerText();
    step('UI shows honest remaining usage',text.includes('طلبات المساعد المتبقية اليوم')&&text.includes('رصيد مدرستك المتبقي'),text.slice(-600).replace(/\n/g,' '));
    step('UI quota blocked without provider call',providerCalls===2,`calls=${providerCalls}`);
    step('UI no page errors',errors.length===0,errors.join(';'));
    await page.screenshot({path:'/home/hatch/workspace/tools/almeaa-stack/journey/shots/ai-accounting-2026-12-14.png'});
  }finally{await browser.close();}
}finally{
  await db.query(`UPDATE ai_provider_settings SET enabled=$1,model=$2,priority=$3,max_output_tokens=$4 WHERE provider='ollama'`,[beforeProvider.enabled,beforeProvider.model,beforeProvider.priority,beforeProvider.max_output_tokens]);
  await db.query(`UPDATE ai_provider_settings SET enabled=false WHERE provider<>'ollama'`);
  if(beforeQuota) await db.query(`UPDATE ai_school_quotas SET token_limit=$2,tokens_used=$3 WHERE school_id=$1`,[schoolId,beforeQuota.token_limit,beforeQuota.tokens_used]);
  else await db.query(`DELETE FROM ai_school_quotas WHERE school_id=$1`,[schoolId]);
  await db.end();
  fake.close();
}
out.passed=out.steps.filter(s=>s.ok).length;out.total=out.steps.length;out.providerCalls=providerCalls;
fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/ai-accounting-2026-12-14.json',JSON.stringify(out,null,2));
console.log(`TOTAL ${out.passed}/${out.total}`);
if(out.passed!==out.total)process.exit(1);
