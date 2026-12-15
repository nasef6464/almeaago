import {launch,newPage,login,save} from './lib.mjs';
import {nav,evSince,shot,events} from './phase2-f-lib.mjs';
const browser=await launch();
const {page}=await newPage(browser,'f-recon');
await login(page,'<redacted-email>');
const sections=['users','commerce','notifications','announcements','ai','classroom','reports','operations','integrations'];
const out={};
for(const s of sections){
  const before=events.length;
  try{
    const d=await nav(page,'/admin-dashboard/'+s);
    out[s]={url:d.url,headings:d.headings,buttons:d.buttons,inputs:d.inputs,body:d.bodyStart,events:evSince(before)};
    await shot(page,'phase2-f-recon-'+s);
    console.log('==',s,'|',d.headings.join(' / '));
    console.log(' btns:',d.buttons.join(' | ').slice(0,1000));
    console.log(' inputs:',d.inputs.map(i=>(i.label||i.ph||i.type)+(i.opts?'['+i.opts.join('/')+']':'')).join(' | ').slice(0,900));
  }catch(e){ out[s]={error:String(e).slice(0,200)}; console.log(s,'ERR',String(e).slice(0,150)); }
}
save('phase2-f-01-recon.json',out);
await browser.close();
