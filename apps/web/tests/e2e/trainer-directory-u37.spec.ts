import { expect, test } from '@playwright/test';

for (const live of [true, false]) {
  test(live ? 'trainer finds live lesson 51 after a full page of recorded lessons' : 'trainer can search quizzes beyond the first 50', async ({page})=>{
    await page.setViewportSize({width:live?390:1440,height:900});
    const lessons = Array.from({length:101},(_,i)=>({id:String(i+1),title:'درس رقم '+(i+1),
      type:i<50?'video':'zoom',workflowStatus:'draft',revision:1,skillIds:[],presentation:{}}));
    const requests: URLSearchParams[] = [];
    let fail = false;
    await page.route(url=>url.pathname.startsWith('/api/'),route=>{
      const {pathname,searchParams:q} = new URL(route.request().url());
      const send=(json:unknown)=>route.fulfill({json});
      if(pathname.endsWith('/auth/me'))return send({user:{id:'trainer-u37',name:'مدرب',roles:['teacher'],role:'teacher'}});
      if(pathname.endsWith('/taxonomy/bootstrap'))return send({paths:[],subjects:[],levels:[],skills:[]});
      if(pathname.endsWith('/reports/trainer-overview'))return send({courses:{total:0},skills:[]});
      if(pathname.endsWith(live?'/lessons':'/assessments')){
        requests.push(q);
        if(fail)return route.fulfill({status:503,json:{message:'Unavailable'}});
        const p=Number(q.get('page')||1),limit=Number(q.get('limit')||50);
        const rows=lessons.filter(l=>(q.get('lessonType')!=='live'||l.type==='zoom')&&l.title.includes(q.get('search')||''));
        if (live && q.get('search')==='legacy') return send({items:[],page:1,limit,hasMore:false});
        return send({lessonType:q.get('lessonType'),items:rows.slice((p-1)*limit,p*limit),page:p,limit,hasMore:p*limit<rows.length});
      }
      return send({items:[],ads:[],announcements:[],hasMore:false});
    });
    await page.goto('/trainer-dashboard');
    await expect(page.getByText('الاختبارات والتقييمات',{exact:true}).first()).toBeVisible();
    expect(requests).toHaveLength(0);
    await page.getByText(live?'اللقاءات المباشرة':'الاختبارات والتقييمات',{exact:true}).first().click();
    if(!live){
      const q=page.getByRole('searchbox',{name:'بحث في الاختبارات'});
      await expect(page.getByText('درس رقم 1',{exact:true})).toBeVisible();
      await q.fill('س'.repeat(81));
      await expect(page.getByText(/نص البحث طويل/)).toBeVisible();
      expect(requests).toHaveLength(1);
      await q.fill('رقم 101');
      await expect(page.getByText('درس رقم 101',{exact:true})).toBeVisible();
      await q.fill('رقم 12345');
      await expect(page.getByText('لا توجد نتائج مطابقة للبحث.')).toBeVisible();
      await q.fill('');
      await expect(page.getByText('درس رقم 1',{exact:true})).toBeVisible();
      return;
    }
    await expect(page.getByText('درس رقم 51',{exact:true})).toBeVisible();
    expect(requests[0].get('lessonType')).toBe('live');
    expect(requests[0].get('limit')).toBe('20');
    const next=page.getByRole('button',{name:'التالي',exact:true});
    await next.click();
    await expect(page.getByText('درس رقم 71',{exact:true})).toBeVisible();
    await next.click();
    await expect(page.getByText('درس رقم 101',{exact:true})).toBeVisible();
    await expect(next).toBeDisabled();
    const search=page.getByRole('searchbox',{name:'بحث في اللقاءات المباشرة'});
    await search.fill('legacy');
    await expect(page.getByRole('alert').filter({hasText:'تعذر تحميل'})).toBeVisible();
    await expect(page.getByText('لا توجد نتائج مطابقة للبحث.')).toHaveCount(0);
    fail=true;
    await search.fill('رقم 51');
    const retry=page.getByRole('button',{name:'إعادة المحاولة'});
    await expect(retry).toBeVisible();
    expect(requests.at(-1)?.get('page')).toBe('1');
    fail=false;
    await retry.click();
    await expect(page.getByText('درس رقم 51',{exact:true})).toBeVisible();
    await expect(page.getByText('درس رقم 101',{exact:true})).toHaveCount(0);
  });
}
