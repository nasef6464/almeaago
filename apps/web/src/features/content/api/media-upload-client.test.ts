import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (!specifier.startsWith('.') || !context.parentURL) throw error;
      const candidate = new URL(specifier + '.ts', context.parentURL);
      if (!existsSync(fileURLToPath(candidate))) throw error;
      return nextResolve(candidate.href, context);
    }
  },
});
const { uploadMediaFile } = await import('./media-upload-client.ts');

class FakeXHR {
  method = '';
  url = '';
  status = 201;
  // Deliberately non-default to require the real wrapper's explicit policy.
  withCredentials = true;
  headers: Record<string,string> = {};
  body?: XMLHttpRequestBodyInit;
  upload: { onprogress?: (event: {lengthComputable:boolean;loaded:number;total:number})=>void } = {};
  onload?: ()=>void;
  onerror?: ()=>void;
  onabort?: ()=>void;
  static instances: FakeXHR[] = [];
  static onSend: (xhr:FakeXHR)=>void = xhr=>queueMicrotask(()=>{
    xhr.upload.onprogress?.({lengthComputable:true,loaded:1,total:2});
    xhr.onload?.();
  });
  constructor() { FakeXHR.instances.push(this); }
  open(method:string,url:string) { this.method=method; this.url=url; }
  setRequestHeader(key:string,value:string) { this.headers[key]=value; }
  send(body:XMLHttpRequestBodyInit) { this.body=body; FakeXHR.onSend(this); }
  abort() { this.onabort?.(); }
}
function json(body:unknown,status=200) { return new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}); }
function fixture(t:test.TestContext,method:'PUT'|'POST'='POST',dedup=false) {
  const previousXHR=globalThis.XMLHttpRequest;
  const previousFetch=globalThis.fetch;
  const previousSend=FakeXHR.onSend;
  FakeXHR.instances=[];
  globalThis.XMLHttpRequest=FakeXHR as unknown as typeof XMLHttpRequest;
  t.after(()=>{globalThis.XMLHttpRequest=previousXHR;globalThis.fetch=previousFetch;FakeXHR.onSend=previousSend;});
  const calls:Array<{url:string;init?:RequestInit}>=[];
  const pending={id:'asset-1',publicUrl:'https://pending.invalid/',mimeType:'application/pdf',sizeBytes:3,status:'pending_upload'};
  const active={...pending,publicUrl:'https://complete.invalid/',status:'active'};
  let completeStatus=200;
  let completedId=active.id;
  let completedAssetStatus:unknown=active.status;
  let presignOverride:((normal:{asset:Record<string,unknown>;uploadRequired:unknown})=>unknown)|undefined;
  globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
    const url=String(input); calls.push({url,init});
    if(url==='/api/v1/media/uploads/presign'){
      const normal={asset:dedup?active:pending,uploadRequired:!dedup,upload:{url:'https://storage.invalid/file',method,headers:{'Content-Type':'application/pdf','x-signed':'v'},formFields:{signature:'test-only',key:'object'}}};
      return json(presignOverride?presignOverride(normal):normal);
    }
    if(url==='/api/v1/media/uploads/asset-1/complete')return json(completeStatus===200?{asset:{...active,id:completedId,status:completedAssetStatus}}:{message:'verification failed'},completeStatus);
    throw new Error('unexpected fetch '+url);
  }) as typeof fetch;
  return {calls,active,setCompleteStatus:(status:number)=>{completeStatus=status},setCompletedId:(id:string)=>{completedId=id},setCompletedAssetStatus:(status:unknown)=>{completedAssetStatus=status},setPresignOverride:(override:(normal:{asset:Record<string,unknown>;uploadRequired:unknown})=>unknown)=>{presignOverride=override}};
}
const file=new File(['pdf'],'a.pdf',{type:'application/pdf'});
const base={file,kind:'course_document' as const,code:'CRS-test',getCsrfToken:async()=> 'csrf'};

test('content upload follows provider-signed POST multipart and verified completion',async t=>{
  const {calls,active}=fixture(t);
  const progress:number[]=[];
  const result=await uploadMediaFile({...base,onProgress:p=>progress.push(p)});
  const xhr=FakeXHR.instances[0];
  assert.equal(xhr.method,'POST');
  assert.equal(xhr.withCredentials,false);
  assert.equal(xhr.url,'https://storage.invalid/file');
  assert.ok(xhr.body instanceof FormData);
  assert.equal(xhr.body.get('signature'),'test-only');
  assert.equal((xhr.body.get('file') as File).name,'a.pdf');
  assert.deepEqual(xhr.headers,{}); // never manufacture a multipart boundary
  assert.deepEqual(calls.map(c=>c.url),['/api/v1/media/uploads/presign','/api/v1/media/uploads/asset-1/complete']);
  const input=JSON.parse(String(calls[0].init?.body));
  assert.equal(input.kind,'course_document');
  assert.equal(input.sha256,'c35b21d6ca39aa7cc3b79a705d989f1a6e88b99ab43988d74048799e3db926a3');
  assert.equal(new Headers(calls[1].init?.headers).get('X-CSRF-Token'),'csrf');
  assert.equal(result.publicUrl,active.publicUrl);
  assert.equal(result.assetId,active.id);
  assert.deepEqual(progress,[50,100]);
});

test('content PUT preserves signed headers and exact bytes',async t=>{
  fixture(t,'PUT');
  await uploadMediaFile(base);
  const xhr=FakeXHR.instances[0];
  assert.equal(xhr.method,'PUT');
  assert.equal(xhr.withCredentials,false);
  assert.deepEqual(xhr.headers,{'Content-Type':'application/pdf','x-signed':'v'});
  const payload=xhr.body instanceof Blob?await xhr.body.text():new TextDecoder().decode(xhr.body as ArrayBuffer);
  assert.equal(payload,'pdf');
});

test('dedup skips storage and complete',async t=>{
  const {calls}=fixture(t,'PUT',true);
  const progress:number[]=[];
  await uploadMediaFile({...base,onProgress:p=>progress.push(p)});
  assert.equal(calls.length,1);
  assert.equal(FakeXHR.instances.length,0);
  assert.deepEqual(progress,[100]);
});

test('abort while storage is in flight suppresses completion',async t=>{
  const {calls}=fixture(t,'PUT');
  const controller=new AbortController();
  FakeXHR.onSend=()=>controller.abort();
  await assert.rejects(uploadMediaFile({...base,signal:controller.signal}),{name:'AbortError'});
  assert.equal(calls.length,1);
});

test('storage success never masks verification failure',async t=>{
  const {setCompleteStatus,calls}=fixture(t,'PUT');
  setCompleteStatus(409);
  await assert.rejects(uploadMediaFile(base),/verification failed/);
  assert.equal(calls.length,2);
});

test('abort during delayed CSRF acquisition dispatches no metadata or storage calls',async t=>{
  const {calls}=fixture(t,'PUT');
  const controller=new AbortController();
  const getCsrfToken=async()=>{controller.abort();return 'csrf';};
  await assert.rejects(uploadMediaFile({...base,getCsrfToken,signal:controller.signal}),{name:'AbortError'});
  assert.equal(calls.length,0);
  assert.equal(FakeXHR.instances.length,0);
});

test('100 percent and success require completion of the same asset',async t=>{
  const {setCompletedId}=fixture(t,'PUT');
  setCompletedId('different-asset');
  const progress:number[]=[];
  await assert.rejects(uploadMediaFile({...base,onProgress:p=>progress.push(p)}),/تعذر تأكيد اكتمال/);
  assert.deepEqual(progress,[50]);
});

for (const [label,override] of [
  ['missing upload flag', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,uploadRequired:undefined})],
  ['string upload flag', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,uploadRequired:'true'})],
  ['numeric upload flag', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,uploadRequired:0})],
  ['pending dedup', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,uploadRequired:false})],
  ['active upload required', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,asset:{...normal.asset,status:'active'}})],
  ['missing asset status', (normal: {asset: Record<string,unknown>;uploadRequired:unknown})=>({...normal,asset:{...normal.asset,status:undefined}})],
  ['null handshake',()=>null],
] as const) {
  test('malformed presign handshake dispatches no storage or completion: '+label,async t=>{
    const {calls,setPresignOverride}=fixture(t,'PUT');
    setPresignOverride(override);
    const progress:number[]=[];
    await assert.rejects(uploadMediaFile({...base,onProgress:p=>progress.push(p)}));
    assert.equal(calls.length,1);
    assert.equal(FakeXHR.instances.length,0);
    assert.deepEqual(progress,[]);
  });
}
for (const status of ['pending_upload','archived',undefined]) {
  test('malformed completion cannot represent a successful upload: '+String(status),async t=>{
    const {calls,setCompletedAssetStatus}=fixture(t,'PUT');
    setCompletedAssetStatus(status);
    const progress:number[]=[];
    await assert.rejects(uploadMediaFile({...base,onProgress:p=>progress.push(p)}),/تعذر تأكيد اكتمال/);
    assert.equal(calls.length,2);
    assert.deepEqual(progress,[50]);
  });
}
