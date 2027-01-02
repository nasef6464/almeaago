import { sceneFile } from './figureFiles.ts';
import type { FigureLabel, FigureShape } from './figureScene.ts';

// Per-tab, bounded cache. Only a confirmed upload can associate a source with an asset.
const editableScenes=new Map<string,File>();
export function cachedScene(id?:string){return id?editableScenes.get(id):undefined;}
export async function fetchScene(id:string){
  const {questionBankClient}=await import('../../api/questionbank-client');
  const scene=await questionBankClient.getFigureSource(id);
  return new File([JSON.stringify(scene)],'figure.json',{type:'application/json'});
}
export function rememberScene(base:HTMLCanvasElement|null,labels:FigureLabel[],shapes:FigureShape[]){
  let file:File;
  try{
    file = sceneFile(base, labels, shapes);
  }catch{return;}
  // Resolves true only when the source was saved on the server. A false
  // result must be surfaced by the caller: insertion still proceeds and the
  // tab cache below allows re-editing in this session, but
  // restore-after-close is lost, and that loss must never be silent.
  return async(id:string,csrf?:string):Promise<boolean>=>{
    if(!id)return false;
    let saved=false;
    if(csrf!==undefined){
      // Non-blocking: the drawing image is already uploaded and active, so a
      // failed source save (old backend, missing migration, transient error)
      // must not block inserting it.
      try{
        const {questionBankClient}=await import('../../api/questionbank-client');
        await questionBankClient.saveFigureSource(id,await file.text(),csrf);
        saved=true;
      }catch{/* keep the local copy below; caller warns via the false result */}
    }
    editableScenes.delete(id);
    editableScenes.set(id,file);
    while(editableScenes.size>32||Array.from(editableScenes.values()).reduce((sum,f)=>sum+f.size,0)>8_000_000){
      editableScenes.delete(editableScenes.keys().next().value!);
    }
    return saved;
  };
}
