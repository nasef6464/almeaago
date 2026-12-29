import type { TeacherSkillRow } from './teacherSkillsHelpers.ts';

export type TeacherSupportGroup = {
  classId: string;
  subjectId: string;
  skillId: string;
  skillName: string;
  students: Array<{ id: string; name: string }>;
};

/** Only the current displayed evidence page and an explicitly selected assigned class. */
export function buildTeacherSupportGroup(skill: TeacherSkillRow): TeacherSupportGroup | null {
  if (!skill.classId || !skill.subjectId || !skill.id) return null;
  const students = [...new Map(skill.supportStudents.filter(s => s.status === 'support' && s.id)
    .map(s => [s.id, { id: s.id, name: s.name }])).values()];
  return students.length ? {classId: skill.classId, subjectId: skill.subjectId, skillId: skill.id,
    skillName: skill.skill, students} : null;
}

export function matchesSupportAssessment(group: TeacherSupportGroup | undefined, subjectId: string | undefined,
  assignments: Array<{classId?: string; subjectId?: string | null}>): group is TeacherSupportGroup {
  return Boolean(group && group.subjectId === subjectId && group.students.length > 0
    && assignments.some(a => a.classId === group.classId && a.subjectId === group.subjectId));
}

/** Reconfirm current class membership in bounded pages before targeted assignment. */
export async function confirmSupportGroupRoster(ids: string[], classId: string, readPage: (page: number) => Promise<{
  members: Array<{userId:string; status:string; roles:string[]; classIds:string[]}>;
  pagination: {totalPages:number};
}>): Promise<boolean> {
  if(!ids.length || ids.length>30 || !classId) return false;
  const remaining=new Set(ids);
  for(let page=1;page<=5;page++) {
    const result=await readPage(page);
    for(const member of result.members) {
      if(member.status==='active' && member.roles.includes('student') && member.classIds.includes(classId)) remaining.delete(member.userId);
    }
    if(!remaining.size)return true;
    if(page>=result.pagination.totalPages)return false;
  }
  return false;
}
