import { expect, test, type Page } from '@playwright/test';
const LIVE=process.env.QF7_LIVE==='1';
const required=(name:string)=>{const value=process.env[name];if(!value)throw new Error(name+' is required');return value;};
async function login(page:Page){
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await expect(page.getByRole('dialog')).toBeVisible({timeout:30000});
  await page.locator('#smart-login-input').fill(required('QF7_ADMIN_EMAIL'));
  await page.locator('#smart-login-password').fill(required('QF7_PASSWORD'));
  const result=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();
  expect((await result).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/,{timeout:30000});
}
test.describe('T6b real local path display settings',()=>{
  test.skip(!LIVE,'requires isolated local stack and QF7_LIVE=1');
  test('visual switches persist exact flags without revoking the active path',async({page})=>{
    test.setTimeout(120000);
    for(const key of ['PLAYWRIGHT_BASE_URL','E2E_API_TARGET']){
      const u=new URL(required(key));expect(u.protocol).toBe('http:');expect(['127.0.0.1','localhost','[::1]']).toContain(u.hostname);
    }
    await login(page);
    const headers={'X-CSRF-Token':(await(await page.request.get('/api/v1/auth/csrf')).json()).csrfToken};
    const suffix=Date.now().toString(36).toUpperCase();
    const created=await page.request.post('/api/v1/taxonomy/admin/paths',{headers,data:{code:'T6BDISPLAY-'+suffix,name:'مسار عرض تجريبي '+suffix,showInHome:true,showInNavbar:true,showMockExamCard:true,showPackageCard:true,showSubjectCards:true}});
    expect(created.status(),await created.text()).toBe(201);const id=(await created.json()).path.id as string;
    await page.goto('/admin-dashboard/taxonomy?path='+id+'&pathTab=settings');
    const mock=page.getByRole('switch',{name:'إظهار بطاقة الاختبارات المحاكية'}),home=page.getByRole('switch',{name:'إظهار في الصفحة الرئيسية'});
    await expect(mock).toHaveAttribute('aria-checked','true');await expect(home).toHaveAttribute('aria-checked','true');
    const patches:string[]=[];
    const track=(r:import('@playwright/test').Request)=>{if(r.method()==='PATCH'&&r.url().endsWith('/api/v1/taxonomy/admin/paths/'+id))patches.push(r.postData()||'');};
    page.on('request',track);
    try{
      await mock.click();await expect(mock).toHaveAttribute('aria-checked','false');await expect(mock).toBeEnabled();
      await home.click();await expect(home).toHaveAttribute('aria-checked','false');await expect(home).toBeEnabled();
    }finally{page.off('request',track);}
    expect(patches.map(s=>JSON.parse(s))).toEqual([{showMockExamCard:false},{showInHome:false}]);
    const adminRead=await page.request.get('/api/v1/taxonomy/admin/bootstrap');expect(adminRead.status()).toBe(200);
    const saved=(await adminRead.json()).paths.find((p:{id:string})=>p.id===id);
    expect(saved).toMatchObject({id,status:'active',showMockExamCard:false,showInHome:false,showInNavbar:true,showSubjectCards:true,showPackageCard:true});
    const publicRead=await page.request.get('/api/v1/taxonomy/bootstrap?phase=full');expect(publicRead.status()).toBe(200);
    const publicPath=(await publicRead.json()).paths.find((p:{id:string})=>p.id===id);
    expect(publicPath).toMatchObject({id,showMockExamCard:false,showInHome:false,showSubjectCards:true,showPackageCard:true});
    await page.reload();await expect(mock).toHaveAttribute('aria-checked','false');await expect(home).toHaveAttribute('aria-checked','false');
    console.log('ACTUAL_T6_PATH_DISPLAY_FLAGS_ACTIVE_PATH_PERSISTS');
  });
});
