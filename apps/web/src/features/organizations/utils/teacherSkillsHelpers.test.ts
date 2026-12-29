import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTeacherSupportGroup, confirmSupportGroupRoster, matchesSupportAssessment } from './teacherSupportGroup.ts';
import { buildTeacherSkills, filterTeacherSkills, formatSkillAccuracy } from './teacherSkillsHelpers.ts';
import type { LearningEvidenceReport } from '../../learning/api/learning-client.ts';
import type { TaxonomyCore } from '../../content/api/content-types.ts';

const sampleReport: LearningEvidenceReport = {
  source: 'school_assessment', subjectId: 'subj-1', days: 30, page: 1, limit: 30,
  total: 40, filteredTotal: 40, coverage: 'complete',
  policy: { minimumAnswers: 5, supportBelow: 60, readyFrom: 80 },
  summary: { ready: 1, developing: 0, support: 1, insufficient: 1, unmeasured: 2 },
  students: [
    { id:'st-1',name:'أحمد',status:'support',skillCount:1,
      skills:[{id:'sk-1',name:'الكسور',questions:5,correct:1,tests:1,accuracy:20,status:'support'}] },
    { id:'st-2',name:'سارة',status:'ready',skillCount:2,
      skills:[
        {id:'sk-1',name:'الكسور',questions:20,correct:18,tests:3,accuracy:90,status:'ready'},
        {id:'sk-2',name:'الهندسة',questions:6,correct:5,tests:1,accuracy:83,status:'ready'}] },
    { id:'st-3',name:'ناصر',status:'insufficient',skillCount:1,
      skills:[{id:'sk-1',name:'الكسور',questions:1,correct:0,tests:1,accuracy:0,status:'insufficient'}] },
    { id:'st-4',name:'نورة',status:'unmeasured',skillCount:1,
      skills:[{id:'sk-3',name:'الجبر',questions:0,correct:0,tests:1,accuracy:null,status:'unmeasured'}] },
    { id:'st-5',name:'خالد',status:'unmeasured',skillCount:0,skills:[] },
  ],
};
const taxonomy: TaxonomyCore = {
  paths:[{id:'path-tahsili',name:'التحصيلي العلمي',code:'tahsili',description:'',sortOrder:0}],
  subjects:[{id:'subj-1',pathId:'path-tahsili',levelId:'level-3',name:'رياضيات التحصيلي',code:'math',sortOrder:0}],
  levels:[{id:'level-3',pathId:'path-tahsili',name:'ثالث ثانوي',code:'third',sortOrder:0}],
};
const build = (report: LearningEvidenceReport = sampleReport, subjectId = 'subj-1', tax: TaxonomyCore | null = taxonomy) =>
  buildTeacherSkills(report, subjectId, [['subj-1','اسم قديم']], 'cls-1', [{id:'cls-1',name:'ثالث أ'}], tax);

test('observed raw accuracy is weighted by actual answers, support distinct from insufficient and missing', () => {
  const skills=build();
  const fractions=skills.find(s=>s.id==='sk-1')!;
  assert.equal(fractions.accuracy, 73.1);
  assert.equal(fractions.answered, 26);
  assert.equal(fractions.correct, 19);
  assert.deepEqual(fractions.supportStudents.map(s=>s.id), ['st-1']);
  assert.deepEqual(fractions.insufficientStudents.map(s=>s.id), ['st-3']);
  assert.equal(fractions.missingStudents, 2); // no row does not mean unmeasured
  assert.equal(fractions.pageStudents,5);
  const unmeasured=skills.find(s=>s.id==='sk-3')!;
  assert.equal(unmeasured.accuracy, null);
  assert.equal(formatSkillAccuracy(unmeasured.accuracy), '—');
  assert.equal(unmeasured.supportStudents.length,0);
});

test('uses actual report subject taxonomy, never defaults to a fake qudrat path and rejects stale report subject', () => {
  const row=build().find(s=>s.id==='sk-1')!;
  assert.equal(row.pathId,'path-tahsili');
  assert.equal(row.pathName,'التحصيلي العلمي');
  assert.equal(row.subjectName,'رياضيات التحصيلي');
  assert.equal(row.gradeName,'ثالث ثانوي');
  assert.deepEqual(build(sampleReport,'different-subject'),[]);
  assert.equal(build(sampleReport,'subj-1',null)[0]?.pathId,'');
});

const all = { level:'all' as const,pathId:'all',subjectName:'all',classId:'all',gradeName:'all',studentId:'all',searchQuery:'' };

test('support and insufficient filters use evidence states; student filters recompute raw individual counts', () => {
  const rows=build();
  assert.deepEqual(filterTeacherSkills(rows,{...all,level:'support'}).map(s=>s.id),['sk-1']);
  assert.deepEqual(filterTeacherSkills(rows,{...all,level:'insufficient'}).map(s=>s.id),['sk-1']);
  assert.deepEqual(filterTeacherSkills(rows,{...all,level:'unmeasured'}).map(s=>s.id),['sk-3']);
  const individual=filterTeacherSkills(rows,{...all,studentId:'st-2',searchQuery:'الكسور'})[0]!;
  assert.equal(individual.accuracy,90);
  assert.equal(individual.answered,20);
  assert.equal(individual.supportStudents.length,0);
  assert.equal(filterTeacherSkills(rows,{...all,level:'support',studentId:'st-3'}).length,0);
});

test('contradictory low-sample or null data cannot trigger a remedial support claim',()=>{
  const report: LearningEvidenceReport={...sampleReport,students:[{
    id:'legacy',name:'قديم',status:'support',skillCount:2,skills:[
      {id:'tiny',name:'عينة قصيرة',questions:2,correct:0,tests:1,accuracy:0,status:'support'},
      {id:'unknown',name:'دون أدلة',questions:10,correct:3,tests:1,accuracy:null,status:'support'},
    ]
  }]};
  const rows=build(report);
  assert.equal(rows.find(s=>s.id==='tiny')!.supportStudents.length,0);
  assert.equal(rows.find(s=>s.id==='tiny')!.insufficientStudents.length,1);
  assert.equal(rows.find(s=>s.id==='unknown')!.accuracy,null);
  assert.equal(rows.find(s=>s.id==='unknown')!.supportStudents.length,0);
});

test('support handoff requires exact class, subject and only sufficiently observed students',()=>{
  const skill=build().find(s=>s.id==='sk-1')!;
  const group=buildTeacherSupportGroup(skill)!;
  assert.deepEqual(group.students,[{id:'st-1',name:'أحمد'}]);
  assert.equal(buildTeacherSupportGroup({...skill,classId:''}),null);
  assert.equal(buildTeacherSupportGroup({...skill,supportStudents:[]}),null);
  assert.equal(matchesSupportAssessment(group,'subj-1',[{classId:'cls-1',subjectId:'subj-1'}]),true);
  assert.equal(matchesSupportAssessment(group,'other',[{classId:'cls-1',subjectId:'subj-1'}]),false);
  assert.equal(matchesSupportAssessment(group,'subj-1',[{classId:'cls-2',subjectId:'subj-1'}]),false);
});


test('bounded current roster recheck excludes transferred/inactive students and stops early',async()=>{
  const calls:number[]=[];
  const valid={userId:'s1',status:'active',roles:['student'],classIds:['class-a']};
  const moved={...valid,userId:'s2',classIds:['class-b']};
  assert.equal(await confirmSupportGroupRoster(['s1'],'class-a',async page=>{calls.push(page);return {members:[valid],pagination:{totalPages:20}}}),true);
  assert.deepEqual(calls,[1]);
  assert.equal(await confirmSupportGroupRoster(['s1','s2'],'class-a',async()=>({members:[valid,moved],pagination:{totalPages:1}})),false);
  calls.length=0;
  assert.equal(await confirmSupportGroupRoster(['s1'],'class-a',async page=>{calls.push(page);return {members:[],pagination:{totalPages:20}}}),false);
  assert.deepEqual(calls,[1,2,3,4,5]);
});
