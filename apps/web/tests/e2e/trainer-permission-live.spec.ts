import {expect,test,type Page} from '@playwright/test';
const coach='018f0000-0000-7000-8000-000000000007';
async function signIn(page:Page,email:string){
  await page.goto('/login',{waitUntil:'domcontentloaded'});
  await page.locator('#smart-login-input').fill(email);
  await page.locator('#smart-login-password').fill(process.env.QF7_PASSWORD!);
  const logged=page.waitForResponse(r=>r.url().endsWith('/auth/login')&&r.request().method()==='POST');
  await page.locator('#smart-login-submit').click();expect((await logged).status()).toBe(200);
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}

test('manager changes trainer approval independently of course permissions and reloads',async({page,baseURL})=>{
  test.skip(process.env.QF7_LIVE!=='1','isolated Go/PG/Redis stack only');
  expect(['127.0.0.1','localhost','[::1]']).toContain(new URL(baseURL!).hostname);
  await signIn(page,process.env.QF7_ADMIN_EMAIL!);
  await page.goto('/admin-dashboard/trainers');
  const edit=page.getByRole('row').filter({hasText:'coach@almeaa.com'}).getByTitle('تعديل المستخدم');
  const grant=page.getByRole('checkbox',{name:'اعتماد وإرجاع الأسئلة المسندة'});
  const courses=page.getByRole('checkbox',{name:'إدارة الدورات'});
  const bank=page.getByRole('checkbox',{name:'إدارة بنك الأسئلة'});
  for(const enabled of [true,false]){
    await edit.click();
    await expect(courses).toBeChecked();
    await bank.check();
    await grant.setChecked(enabled);
    const saved=page.waitForResponse(r=>r.url().endsWith('/trainer-scopes/'+coach)&&r.request().method()==='PUT');
    await page.getByRole('button',{name:'حفظ التعديلات'}).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByText('تم تحديث بيانات المستخدم بنجاح.')).toBeVisible();
    await page.reload();
    await edit.click();
    await expect(courses).toBeChecked();
    await expect(bank).toBeChecked();
    await expect(grant).toBeChecked({checked:enabled});
    await page.getByRole('button',{name:'إلغاء',exact:true}).click();
  }
});
