import type { QuestionSkillLink } from '../api/questionbank-client';
import type { TaxonomySkill } from '../../content/api/content-types';
import { replacePrimarySkillLinks, validQuestionSkillLinks } from '../utils/questionSkillClassification';

type Props={subjectId:string;skills:TaxonomySkill[];value:QuestionSkillLink[];original:QuestionSkillLink[];onChange:(value:QuestionSkillLink[])=>void};
export function QuestionSkillClassificationFields({subjectId,skills,value,original,onChange}:Props){
  const scoped=skills.filter(skill=>skill.subjectId===subjectId);
  const main=value.find(link=>link.relationType==='main')?.skillId??'';
  const subs=value.filter(link=>link.relationType==='sub').map(link=>link.skillId);
  const choices=scoped.filter(skill=>skill.kind==='sub'&&skill.parentSkillId===main);
  const choose=(mainId:string,subIds:string[])=>onChange(replacePrimarySkillLinks(original,[{skillId:mainId,relationType:'main'},...subIds.map(skillId=>({skillId,relationType:'sub' as const}))]));
  return <section className="space-y-2 rounded-xl border border-amber-200 bg-white p-3" aria-label="تعديل تصنيف السؤال">
    <h3 className="text-sm font-black">تصنيف السؤال</h3>
    <p className="text-xs">تعديل المهارات داخل المادة الحالية فقط، ويُحفظ مع إصدار السؤال للمراجعة. المهارات الثانوية غير المحددة للتغيير تُحفظ.</p>
    <label className="block text-xs font-bold">المهارة الرئيسية
      <select aria-label="تعديل المهارة الرئيسية للسؤال" value={main} onChange={event=>choose(event.target.value,[])} className="mt-1 w-full rounded-lg border p-2">
        <option value="">اختر المهارة الرئيسية</option>{scoped.filter(skill=>skill.kind==='main').map(skill=><option key={skill.id} value={skill.id}>{skill.name}</option>)}
      </select>
    </label>
    {choices.length?<fieldset className="space-y-1"><legend className="text-xs font-bold">المهارات الفرعية (اختر واحدة على الأقل)</legend>{choices.map(skill=><label key={skill.id} className="flex gap-2 text-sm"><input type="checkbox" checked={subs.includes(skill.id)} onChange={event=>choose(main,event.target.checked?[...subs,skill.id]:subs.filter(id=>id!==skill.id))}/>{skill.name}</label>)}</fieldset>:null}
    {!validQuestionSkillLinks(subjectId,value,skills)?<p className="text-xs text-rose-700" role="status">اختر تسلسلًا صحيحًا للمهارات قبل حفظ التصنيف.</p>:null}
  </section>;
}
