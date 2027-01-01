export function isAdminNavHrefActive(href:string,pathname:string,search:string):boolean{
  const params=new URLSearchParams(search);
  if(href.includes('?')){
    const [path,query]=href.split('?');
    if(pathname!==path)return false;
    for(const [k,v] of new URLSearchParams(query).entries()) if(params.get(k)!==v)return false;
    return true;
  }
  if(params.has('tab'))return false;
  if(href==='/admin-dashboard')return pathname===href&&!search;
  return pathname===href||pathname.startsWith(href+'/');
}
export function pickAllowedSchoolId(requested:string|null,allowed:string[]):string{
  return requested&&allowed.includes(requested)?requested:(allowed[0]??'');
}
