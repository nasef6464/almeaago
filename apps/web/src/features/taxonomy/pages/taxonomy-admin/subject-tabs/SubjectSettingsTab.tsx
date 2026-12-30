import { useLayoutEffect, useRef, useState } from 'react';
import { Archive, Save } from 'lucide-react';
import { taxonomyAdminClient, type AdminTaxonomySubject, type SubjectDisplaySettings } from '../../../api/taxonomy-admin-client';
import { resolveColor } from '../../../components/pathDisplayPresentation';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';

const displayControls = [
  { key: 'showCourses', label: 'تبويب "الدورات والباقات"', desc: 'إظهار أو إخفاء تبويب الدورات في صفحة المادة.', fallback: true },
  { key: 'showSkills', label: 'تبويب "التأسيس والمهارات"', desc: 'عرض التأسيس والموضوعات.', fallback: true },
  { key: 'showBanks', label: 'تبويب "التدريب وبنك الأسئلة"', desc: 'عرض تبويب التدريب.', fallback: true },
  { key: 'showTests', label: 'تبويب "الاختبارات والتقييم"', desc: 'عرض الاختبارات العادية.', fallback: true },
  { key: 'showSubjectMocks', label: 'تبويب "محاكيات المادة"', desc: 'محاكيات المادة مستقلة عن الاختبارات العادية ومحاكيات المسار.', fallback: false },
  { key: 'showLibrary', label: 'تبويب "المكتبة والمراجع"', desc: 'عرض تبويب المكتبة.', fallback: true },
] as const;
const accessControls = [
  { key: 'lockSkillsForNonSubscribers', label: 'قفل التأسيس لغير المشتركين', desc: 'يحتاج محتوى التأسيس المقفل إلى صلاحية الوصول.', fallback: false },
  { key: 'lockBanksForNonSubscribers', label: 'قفل التدريب الموروث لغير المشتركين', desc: 'التدريب الذي يرث إعداد الوصول يحتاج باقة؛ التدريب المحدد مجانيًا والتدريب الذاتي يبقيان مجانيين.', fallback: false },
  { key: 'lockTestsForNonSubscribers', label: 'قفل الاختبارات الموروثة لغير المشتركين', desc: 'الاختبار الذي يرث إعداد الوصول يحتاج باقة؛ الاختبار المحدد مجانيًا يبقى مجانيًا.', fallback: false },
  { key: 'lockLibraryForNonSubscribers', label: 'قفل المكتبة لغير المشتركين', desc: 'تحتاج الملفات المقفلة إلى صلاحية الوصول.', fallback: false },
] as const;
type Setting = (typeof displayControls)[number] | (typeof accessControls)[number];
type SettingKey = Setting['key'];
type Draft = { name?: string; color?: string; settings: Partial<Record<SettingKey,boolean>> };
type SubjectPatch = { name?: string; color?: string; settings?: SubjectDisplaySettings };
const emptyDraft = ():Draft => ({settings:{}});
const colors = [
  ['indigo','نيلي'],['purple','بنفسجي'],['emerald','زمردي'],['teal','تركوازي'],
  ['amber','كهرماني'],['orange','برتقالي'],['rose','وردي'],['blue','أزرق'],
] as const;

function baseline(subject:AdminTaxonomySubject,setting:Setting):boolean {
  const value=subject.settings?.[setting.key];
  return typeof value==='boolean' ? value : setting.fallback;
}

export function SubjectSettingsTab() {
  const {selectedSubject,selectedPath,user} = useTaxonomyAdmin();
  if (!selectedSubject || !selectedPath) return null;
  // A different subject, account or tab cannot inherit an unsaved local draft.
  return <SubjectSettingsEditor key={JSON.stringify([user?.id,selectedPath.id,selectedSubject.id])} subject={selectedSubject}/>;
}

function SubjectSettingsEditor({subject}:{subject:AdminTaxonomySubject}) {
  const {setData,run,busy,pending,setDeleteConfirm} = useTaxonomyAdmin();
  const [draft,setDraft] = useState<Draft>(emptyDraft);
  const mounted = useRef(true);
  useLayoutEffect(() => { mounted.current=true;return () => { mounted.current=false; }; }, []);

  const name = draft.name ?? subject.name;
  const color = draft.color ?? (subject.color || 'indigo');
  const patch:SubjectPatch = {};
  if (draft.name !== undefined && draft.name !== subject.name && name.trim() !== subject.name) patch.name=name.trim();
  if (color !== (subject.color || 'indigo')) patch.color=color;
  const changed:SubjectDisplaySettings = {};
  for (const setting of [...displayControls,...accessControls]) {
    const value=draft.settings[setting.key];
    if (value !== undefined && value !== baseline(subject,setting)) changed[setting.key]=value;
  }
  if (Object.keys(changed).length) patch.settings=changed;
  const dirty=Object.keys(patch).length > 0;
  const changedInput = dirty || (draft.name !== undefined && draft.name !== subject.name);
  const locked=busy||Boolean(pending);

  function toggle(setting:Setting,value:boolean) {
    setDraft(prev=>({...prev,settings:{...prev.settings,[setting.key]:value}}));
  }
  function renderSetting(setting:Setting) {
    const value=draft.settings[setting.key]??baseline(subject,setting);
    return (
      <label key={setting.key} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3.5 hover:border-indigo-300 hover:bg-indigo-50/20 transition cursor-pointer">
        <div className="min-w-0 space-y-0.5">
          <div className="text-xs font-black text-slate-800">{setting.label}</div>
          <div className="text-[11px] font-bold text-slate-500 leading-relaxed">{setting.desc}</div>
        </div>
        <input type="checkbox" checked={value} aria-label={setting.label}
          onChange={e=>toggle(setting,e.target.checked)}
          className="h-4 w-4 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0"/>
      </label>
    );
  }
  async function save() {
    if (locked || !dirty || !name.trim()) return;
    const subjectId=subject.id,pathId=subject.pathId;
    // The current server PATCH merges only specified settings keys and
    // acknowledges a committed subject identity. Do not resend other fields.
    await run(`subject-settings-${subjectId}`, async csrf=>{
      if(!mounted.current)throw new Error('تغيرت شاشة المادة قبل الحفظ؛ لم يُرسل التعديل.');
      const response=await taxonomyAdminClient.updateSubject(subjectId,patch,csrf);
      const result=response as {subject?:{id?:unknown;pathId?:unknown}}|null;
      if(result?.subject?.id!==subjectId || result.subject.pathId!==pathId)throw new Error('تعذر تأكيد هوية المادة بعد الحفظ. حدّث البيانات.');
    },'تم حفظ إعدادات المادة بنجاح',{
      refresh:false,
      onConfirmed:()=>{
        setData(previous=>({...previous,subjects:previous.subjects.map(current=>{
          if(current.id!==subjectId || current.pathId!==pathId)return current;
          return {...current,...(patch.name!==undefined?{name:patch.name}:{}),...(patch.color!==undefined?{color:patch.color}:{}),
            ...(patch.settings?{settings:{...current.settings,...patch.settings}}:{})};
        })}));
        if(mounted.current)setDraft(emptyDraft());
      },
    });
  }

  return (
    <div className="rounded-3xl border bg-white p-6 sm:p-8 shadow-xs space-y-6">
      <div className="border-b pb-4">
        <h3 className="text-lg font-black text-slate-900">التحكم بصفحة الطالب والعرض ({subject.name})</h3>
        <p className="text-xs text-slate-500 font-bold mt-1">تخصيص اسم المادة ولونها وعرض تبويبات التعلم. تُحفظ التغييرات فقط عند الضغط على حفظ التعديلات.</p>
      </div>
      {changedInput ? <p role="status" className="rounded-lg bg-amber-50 p-2.5 text-xs font-bold text-amber-900"><span>تعديلات غير محفوظة</span> — مغادرة إعدادات المادة تلغي المسودة غير المحفوظة.</p> : null}
      <fieldset disabled={locked} className="min-w-0 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block text-xs font-black text-slate-700">
            <span className="block mb-1">اسم المادة</span>
            <input value={name} onChange={e=>setDraft(prev=>({...prev,name:e.target.value}))}
              className="w-full rounded-xl border p-2.5 text-xs font-bold" aria-invalid={!name.trim()}/>
          </label>
          <label className="block text-xs font-black text-slate-700">
            <span className="block mb-1">كود المادة</span>
            <input value={subject.code} disabled className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase bg-gray-50 text-gray-500"/>
          </label>
        </div>
        <div>
          <div className="block text-xs font-black text-slate-700 mb-1">لون المادة</div>
          <div className="flex flex-wrap gap-2">
            {colors.map(([colorName,label])=>{
              const c=resolveColor(colorName),selected=color===colorName;
              return <button key={colorName} type="button" aria-label={'لون المادة '+label} aria-pressed={selected}
                onClick={()=>setDraft(prev=>({...prev,color:colorName}))}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${selected?'ring-2 ring-indigo-500 shadow-xs':'opacity-80 hover:opacity-100'}`}
                style={{backgroundColor:c.soft,borderColor:c.border,color:c.text}}>
                <span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:c.text}} aria-hidden="true"/>{label}
              </button>;
            })}
          </div>
        </div>
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 sm:p-6 space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-900">التحكم بما يظهر للطالب في صفحة التعلم ({subject.name})</h4>
            <p className="mt-1 text-xs font-bold text-slate-500">إعدادات عرض التبويبات لا تلغي اشتراك الطالب أو حقه في محتوى متاح.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{displayControls.map(renderSetting)}</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6 space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-900">إعدادات الإتاحة لغير المشتركين</h4>
            <p className="mt-1 text-xs font-bold text-slate-500">تحدد القواعد الموروثة للمحتوى طبقًا لسياسة المنصة، ولا تغيّر الباقات نفسها.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{accessControls.map(renderSetting)}</div>
        </div>
      </fieldset>
      <div className="pt-4 border-t flex flex-wrap gap-2 justify-between items-center">
        <button type="button" disabled={locked||changedInput} onClick={()=>setDeleteConfirm({open:true,type:'subject',id:subject.id,name:subject.name})}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-black text-rose-700 disabled:opacity-40">
          <Archive size={14}/><span>أرشفة المادة</span>
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={locked||!changedInput} onClick={()=>setDraft(emptyDraft())} className="rounded-xl border px-4 py-2 text-xs font-black disabled:opacity-40">تجاهل التعديلات</button>
          <button type="button" disabled={locked||!dirty||!name.trim()} onClick={()=>void save()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-xs font-black text-white disabled:opacity-40">
            <Save size={15}/><span>حفظ التعديلات</span>
          </button>
        </div>
      </div>
    </div>
  );
}
