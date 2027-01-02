import { resolveVideoSource } from './videoSource.ts';

export type PassiveVideoContext = {mode:'trailer'} | {mode:'owner'; declaredSource:string};
export type PassiveVideoSource =
  | { kind:'iframe'; provider:'youtube'|'vimeo'; url:string }
  | { kind:'native'; url:string; autoPlay:boolean; preload?:'metadata' };

/** Passive previews share URL normalization with the learning player, not its
 * checkpoint/progress mechanisms or provider APIs. Reject undeclared providers
 * rather than placing arbitrary URLs into a privileged iframe. */
export function resolvePassiveVideoSource(raw:string,context:PassiveVideoContext):PassiveVideoSource|null {
  const source=resolveVideoSource(raw,{includeEmbedPlayback:true});
  if(!source)return null;
  if(context.mode==='owner'){
    const declared=context.declaredSource;
    if(declared && ((declared==='upload'&&source.kind!=='file') ||
      (declared==='youtube'&&source.kind!=='youtube') ||
      (declared==='vimeo'&&source.kind!=='vimeo') ||
      !['upload','youtube','vimeo'].includes(declared)))return null;
  }
  if(source.kind==='youtube'){
    const playback=source.embedPlayback;
    const url=new URL('https://'+(playback?.host||'www.youtube.com')+'/embed/'+source.id);
    for(const name of ['start','end'] as const){
      const value=playback?.[name];
      if(value!==undefined)url.searchParams.set(name,String(value));
    }
    return {kind:'iframe',provider:'youtube',url:url.href};
  }
  if(source.kind==='vimeo'&&context.mode==='owner')return {kind:'iframe',provider:'vimeo',url:source.url};
  if(source.kind==='file')return context.mode==='trailer'
    ? {kind:'native',url:source.url,autoPlay:false,preload:'metadata'}
    : {kind:'native',url:source.url,autoPlay:false,preload:'metadata'};
  return null;
}
