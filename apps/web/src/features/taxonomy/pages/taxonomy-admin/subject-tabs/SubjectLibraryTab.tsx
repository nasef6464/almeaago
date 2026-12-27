import { ExternalLink, Library, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

export function SubjectLibraryTab() {
  const {
    libraryItems,
    resourcesLoading, resourceErrors, setReload,
    selectedPath,
    selectedSubject,
  } = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;
  const managementParams={tab:'library',pathId:selectedPath.id,subjectId:selectedSubject.id};

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="text-lg font-black text-slate-900">مكتبة ومراجع {selectedSubject.name}</h3>
          <p className="text-xs text-slate-500 font-bold mt-0.5">
            الملفات المساعدة، المذكرات، والملخصات بصيغة PDF الداعمة لتعلم الطالب.
          </p>
        </div>
        <Link to={`/admin-dashboard/content?${new URLSearchParams({...managementParams,createLibrary:'1'})}`}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800 transition">
          <Plus size={15} /><span>إضافة ملف للمكتبة</span>
        </Link>
      </div>

      {(() => {
        const subjectFiles = libraryItems.filter(item => item.subjectId===selectedSubject.id && item.pathId===selectedPath.id);
        if(resourcesLoading)return <p role="status">جاري تحميل مكتبة المادة...</p>;
        if(resourceErrors?.library)return <p role="alert">{resourceErrors.library} <button type="button" onClick={()=>setReload(r=>r+1)}>إعادة المحاولة</button></p>;
        if (subjectFiles.length === 0) {
          return (
            <div className="rounded-3xl border border-dashed bg-white p-12 text-center text-slate-400 font-bold space-y-2">
              <Library size={36} className="mx-auto text-slate-300" />
              <p className="text-sm">لا توجد ملفات أو مراجع مضافة لهذه المادة بعد.</p>
            </div>
          );
        }

        return (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {subjectFiles.map((file) => (
              <div key={file.id} className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                      {file.type || 'PDF'}
                    </span>
                  </div>
                  <h4 className="font-black text-sm text-slate-900">{file.title}</h4>
                </div>
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <Link
                    to={`/admin-dashboard/content?${new URLSearchParams({...managementParams,editLibrary:file.id})}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-200"
                  >
                    <ExternalLink size={13} />
                    <span>فتح / تعديل الملف</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        );
      })()}
    </div>
  );
}
