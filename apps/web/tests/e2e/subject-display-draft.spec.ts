import { expect, test, type Page, type Route } from '@playwright/test';
const admin={id:'subject-admin',email:'subject@school.test',name:'مدير اختبار',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const base={paths:[{id:'p-a',code:'NAFES',name:'نافس اختبار',description:'',status:'active',sortOrder:1}],levels:[],skills:[],subjects:[
  {id:'s-a',pathId:'p-a',code:'MATH',name:'رياضيات تجريبية',status:'active',sortOrder:1,color:'indigo',settings:{showTests:true,showSubjectMocks:false,lockTestsForNonSubscribers:false,untouched:'preserve'}},
  {id:'s-b',pathId:'p-a',code:'READ',name:'قراءة تجريبية',status:'active',sortOrder:2,settings:{showTests:true,showSubjectMocks:false}},
]};
const reply=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

async function setup(page:Page,failFirst=false,legacyEmptyColor=false){
  const data=structuredClone(base),patches:Array<Record<string,unknown>>=[];
  if(legacyEmptyColor){data.subjects[0].color='';data.subjects[0].name+=' ';}
  let bootstraps=0,held:Promise<void>|undefined;
  await page.route('**/api/v1/**',r=>reply(r,{},404));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>reply(r,{csrfToken:'csrf-synthetic-subject'}));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>{bootstraps++;return reply(r,data);});
  for(const path of ['courses','commerce/products','assessments','library']){
    await page.route('**/api/v1/'+path+'?**',r=>reply(r,{items:[],page:1,limit:100,hasMore:false}));
  }
  await page.route('**/api/v1/taxonomy/admin/subjects/s-a',async r=>{
    const body=r.request().postDataJSON() as {name?:string;color?:string;settings?:Record<string,unknown>};patches.push(body);
    if(held)await held;
    if(failFirst&&patches.length===1)return reply(r,{message:'لم يُحفظ تعديل المادة'},503);
    const subject=data.subjects[0];if(body.name!==undefined)subject.name=body.name;if(body.color!==undefined)subject.color=body.color;
    if(body.settings)subject.settings={...subject.settings,...body.settings};
    // Real endpoint acknowledges target identity and core fields.
    return reply(r,{subject:{id:subject.id,pathId:subject.pathId,name:subject.name,code:subject.code,sortOrder:subject.sortOrder}});
  });
  await page.goto('/admin-dashboard/taxonomy?path=p-a&subject=s-a&subjectTab=settings');
  await expect(page.getByRole('heading',{name:/التحكم بصفحة الطالب والعرض/})).toBeVisible();
  return {patches,get bootstraps(){return bootstraps;},hold(p:Promise<void>){held=p;}};
}

test('T6c unsaved subject edits stay local and navigation returns to confirmed settings',async({page})=>{
  const f=await setup(page),name=page.getByRole('textbox',{name:'اسم المادة',exact:true}),mocks=page.getByRole('checkbox',{name:'تبويب "محاكيات المادة"'}),tests=page.getByRole('checkbox',{name:'تبويب "الاختبارات والتقييم"'});
  await expect(name).toHaveValue('رياضيات تجريبية');await expect(mocks).not.toBeChecked();await expect(tests).toBeChecked();
  await name.fill('اسم غير محفوظ');await mocks.check();await tests.uncheck();
  await expect(page.getByText('تعديلات غير محفوظة')).toBeVisible();
  await expect(page.getByRole('heading',{name:/التحكم بصفحة الطالب والعرض \(رياضيات تجريبية\)/})).toBeVisible();
  await page.getByRole('button',{name:'الاختبارات والتقييمات',exact:true}).click();
  await page.getByRole('button',{name:'إعدادات المادة',exact:true}).click();
  await expect(name).toHaveValue('رياضيات تجريبية');await expect(mocks).not.toBeChecked();await expect(tests).toBeChecked();
  expect(f.patches).toEqual([]);
});

test('T6c saving only changed subject flags preserves independent mocks and keeps draft after failure',async({page})=>{
  const f=await setup(page,true);
  const mocks=page.getByRole('checkbox',{name:'تبويب "محاكيات المادة"'}),tests=page.getByRole('checkbox',{name:'تبويب "الاختبارات والتقييم"'}),lock=page.getByRole('checkbox',{name:'قفل الاختبارات الموروثة لغير المشتركين'}),save=page.getByRole('button',{name:'حفظ التعديلات'});
  await expect(save).toBeDisabled();
  await mocks.check();await tests.uncheck();await save.click();
  await expect(page.getByText('لم يُحفظ تعديل المادة')).toBeVisible();
  await expect(mocks).toBeChecked();await expect(tests).not.toBeChecked();await expect(lock).not.toBeChecked();
  await expect(save).toBeEnabled();
  const before=f.bootstraps;
  await save.click();await expect(save).toBeDisabled();
  await expect(page.getByText('تم حفظ إعدادات المادة بنجاح')).toBeVisible();
  await expect(mocks).toBeChecked();await expect(tests).not.toBeChecked();
  const delta={settings:{showTests:false,showSubjectMocks:true}};
  expect(f.patches).toEqual([delta,delta]);expect(f.bootstraps).toBe(before);
});

test('T6c discarding edits and a pending save never mutate the canonical view before success',async({page})=>{
  const f=await setup(page);
  const name=page.getByRole('textbox',{name:'اسم المادة',exact:true}),save=page.getByRole('button',{name:'حفظ التعديلات'}),discard=page.getByRole('button',{name:'تجاهل التعديلات'});
  await name.fill('تعديل موقت');await discard.click();await expect(name).toHaveValue('رياضيات تجريبية');await expect(save).toBeDisabled();
  let release!:()=>void;f.hold(new Promise<void>(resolve=>release=resolve));
  try{
    await name.fill('رياضيات معدلة');await save.click();await expect.poll(()=>f.patches.length).toBe(1);
    await expect(name).toBeDisabled();await expect(discard).toBeDisabled();await expect(save).toBeDisabled();
    await expect(page.getByRole('heading',{name:/التحكم بصفحة الطالب والعرض \(رياضيات تجريبية\)/})).toBeVisible();
  }finally{release();}
  await expect(page.getByRole('heading',{name:/التحكم بصفحة الطالب والعرض \(رياضيات معدلة\)/})).toBeVisible();
  await expect(save).toBeDisabled();expect(f.patches).toEqual([{name:'رياضيات معدلة'}]);
});

test('T6c unchecked saved mock flag is not implicitly committed by switching admin tabs',async({page})=>{
  const f=await setup(page);
  const mock=page.getByRole('checkbox',{name:'تبويب "محاكيات المادة"'});
  await expect(mock).not.toBeChecked();await mock.check();
  await page.getByRole('button',{name:'الاختبارات والتقييمات',exact:true}).click();
  await page.getByRole('button',{name:'إعدادات المادة',exact:true}).click();
  await expect(mock).not.toBeChecked();
  expect(f.patches).toEqual([]);
});


test('T6c a legacy empty color or untrimmed saved name is not considered an edit',async({page})=>{
  const f=await setup(page,false,true);
  await expect(page.getByRole('button',{name:'حفظ التعديلات'})).toBeDisabled();
  await expect(page.getByRole('button',{name:'لون المادة نيلي'})).toHaveAttribute('aria-pressed','true');
  expect(f.patches).toEqual([]);
});
