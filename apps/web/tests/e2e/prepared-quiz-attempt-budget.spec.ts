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
  const exhausted=page.getByRole('button',{name:'استُنفدت المحاولات'});
  await expect(exhausted).toBeDisabled();
  await exhausted.click({force:true});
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
