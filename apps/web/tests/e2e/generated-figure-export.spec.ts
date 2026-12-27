import {expect,test} from '@playwright/test';
const figures=[
  ['مثلث قائم',1080,720],
  ['دائرة وقطاع',960,780],
  ['مستطيل',1080,690],
  ['مستقيمان متوازيان',1140,720],
  ['خط أعداد',1260,420],
  ['محاور إحداثية',1020,1020],
  ['دائرة كهربائية',1200,750],
] as const;

for(const width of [390,820,1440]){
  test('real transparent generated PNG→WebP export on '+width,async({page},info)=>{
    await page.setViewportSize({width,height:900});
    await page.goto('/tests/e2e/fixtures/generated-figure-export.html');
    await page.getByText('مكتبة الرسومات — 7 قوالب علمية قابلة للتعديل').click();
    for(const [name,w,h] of figures){
      if(name==='محاور إحداثية'){
        const positions=await page.getByRole('img',{name:'رسم محاور إحداثية',exact:true}).evaluate((img:HTMLImageElement)=>{
          const text=decodeURIComponent(img.src.slice(img.src.indexOf(',')+1));
          const parsed=new DOMParser().parseFromString(text,'image/svg+xml');
          const svg=document.importNode(parsed.documentElement,true) as unknown as SVGSVGElement;
          svg.style.position='fixed';svg.style.left='-10000px';
          document.body.append(svg);
          try {
            const point=Array.from(svg.querySelectorAll('text')).find(el=>el.textContent?.includes('(3, 4)'))!;
            const tuple=Array.from(point.querySelectorAll('tspan')).find(el=>el.textContent==='(3, 4)')??point;
            const content=tuple.textContent!;
            return {x:tuple.getStartPositionOfChar(content.indexOf('3')).x,y:tuple.getStartPositionOfChar(content.indexOf('4')).x,tuple:tuple.localName,direction:getComputedStyle(tuple).direction};
          } finally {svg.remove();}
        });
        expect(positions.x).toBeLessThan(positions.y);
        expect(positions.tuple).toBe('tspan');
        expect(positions.direction).toBe('ltr');
      }
      await page.getByRole('button',{name:'إدراج رسم '+name,exact:true}).click();
      await expect(page.getByRole('status')).toContainText('تم تجهيز رسم «'+name+'»');
      const report=JSON.parse((await page.getByTestId('generated-report').textContent())!);
      expect([report.width,report.height]).toEqual([w,h]);
      expect(report.cornerAlphas).toEqual([0,0,0,0]);
      expect(report.webpCornerAlpha).toBe(0);
      expect(report.transparentFraction).toBeGreaterThan(0.4);
      expect(report.dark).toBeGreaterThan(400);
      expect(report.light).toBeGreaterThan(400);
      expect(report.blue).toBeGreaterThan(100);
      expect(report.webpBytes).toBeLessThan(250_000);
      expect(await page.getByTestId('generated-comparison').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      console.log(name,width,JSON.stringify(report));
      if(name==='مثلث قائم'||name==='دائرة وقطاع'||name==='محاور إحداثية'){
        await page.getByTestId('generated-comparison').screenshot({path:info.outputPath('figure-'+w+'-'+width+'.png')});
      }
    }
  });
}
