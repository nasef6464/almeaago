/** All authoring entry points lead to the same bank-owned creator.
 * Scope is a navigation hint; the bank and server still enforce permissions.
 */
export function questionFactoryCreateHref(pathId?:string,subjectId?:string):string {
  const params=new URLSearchParams({create:'1'});
  if(pathId&&subjectId){params.set('pathId',pathId);params.set('subjectId',subjectId);}
  return '/admin-dashboard/questions?'+params.toString();
}
