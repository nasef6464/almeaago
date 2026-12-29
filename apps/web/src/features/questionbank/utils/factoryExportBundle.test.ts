import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildStoredZip, crc32 } from './factoryExportZip.ts';
import { FACTORY_PACKAGE_SCHEMA_TEXT, FACTORY_PACKAGE_VALIDATOR_SOURCE } from './factoryPackageDocuments.ts';

function readZip(bytes:Uint8Array):Map<string,Buffer>{
  const buf=Buffer.from(bytes), view=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  let eocd=-1;
  for(let i=buf.length-22;i>=Math.max(0,buf.length-22-65535);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  assert.ok(eocd>=0,'EOCD');
  const count=view.getUint16(eocd+10,true); let ptr=view.getUint32(eocd+16,true); const entries=new Map<string,Buffer>();
  for(let n=0;n<count;n++){
    assert.equal(view.getUint32(ptr,true),0x02014b50);
    assert.equal(view.getUint16(ptr+10,true),0);
    const size=view.getUint32(ptr+20,true), nameLen=view.getUint16(ptr+28,true), extra=view.getUint16(ptr+30,true), comment=view.getUint16(ptr+32,true), local=view.getUint32(ptr+42,true);
    const name=buf.subarray(ptr+46,ptr+46+nameLen).toString('utf8');
    const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);
    entries.set(name,buf.subarray(start,start+size));
    ptr+=46+nameLen+extra+comment;
  }
  return entries;
}

test('ZIP builder stores entries with CRC32 and UTF-8 names', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
  const zip=buildStoredZip([{path:'a.txt',data:'hello'},{path:'dir/ب.json',data:'{"ok":true}'}]);
  const entries=readZip(zip);
  assert.equal(entries.get('a.txt')?.toString('utf8'),'hello');
  assert.equal(entries.get('dir/ب.json')?.toString('utf8'),'{"ok":true}');
  assert.throws(()=>buildStoredZip([{path:'../escape',data:'x'}]));
  assert.throws(()=>buildStoredZip([{path:'a',data:'1'},{path:'a',data:'2'}]));
});

test('embedded validator source matches the reference contract and runs', async () => {
  assert.ok(FACTORY_PACKAGE_SCHEMA_TEXT.includes('"title": "ALMEAA external written MCQ package'));
  assert.ok(FACTORY_PACKAGE_VALIDATOR_SOURCE.includes('export function splitBatches'));
  assert.ok(FACTORY_PACKAGE_VALIDATOR_SOURCE.includes('function runCli()'));
  assert.ok(FACTORY_PACKAGE_VALIDATOR_SOURCE.includes("new URL('./taxonomy.json', import.meta.url)"));
  const mod=await import('data:text/javascript;base64,'+Buffer.from(FACTORY_PACKAGE_VALIDATOR_SOURCE,'utf8').toString('base64')) as {
    validatePackage:(pkg:unknown,snapshot:{id:string;skillCodes:Set<string>})=>Array<{code:string}>;
    splitBatches:(items:unknown[])=>unknown[][];
  };
  const sample=JSON.parse(readFileSync(new URL('./factoryPackage.example.json',import.meta.url),'utf8'));
  const snapshot={id:'DEMO-NOT-LIVE',skillCodes:new Set(['DEMO-ADDITION'])};
  assert.deepEqual(mod.validatePackage(sample,snapshot),[]);
  const bad=structuredClone(sample); bad.items[0].skillCode='NOPE';
  assert.ok(mod.validatePackage(bad,snapshot).some((issue)=>issue.code==='unknown_skill'));
  assert.equal(mod.splitBatches(new Array(1000).fill(1)).length,10);
});

test('offline validator derives selectable skill codes and rejects parent-only packages', async()=>{
  const mod=await import('data:text/javascript;base64,'+Buffer.from(FACTORY_PACKAGE_VALIDATOR_SOURCE,'utf8').toString('base64')) as {
    selectableSkillCodes:(skills:unknown[])=>Set<string>;
    validatePackage:(pkg:unknown,snapshot:{id:string;skillCodes:Set<string>})=>Array<{code:string}>;
  };
  const skills=[{id:'main',code:'ALG',kind:'main'},{id:'sub',code:'ALG-LIN',kind:'sub',parentSkillId:'main'},{id:'leaf',code:'NUM',kind:'main'},{id:'orphan',code:'BAD',kind:'sub',parentSkillId:'missing'}];
  const selected=mod.selectableSkillCodes(skills);
  assert.deepEqual([...selected],['ALG-LIN','NUM']);
  const pkg=JSON.parse(readFileSync(new URL('./factoryPackage.example.json',import.meta.url),'utf8'));
  pkg.items[0].skillCode='ALG';
  assert.ok(mod.validatePackage(pkg,{id:pkg.taxonomySnapshot,skillCodes:selected}).some(issue=>issue.code==='unknown_skill'));
  pkg.items[0].skillCode='ALG-LIN';
  assert.deepEqual(mod.validatePackage(pkg,{id:pkg.taxonomySnapshot,skillCodes:selected}),[]);
});
