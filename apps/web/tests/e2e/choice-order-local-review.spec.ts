import {expect,test} from '@playwright/test';
test('actual shared preview: text and adjacent image-only RTL direction',async({page})=>{
 await page.goto('/tests/e2e/fixtures/choice-order-local-review.html');
 for(const width of [390,820,1440]){
  await page.setViewportSize({width,height:844});
  const read=async(id:string)=>page.getByTestId(id).locator('.automatic-choice-grid').evaluate(el=>({dir:getComputedStyle(el).direction,decl:el.getAttribute('data-choice-direction'),x:Array.from(el.children).slice(0,4).map(c=>Math.round(c.getBoundingClientRect().x))}));
  const en=await read('english'),ar=await read('arabic'),pic=await read('image-only');
  console.log('WIDTH',width,JSON.stringify({en,ar,pic}));
  expect(en.dir).toBe('ltr');expect(ar.dir).toBe('rtl');
  expect.soft(pic.dir,'Arabic image-only must not use an earlier English card').toBe('rtl');
 }
 await page.getByRole('button',{name:'Switch'}).click();
 const after=await page.getByTestId('switch').locator('.automatic-choice-grid').evaluate(el=>({dir:getComputedStyle(el).direction,decl:el.getAttribute('data-choice-direction')}));
 console.log('AFTER_SWITCH',JSON.stringify(after));expect.soft(after.dir).toBe('rtl');
});
