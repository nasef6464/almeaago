import { expect, test, type Page, type Route } from '@playwright/test';

const admin={id:'display-admin',email:'display@school.test',name:'مدير اختبار',status:'active',avatarUrl:'',emailVerified:true,role:'admin',roles:['admin']};
const initialPaths=[
  {id:'p-a',code:'A',name:'نافس اختبار أ',description:'',status:'active',sortOrder:1,showInHome:true,showInNavbar:true,showSubjectCards:true,showMockExamCard:true,showPackageCard:true,settings:{stageSelection:'required',stageLabel:'المرحلة'}},
  {id:'p-b',code:'B',name:'مسار اختبار ب',description:'',status:'active',sortOrder:2,showInHome:true,showInNavbar:true,showSubjectCards:true,showMockExamCard:true,showPackageCard:true},
];
const reply=(r:Route,body:unknown,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});

async function setup(page:Page,failFirst=false){
  const paths=structuredClone(initialPaths),patches:Array<{id:string;body:Record<string,unknown>}>=[];
  let bootstraps=0,resources=0,held:Promise<void>|undefined;
  await page.route('**/api/v1/**',r=>reply(r,{},404));
  await page.route('**/api/v1/auth/me',r=>reply(r,{user:admin}));
  await page.route('**/api/v1/auth/csrf',r=>reply(r,{csrfToken:'csrf-display-test'}));
  await page.route('**/api/v1/taxonomy/admin/bootstrap',r=>{bootstraps++;return reply(r,{paths,levels:[],subjects:[],skills:[]});});
  for(const path of ['courses','commerce/products','assessments','library']) {
    await page.route('**/api/v1/'+path+'?**',r=>{resources++;return reply(r,{items:[],page:1,limit:100,hasMore:false});});
  }
  await page.route('**/api/v1/taxonomy/admin/paths/*',async r=>{
    const id=new URL(r.request().url()).pathname.split('/').at(-1)!;
    const body=r.request().postDataJSON();patches.push({id,body});
    if(held)await held;
    if(failFirst&&patches.length===1)return reply(r,{message:'حفظ غير متاح الآن'},503);
    const path=paths.find(p=>p.id===id);
    if(!path)return reply(r,{},404);
    Object.assign(path,body);
    return reply(r,{path});
  });
  await page.goto('/admin-dashboard/taxonomy?path=p-a&pathTab=settings');
  await expect(page.getByRole('heading',{name:'إعدادات الظهور في المنصة وتجربة الطالب'})).toBeVisible();
  return {patches,get bootstraps(){return bootstraps;},get resources(){return resources;},hold(p:Promise<void>){held=p;}};
}

test('T6b path display switches are accessible, serialized and update confirmed state without unrelated reads',async({page})=>{
  const f=await setup(page);
  const toggle=page.getByRole('switch',{name:'إظهار بطاقة الاختبارات المحاكية'});
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await expect(page.getByRole('switch',{name:'إظهار في الصفحة الرئيسية'})).toBeVisible();
  await expect(page.getByText(/لا تلغي.*الاشتراك/)).toBeVisible();
  await expect.poll(()=>f.resources).toBeGreaterThanOrEqual(4);
  const initialBootstraps=f.bootstraps,initialResources=f.resources;
  let release!:()=>void;f.hold(new Promise<void>(resolve=>release=resolve));
  try {
    await toggle.click();await expect.poll(()=>f.patches.length).toBe(1);
    await expect(toggle).toBeDisabled();
    await expect(page.getByRole('switch',{name:'إظهار في القائمة العلوية'})).toBeDisabled();
  } finally {release();}
  await expect(toggle).toHaveAttribute('aria-checked','false');await expect(toggle).toBeEnabled();
  expect(f.patches).toEqual([{id:'p-a',body:{showMockExamCard:false}}]);
  expect(f.bootstraps).toBe(initialBootstraps); expect(f.resources).toBe(initialResources);
});

test('T6b a rejected display update keeps the saved value and retry targets the same path',async({page})=>{
  const f=await setup(page,true);
  const toggle=page.getByRole('switch',{name:'إظهار في الصفحة الرئيسية'});
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await toggle.click();
  await expect(page.getByText('حفظ غير متاح الآن')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked','false');
  expect(f.patches).toEqual([{id:'p-a',body:{showInHome:false}},{id:'p-a',body:{showInHome:false}}]);
});

test('T6b changing path while a saved switch is pending never changes another path',async({page})=>{
  const f=await setup(page);
  const toggle=page.getByRole('switch',{name:'إظهار بطاقة الاختبارات المحاكية'});
  let release!:()=>void;f.hold(new Promise<void>(resolve=>release=resolve));
  try {
    await toggle.click();await expect.poll(()=>f.patches.length).toBe(1);
    await page.getByRole('button',{name:'مسار اختبار ب B نشط',exact:true}).click();
    await expect(page.getByRole('heading',{name:'مسار اختبار ب',exact:true})).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-checked','true');
    await expect(toggle).toBeDisabled();
  } finally {release();}
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveAttribute('aria-checked','true');
  await page.getByRole('button',{name:'نافس اختبار أ A نشط',exact:true}).click();
  await expect(toggle).toHaveAttribute('aria-checked','false');
  expect(f.patches).toEqual([{id:'p-a',body:{showMockExamCard:false}}]);
});
