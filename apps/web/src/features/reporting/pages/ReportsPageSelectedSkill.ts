import type { TaxonomyCore } from '../../content/api/content-types';
import type { SkillProgress } from '../../learning/api/learning-client';
import type { ReportingOverview } from '../api/reporting-types';
import type { StudentAggregatedSkill } from '../student/studentReportTypes';

export function resolveSelectedSkillData(args: {
 isStudent: boolean;
 selectedSkillId: string;
 skillProgressRows: SkillProgress[];
 subjects: TaxonomyCore['subjects'];
 weakestSkills: ReportingOverview['weakestSkills'] | undefined;
 pathId: string;
 subjectId: string;
}): StudentAggregatedSkill | null {
 const { isStudent, selectedSkillId, skillProgressRows, subjects, weakestSkills, pathId, subjectId } = args;
  if (!isStudent || !selectedSkillId) return null;
  const fromProgress = skillProgressRows.find((s) => s.skillId === selectedSkillId);
  if (fromProgress) {
   const subjName = subjects.find((sub) => sub.id === fromProgress.subjectId)?.name;
   const mappedStatus: StudentAggregatedSkill['status'] =
    fromProgress.status === 'mastered' || fromProgress.status === 'good'
     ? 'strong'
     : fromProgress.status === 'average'
      ? 'average'
      : 'weak';
   return {
    skillId: fromProgress.skillId,
    skill:
     fromProgress.skillTitle ||
     weakestSkills?.find((w) => w.skillId === selectedSkillId)?.skillName ||
     fromProgress.skillId,
    parentSkill: subjName || undefined,
    mastery: Math.round(fromProgress.mastery),
    attempts: fromProgress.attempts,
    correctAttempts: Math.round((fromProgress.attempts * fromProgress.mastery) / 100),
    totalEvidence: fromProgress.evidenceCount,
    isReliable: fromProgress.evidenceCount >= 3,
    topicId: fromProgress.topicId,
    topicTitle: fromProgress.topicTitle,
    status: mappedStatus,
    pathId: fromProgress.pathId,
    subjectId: fromProgress.subjectId,
   };
  }
  const fromWeak = weakestSkills?.find((w) => w.skillId === selectedSkillId);
  if (fromWeak) {
   return {
    skillId: fromWeak.skillId,
    skill: fromWeak.skillName,
    mastery: Math.round(fromWeak.mastery),
    attempts: fromWeak.evidenceCount,
    correctAttempts: Math.round((fromWeak.evidenceCount * fromWeak.mastery) / 100),
    totalEvidence: fromWeak.evidenceCount,
    isReliable: fromWeak.evidenceCount >= 3,
    status: fromWeak.mastery >= 80 ? 'strong' : fromWeak.mastery >= 60 ? 'average' : 'weak',
    pathId: pathId || undefined,
    subjectId: subjectId || undefined,
   };
  }
  return null;
}
