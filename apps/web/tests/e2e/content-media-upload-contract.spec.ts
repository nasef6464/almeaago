import { expect, test } from '@playwright/test';

test('content upload honors signed POST via real browser XHR and completes the verified asset', async ({page,baseURL})=>{
  const origin=new URL(baseURL!).origin;
  // Same host but a different origin; all its requests are intercepted.
  // A credentialed XHR would be eligible to send the synthetic cookie.
  const storageURL=new URL(origin);
  storageURL.port=String(Number(storageURL.port)+1);
  const storageOrigin=storageURL.origin;
  await page.context().addCookies([{name:'synthetic_media_session',value:'test-only',url:origin}]);
  const requests:string[]=[];
  const external:string[]=[];
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin){external.push(url.href);return route.abort();}
    return route.continue();
  });
  await page.route('**/__content_media_fixture',route=>route.fulfill({
    status:200,contentType:'text/html',body:'<!doctype html><html><body>synthetic upload fixture</body></html>',
  }));
  const pending={id:'asset-1',publicUrl:'',mimeType:'image/png',sizeBytes:3,status:'pending_upload'};
  await page.route('**/api/v1/media/uploads/presign',async route=>{
    requests.push('presign');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-fixture');
    expect((await route.request().allHeaders()).cookie).toContain('synthetic_media_session=test-only');
    expect(route.request().postDataJSON()).toMatchObject({kind:'course_thumbnail',questionCode:'CRS-fixture',mimeType:'image/png',sizeBytes:3});
    return route.fulfill({json:{asset:pending,uploadRequired:true,upload:{url:storageOrigin+'/__mock_store_signed_form',method:'POST',formFields:{signature:'synthetic-only',key:'fixture'}}}});
  });
  await page.route(storageOrigin+'/__mock_store_signed_form',async route=>{
    const corsHeaders={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Credentials':'true'};
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:corsHeaders});
    requests.push('POST');
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['content-type']).toContain('multipart/form-data; boundary=');
    expect(route.request().headers()['x-csrf-token']).toBeUndefined();
    expect((await route.request().allHeaders()).cookie).toBeUndefined();
    const body=route.request().postData()||'';
    for(const value of ['name="signature"','synthetic-only','name="key"','fixture','name="file"; filename="fixture.png"','xyz'])expect(body).toContain(value);
    return route.fulfill({status:201,body:'',headers:corsHeaders});
  });
  await page.route('**/api/v1/media/uploads/asset-1/complete',route=>{
    requests.push('complete');
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-fixture');
    return route.fulfill({json:{asset:{...pending,status:'active',publicUrl:''}}});
  });
  await page.goto(origin+'/__content_media_fixture');
  const result=await page.evaluate(async()=>{
    const modulePath='/src/features/content/api/media-upload-client.ts';
    const {uploadMediaFile}=await import(modulePath);
    const progress:number[]=[];
    const asset=await uploadMediaFile({file:new File(['xyz'],'fixture.png',{type:'image/png'}),kind:'course_thumbnail',code:'CRS-fixture',getCsrfToken:async()=> 'csrf-fixture',onProgress:(p:number)=>progress.push(p)});
    return {asset,progress};
  });
  expect(result.asset).toEqual({assetId:'asset-1',publicUrl:'',mimeType:'image/png',sizeBytes:3});
  expect(result.progress.at(-1)).toBe(100);
  expect(result.progress.filter((n:number)=>n===100)).toHaveLength(1);
  expect(requests).toEqual(['presign','POST','complete']);
  expect(external).toEqual([]);
});
