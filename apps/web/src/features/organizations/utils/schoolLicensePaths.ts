// Historical contract presets store aliases. Resolve only known equivalent path
// codes; never grant unrelated paths or map the literary track to the science track.
const legacyPathCodes: Record<string, readonly string[]> = {
  qudurat_general: ['qudrat', 'qudurat_general'],
  tahsili_science: ['tahsili'],
  nafis_national: ['nafes', 'nafis'],
};

const normalize = (value: string) => value.trim().toLowerCase();

export function isLicensedSchoolPath(path: { id: string; code: string; parentPathId?: string }, allowedPaths?: readonly string[], allPaths: readonly {id:string;code:string;parentPathId?:string}[]= []) {
  if (!allowedPaths?.length) return true; // Unrestricted legacy contract.
  const seen=new Set<string>();
  let current:typeof path|undefined=path;
  while(current&&!seen.has(current.id)){
    seen.add(current.id);
    const code=normalize(current.code),id=normalize(current.id);
    if(allowedPaths.some(value=>{
      const key=normalize(value);
      return key===id||key===code||(Object.hasOwn(legacyPathCodes,key)&&legacyPathCodes[key].includes(code));
    }))return true;
    current=allPaths.find(item=>item.id===current?.parentPathId);
  }
  return false;
}
