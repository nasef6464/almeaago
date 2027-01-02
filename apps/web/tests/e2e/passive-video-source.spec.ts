import {expect,test,type Page,type Route} from '@playwright/test';
import path from 'node:path';
import {installBaselineMocks} from './fixtures/mockBaseline';
const localVideo=path.resolve('tests/e2e/fixtures/course-player-qa.webm');
const signed='https://media.example.invalid/lesson.webm?X-Amz-Signature=A%2BB%3D&part=1&part=2';
const json=(route:Route,body:unknown,status=200)=>route.fulfill({status,json:body});
const teacher={id:'teacher-1',name:'حساب المعلم',email:'teacher@example.invalid',role:'teacher',roles:['teacher'],status:'active',emailVerified:true};
const course={id:'course-passive',pathId:'path-p',subjectId:'subject-p',title:'الدورة التجريبية',description:'وصف الدورة',instructorName:'المعلم',durationMinutes:40,level:'beginner',certificateEnabled:false,dripContentEnabled:false,modules:[],access:{allowed:false,configured:true,reason:'preview'},ownerType:'teacher',ownerUserId:'teacher-1',workflowStatus:'draft',presentation:{}};
async function interceptMedia(page:Page){
  const requests:string[]=[];
  await page.route('https://www.youtube-nocookie.com/**',route=>{requests.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<p>synthetic embed only</p>'})});
  await page.route('https://www.youtube.com/**',route=>{requests.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<p>synthetic embed only</p>'})});
  await page.route('https://player.vimeo.com/**',route=>{requests.push(route.request().url());return route.fulfill({contentType:'text/html',body:'<p>synthetic embed only</p>'})});
  await page.route('https://media.example.invalid/**',route=>{requests.push(route.request().url());return route.request().url().includes('/missing.webm')?route.abort():route.fulfill({contentType:'video/webm',path:localVideo})});
  // Block accidental provider requests beyond the single passive iframe.
  await page.route('https://drive.google.com/**',route=>{requests.push(route.request().url());return route.abort()});
  return requests;
}
function recordProductWrites(page:Page){const writes:string[]=[];page.on('request',request=>{if(new URL(request.url()).pathname.startsWith('/api/v1/')&&request.method()!=='GET')writes.push(request.url())});return writes}

for(const item of [
  {name:'YouTube normalized',url:'https://m.youtube.com/shorts/abcDE1234_-',iframe:'https://www.youtube.com/embed/abcDE1234_-'},
  {name:'YouTube explicit embed playback',url:'https://youtube.com/embed/abcDE1234_-?start=12&end=90&autoplay=1&enablejsapi=1',iframe:'https://www.youtube.com/embed/abcDE1234_-?start=12&end=90'},
  {name:'signed direct no autoplay',url:signed,native:true},
  {name:'invalid',url:'https://www.youtube.com/watch?v=short'},
  {name:'malformed metadata',url:{untrusted:'not a URL'}},
  {name:'native load failure',url:'https://media.example.invalid/missing.webm',failed:true},
  {name:'unsupported Vimeo trailer',url:'https://vimeo.com/12345'},
]){
 test('actual guest trailer '+item.name,async({page})=>{
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me',route=>json(route,{user:null}));
  await page.route('**/api/v1/learning-spaces/courses/course-passive',route=>json(route,{course:{...course,presentation:{trailerVideoUrl:item.url}}}));
  const media=await interceptMedia(page);const writes=recordProductWrites(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/course/course-passive');
  await expect(page.getByRole('heading',{name:course.title,level:1})).toBeVisible();
  expect(media).toEqual([]);
  await page.getByRole('button',{name:'مشاهدة برومو الدورة',exact:true}).click();
  if(item.iframe){
    await expect(page.locator('iframe[title^="الفيديو الترويجي"]')).toHaveAttribute('src',item.iframe);
    await expect.poll(()=>media.includes(item.iframe!)).toBe(true);
    await expect.poll(()=>media.includes(item.iframe!)).toBe(true);
   expect(media.every(url=>url===item.iframe)).toBe(true);
  }else if(item.native){
    const video=page.locator('video[aria-label^="الفيديو الترويجي"]');
    await expect(video).toHaveAttribute('src',signed);
    expect(await video.evaluate((el:HTMLVideoElement)=>!el.autoplay&&el.controls)).toBe(true);
    await expect.poll(()=>media.includes(signed)).toBe(true);
    await expect.poll(()=>media.includes(signed)).toBe(true);
   expect(media.every(url=>url===signed)).toBe(true);
  }else if(item.failed){
    await expect(page.getByText('تعذر تشغيل الفيديو. يرجى مراجعة الرابط أو المحاولة لاحقًا.')).toBeVisible();
    expect(media).toEqual(['https://media.example.invalid/missing.webm']);
  }else{
    await expect(page.getByText('رابط الفيديو غير صالح أو مصدره غير مدعوم في هذه المعاينة.')).toBeVisible();
    expect(media).toEqual([]);
  }
  await page.getByRole('button',{name:'إغلاق الفيديو الترويجي',exact:true}).click();
  await expect(page.locator('iframe[title^="الفيديو الترويجي"],video[aria-label^="الفيديو الترويجي"]')).toHaveCount(0);
  expect(writes).toEqual([]);
 });
}

for(const item of [
  {name:'Vimeo',url:'https://vimeo.com/12345',source:'vimeo',iframe:'https://player.vimeo.com/video/12345'},
  {name:'YouTube explicit no-cookie embed playback',url:'https://www.youtube-nocookie.com/embed/abcDE1234_-?start=12&end=90&autoplay=0&enablejsapi=1',source:'youtube',iframe:'https://www.youtube-nocookie.com/embed/abcDE1234_-?start=12&end=90&autoplay=0'},
  {name:'signed upload preview',url:signed,source:'upload',native:true},
  {name:'mismatched declaration',url:signed,source:'youtube'},
]){
 test('actual owner passive lesson '+item.name,async({page})=>{
  await installBaselineMocks(page);
  await page.route('**/api/v1/auth/me',route=>json(route,{user:teacher}));
  await page.route(url=>url.pathname==='/api/v1/courses/course-passive',route=>json(route,{course}));
  await page.route(url=>url.pathname==='/api/v1/courses/course-passive/modules',route=>json(route,{modules:[{id:'module-1',title:'الوحدة',status:'active',sortOrder:1,lessons:[{lessonId:'lesson-passive',sortOrder:1,isPreview:false},{lessonId:'lesson-text',sortOrder:2,isPreview:false}]}]}));
  await page.route(url=>url.pathname==='/api/v1/lessons/lesson-passive',route=>json(route,{lesson:{id:'lesson-passive',title:'درس تجريبي',type:'video',contentText:'',videoUrl:item.url,videoSource:item.source,isLocked:false,assetIds:item.source==='upload'?['asset-1']:[],previewVideoUrl:item.source==='upload'?item.url:''}}));
  await page.route(url=>url.pathname==='/api/v1/lessons/lesson-text',route=>json(route,{lesson:{id:'lesson-text',title:'درس نصي',type:'text',contentText:'محتوى نصي',videoUrl:'',videoSource:'',isLocked:false}}));
  const media=await interceptMedia(page);const writes=recordProductWrites(page);
  await page.setViewportSize({width:820,height:844});
  await page.goto('/course-preview/course-passive');
  await expect(page.getByTestId('course-owner-preview-banner')).toContainText('معاينة للقراءة فقط');
  if(item.name.includes('no-cookie')){
   // Shared Plyr player: YouTube loads through its iframe API (intercepted
   // here), so assert the player shell mounted and only YouTube was contacted.
   await expect(page.locator('.almeaa-video-player')).toBeVisible();
   await expect.poll(()=>media.some(url=>url.includes('youtube'))).toBe(true);
   expect(media.every(url=>url.includes('youtube'))).toBe(true);
  }else if(item.iframe){
   await expect(page.locator('iframe[title="درس تجريبي"]')).toHaveAttribute('src',item.iframe);
   await expect.poll(()=>media.includes(item.iframe!)).toBe(true);
   expect(media.every(url=>url===item.iframe)).toBe(true);
  }else if(item.native){
   const video=page.locator('video[data-testid="lesson-video"]');
   await expect(video).toHaveAttribute('src',signed);
   await expect(video).toHaveAttribute('preload','metadata');
   expect(await video.evaluate((el:HTMLVideoElement)=>!el.autoplay)).toBe(true);
   await expect.poll(()=>media.includes(signed)).toBe(true);
   expect(media.every(url=>url===signed)).toBe(true);
  }else{
   await expect(page.getByRole('alert')).toContainText('رابط الفيديو غير صالح');
   expect(media).toEqual([]);
  }
  await page.getByRole('button',{name:'درس نصي',exact:true}).click();
  await expect(page.getByText('محتوى نصي',{exact:true})).toBeVisible();
  await expect(page.locator('iframe[title="درس تجريبي"],video[data-testid="lesson-video"],.almeaa-video-player')).toHaveCount(0);
  expect(writes).toEqual([]);
 });
}
