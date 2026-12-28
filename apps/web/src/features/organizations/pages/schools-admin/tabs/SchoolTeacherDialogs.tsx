import { useEffect, useRef, useState } from 'react';
import { authClient } from '../../../../auth/api/auth-client';
import type { AdminUser } from '../../../../auth/api/auth-types';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { contentClient } from '../../../../content/api/content-client';
import type { TaxonomyCore } from '../../../../content/api/content-types';
import { organizationsClient, OrganizationsApiError, type DirectorAssignment, type SchoolClass, type DirectorTeacher } from '../../../api/organizations-client';

type Mode = 'link'|'assign'|'revoke'|'unlink';
export function SchoolTeacherDialogs({mode,schoolId,classes,teachers,assignment,teacher,onClose,onSaved}:{
  mode:Mode;schoolId:string;classes:SchoolClass[];teachers:DirectorTeacher[];assignment?:DirectorAssignment;teacher?:DirectorTeacher;
  onClose:()=>void;onSaved:()=>void;
}) {
  const ref=useRef<HTMLDialogElement>(null);
  const pending=useRef(false);
  const {getCsrfToken}=useAuth();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const [search,setSearch]=useState('');
  const [candidates,setCandidates]=useState<AdminUser[]>([]);
  const [teacherId,setTeacherId]=useState('');
  const [classId,setClassId]=useState('');
  const [subjectId,setSubjectId]=useState('');
  const [taxonomy,setTaxonomy]=useState<TaxonomyCore>();
  const [linkedTeachers,setLinkedTeachers]=useState<DirectorTeacher[]>(teachers);
  const title=mode==='link'?'ربط معلم بالمدرسة':mode==='assign'?'إسناد مادة وفصل':mode==='unlink'?'فك ربط المعلم':'إلغاء إسناد المعلم';

  useEffect(()=>{
    const current=ref.current; current?.showModal();
    return ()=>{if(current?.open) current.close();};
  },[]);
  useEffect(()=>{
    if(mode!=='link') return;
    const abort=new AbortController();
    setCandidates([]);setLoading(true);setError('');setTeacherId('');
    const timer=window.setTimeout(()=>{
      void authClient.adminListUsers({role:'teacher',isActive:true,search,limit:30},abort.signal).then(result=>{
        if(!abort.signal.aborted){setCandidates(result.users);setLoading(false);}
      }).catch(()=>{if(!abort.signal.aborted){setError('تعذّر البحث عن المعلمين.');setLoading(false);}});
    },250);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[mode,search]);
  useEffect(()=>{
    if(mode!=='assign')return;
    const abort=new AbortController();
    setLoading(true);
    void (async()=>{
      const core=await contentClient.taxonomyCore(abort.signal);
      const all:DirectorTeacher[]=[];
      let total:number|undefined;
      for(let page=1;;page++){
        const result=await organizationsClient.roster(schoolId,{role:'teacher',isActive:true,page,limit:100},abort.signal);
        if(abort.signal.aborted)return;
        total??=result.pagination.total;
        if(total!==result.pagination.total)throw new Error('changed roster');
        all.push(...result.members.map(member=>({teacherId:member.userId,name:member.name,email:member.email,isActive:member.status==='active'})));
        if(all.length>=total)break;
        if(!result.members.length)throw new Error('incomplete roster');
      }
      if(!abort.signal.aborted){setTaxonomy(core);setLinkedTeachers(all);setLoading(false);}
    })().catch(()=>{if(!abort.signal.aborted){setLoading(false);setError('تعذّر تحميل المعلمين أو المواد.');}});
    return ()=>abort.abort();
  },[mode,schoolId]);

  async function save(){
    if(pending.current)return;
    pending.current=true;setBusy(true);setError('');
    try{
      const csrf=await getCsrfToken();
      if(mode==='link'||mode==='unlink'){
        const target=mode==='link'?teacherId:teacher?.teacherId||'';
        const status=mode==='link'?'active':'revoked';
        const result=await organizationsClient.upsertSchoolMembership(schoolId,{userId:target,role:'teacher',status},csrf);
        if(result.membership.userId!==target||result.membership.schoolId!==schoolId||result.membership.status!==status)throw new Error('unconfirmed membership');
      }else{
        const payload=mode==='assign'?{teacherId,classId,subjectId,status:'active'}:{teacherId:assignment?.teacherId,classId:assignment?.classId,subjectId:assignment?.subjectId,status:'revoked'};
        const result=await organizationsClient.upsertAssignment(schoolId,payload,csrf);
        const saved=result.assignment as DirectorAssignment & {schoolId?:string};
        if(saved.teacherId!==payload.teacherId||saved.classId!==payload.classId||saved.subjectId!==payload.subjectId||saved.status!==payload.status||saved.schoolId!==schoolId)throw new Error('unconfirmed placement');
      }
      onSaved();
    }catch(cause){
      setError(cause instanceof OrganizationsApiError&&cause.status===409?'المعلم مرتبط بمادة أخرى في هذه المدرسة. ألغِ الإسناد القديم أولًا.':'تعذّر تنفيذ العملية أو تأكيد حفظها. أعد تحميل الصفحة للتحقق.');
    }finally{pending.current=false;setBusy(false);}
  }
  return <dialog ref={ref} aria-label={title} dir="rtl" className="m-auto w-[min(94vw,500px)] max-h-[90dvh] overflow-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={event=>{event.preventDefault();if(!pending.current)onClose();}}>
    <h3 className="text-lg font-black mb-4">{title}</h3>
    <form className="space-y-3" onSubmit={event=>{event.preventDefault();void save();}}>
      {mode==='link'&&<>
        <input type="search" aria-label="بحث عن معلم" placeholder="اسم المعلم أو بريده الإلكتروني" value={search} onChange={event=>setSearch(event.target.value)} disabled={busy} className="w-full rounded-lg border p-2"/>
        <p className="text-xs text-gray-600">اختَر حسابًا نشطًا موجودًا. يتم ربطه بهذه المدرسة دون تغيير ارتباطاته الأخرى. للبحث خارج النتائج الأولى اكتب الاسم أو البريد.</p>
        <div className="max-h-64 overflow-auto space-y-2">
          {candidates.map(item=><button key={item.id} type="button" aria-pressed={teacherId===item.id} onClick={()=>setTeacherId(item.id)} disabled={busy} className={'w-full rounded-lg border p-2 text-right '+(teacherId===item.id?'bg-indigo-50 border-indigo-500':'')}>
            <span className="block font-bold">{item.name}</span><span className="block break-all text-xs">{item.email}</span>
          </button>)}
          {!loading&&!candidates.length&&<p className="text-sm">لا توجد حسابات مطابقة.</p>}
        </div>
      </>}
      {mode==='assign'&&<>
        <label className="block text-sm">المعلم<select aria-label="المعلم" required value={teacherId} onChange={event=>setTeacherId(event.target.value)} disabled={busy||loading} className="w-full rounded-lg border p-2">
          <option value="">اختر المعلم</option>{linkedTeachers.map(item=><option key={item.teacherId} value={item.teacherId}>{item.name}</option>)}
        </select></label>
        <label className="block text-sm">الفصل<select aria-label="الفصل" required value={classId} onChange={event=>setClassId(event.target.value)} disabled={busy} className="w-full rounded-lg border p-2">
          <option value="">اختر الفصل</option>{classes.filter(item=>item.status==='active').map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label className="block text-sm">المادة<select aria-label="المادة" required value={subjectId} onChange={event=>setSubjectId(event.target.value)} disabled={busy||loading} className="w-full rounded-lg border p-2">
          <option value="">اختر المادة</option>{taxonomy?.subjects.map(item=><option key={item.id} value={item.id}>{taxonomy.paths.find(path=>path.id===item.pathId)?.name} / {item.name}</option>)}
        </select></label>
        <p className="text-xs text-gray-500">يمكن إسناد المعلم إلى أكثر من فصل، بالمادة نفسها داخل المدرسة.</p>
      </>}
      {mode==='unlink'&&<p className="text-sm">سيتم فك ارتباط {teacher?.name} وإلغاء إسناداته النشطة في هذه المدرسة فقط، مع الحفاظ على حسابه وسجلاته ومدارسه الأخرى.</p>}
      {mode==='revoke'&&<p className="text-sm">إلغاء هذا الإسناد فقط، مع الحفاظ على حساب المعلم وارتباطاته الأخرى وسجلاته.</p>}
      {loading&&<p role="status" className="text-sm">جارٍ التحميل...</p>}
      {error&&<p role="alert" className="text-sm font-bold text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
        <button type="submit" disabled={busy||loading||(mode==='link'&&!teacherId)||(mode==='assign'&&(!teacherId||!classId||!subjectId))} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy?'جارٍ الحفظ...':mode==='link'?'ربط المعلم':mode==='assign'?'حفظ الإسناد':'تأكيد'}</button>
      </div>
    </form>
  </dialog>;
}
