import{expect,test,type Route}from'@playwright/test';
const student={id:'student-1',email:'student@example.com',name:'طالب',status:'active',avatarUrl:'',emailVerified:true,role:'student',roles:['student']};
function json(r:Route,b:unknown,s=200){return r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)})}
test('prepared quiz card honours the attempt budget and offers the live attempt',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  let starts=0;
  await page.route('**/api/v1/assessments/*/attempts',r=>{starts++;return json(r,{attempt:{id:'new-attempt',status:'in_progress'}},201)});
  await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
    {id:'quiz-spent',title:'اختبار مستنفد',mode:'saher',subjectName:'فيزياء',questionCount:5,attemptCount:2,maxAttempts:2,canStart:false},
    {id:'quiz-live',title:'اختبار قيد الحل',mode:'central',subjectName:'رياضيات',questionCount:4,attemptCount:1,maxAttempts:3,canStart:true,inProgressAttemptId:'attempt-live'}
  ]}));
  await page.goto('/quiz?mode=prepared');
  await expect(page.getByText('اختبار مستنفد')).toBeVisible();
  await expect(page.getByText('المحاولات 2 من 2')).toBeVisible();
  const exhausted=page.getByRole('button',{name:'استُنفدت المحاولات',exact:true});
  await expect(exhausted).toBeDisabled();
  expect(starts).toBe(0);
  await page.getByRole('button',{name:/اختبار قيد الحل/}).click();
  await expect(page.getByText('المحاولات 1 من 3')).toBeVisible();
  await expect(page.getByText('لديك محاولة قيد الحل')).toBeVisible();
  await expect(page.getByRole('link',{name:'استكمال المحاولة'})).toHaveAttribute('href','/assessment-attempts/attempt-live');
  const start=page.getByRole('button',{name:'ابدأ الاختبار'});
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page).toHaveURL(/assessment-attempts\/new-attempt/);
  expect(starts).toBe(1);
});
test('non-student never loads the prepared quiz list',async({page})=>{
  let prepared=0;
  await page.route('**/api/v1/auth/me',r=>json(r,{user:{...student,role:'teacher',roles:['teacher']}}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>{prepared++;return json(r,{quizzes:[]})});
  await page.goto('/quiz?mode=prepared');
  await expect(page.getByRole('button',{name:'اختبار جاهز'})).toHaveCount(0);
  await expect(page.getByText('اختبار ذاتي بمواصفاتك')).toBeVisible();
  expect(prepared).toBe(0);
});
test('a budget race 409 is reported as exhausted and refreshes the card',async({page})=>{
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  let prepared=0;
  let spent=false;
  await page.route('**/api/v1/assessments/prepared-available',r=>{prepared++;return json(r,{quizzes:[spent
    ? {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5,attemptCount:1,maxAttempts:1,canStart:false}
    : {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5,attemptCount:0,maxAttempts:1,canStart:true}]})});
  await page.route('**/api/v1/assessments/*/attempts',r=>{spent=true;return json(r,{code:'assessment_attempt_budget_exhausted',message:'Attempt budget exhausted'},409)});
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page.getByRole('alert')).toContainText('استُنفدت محاولاتك');
  await expect(page.getByRole('button',{name:'استُنفدت المحاولات',exact:true})).toBeDisabled();
  expect(prepared).toBeGreaterThanOrEqual(2);
});
test('a stale start key 409 asks for a fresh attempt instead of replaying the key',async({page})=>{
  const keys:string[]=[];
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
    {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5,attemptCount:0,maxAttempts:2,canStart:true}
  ]}));
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(JSON.parse(r.request().postData()||'{}').startKey);
    if(keys.length===1)return json(r,{code:'assessment_attempt_submitted',message:'Attempt already submitted'},409);
    return json(r,{attempt:{id:'fresh-attempt',status:'in_progress'}},201);
  });
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page.getByRole('alert')).toContainText('أعد المحاولة لبدء محاولة جديدة');
  await expect(page.getByRole('alert')).not.toContainText('استُنفدت محاولاتك');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page).toHaveURL(/assessment-attempts\/fresh-attempt/);
  expect(keys).toHaveLength(2);
  expect(keys[0]).not.toBe(keys[1]);
});
test('an ambiguous start failure retries with the same key so no second attempt is created',async({page})=>{
  const keys:string[]=[];
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
    {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5,attemptCount:0,maxAttempts:2,canStart:true}
  ]}));
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(JSON.parse(r.request().postData()||'{}').startKey);
    if(keys.length===1)return json(r,{message:'Internal server error'},500);
    return json(r,{attempt:{id:'replayed-attempt',status:'in_progress'}},201);
  });
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page.getByRole('alert')).toContainText('تعذر بدء الاختبار');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page).toHaveURL(/assessment-attempts\/replayed-attempt/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
});
test('a legacy backend answer stays neutral and never claims a reason',async({page})=>{
  const keys:string[]=[];
  let prepared=0;
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>{prepared++;return json(r,{quizzes:[
    {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5}
  ]})});
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(JSON.parse(r.request().postData()||'{}').startKey);
    if(keys.length===1)return json(r,{message:'Attempt conflicts with assessment state'},409);
    return json(r,{attempt:{id:'legacy-attempt',status:'in_progress'}},201);
  });
  await page.goto('/quiz?mode=prepared');
  await expect(page.getByRole('button',{name:'ابدأ الاختبار'})).toBeEnabled();
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  const alert=page.getByRole('alert');
  await expect(alert).toContainText('تعذر بدء الاختبار الآن');
  await expect(alert).not.toContainText('استُنفدت محاولاتك');
  await expect(alert).not.toContainText('لم يعد هذا البدء صالحًا');
  expect(prepared).toBeGreaterThanOrEqual(2);
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page).toHaveURL(/assessment-attempts\/legacy-attempt/);
  expect(keys[1]).toBe(keys[0]);
});
test('a legacy stale 409 retries with a new key instead of replaying the dead one',async({page})=>{
  const keys:string[]=[];
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
    {id:'quiz-1',title:'اختبار جاهز',mode:'saher',subjectName:'فيزياء',questionCount:5}
  ]}));
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(JSON.parse(r.request().postData()||'{}').startKey);
    if(keys.length===1)return json(r,{message:'Attempt already submitted'},409);
    return json(r,{attempt:{id:'after-legacy-stale',status:'in_progress'}},201);
  });
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page.getByRole('alert')).toContainText('لم يعد هذا البدء صالحًا');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page).toHaveURL(/assessment-attempts\/after-legacy-stale/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});
test('an uncertain start keeps its key across quiz switches, reload and account changes',async({page})=>{
  let actor=student;
  const keys:string[]=[];
  await page.route('**/api/v1/auth/me',r=>json(r,{user:actor}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
    {id:'quiz-a',title:'اختبار ألف',mode:'saher',questionCount:5},
    {id:'quiz-b',title:'اختبار باء',mode:'saher',questionCount:5}
  ]}));
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(r.request().postDataJSON().startKey);
    return json(r,{message:'Internal server error'},500);
  });
  const start=async()=>{
    await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
    await expect(page.getByRole('alert')).toContainText('تعذر بدء الاختبار');
  };
  await page.goto('/quiz?mode=prepared');
  await start();
  await page.getByRole('button',{name:/اختبار باء/}).click();
  await start();
  await page.getByRole('button',{name:/اختبار ألف/}).click();
  await start();
  await page.reload();
  await start();
  actor={...student,id:'student-2'};
  await page.reload();
  await start();
  actor=student;
  await page.reload();
  await start();
  expect(keys).toHaveLength(6);
  expect(keys[0]).not.toBe(keys[1]);
  expect(keys[2]).toBe(keys[0]);
  expect(keys[3]).toBe(keys[0]);
  expect(keys[4]).not.toBe(keys[0]);
  expect(keys[5]).toBe(keys[0]);
});
test('a terminal 201 replay exposes the existing attempt and waits for an explicit restart',async({page})=>{
  const keys:string[]=[];
  let listCalls=0;
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/prepared-available',r=>{
    listCalls++;
    return json(r,{quizzes:[{id:'quiz-a',title:'اختبار ألف',mode:'saher',questionCount:5,attemptCount:1,maxAttempts:2,canStart:true}]});
  });
  await page.route('**/api/v1/assessments/*/attempts',r=>{
    keys.push(r.request().postDataJSON().startKey);
    return json(r,{attempt:keys.length===1?{id:'closed-attempt',status:'submitted'}:{id:'new-attempt',status:'in_progress'}},201);
  });
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page.getByRole('alert')).toContainText('أعد المحاولة لبدء محاولة جديدة');
  await expect(page.getByRole('link',{name:/عرض المحاولة السابقة.*اختبار ألف/})).toHaveAttribute('href','/assessment-attempts/closed-attempt');
  await expect(page).toHaveURL(/quiz\?mode=prepared/);
  expect(keys).toHaveLength(1);
  expect(listCalls).toBeGreaterThanOrEqual(2);
  await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
  await expect(page).toHaveURL(/assessment-attempts\/new-attempt/);
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});
for (const removeOnRefresh of [false,true]) {
  test(`a terminal replay remains scoped to its quiz (removed=${removeOnRefresh})`,async({page})=>{
    let closed=false;
    await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
    await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
    await page.route('**/api/v1/assessments/prepared-available',r=>json(r,{quizzes:[
      ...(!closed||!removeOnRefresh?[{id:'quiz-a',title:'اختبار ألف',mode:'saher',questionCount:5}]:[]),
      {id:'quiz-b',title:'اختبار باء',mode:'saher',questionCount:5}
    ]}));
    await page.route('**/api/v1/assessments/*/attempts',r=>{
      closed=true;
      return json(r,{attempt:{id:'closed-attempt-a',status:'submitted'}},201);
    });
    await page.goto('/quiz?mode=prepared');
    await page.getByRole('button',{name:'ابدأ الاختبار'}).click();
    if(removeOnRefresh){
      await expect(page.getByRole('button',{name:/اختبار ألف/})).toHaveCount(0);
      await expect(page.getByRole('button',{name:/اختبار باء/})).toHaveAttribute('aria-pressed','true');
      await expect(page.getByRole('link',{name:/عرض المحاولة السابقة.*اختبار ألف/})).toHaveAttribute('href','/assessment-attempts/closed-attempt-a');
      await expect(page.getByRole('alert')).not.toContainText('أعد المحاولة لبدء محاولة جديدة');
    }else{
      await expect(page.getByRole('alert')).toContainText('أعد المحاولة لبدء محاولة جديدة');
      await page.getByRole('button',{name:/اختبار باء/}).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('link',{name:/عرض المحاولة السابقة/})).toHaveCount(0);
      await page.getByRole('button',{name:/اختبار ألف/}).click();
      await expect(page.getByRole('alert')).toContainText('أعد المحاولة لبدء محاولة جديدة');
      await expect(page.getByRole('link',{name:/عرض المحاولة السابقة.*اختبار ألف/})).toHaveAttribute('href','/assessment-attempts/closed-attempt-a');
    }
  });
}
test('the direct runner explains exhausted budget in Arabic',async({page})=>{
  await page.route('**/api/v1/auth/me',r=>json(r,{user:student}));
  await page.route('**/api/v1/auth/csrf',r=>json(r,{csrfToken:'csrf'}));
  await page.route('**/api/v1/assessments/quiz-a/attempts',r=>json(r,{code:'assessment_attempt_budget_exhausted',message:'Attempt budget exhausted'},409));
  await page.goto('/assessments/quiz-a/start');
  await expect(page.getByText('استُنفدت محاولاتك في هذا الاختبار.',{exact:false})).toBeVisible();
});

test('failed refresh preserves exactly one labeled terminal recovery link', async ({ page }) => {
  let closed = false;
  await page.route('**/api/v1/auth/me', r => json(r, { user: student }));
  await page.route('**/api/v1/auth/csrf', r => json(r, { csrfToken: 'csrf' }));
  await page.route('**/api/v1/assessments/prepared-available', r => closed
    ? json(r, { message: 'Unavailable' }, 503)
    : json(r, { quizzes: [{ id: 'quiz-a', title: 'اختبار ألف', mode: 'saher', questionCount: 5 }] }));
  await page.route('**/api/v1/assessments/*/attempts', r => {
    closed = true;
    return json(r, { attempt: { id: 'closed-attempt-a', status: 'submitted' } }, 201);
  });
  await page.goto('/quiz?mode=prepared');
  await page.getByRole('button', { name: 'ابدأ الاختبار' }).click();
  await expect(page.getByText('تعذر تحميل الاختبارات الجاهزة. حاول تحديث الصفحة.')).toBeVisible();
  const recovery = page.getByRole('link', { name: /عرض المحاولة السابقة.*اختبار ألف/ });
  await expect(recovery).toHaveCount(1);
  await expect(recovery).toHaveAttribute('href', '/assessment-attempts/closed-attempt-a');
  await expect(page.getByRole('button', { name: 'ابدأ الاختبار' })).toHaveCount(0);
});
