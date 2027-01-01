import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { organizationsClient, type DirectorStudent } from '../../../api/organizations-client';
import { exportDirectorStudents } from '../../exportDirectorStudents';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { SchoolClassLifecycle } from './SchoolClassLifecycle';
import { SchoolStudentActionDialog, type StudentAction } from './SchoolStudentActionDialog';
import { DataTable, type DataTableColumn } from '../../../../../shared/components/DataTable';

const PAGE_SIZE = 50;
const control = 'min-h-10 rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold hover:bg-gray-50 disabled:opacity-50';

export function SchoolClassesTab() {
  const { selectedSchool, activeSchoolIdRef, classes, selectedClassId, setSelectedClassId, students, setIsAddClassOpen, setIsAddStudentOpen, setStudentActiveCount, refreshSchoolFacts, loadSchoolWorkspace } = useSchoolsAdmin();
  const schoolId = selectedSchool?.id || '';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<DirectorStudent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState<{student:DirectorStudent;action:StudentAction}|null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!schoolId) return;
    const abort = new AbortController();
    setLoading(true); setError(''); setRows([]);
    const timer = window.setTimeout(() => {
      void organizationsClient.adminSchoolStudents(schoolId, {search, classId:selectedClassId, page, limit:PAGE_SIZE}, abort.signal)
        .then(result => {
          if (abort.signal.aborted) return;
          setRows(result.students); setTotal(result.total); setLoading(false);
          if (page > 1 && (page-1)*PAGE_SIZE >= result.total) setPage(Math.max(1,Math.ceil(result.total/PAGE_SIZE)));
        })
        .catch(() => { if (!abort.signal.aborted) { setError('تعذّر تحميل كشف الطلاب. أعد المحاولة.'); setLoading(false); } });
    }, 200);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [schoolId, selectedClassId, search, page, students, revision]);

  async function exportRoster() {
    if (exporting || !schoolId) return;
    setExporting(true); setError('');
    try {
      const all: DirectorStudent[] = [];
      const ids = new Set<string>();
      let expected: number | undefined;
      for (let next = 1; ; next++) {
        const result = await organizationsClient.adminSchoolStudents(schoolId, {search, classId:selectedClassId, page:next, limit:500});
        if (activeSchoolIdRef.current !== schoolId) return;
        expected ??= result.total;
        if (result.total !== expected || result.students.some(student=>ids.has(student.studentId))) throw new Error('roster changed');
        for (const student of result.students) { ids.add(student.studentId); all.push(student); }
        if (all.length === expected) break;
        if (!result.students.length || all.length > expected) throw new Error('incomplete roster');
      }
      exportDirectorStudents(all, selectedSchool?.name);
    } catch { if (activeSchoolIdRef.current===schoolId) setError('تعذّر تصدير الكشف كاملاً. أعد المحاولة.'); }
    finally { setExporting(false); }
  }
  function selectClass(id: string) { setPage(1); setSelectedClassId(id); }
  function saved() {
    if(activeSchoolIdRef.current===schoolId)refreshSchoolFacts();
    setSelection(null);
    setRevision(value=>value+1);
    void organizationsClient.roster(schoolId,{role:'student',isActive:true,limit:1}).then(result=>{
      if(activeSchoolIdRef.current===schoolId) setStudentActiveCount(result.pagination?.total??null);
    }).catch(()=>{if(activeSchoolIdRef.current===schoolId) setStudentActiveCount(null);});
  }
  const columns: DataTableColumn<DirectorStudent>[] = [
    {id:'name',header:'اسم الطالب',className:'p-3 font-black text-gray-900',cell:student=>student.name},
    {id:'email',header:'البريد الإلكتروني',className:'p-3 break-all',cell:student=>student.email},
    {id:'class',header:'الفصل',className:'p-3',cell:student=>student.className||'بدون فصل'},
    {id:'status',header:'الحالة',className:'p-3',cell:student=><span className={'rounded-full px-2 py-1 '+(student.isActive?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700')}>{student.isActive?'نشط':'موقوف'}</span>},
    {id:'phone',header:'الهاتف',className:'p-3',cell:student=>student.phone||'—'},
    {id:'actions',header:'الإجراءات',className:'p-3',cell:student=><div className="flex flex-wrap gap-1 min-w-[150px]">
      <button type="button" className={control} onClick={()=>setSelection({student,action:'edit'})}>تعديل البيانات</button>
      <button type="button" className={control} onClick={()=>setSelection({student,action:'move'})}>نقل إلى فصل</button>
      <button type="button" className={control} onClick={()=>setSelection({student,action:'active'})}>{student.isActive?'إيقاف الحساب':'إعادة تنشيط الحساب'}</button>
    </div>},
  ];
  return <div className="space-y-5">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-3xl border border-gray-100 bg-white p-5 shadow-sm">
      <div><h2 className="text-lg font-black text-gray-900">إدارة الفصول الدراسية وكشف الطلاب</h2><p className="text-xs font-bold text-gray-500">ابحث عن الطلاب وعدّل بياناتهم وانقلهم بين الفصول، أو صدّر الكشف المحدد.</p></div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={()=>setIsAddClassOpen(true)} className={control}><Plus className="inline" size={15}/> فصل جديد</button>
        <button type="button" onClick={()=>setIsAddStudentOpen(true)} className={control}><Plus className="inline" size={15}/> إضافة طالب</button>
        <button type="button" disabled={loading || exporting || total===0} onClick={()=>void exportRoster()} className={control}>{exporting?'جارٍ التصدير...':'تصدير كشف الطلاب'}</button>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={!selectedClassId} onClick={()=>selectClass('')} className={control + (!selectedClassId?' bg-slate-900 text-white hover:bg-slate-800':' bg-white')}>كافة الطلاب</button>
      {classes.map(cls=><button key={cls.id} type="button" aria-pressed={selectedClassId===cls.id} onClick={()=>selectClass(cls.id)} className={control+(selectedClassId===cls.id?' bg-slate-900 text-white hover:bg-slate-800':' bg-white')}>{cls.name}</button>)}
    </div>
    <SchoolClassLifecycle schoolId={schoolId} selected={classes.find(item=>item.id===selectedClassId)} onSaved={()=>{if(selectedSchool&&activeSchoolIdRef.current===schoolId)void loadSchoolWorkspace(selectedSchool);}}/>
    <div className="flex flex-wrap items-center gap-3">
      <input type="search" aria-label="بحث عن طالب" placeholder="ابحث بالاسم أو البريد الإلكتروني" value={search} maxLength={120} onChange={event=>{setSearch(event.target.value);setPage(1);}} className="min-h-10 min-w-0 flex-1 rounded-xl border p-2 text-sm"/>
      <span className="text-sm font-bold text-gray-600">{loading?'جارٍ تحميل الكشف...':`عدد النتائج: ${total}`}</span>
    </div>
    {error && <div role="alert" className="text-sm text-rose-700">{error} <button onClick={()=>setRevision(value=>value+1)} className={control}>إعادة المحاولة</button></div>}
    <DataTable
      caption="كشف طلاب المدرسة"
      scrollLabel="جدول كشف الطلاب، مرّر أفقيًا لعرض كل الأعمدة"
      columns={columns}
      rows={rows}
      rowKey={student=>student.studentId}
      loading={loading}
      loadingMessage="جارٍ التحميل..."
      emptyContent={error?'تعذّر تحميل الكشف':'لا يوجد طلاب مطابقون.'}
      containerClassName="rounded-3xl border border-gray-100 bg-white overflow-hidden shadow-sm"
      tableClassName="w-full text-right text-xs"
      theadClassName="border-b border-gray-100 bg-gray-50 text-[11px] font-black text-gray-500"
      tbodyClassName="divide-y divide-gray-100 font-bold text-gray-700"
      rowClassName="hover:bg-gray-50/50"
      pagination={{
        page,
        totalPages: Math.max(1,Math.ceil(total/PAGE_SIZE)),
        disabled: loading,
        onPageChange: next=>setPage(value=>next>page?value+1:value-1),
        summary: <>الصفحة {page} من {Math.max(1,Math.ceil(total/PAGE_SIZE))}</>,
        className: 'flex items-center justify-between p-3 text-xs',
        buttonClassName: control,
      }}
    />
    {selection && <SchoolStudentActionDialog schoolId={schoolId} student={selection.student} action={selection.action} classes={classes} onClose={()=>setSelection(null)} onSaved={saved}/>}
  </div>;
}
