import { useEffect,useState } from 'react';
import { organizationsClient,type DirectorTeacher,type DirectorAssignment } from '../../../api/organizations-client';
import { contentClient } from '../../../../content/api/content-client';

export function useSchoolRelationsDirectory(schoolId:string){
 const [teachers,setTeachers]=useState<DirectorTeacher[]>([]);
 const [assignments,setAssignments]=useState<DirectorAssignment[]>([]);
 const [assignmentTotal,setAssignmentTotal]=useState(0);
 const [assignmentPage,setAssignmentPage]=useState(1);
 const [teacherPage,setTeacherPage]=useState(1);
 const [subjectNames,setSubjectNames]=useState<Record<string,string>>({});
 const [staffLoading,setStaffLoading]=useState(true);
 const [assignmentLoading,setAssignmentLoading]=useState(true);
 const [error,setError]=useState('');
 const [assignmentError,setAssignmentError]=useState('');
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!schoolId)return;
  const abort=new AbortController();
  setTeachers([]);setStaffLoading(true);setError('');
  void(async()=>{
   const all:DirectorTeacher[]=[];
   const ids=new Set<string>();
   let total:number|undefined;
   for(let page=1;;page++){
    const result=await organizationsClient.roster(schoolId,{role:'teacher',limit:100,page},abort.signal);
    if(abort.signal.aborted)return;
    total??=result.pagination.total;
    if(total!==result.pagination.total||result.members.some(item=>ids.has(item.userId)))throw new Error('changed roster');
    for(const member of result.members){ids.add(member.userId);all.push({teacherId:member.userId,name:member.name,email:member.email,isActive:member.status==='active'});}
    if(all.length===total)break;
    if(all.length>total||!result.members.length)throw new Error('incomplete roster');
   }
   if(!abort.signal.aborted){setTeachers(all);setStaffLoading(false);}
  })().catch(()=>{if(!abort.signal.aborted){setStaffLoading(false);setError('تعذّر تحميل جميع المعلمين.');}});
  void contentClient.taxonomyCore(abort.signal).then(core=>{if(!abort.signal.aborted)setSubjectNames(Object.fromEntries(core.subjects.map(item=>[item.id,core.paths.find(path=>path.id===item.pathId)?.name+' / '+item.name])));}).catch(()=>{});
  return()=>abort.abort();
 },[schoolId,revision]);
 useEffect(()=>{
  if(!schoolId)return;
  const abort=new AbortController();setAssignmentLoading(true);setAssignmentError('');setAssignments([]);
  void organizationsClient.schoolAssignmentPage(schoolId,assignmentPage,abort.signal).then(result=>{
   if(abort.signal.aborted)return;
   setAssignments(result.assignments.map(item=>({assignmentId:item.id,teacherId:item.teacherId,classId:item.classId,subjectId:item.subjectId,status:item.status})));
   setAssignmentTotal(result.pagination.total);setAssignmentLoading(false);
   if(assignmentPage>1&&(assignmentPage-1)*25>=result.pagination.total)setAssignmentPage(Math.max(1,Math.ceil(result.pagination.total/25)));
  }).catch(()=>{if(!abort.signal.aborted){setAssignmentLoading(false);setAssignmentError('تعذّر تحميل الإسنادات.');}});
  return()=>abort.abort();
 },[schoolId,assignmentPage,revision]);
 return {teachers,assignments,assignmentTotal,assignmentPage,setAssignmentPage,teacherPage,setTeacherPage,subjectNames,staffLoading,assignmentLoading,error,assignmentError,refresh:()=>setRevision(value=>value+1)};
}
