import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {buildWrittenQuestionCreateVersion,parseWrittenQuestionUpdates} from '../../src/features/questionbank/utils/writtenQuestionUpdates';

async function login(page:Page,email:string,password:string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(password);
  const response=page.waitForResponse(r=>r.url().includes('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await response).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
async function setupRoleSchool(page:Page,bothSameClass=false,forSupport=false,questionCount=1) {
  const nonce=crypto.randomUUID(),password='SchoolRole'+nonce;
  await login(page,process.env.QF7_ADMIN_EMAIL!,process.env.QF7_PASSWORD!);
  await page.goto('/admin-dashboard/schools');
  await page.getByRole('button',{name:'إضافة مدرسة جديدة',exact:true}).click();
  const form=page.getByRole('dialog',{name:'إضافة مدرسة جديدة للشراكات'});
  await form.getByLabel('اسم المدرسة').fill('مدرسة رحلة الأدوار '+nonce);
  await form.getByLabel('الرمز التعريفي').fill('ROLE-'+nonce);
  await form.getByRole('button',{name:'التالي',exact:true}).click();
  await form.getByRole('button',{name:/باقة المدرسة الذكية VIP/}).click();
  await form.getByRole('button',{name:'التالي',exact:true}).click();
  await form.getByRole('button',{name:'التالي',exact:true}).click();
  await form.getByLabel('الفصول المبدئية').fill('فصل رحلة أ\nفصل رحلة ب');
  const creation=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/schools'&&r.request().method()==='POST');
  await form.getByTestId('submit-create-school-btn').click();
  const created=await creation;expect(created.status()).toBe(201);
  const schoolId=(await created.json()).school.id;
  await expect(form).toHaveCount(0,{timeout:30000});
  const headers={'X-CSRF-Token':(await created.request().allHeaders())['x-csrf-token'],'Content-Type':'application/json'};
  const school='/api/v1/schools/'+schoolId;
  const {classes}=await(await page.request.get(school+'/classes')).json();
  const classId=classes.find((c:{name:string})=>c.name==='فصل رحلة أ').id;
  const taxonomy=await(await page.request.get('/api/v1/taxonomy/bootstrap?phase=full')).json();
  const path=taxonomy.paths.find((p:{code:string})=>p.code.toLowerCase()==='qudrat');
  const subject=taxonomy.subjects.find((s:{pathId:string;id:string})=>s.pathId===path.id&&taxonomy.skills.some((k:{subjectId:string;kind:string})=>k.subjectId===s.id&&k.kind==='main'));
  expect(subject).toBeTruthy();
  const skill=taxonomy.skills.find((k:{subjectId:string;kind:string})=>k.subjectId===subject.id&&k.kind==='main');
  // Production-like seed requires a valid child link whenever this main skill has active subskills.
  const subSkill=taxonomy.skills.find((k:{subjectId:string;kind:string;parentSkillId?:string})=>k.subjectId===subject.id&&k.kind==='sub'&&k.parentSkillId===skill.id);
  const skillLinks=[{skillId:skill.id,relationType:'main' as const},...(subSkill?[{skillId:subSkill.id,relationType:'sub' as const}]:[])];
  const userEmail='teacher-role-'+nonce+'@example.invalid',studentEmail='student-role-'+nonce+'@example.invalid',student2Email='student2-role-'+nonce+'@example.invalid';
  const teacher=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'معلم رحلة',email:userEmail,password,role:'teacher'}});
  expect(teacher.status(),await teacher.text()).toBe(201);const teacherId=(await teacher.json()).user.id;
  expect((await page.request.put(school+'/memberships',{headers,data:{userId:teacherId,role:'teacher',status:'active'}})).status()).toBe(200);
  expect((await page.request.put(school+'/assignments',{headers,data:{teacherId,classId,subjectId:subject.id,status:'active'}})).status()).toBe(200);
  for(const [email,name] of [[studentEmail,'طالب رحلة أ'],[student2Email,'طالب رحلة ب']]){
    const r=await page.request.post(school+'/students',{headers,data:{name,email,password,classId:bothSameClass||email===studentEmail?classId:classes.find((c:{id:string})=>c.id!==classId).id}});
    expect(r.status(),await r.text()).toBe(201);
  }
  const supervisorEmail='supervisor-role-'+nonce+'@example.invalid',directorEmail='director-role-'+nonce+'@example.invalid';
  const schoolClassB=classes.find((c:{id:string})=>c.id!==classId).id;
  const supervisor=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'مشرف رحلة',email:supervisorEmail,password,role:'supervisor'}});
  expect(supervisor.status()).toBe(201);
  const supervisorId=(await supervisor.json()).user.id;
  expect((await page.request.put(school+'/supervisors/'+supervisorId,{headers,data:{scope:'classes',classIds:[schoolClassB]}})).status()).toBe(200);
  const director=await page.request.post('/api/v1/auth/admin/users',{headers,data:{name:'مدير رحلة',email:directorEmail,password,role:'school_admin'}});
  expect(director.status()).toBe(201);
  const directorId=(await director.json()).user.id;
  expect((await page.request.put(school+'/directors/'+directorId,{headers,data:{status:'active',permissions:['SCHOOL_OVERVIEW_VIEW','SCHOOL_STUDENTS_VIEW','SCHOOL_ASSESSMENTS_MANAGE','SCHOOL_REPORTS_DETAILED_VIEW','SCHOOL_REPORTS_EXPORT','SCHOOL_SMART_CLASSROOM_VIEW',...(forSupport?['SCHOOL_INTERVENTIONS_VIEW','SCHOOL_INTERVENTIONS_MANAGE']:[])]}})).status()).toBe(200);
  const qcode='ROLE-Q-'+nonce;
  const text='سؤال رحلة المدارس '+nonce;
  for(let i=0;i<questionCount;i++){
    const itemCode=questionCount===1?qcode:qcode+'-'+i;
    const itemText=questionCount===1?text:text+' سؤال '+i;
  const raw={existingQuestionCode:itemCode,number:1,section:1,stars:1,page:1,tagArabic:'اختبار رحلة',text:itemText,options:['١','٢','٣','٤'],correctIndex:1,explanation:'الإجابة ٢.',hint:'اقرأ السؤال.',solvingStrategy:'اختر الإجابة.',difficulty:'easy',aiContext:{readableText:'سؤال رحلة',speechText:'سؤال رحلة',visualDescription:'نص بلا رسم',optionTexts:['١','٢','٣','٤'],mathExpressions:[],concepts:['حساب'],requiredData:['الأرقام']},figure:null,correctionNote:''};
  const parsed=parseWrittenQuestionUpdates(JSON.stringify([raw]),[]);expect(parsed.errors).toEqual([]);
  const version=buildWrittenQuestionCreateVersion(parsed.items[0],{pathId:path.id,subjectId:subject.id,skillLinks},'');
  const q=await page.request.post('/api/v1/questions',{headers,data:{questionCode:itemCode,ownerType:'platform',ownerId:'',assignedTeacherId:'',version}});expect(q.status(),await q.text()).toBe(201);
  const questionId=(await q.json()).question.id;
  for(const status of ['pending_review','approved']){
    const r=await page.request.patch('/api/v1/questions/'+questionId+'/workflow',{headers,data:{expectedCurrentVersion:1,status,reviewerNotes:''}});expect(r.status(),await r.text()).toBe(200);
  }
  }
  return {nonce,password,schoolId,school,classId,schoolClassB,path,subject,skill,qcode,text,userEmail,studentEmail,student2Email,supervisorEmail,supervisorId,directorEmail};
}
test('actual school teacher composes from a skill and publishes, learner receives and submits',async({page,baseURL})=>{
  test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable real stack');
  test.setTimeout(180000);page.setDefaultTimeout(15000);
  for(const url of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  const {nonce,password,schoolId,school,schoolClassB,path,subject,skill,qcode,text,userEmail,studentEmail,student2Email,supervisorEmail,directorEmail}=await setupRoleSchool(page);
  await login(page,userEmail,password);
  await page.goto('/school-teacher-dashboard?schoolId='+schoolId);
  await page.getByRole('button',{name:'اختباراتي وتكليفاتي',exact:true}).click();
  const manager=page.getByTestId('teacher-assessments-manager');
  await manager.getByRole('button',{name:'إنشاء اختبار جديد'}).click();
  await page.getByRole('button',{name:/إنشاء بالمواصفات من بنك الأسئلة المعتمد/}).click();
  const dialog=page.getByRole('dialog');
  const examTitle='اختبار رحلة '+nonce;
  await dialog.getByLabel('عنوان الاختبار المركب').fill(examTitle);
  await expect(dialog.getByLabel('المادة الدراسية للاختبار')).toHaveValue(subject.id);
  await dialog.getByLabel(skill.name,{exact:true}).check();
  await dialog.getByRole('searchbox').fill(qcode);
  await expect(dialog.getByText(qcode,{exact:true})).toBeVisible();
  await expect(dialog.getByText('تم اختيار 1 سؤال',{exact:true})).toBeVisible();
  const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/assessments'&&r.request().method()==='POST');
  await dialog.getByRole('button',{name:'حفظ مسودة',exact:true}).click();
  const save=await saved;expect(save.status(),await save.text()).toBe(201);
  const assessmentId=(await save.json()).assessment.id;
  const owned=page.locator('section[aria-labelledby="teacher-owned-assessments-title"]');
  const row=owned.locator('li').filter({hasText:examTitle});
  await expect(row).toBeVisible();
  await row.getByRole('button',{name:'نشر للفصول'}).click();
  await page.getByLabel('فصل رحلة أ',{exact:true}).check();
  const published=page.waitForResponse(r=>r.url().endsWith('/'+assessmentId+'/school-publication')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'تأكيد النشر'}).click();
  expect((await published).status()).toBe(200);
  await expect(row.getByText(/منشور للفصول/)).toBeVisible();
  // Different class student does not receive it.
  await login(page,student2Email,password);
  await page.goto('/assessment-assignments');
  await expect(page.getByRole('heading',{name:'الاختبارات الموجهة لك'})).toBeVisible();
  await expect(page.getByText(examTitle,{exact:true})).toHaveCount(0);
  await login(page,studentEmail,password);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/assessment-assignments');
  const assigned=page.locator('article').filter({hasText:examTitle});
  await expect(assigned).toBeVisible();
  await assigned.getByRole('button',{name:'ابدأ التكليف'}).click();
  await expect(page).toHaveURL(/assessment-attempts\//);
  await expect(page.getByText(text,{exact:true})).toBeVisible();
  const answerSaved=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
  await page.getByRole('button',{name:/٢$/}).click();
  expect((await answerSaved).status()).toBe(200);
  await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
  const submitted=page.waitForResponse(r=>r.url().endsWith('/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  const result=await submitted;expect(result.status(),await result.text()).toBe(200);
  expect((await result.json()).result.score).toBe(100);
  await page.goto('/assessment-assignments');
  const history=page.getByRole('region',{name:'تم تسليمه'});
  await expect(history.getByText(examTitle,{exact:true})).toBeVisible();
  await expect(history.getByText('100.0%',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'أعد التكليف'})).toBeVisible();
  await login(page,userEmail,password);
  await page.goto('/school-teacher-dashboard?schoolId='+schoolId);
  await page.getByRole('button',{name:'اختباراتي وتكليفاتي',exact:true}).click();
  await row.getByRole('button',{name:'تحليل النتائج'}).click();
  const resultDialog=page.getByRole('dialog',{name:'نتائج: '+examTitle});
  await expect(resultDialog.getByText('طالب رحلة أ',{exact:true})).toBeVisible();
  await expect(resultDialog.getByText('100%',{exact:true})).toBeVisible();
  await expect(resultDialog.getByText('طالب رحلة ب',{exact:true})).toHaveCount(0);
  await resultDialog.getByRole('button',{name:'إغلاق'}).click();
  await row.getByRole('button',{name:'تكليف إضافي'}).click();
  const individualPicker=page.getByRole('group',{name:'طلاب محددون (اختياري)'});
  await individualPicker.getByLabel('طالب رحلة أ',{exact:true}).check();
  await expect(individualPicker.getByLabel('طالب رحلة ب',{exact:true})).toHaveCount(0);
  const individual=page.waitForResponse(r=>r.url().endsWith('/'+assessmentId+'/assignments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:/حفظ التكليف/}).click();
  const assignedIndividual=await individual;
  expect(assignedIndividual.status()).toBe(201);
  expect(assignedIndividual.request().postDataJSON()).toMatchObject({classIds:[],userIds:expect.arrayContaining([expect.any(String)])});
  console.log('ACTUAL_TEACHER_INDIVIDUAL_ASSIGNMENT');
  console.log('ACTUAL_TEACHER_EXACT_ASSESSMENT_RESULT_DIALOG');
  console.log('ACTUAL_SCHOOL_SKILL_PICKER_TEACHER_PUBLISH_LEARNER_RESULT');
  // Supervisor assigned to class B: scoped school dashboard, no access to class A.
  await page.setViewportSize({width:820,height:1180});
  await login(page,supervisorEmail,password);
  await page.goto('/supervisor-dashboard?tab=students');
  await expect(page.getByRole('heading',{name:'لوحة الإشراف'})).toBeVisible();
  const scopedClasses=await page.request.get(school+'/classes');
  expect(scopedClasses.status()).toBe(200);
  expect((await scopedClasses.json()).classes.map((c:{id:string})=>c.id)).toEqual([schoolClassB]);
  await page.goto('/supervisor-dashboard?tab=tests');
  await page.getByTestId('supervisor-tests-manager').getByRole('button',{name:'إنشاء اختبار جديد'}).click();
  await page.getByRole('button',{name:/تدريب \/ اختبار علاجي مخصص/}).click();
  const supDialog=page.getByRole('dialog');
  const supTitle='تدريب المشرف '+nonce;
  await supDialog.getByLabel('عنوان الاختبار المركب').fill(supTitle);
  await supDialog.getByLabel('المسار التعليمي للاختبار').selectOption(path.id);
  await supDialog.getByLabel('المادة الدراسية للاختبار').selectOption(subject.id);
  await supDialog.getByLabel(skill.name,{exact:true}).check();
  await supDialog.getByRole('searchbox').fill(qcode);
  await expect(supDialog.getByText(qcode,{exact:true})).toBeVisible();
  await expect(supDialog.getByText('تم اختيار 1 سؤال',{exact:true})).toBeVisible();
  const supSaved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/assessments'&&r.request().method()==='POST');
  await supDialog.getByRole('button',{name:'حفظ مسودة'}).click();
  const supSave=await supSaved;expect(supSave.status(),await supSave.text()).toBe(201);
  const supAssessmentId=(await supSave.json()).assessment.id;
  // Manager cards may use divs; switch to the explicit table if needed.
  await page.getByRole('button',{name:'جدول منظم'}).click();
  const supRow=page.getByRole('row').filter({hasText:supTitle});
  await expect(supRow).toBeVisible();
  await supRow.getByRole('button',{name:'نشر للفصول'}).click();
  const publishDialog=page.getByRole('dialog');
  await expect(publishDialog.getByLabel('فصل رحلة أ',{exact:true})).toHaveCount(0);
  await publishDialog.getByLabel('فصل رحلة ب',{exact:true}).check();
  const supPublished=page.waitForResponse(r=>r.url().endsWith('/'+supAssessmentId+'/school-publication')&&r.request().method()==='POST');
  await publishDialog.getByRole('button',{name:'تأكيد النشر'}).click();
  expect((await supPublished).status()).toBe(200);
  await login(page,student2Email,password);
  await page.goto('/assessment-assignments');
  const drill=page.locator('article').filter({hasText:supTitle});
  await drill.getByRole('button',{name:'ابدأ التكليف'}).click();
  await expect(page.getByText(text,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:/١$/}).click();
  await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
  const bSubmit=page.waitForResponse(r=>r.url().endsWith('/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  expect((await (await bSubmit).json()).result.score).toBe(0);
  await login(page,supervisorEmail,password);
  await page.goto('/supervisor-dashboard?tab=students');
  const bRow=page.getByRole('row').filter({hasText:'طالب رحلة ب'});
  await bRow.getByRole('button',{name:'ملف الطالب',exact:true}).click();
  const profile=page.getByRole('dialog',{name:'طالب رحلة ب',exact:true});
  await expect(profile.getByText(supTitle,{exact:true})).toBeVisible();
  await expect(profile.getByText(examTitle,{exact:true})).toHaveCount(0);
  await profile.getByRole('combobox').first().selectOption('60');
  await expect(profile.getByText(supTitle,{exact:true})).toBeVisible();
  await profile.getByRole('button',{name:'إغلاق ملف الطالب'}).click();
  console.log('ACTUAL_SUPERVISOR_INDIVIDUAL_PROFILE_30_60');
  // Director sees the real school students and school assessment area.
  await login(page,directorEmail,password);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/school-director-dashboard');
  await expect(page.getByLabel('المدرسة',{exact:true})).toHaveValue(schoolId);
  await expect(page.getByText(/مدرسة رحلة الأدوار/).first()).toBeVisible();
  await page.getByText('التعلم والمتابعة',{exact:true}).first().click();
  await page.getByRole('button',{name:'اختبارات المدرسة',exact:true}).first().click();
  const directorAssessment=page.locator('article').filter({hasText:examTitle});
  await expect(directorAssessment).toBeVisible();
  const report=page.waitForResponse(r=>r.url().endsWith('/'+assessmentId+'/report'));
  await directorAssessment.getByRole('button',{name:'النتائج والإدارة'}).click();
  const reportResponse=await report;expect(reportResponse.status(),await reportResponse.text()).toBe(200);
  const schoolReport=await reportResponse.json();
  expect(schoolReport.participation.completed).toBe(1);
  expect(schoolReport.scores.average).toBe(100);
  await page.getByRole('button',{name:'إغلاق نتائج الاختبار'}).click();
  await page.getByText('الذكاء الأكاديمي والتدخلات',{exact:true}).first().click();
  await page.getByRole('button',{name:'التقارير والتصدير التنفيذي',exact:true}).click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'تصدير كشف الطلاب الكامل (CSV)',exact:true}).click();
  const csv=await readFile(await(await download).path(),'utf8');
  expect(csv).toContain(studentEmail);expect(csv).toContain(student2Email);
  await expect(page.getByRole('heading',{name:'الملخص التشغيلي للمدرسة'})).toBeVisible();
  await expect(page.getByText('لقطة تشغيلية عند العرض، وليست تقريرًا شهريًا أو مقارنة زمنية.')).toBeVisible();
  console.log('ACTUAL_SCHOOL_SUPERVISOR_SCOPED_PUBLISH_DIRECTOR_WORKSPACE');
});

test('actual smart classroom starts without questions, two students answer, board and private report',async({page,baseURL})=>{
  test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable real stack');
  test.setTimeout(180000);page.setDefaultTimeout(15000);
  for(const url of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  const {password,schoolId,classId,text,userEmail,studentEmail,student2Email}=await setupRoleSchool(page,true);
  await login(page,userEmail,password);
  const workspace=await(await page.request.get('/api/v1/schools/teacher-workspace')).json();
  const assignment=workspace.schools.find((s:{schoolId:string})=>s.schoolId===schoolId).assignments.find((a:{classId:string})=>a.classId===classId);
  await page.goto('/school-teacher-dashboard/classroom?schoolId='+schoolId+'&assignmentId='+assignment.assignmentId);
  const picker=page.getByRole('combobox',{name:'نمط نشر الفصل الذكي'});
  await expect(picker).toBeVisible();
  await picker.selectOption('batch');
  const classCreated=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/classroom/sessions'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إنشاء الحصة',exact:true}).click();
  const liveCreate=await classCreated;expect(liveCreate.status(),await liveCreate.text()).toBe(201);
  expect(liveCreate.request().postDataJSON().questionIds).toEqual([]);
  const {session,pin}=await liveCreate.json();
  const started=page.waitForResponse(r=>r.url().endsWith('/'+session.id+'/start')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'بدء الحصة',exact:true}).click();
  expect((await started).status()).toBe(200);
  for(const email of [studentEmail,student2Email]){
    await login(page,email,password);
    await page.setViewportSize({width:820,height:1180});
    if(email===studentEmail){
      await page.goto('/dashboard');
      const notice=page.getByTestId('student-live-class-notice');
      await expect(notice.getByText('بدأت حصتك الذكية الآن')).toBeVisible();
      await notice.getByRole('link',{name:'دخول الحصة'}).click();
      console.log('ACTUAL_STUDENT_LIVE_CLASS_DISCOVERY_DIRECT_JOIN');
    }else await page.goto('/classroom/join?pin='+pin);
    await expect(page).toHaveURL(new RegExp('/classroom/'+session.id+'$'));
    await expect(page.getByText('بانتظار طرح السؤال من المعلم',{exact:true})).toBeVisible();
  }
  await login(page,userEmail,password);
  await page.goto('/classroom/'+session.id+'/teacher');
  const questionPicker=page.getByLabel('بحث أسئلة الفصل الذكي');
  await expect(questionPicker).toBeVisible();
  await questionPicker.fill(text);
  await page.getByRole('button',{name:new RegExp(text)}).click();
  await expect(page.getByText('تم اختيار 1',{exact:true})).toBeVisible();
  console.log('ACTUAL_CLASSROOM_SELECTED_APPROVED_QUESTION');
  const append=page.waitForResponse(r=>r.url().endsWith('/'+session.id+'/batches')&&r.request().method()==='POST');
  const publishConfirmed=page.waitForResponse(r=>r.url().includes('/'+session.id+'/publish/')&&r.request().method()==='POST');
  const publishButton=page.getByRole('button',{name:'إضافة ونشر الدفعة'});
  await expect(publishButton).toBeEnabled();await publishButton.click();
  expect((await append).status()).toBe(201);
  // Appending and publishing are two distinct requests. Do not navigate to a learner before confirmed publication.
  expect((await publishConfirmed).status()).toBe(200);
  await expect(page.getByText('تم تأكيد نشر الدفعة للطلاب.')).toBeVisible();
  await expect(page.getByText(text,{exact:true}).first()).toBeVisible();
  for(const [email,answer] of [[studentEmail,'٢'],[student2Email,'١']] as const){
    await login(page,email,password);
    await page.goto('/classroom/'+session.id);
    // Offline safety current reads are every 5s plus debounce; allow one bounded repair cycle.
    await expect(page.getByText(text,{exact:true})).toBeVisible({timeout:12000});
    const answered=page.waitForResponse(r=>r.url().includes('/'+session.id+'/answers/')&&r.request().method()==='PUT');
    await page.getByRole('button',{name:new RegExp(answer+'$')}).click();
    expect((await answered).status()).toBe(200);
  }
  await login(page,userEmail,password);
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/classroom/'+session.id+'/projector');
  await expect(page.getByText('طالب رحلة أ',{exact:true})).toBeVisible();
  await expect(page.getByText('طالب رحلة ب',{exact:true})).toBeVisible();
  await expect(page.getByText('أكمل',{exact:true})).toHaveCount(2);
  await expect(page.getByText('صحيح',{exact:true})).toHaveCount(0);
  await expect(page.getByText('خطأ',{exact:true})).toHaveCount(0);
  await page.goto('/classroom/'+session.id+'/teacher');
  await page.getByRole('button',{name:'تفاصيل إجابات طالب رحلة أ'}).click();
  const privateDetail=page.getByRole('region',{name:'الإجابات الخاصة طالب رحلة أ'});
  await expect(privateDetail.getByText('صحيح',{exact:true})).toBeVisible();
  await privateDetail.getByRole('button',{name:'إغلاق التفاصيل'}).click();
  const ended=page.waitForResponse(r=>r.url().endsWith('/'+session.id+'/end')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'إنهاء الحصة وحفظ التقرير'}).click();
  expect((await ended).status()).toBe(200);
  await page.getByRole('button',{name:'أداء الطلاب الفردي'}).click();
  await expect(page.getByRole('heading',{name:'أداء كل طالب في الحصة'})).toBeVisible();
  await expect(page.getByRole('row').filter({hasText:'طالب رحلة أ'})).toContainText('100%');
  await expect(page.getByRole('row').filter({hasText:'طالب رحلة ب'})).toContainText('0%');
  await login(page,studentEmail,password);
  await page.goto('/classroom/'+session.id);
  await expect(page.getByRole('heading',{name:'انتهت الحصة بنجاح'})).toBeVisible();
  const discovery=page.waitForResponse(r=>r.url().endsWith('/classroom/student/live-sessions')&&r.request().method()==='GET');
  await page.goto('/dashboard');
  expect((await (await discovery).json()).sessions).toEqual([]);
  await expect(page.getByTestId('student-live-class-notice')).toHaveCount(0);
  console.log('ACTUAL_STUDENT_ENDED_CLASS_NOTICE_REMOVED');
  await login(page,userEmail,password);
  await page.goto('/school-teacher-dashboard?schoolId='+schoolId+'&tab=reports');
  const past=page.getByRole('region',{name:'أرشيف الحصص وتقاريرها'});
  await expect(past.getByText('الحصص الماضية وتقاريرها')).toBeVisible();
  await past.getByRole('button',{name:'عرض التقرير'}).click();
  const archived=page.getByRole('dialog',{name:/تقرير الحصة:/});
  await expect(archived.getByRole('row').filter({hasText:'طالب رحلة أ'})).toContainText('100%');
  await expect(archived.getByRole('row').filter({hasText:'طالب رحلة ب'})).toContainText('0%');
  const download=page.waitForEvent('download');
  await archived.getByRole('button',{name:'تصدير CSV للنتائج'}).click();
  expect((await download).suggestedFilename()).toContain(session.id);
  await archived.getByRole('button',{name:'إغلاق',exact:true}).click();
  console.log('ACTUAL_SCHOOL_ARCHIVED_CLASSROOM_REPORT_AND_CSV');
  console.log('ACTUAL_SCHOOL_LIVE_CLASSROOM_TWO_STUDENTS_PRIVATE_REPORT');

});

test('actual school support preview verifies scoped director options and rejects other-class supervisor',async({page,baseURL})=>{
 test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable real stack');
 test.setTimeout(120000);page.setDefaultTimeout(15000);
 for(const url of [baseURL,process.env.E2E_API_TARGET])expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
 const {password,schoolId,classId,path,subject,skill,directorEmail,supervisorEmail}=await setupRoleSchool(page,false,true);
 await login(page,directorEmail,password);await page.goto('/school-director-dashboard/interventions');
 await page.getByLabel('الفصل',{exact:true}).selectOption(classId);await page.getByLabel('مسار التدخل').selectOption(path.id);await page.getByLabel('مادة التدخل').selectOption(subject.id);await page.getByLabel('مهارة التدخل').selectOption(skill.id);
 const creation=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/interventions/staff'&&r.request().method()==='POST');
 await page.getByRole('button',{name:'إنشاء خطة علاج'}).click();const created=await creation;expect(created.status(),await created.text()).toBe(201);const row=(await created.json()).intervention;
 await page.getByRole('button',{name:'فتح معاينة حصص الدعم'}).click();const optionsRes=page.waitForResponse(r=>r.url().includes('/schedule-options?'));await page.getByLabel('نطاق تنسيق الدعم').selectOption([schoolId,classId,path.id,subject.id,skill.id].join(':'));const opt=await optionsRes;expect(opt.status(),await opt.text()).toBe(200);const data=await opt.json();expect(data.options).toHaveLength(1);
 await page.getByRole('checkbox',{name:/طالب رحلة أ/}).check();await page.getByLabel('تكليف معلم الدعم').selectOption(data.options[0].assignmentId);
 const [start,end]=await page.evaluate(()=>{const local=(ms:number)=>{const d=new Date(ms);return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};return [local(Date.now()+86400000),local(Date.now()+86400000+3600000)]});
 await page.getByLabel('بداية موعد الدعم').fill(start);await page.getByLabel('نهاية موعد الدعم').fill(end);await page.getByLabel('سعة موعد الدعم').fill('3');await page.getByRole('button',{name:'إضافة وقت مقترح'}).click();
 const preview=page.waitForResponse(r=>r.url().includes('/staff/schedule-preview'));await page.getByRole('button',{name:'معاينة تنسيق الحصص'}).click();const result=await preview;expect(result.status(),await result.text()).toBe(200);const out=await result.json();expect(out.previewOnly).toBe(true);expect(out.availabilitySource).toBe('staff_supplied_unconfirmed');expect(out.sessions[0].interventionIds).toEqual([row.id]);await expect(page.getByRole('region',{name:'نتيجة معاينة حصص الدعم'})).toContainText('مقترح غير محجوز');
 await login(page,supervisorEmail,password);const q=new URLSearchParams({schoolId,classId,pathId:path.id,subjectId:subject.id,skillId:skill.id});const denied=await page.request.get('/api/v1/interventions/staff/schedule-options?'+q);expect(denied.status(),await denied.text()).toBe(403);
 console.log('ACTUAL_G5_SCHOOL_SUPPORT_SCHEDULE_PREVIEW_SCOPE');
});


test('actual teacher derives a bounded support group from five scored answers then explicitly assigns only that student',async({page,baseURL})=>{
  test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable real stack');
  test.setTimeout(180000);page.setDefaultTimeout(15000);
  for(const url of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  const {nonce,password,schoolId,classId,subject,skill,qcode,userEmail,studentEmail,student2Email}=await setupRoleSchool(page,true,false,5);
  const examTitle='تشخيص دعم '+nonce;
  await login(page,userEmail,password);
  await page.goto('/school-teacher-dashboard?schoolId='+schoolId+'&tab=assessments');
  await page.getByTestId('teacher-assessments-manager').getByRole('button',{name:'إنشاء اختبار جديد'}).click();
  await page.getByRole('button',{name:/إنشاء بالمواصفات من بنك الأسئلة المعتمد/}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('عنوان الاختبار المركب').fill(examTitle);
  await expect(dialog.getByLabel('المادة الدراسية للاختبار')).toHaveValue(subject.id);
  await dialog.getByLabel(skill.name,{exact:true}).check();
  await dialog.getByRole('searchbox').fill(qcode);
  await expect(dialog.getByText('تم اختيار 5 سؤال',{exact:true})).toBeVisible();
  const savePromise=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/assessments'&&r.request().method()==='POST');
  await dialog.getByRole('button',{name:'حفظ مسودة',exact:true}).click();
  const save=await savePromise;expect(save.status(),await save.text()).toBe(201);
  const assessmentId=(await save.json()).assessment.id;
  const row=page.locator('section[aria-labelledby="teacher-owned-assessments-title"] li').filter({hasText:examTitle});
  await row.getByRole('button',{name:'نشر للفصول'}).click();
  await page.getByLabel('فصل رحلة أ',{exact:true}).check();
  const publish=page.waitForResponse(r=>r.url().endsWith('/'+assessmentId+'/school-publication')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'تأكيد النشر'}).click();expect((await publish).status()).toBe(200);
  await login(page,studentEmail,password);
  await page.goto('/assessment-assignments');
  await page.locator('article').filter({hasText:examTitle}).getByRole('button',{name:'ابدأ التكليف'}).click();
  await expect(page).toHaveURL(/assessment-attempts\//);
  for(let i=0;i<5;i++){
    const answer=page.waitForResponse(r=>r.url().includes('/answers/')&&r.request().method()==='PUT');
    await page.getByRole('button',{name:/١$/}).click();
    expect((await answer).status()).toBe(200);
    if(i<4)await page.getByRole('button',{name:'التالي',exact:true}).click();
  }
  await page.getByRole('button',{name:'إنهاء الاختبار',exact:true}).click();
  const submit=page.waitForResponse(r=>r.url().endsWith('/submit')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'نعم، قم بالتسليم'}).click();
  const submitted=await submit;expect(submitted.status()).toBe(200);expect((await submitted.json()).result.score).toBe(0);
  await login(page,userEmail,password);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/school-teacher-dashboard?schoolId='+schoolId+'&tab=skills-radar');
  await page.getByRole('combobox',{name:'الفصل لرادار المهارات'}).selectOption(classId);
  const card=page.locator('article').filter({has:page.getByRole('heading',{name:skill.name,exact:true})});
  await card.getByRole('button',{name:'عرض الشواهد الفردية'}).click();
  const drawer=page.getByRole('dialog',{name:'شواهد مهارة '+skill.name});
  await expect(drawer.getByText('مجموعة دعم مقترحة (1)')).toBeVisible();
  await drawer.getByRole('button',{name:'تكليف مجموعة الدعم بتدريب منشور'}).click();
  await row.getByRole('button',{name:'اختيار لمجموعة الدعم'}).click();
  const group=page.getByRole('group',{name:'مجموعة دعم '+skill.name});
  await expect(group.getByLabel('طالب رحلة أ')).toBeChecked();
  await expect(group.getByLabel('طالب رحلة ب')).toHaveCount(0);
  if(process.env.WORLD_UI_CAPTURE==='1')await group.screenshot({path:'test-results/world-teacher-support-390.png'});
  await group.getByLabel(/راجعت الاختبار المختار/).check();
  const assignment=page.waitForResponse(r=>r.url().endsWith('/'+assessmentId+'/assignments')&&r.request().method()==='POST');
  await page.getByRole('button',{name:/حفظ التكليف/}).click();
  const saved=await assignment;expect(saved.status()).toBe(201);
  const payload=saved.request().postDataJSON();expect(payload).toMatchObject({schoolId,classIds:[],userIds:[expect.any(String)],expectedClassId:classId});
  // Closing the draft UI may navigate before the POST body can be read. Verify actual persistence independently.
  const stored=await page.request.get('/api/v1/assessments/'+assessmentId+'/assignments?page=1&limit=20');expect(stored.status()).toBe(200);
  const entries=(await stored.json()).items;const newAssignment=entries.find((a:{maxAttemptsOverride:number|null})=>a.maxAttemptsOverride===2);expect(newAssignment?.id).toBeTruthy();
  // Staff list deliberately omits target IDs. Verify actual access with both learners.
  for(const [email,targeted] of [[studentEmail,true],[student2Email,false]] as const){
    await login(page,email,password);const mine=await page.request.get('/api/v1/assessment-assignments/mine?page=1&limit=30');expect(mine.status()).toBe(200);
    const assignments=(await mine.json()).items;expect(assignments.some((x:{assignmentId:string})=>x.assignmentId===newAssignment.id)).toBe(targeted);
  }
  console.log('ACTUAL_TEACHER_EVIDENCE_SUPPORT_GROUP_TARGET_ONLY');
});

test('actual teacher nomination stays review-only and supervisor class scope is enforced',async({page,browser,baseURL})=>{
  test.skip(process.env.SCHOOL_ADMIN_LIVE!=='1','requires disposable real stack');
  test.setTimeout(180000);page.setDefaultTimeout(15000);
  for(const url of [baseURL,process.env.E2E_API_TARGET]) expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(url!).hostname);
  const {password,schoolId,school,classId,userEmail,studentEmail,supervisorEmail,supervisorId}=await setupRoleSchool(page);
  async function withRole(email:string,work:(rolePage:Page)=>Promise<void>){
    const ctx=await browser.newContext({baseURL,viewport:{width:820,height:900}});
    try{const rolePage=await ctx.newPage();rolePage.setDefaultTimeout(15000);await login(rolePage,email,password);await work(rolePage);}
    finally{await ctx.close();}
  }
  let prior:{xp:number;ap:number;pending:number;reserved:number};
  const balance=(a:{xpBalance:number;apAvailable:number;apPending:number;apReserved:number})=>({xp:a.xpBalance,ap:a.apAvailable,pending:a.apPending,reserved:a.apReserved});
  await withRole(studentEmail,async p=>{
    const previous=await p.request.get('/api/v1/rewards/me');expect(previous.status()).toBe(200);
    prior=balance((await previous.json()).account);
  });
  await withRole(userEmail,async p=>{
    await p.goto('/school-teacher-dashboard?schoolId='+schoolId+'&tab=overview');
    const panel=p.getByRole('region',{name:'ترشيحات التميز للمراجعة'});
    await panel.getByRole('button',{name:/ترشيحات التميز للمراجعة/}).click();
    await panel.getByLabel('الفصل والمادة').selectOption({index:1});
    await expect(panel.getByLabel('الطالب').locator('option')).toHaveCount(2);
    await panel.getByLabel('الطالب').selectOption({label:'طالب رحلة أ'});
    await panel.getByLabel('سبب الترشيح (دون درجات أو بيانات حساسة)').fill('ترشيح للمراجعة فقط');
    const sent=p.waitForResponse(r=>r.url().endsWith('/teacher/nominations')&&r.request().method()==='POST');
    await panel.getByRole('button',{name:'حفظ ترشيح للمراجعة'}).click();
    expect((await sent).status()).toBe(200);
    await expect(panel.getByText('بانتظار المراجعة',{exact:true})).toBeVisible();
    for(const width of [390,820,1440]){
      await p.setViewportSize({width,height:900});
      await expect.poll(()=>p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    }
  });
  await withRole(supervisorEmail,async p=>{
    await p.goto('/supervisor-dashboard?tab=overview');
    const panel=p.getByRole('region',{name:'ترشيحات التميز للمراجعة'});
    await panel.getByRole('button',{name:/ترشيحات التميز للمراجعة/}).click();
    await expect(panel.getByText('لا توجد ترشيحات ضمن نطاقك الحالي.')).toBeVisible();
  });
  const csrf=(await(await page.request.get('/api/v1/auth/csrf')).json()).csrfToken;
  expect((await page.request.put(school+'/supervisors/'+supervisorId,{headers:{'X-CSRF-Token':csrf},data:{scope:'classes',classIds:[classId]}})).status()).toBe(200);
  await withRole(supervisorEmail,async p=>{
    await p.goto('/supervisor-dashboard?tab=overview');
    const panel=p.getByRole('region',{name:'ترشيحات التميز للمراجعة'});
    await panel.getByRole('button',{name:/ترشيحات التميز للمراجعة/}).click();
    await expect(panel.getByText('ترشيح للمراجعة فقط',{exact:true})).toBeVisible();
    await panel.getByRole('button',{name:'تسجيل المراجعة دون منح'}).click();
    await expect(panel.getByText('تمت المراجعة دون منح',{exact:true})).toBeVisible();
  });
  await withRole(userEmail,async p=>{
    await p.goto('/school-teacher-dashboard?schoolId='+schoolId+'&tab=overview');
    const panel=p.getByRole('region',{name:'ترشيحات التميز للمراجعة'});
    await panel.getByRole('button',{name:/ترشيحات التميز للمراجعة/}).click();
    await expect(panel.getByText('تمت المراجعة دون منح',{exact:true})).toBeVisible();
  });
  await withRole(studentEmail,async p=>{
    const after=await p.request.get('/api/v1/rewards/me');expect(after.status()).toBe(200);
    expect(balance((await after.json()).account)).toEqual(prior);
  });
  console.log('ACTUAL_REWARD_SCHOOL_NOMINATION_REVIEW_ONLY');
});
