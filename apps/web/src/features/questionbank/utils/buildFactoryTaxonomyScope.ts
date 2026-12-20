import type { AdminTaxonomyBootstrap } from '../../taxonomy/api/taxonomy-admin-client';

// Pure scoped projection; caller must already be authorized.
// Not a server-issued snapshot or an authorization check.
export function buildFactoryTaxonomyScope(data: AdminTaxonomyBootstrap, pathId: string, subjectId: string) {
  const path = data.paths.find(x => x.id === pathId && x.status === 'active');
  const subject = data.subjects.find(x => x.id === subjectId && x.pathId === pathId && x.status === 'active');
  if (!path || !subject) throw new Error('Invalid taxonomy scope');
  const skills = data.skills.filter(x => x.subjectId === subjectId && x.status === 'active');
  const byId = new Map(skills.map(x => [x.id, x]));
  const codes = new Set<string>();
  for (const skill of skills) {
    if (!skill.code.trim() || codes.has(skill.code)) throw new Error('Ambiguous skill code');
    codes.add(skill.code);
    const seen = new Set([skill.id]);
    let parent = skill.parentSkillId;
    if (skill.kind === 'sub' && !parent) throw new Error('Missing parent');
    while (parent) {
      const entry = byId.get(parent);
      if (!entry || seen.has(parent)) throw new Error('Invalid skill ancestry');
      seen.add(parent);
      parent = entry.parentSkillId;
    }
  }
  return {
    path: { id: path.id, code: path.code, name: path.name },
    subject: { id: subject.id, code: subject.code, name: subject.name, levelId: subject.levelId },
    skills: skills.map(({id,code,name,description,kind,parentSkillId}) => ({id,code,name,description,kind,parentSkillId})).sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  };
}
