import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

if (process.env.E2E_ISOLATED_STACK !== '1') throw new Error('Use a disposable isolated stack only');
const loopback = (name) => {
  const value = new URL(process.env[name] || '');
  if (!['127.0.0.1','localhost','::1'].includes(value.hostname)) throw new Error(name + ' must be loopback');
  return value;
};
const web = loopback('G2_WEB_URL');
loopback('G2_API_URL');
const db = loopback('G2_DATABASE_URL');
if (!db.pathname || /prod|neon/i.test(db.pathname)) throw new Error('Disposable local database required');
const email = process.env.G2_FIXTURE_EMAIL;
const password = process.env.G2_FIXTURE_PASSWORD;
if (!email || !password) throw new Error('Synthetic fixture credentials required');
const output = process.env.G2_OUTPUT_DIR || 'test-results/g2-real-stack';
await mkdir(output, { recursive: true });
async function verifyPersonalGoal(page, pathId, check) {
  const before = await check(0);
  const subject = '018f0000-0000-7000-b000-000000000001';
  const goals = '/api/v1/mastery/goals';
  await page.goto(`/review?pathId=${pathId}&subjectId=${subject}`);
  const create = page.getByRole('button', { name: 'هدف قصير', exact: true });
  await expect(create).toBeEnabled({ timeout: 15000 });
  const created = page.waitForResponse(r => new URL(r.url()).pathname === goals && r.request().method() === 'POST');
  await create.click();
  const result = await created;
  assert.ok(result.ok(), 'personal goal creation failed: ' + result.status());
  const { goal } = await result.json();
  assert.equal(goal.subjectId, subject);
  assert.equal(goal.pathId, pathId);
  assert.notEqual(goal.id, before.goalId);
  const saved = page.getByRole('article').filter({ hasText: goal.title });
  await expect(saved).toBeVisible();
  await page.reload();
  await expect(saved).toBeVisible({ timeout: 15000 });
  await expect(create).toBeDisabled();
  assert.equal((await check(0)).dataRevision, before.dataRevision);
  const archived = page.waitForResponse(r => new URL(r.url()).pathname === goals + '/' + goal.id && r.request().method() === 'PATCH');
  await saved.getByRole('button', { name: 'أرشفة' }).click();
  const updated = await archived;
  assert.ok(updated.ok(), 'personal goal archive failed: ' + updated.status());
  await expect(create).toBeEnabled();
  await page.reload();
  await expect(create).toBeEnabled({ timeout: 15000 });
  await expect(saved).toHaveCount(0);
  assert.equal((await check(0)).dataRevision, before.dataRevision);
  console.log('personal goal create/reload/archive isolated from published coverage');
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({baseURL:web.href,viewport:{width:820,height:1180}});
 const page=await context.newPage();
 const pathId='018f0000-0000-7000-a000-000000000001';
 const api='/api/v1/mastery/goal-coverage?pathId='+pathId;
 const card=()=>page.getByRole('region',{name:'تغطية مهارات الهدف'});
 const check=async(n)=>{
  const r=await page.request.get(api);assert.equal(r.status(),200,await r.text());const b=await r.json();assert.equal(b.coveredSkills,n);assert.equal(b.totalSkills,1);console.log('coverage',n,'/',b.totalSkills,'reason',b.missingSkills.map(x=>x.reason));return b;
 };
 try {
  await page.goto('/login');await page.locator('#smart-login-input').first().fill(email);await page.locator('input[type=password],input[name=password]').first().fill(password);
  await Promise.all([page.waitForURL(u=>!u.pathname.includes('/login'),{timeout:20000}),page.locator('button[type=submit]').first().click()]);
  let me=await page.request.get('/api/v1/auth/me');assert.equal(me.status(),200);assert.ok((await me.json()).user.roles.includes('student'));
  await verifyPersonalGoal(page, pathId, check);
  await page.goto('/dashboard?tab=smart-path');await expect(card()).toBeVisible({timeout:15000});await check(0);await page.screenshot({path:path.join(output,'before.png')});
  const submit = async (correct, count) => {
   for(let i=0;i<count;i++){
    const option=page.getByRole('button',{name:correct?/اختيار صحيح$/:/اختيار خاطئ$/});
    await expect(option).toBeVisible({timeout:20000});await option.click();
    if(i+1<count) await page.getByRole('button',{name:'التالي',exact:true}).click();
   }
   await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
   const submitted=page.waitForResponse(r=>r.url().includes('/submit')&&r.request().method()==='POST');
   await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
   const res=await submitted;assert.equal(res.status(),200,await res.text());const body=await res.json();
   console.log('assessment score',body.result.score,'answers',count);assert.equal(Number(body.result.score),correct?100:0);
   return body.result.attemptId || res.url().split('/').at(-2);
  };
  await page.goto('/assessments/00000000-0000-4000-8700-000000000020/start');
  const diagnostic=await submit(false,3);
  assert.equal((await check(0)).missingSkills[0].reason,'INSUFFICIENT_EVIDENCE');
  await page.goto('/assessment-results/'+diagnostic);
  const result=await page.request.get('/api/v1/assessment-attempts/'+diagnostic+'/review');
  assert.equal(result.status(),200);
  const skill=(await result.json()).detail.skillAnalysis.items.find(item=>item.skillId==='018f0000-0000-7000-c000-000000000002');
  assert.equal(skill.answeredCount,3);assert.equal(skill.answeredAccuracy,0);assert.equal(skill.status,'weak');
  assert.ok(skill.foundationTopics.some(topic=>topic.id==='00000000-0000-4000-8700-000000000030'&&topic.hasLesson&&topic.hasPractice));
  await page.getByRole('button',{name:'عرض التقرير الكامل'}).click();
  const followUp=page.getByRole('region',{name:'مهارات تحتاج متابعة'});
  await expect(followUp.getByText('شرح مرتبط',{exact:true})).toBeVisible();
  await expect(followUp.getByText('تدريب قصير',{exact:true})).toBeVisible();
  await followUp.screenshot({path:path.join(output,'diagnostic-next-action.png')});
  await followUp.getByRole('link',{name:'راجع الشرح'}).click();
  const dialog=page.getByTestId('foundation-topic-dialog');
  await dialog.getByRole('button',{name:'فتح الدرس: شرح مساحة المثلث التجريبي'}).click();
  await expect(dialog.getByRole('dialog',{name:'الدرس المحدد'}).getByText('مساحة المثلث تساوي نصف حاصل ضرب طول القاعدة في الارتفاع.')).toBeVisible();
  assert.equal((await check(0)).missingSkills[0].reason,'INSUFFICIENT_EVIDENCE');
  await page.screenshot({path:path.join(output,'linked-lesson.png')});
  await dialog.getByRole('button',{name:'إغلاق مشغل الفيديو'}).click();
  await page.goto('/assessment-results/'+diagnostic);
  await page.getByRole('button',{name:'عرض التقرير الكامل'}).click();
  await followUp.getByRole('link',{name:'تدريب مناسب'}).click();
  await dialog.getByRole('button',{name:'بدء التدريب: تدريب تجريبي'}).click();
  await submit(true,1);
  assert.equal((await check(0)).missingSkills[0].reason,'INSUFFICIENT_EVIDENCE');
  await page.goto('/assessments/00000000-0000-4000-8700-000000000022/start');
  await submit(true,1);
  await check(1);
  await page.goto('/dashboard?tab=smart-path');await expect(card()).toContainText('اكتملت تغطية مهارات الهدف',{timeout:15000});
  const dashboardExplanation=page.getByRole('link',{name:'شرح التأسيس',exact:true});
  const dashboardPractice=page.getByRole('link',{name:'تدريب المهارة',exact:true});
  await expect(dashboardExplanation).toHaveAttribute('href',/topic=00000000-0000-4000-8700-000000000030.*content=lessons/);
  await expect(dashboardPractice).toHaveAttribute('href',/topic=00000000-0000-4000-8700-000000000030.*content=quizzes/);
  for(const [w,h] of [[390,844],[820,1180],[1440,900]]){await page.setViewportSize({width:w,height:h});await expect(card()).toBeVisible();await page.screenshot({path:path.join(output,'coverage-'+w+'.png')});}
  console.log('actual student diagnostic-practice-recheck passed');
 }catch(e){console.error('browser state',new URL(page.url()).pathname);throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
