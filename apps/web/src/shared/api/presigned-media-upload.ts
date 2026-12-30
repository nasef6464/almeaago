import { externalFetch } from './http';

export interface PresignedTarget {
  url: string;
  method?: 'PUT' | 'POST';
  headers?: Record<string, string>;
  formFields?: Record<string, string>;
}
export interface PresignedMedia<Asset> {
  asset: Asset;
  uploadRequired: boolean;
  upload?: PresignedTarget;
}
export interface PresignMediaInput {
  kind: string;
  questionCode: string;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function assertNotAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('تم إلغاء الرفع.', 'AbortError');
}

type DirectTransfer = {
  url: string;
  method: 'PUT' | 'POST';
  headers?: Record<string, string>;
  body: File | FormData;
};

// The transport is storage-only. Do not attach application credentials,
// CSRF headers or API timeout/base URL to provider-signed requests.
function transferFor(target: PresignedTarget | undefined, file: File, mimeType: string, mode: 'xhr' | 'fetch'): DirectTransfer {
  if (!target?.url) throw new Error('رابط الرفع المؤقت غير متوفر.');
  if (target.method === 'POST') {
    if (!target.formFields) throw new Error('بيانات توقيع رفع الوسائط غير مكتملة.');
    const body = new FormData();
    for (const [key,value] of Object.entries(target.formFields)) body.append(key,value);
    body.append('file',file);
    return {url:target.url,method:'POST',body};
  }
  if (target.method && target.method !== 'PUT') throw new Error('طريقة رفع الوسائط غير مدعومة.');
  return {url:target.url,method:'PUT',headers:target.headers ?? (mode==='xhr'?{'Content-Type':mimeType}:undefined),body:file};
}

function transferWithProgress(transfer: DirectTransfer, onProgress?: (percent: number) => void, signal?: AbortSignal): Promise<void> {
  assertNotAborted(signal);
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    xhr.open(transfer.method,transfer.url,true);
    xhr.withCredentials=false; // Provider uploads must not send cross-origin cookies.
    for(const [key,value] of Object.entries(transfer.headers || {})) xhr.setRequestHeader(key,value);
    const cleanup=()=>signal?.removeEventListener('abort',onAbort);
    const onAbort=()=>{
      cleanup();
      xhr.abort();
      reject(new DOMException('تم إلغاء الرفع.','AbortError'));
    };
    signal?.addEventListener('abort',onAbort,{once:true});
    xhr.upload.onprogress=event=>{
      if(event.lengthComputable && event.total>0) onProgress?.(Math.min(99,Math.round(event.loaded/event.total*100)));
    };
    xhr.onload=()=>{
      cleanup();
      if(xhr.status>=200&&xhr.status<300) resolve();
      else reject(new Error(`فشل رفع الملف إلى التخزين (${xhr.status}).`));
    };
    xhr.onerror=()=>{
      cleanup();
      reject(new Error('تعذر الاتصال بخادم التخزين أثناء الرفع.'));
    };
    xhr.onabort=()=>{
      cleanup();
      reject(new DOMException('تم إلغاء الرفع.','AbortError'));
    };
    try { xhr.send(transfer.body); }
    catch (error) { cleanup(); reject(error); }
  });
}

/**
 * One public presign/dedup/storage/complete flow. Feature adapters retain
 * authorization, MIME conversion, error types and timeout policy. Revision-
 * bound private question figures deliberately use their separate endpoint.
 */
export async function uploadPresignedMedia<Asset extends {id:string;status:string}>({
  file,mimeType,kind,code,presign,complete,mode,onProgress,signal,
}:{
  file:File; mimeType:string; kind:string; code:string;
  presign:(input:PresignMediaInput)=>Promise<PresignedMedia<Asset>>;
  complete:(assetId:string)=>Promise<Asset>;
  mode:'xhr'|'fetch'; onProgress?:(percent:number)=>void; signal?:AbortSignal;
}):Promise<Asset>{
  assertNotAborted(signal);
  const sha256=await sha256Hex(file);
  assertNotAborted(signal);
  const signed=await presign({kind,questionCode:code,sha256,mimeType,sizeBytes:file.size});
  assertNotAborted(signal);
  // The public media API always returns a boolean and an asset state.
  // A corrupt/mismatched handshake must never trigger a storage request,
  // be treated as deduplication, or be reported as a completed upload.
  if(typeof signed?.uploadRequired!=='boolean' ||
      typeof signed.asset?.id!=='string' || !signed.asset.id.trim() ||
      signed.asset.status!==(signed.uploadRequired?'pending_upload':'active')) {
    throw new Error('تعذر تأكيد مرجع ملف الوسائط.');
  }
  if(!signed.uploadRequired){
    onProgress?.(100);
    return signed.asset;
  }
  const transfer=transferFor(signed.upload,file,mimeType,mode);
  if(mode==='xhr') await transferWithProgress(transfer,onProgress,signal);
  else {
    const response=await externalFetch(transfer.url,{method:transfer.method,headers:transfer.headers,body:transfer.body,credentials:'omit',signal});
    if(!response.ok) throw new Error('فشل الرفع المباشر إلى مخزن الوسائط.');
  }
  assertNotAborted(signal);
  const asset=await complete(signed.asset.id);
  assertNotAborted(signal);
  if(asset?.id!==signed.asset.id || asset.status!=='active') throw new Error('تعذر تأكيد اكتمال رفع ملف الوسائط.');
  onProgress?.(100);
  return asset;
}
