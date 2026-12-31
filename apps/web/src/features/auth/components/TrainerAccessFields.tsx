import type { TaxonomyCore, TrainerPermissions } from '../../content/api/content-types';
import { TRAINER_PERMISSION_ITEMS } from '../pages/usersAdminConstants';

interface TrainerAccess {
  managedPathIds: string[];
  managedSubjectIds: string[];
  permissions: TrainerPermissions;
}

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
}

export function TrainerAccessFields({ taxonomy, value, onChange }: {
  taxonomy: TaxonomyCore;
  value: TrainerAccess;
  onChange: (next: TrainerAccess) => void;
}) {
  const { managedPathIds, managedSubjectIds, permissions } = value;
  const paths = new Map(taxonomy.paths.map(path => [path.id, path.name]));
  const levels = new Map(taxonomy.levels?.map(level => [level.id, level.name]));
  const subjects = new Map((taxonomy.subjects || []).map(subject => [
    subject.id, subject.name + ' (' + [paths.get(subject.pathId) || subject.pathId,
      levels.get(subject.levelId || '')].filter(Boolean).join('، ') + ')',
  ]));
  const groups = [
    { label: 'المسارات المسندة', ids: managedPathIds, names: paths, field: 'managedPathIds' },
    { label: 'المواد المسندة', ids: managedSubjectIds, names: subjects, field: 'managedSubjectIds' },
  ];
  return <>
    <p className="text-xs leading-5 text-slate-700">اختيار المسار يشمل جميع مواده. لإسناد مادة فقط اخترها دون مسارها. تطبّق الصلاحيات نفسها على كل ما تحدده لهذا المدرب.</p>
    {groups.map(({label, ids, names, field}) => (
      <fieldset key={field} className="min-w-0">
        <legend className="mb-1 text-xs font-black">{label} ({ids.length})</legend>
        <div className="max-h-32 overflow-y-auto rounded-xl border bg-white p-2">
          {!names.size && <p className="text-xs">لا توجد خيارات متاحة حاليًا.</p>}
          {[...new Set([...names.keys(), ...ids])].map(id => (
            <label key={id} className="flex items-center gap-2 py-1.5 text-xs font-bold break-all">
              <input type="checkbox" checked={ids.includes(id)}
                onChange={() => onChange({ ...value, [field]: toggle(ids, id) })} />
              {names.get(id) || 'إسناد غير متاح: ' + id}
            </label>
          ))}
        </div>
      </fieldset>
    ))}
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs font-black">صلاحيات المدرب التفصيلية</legend>
      <div className="grid grid-cols-1 gap-2 rounded-xl border bg-white p-2.5 sm:grid-cols-2">
        {TRAINER_PERMISSION_ITEMS.map(({ key, label }) => {
          const disabled = key === 'canPublish' && !permissions.manageQuestions;
          return <label key={key} className="flex items-center gap-2 py-1 text-xs font-bold text-slate-700">
            <input type="checkbox" disabled={disabled} checked={!disabled && permissions[key] === true}
              onChange={e => {
                const next = { ...permissions, [key]: e.target.checked };
                if (!next.manageQuestions) next.canPublish = false;
                onChange({ ...value, permissions: next });
              }} />
            {label}
          </label>;
        })}
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-700">الاعتماد يحتاج إدارة بنك الأسئلة وإسناد السؤال للمراجعة. لا يستطيع المدرب اعتماد سؤاله.</p>
    </fieldset>
  </>;
}
