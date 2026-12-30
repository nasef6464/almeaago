import type { ClassroomReport, SkillMasteryStat } from '../../api/classroom-types';

type Question = ClassroomReport['questions'][number];
type Attendance = ClassroomReport['attendance'][number];
type Response = NonNullable<ClassroomReport['studentResponses']>[number];

export interface StudentEvidence {
  attendance: Attendance;
  answered: number;
  correct: number;
  wrong: number;
  unanswered: number;
  responses: Map<number, Response>;
  eligible: Set<number>;
}

// Historical snapshots lacking individual evidence cannot be reconstructed from aggregates.
export function studentEvidence(report: ClassroomReport): StudentEvidence[] | null {
  if (!Array.isArray(report.studentResponses)||!Array.isArray(report.attendance)||!Array.isArray(report.questions)) return null;
  if(report.questions.some(q=>!q||!Number.isSafeInteger(q.ordinal)||q.ordinal<0||
    (q.skillIds!==undefined&&(!Array.isArray(q.skillIds)||q.skillIds.some(id=>typeof id!=='string'))))||
    report.attendance.some(row=>!row||typeof row.studentId!=='string'||!row.studentId)||
    report.studentResponses.some(row=>!row||typeof row.studentId!=='string'||!row.studentId||
    !Number.isSafeInteger(row.ordinal)||row.ordinal<0||typeof row.correct!=='boolean'||
    !Number.isSafeInteger(row.selectedOptionIndex)||row.selectedOptionIndex<0))return null;
  const attendanceIDs=new Set(report.attendance.map(row=>row.studentId));
  if(attendanceIDs.size!==report.attendance.length||new Set(report.questions.map(q=>q.ordinal)).size!==report.questions.length)return null;
  const byStudent = new Map<string, Map<number, Response>>();
  const published = new Set(report.questions.map(q => q.ordinal));
  for (const response of report.studentResponses) {
    if (!published.has(response.ordinal)) continue;
    const rows = byStudent.get(response.studentId) || new Map<number, Response>();
    if(!attendanceIDs.has(response.studentId)||rows.has(response.ordinal))return null;
    rows.set(response.ordinal, response);
    byStudent.set(response.studentId, rows);
  }
  return report.attendance.map(attendance => {
    const responses = byStudent.get(attendance.studentId) || new Map<number, Response>();
    // A question published before a late arrival is not counted as a missed opportunity
    // unless the student actually answered it.
    const eligible = new Set(report.questions.filter(q => responses.has(q.ordinal) ||
      (attendance.joinedAt && q.publishedAt && Date.parse(attendance.joinedAt) <= Date.parse(q.publishedAt)))
      .map(q => q.ordinal));
    const answered = responses.size;
    const correct = [...responses.values()].filter(r => r.correct).length;
    return { attendance, answered, correct, wrong: answered-correct, unanswered: eligible.size-answered, responses, eligible };
  });
}

export function skillEvidence(students: StudentEvidence[], questions: Question[], names: Record<string,string>): SkillMasteryStat[] {
  const skills = new Map<string, {answered:number;correct:number;targets:string[]}>();
  for (const student of students) {
    const individual = new Map<string, {answered:number;correct:number;questions:Set<string>}>();
    for (const question of questions) {
      const answer = student.responses.get(question.ordinal);
      if (!answer||!question.questionId) continue;
      for (const skillId of new Set(question.skillIds || [])) {
        const item = individual.get(skillId) || {answered:0,correct:0,questions:new Set<string>()};
        if (item.questions.has(question.questionId)) continue;
        item.questions.add(question.questionId);
        item.answered++;
        if (answer.correct) item.correct++;
        individual.set(skillId,item);
      }
    }
    for (const [skillId,item] of individual) {
      const group = skills.get(skillId) || {answered:0,correct:0,targets:[]};
      group.answered += item.answered;
      group.correct += item.correct;
      if (item.answered >= 3 && item.correct/item.answered < 0.6) group.targets.push(student.attendance.studentId);
      skills.set(skillId,group);
    }
  }
  return [...skills].map(([skillId,item]) => ({
    skillId, skillName:names[skillId] || 'مهارة غير مسماة', totalQuestions:item.answered,
    correctCount:item.correct, accuracy:Math.round(item.correct/item.answered*100),
    isWeak:item.targets.length>0,targetStudentIds:item.targets,
  }));
}
