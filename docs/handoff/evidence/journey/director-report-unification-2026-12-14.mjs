import fs from 'node:fs';
const setup = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-setup.json', 'utf8'));
const ui = JSON.parse(fs.readFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/directed-assessment-supervisor-ui.json', 'utf8'));
const API = 'http://127.0.0.1:8080', PASS = 'Almeaa@2026';
const out = { steps: [] };
const step = (name, ok, detail = '') => { out.steps.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${String(detail).slice(0, 300)}`); };
async function session(email) {
  const jar = new Map();
  const call = async (m, p, b) => {
    const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(jar.size ? { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) }, body: b ? JSON.stringify(b) : undefined });
    for (const x of r.headers.getSetCookie?.() || []) { const [kv] = x.split(';'); const i = kv.indexOf('='); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status, json: j, text: t.slice(0, 500) };
  };
  const lr = await call('POST', '/api/v1/auth/login', { email, password: PASS });
  return { call, loginStatus: lr.status };
}
const exam = ui.assessment.id, school1 = setup.ids.school1, school2 = setup.ids.school2;
const director = await session(setup.emails.director);
const student = await session(setup.emails.stuOther);
step('login director school A', director.loginStatus === 200, director.loginStatus);
step('login other-school student', student.loginStatus === 200, student.loginStatus);

const summaryRes = await director.call('GET', `/api/v1/assessments/${exam}/result-summary`);
const summary = summaryRes.json?.summary;
step('director result-summary (new contract)', summaryRes.status === 200 && summary?.targetCount > 0, `${summaryRes.status} ${JSON.stringify(summary)}`);

const reportRes = await director.call('GET', `/api/school-access/director/schools/${school1}/academic/assessments/${exam}/report`);
const report = reportRes.json;
step('director aggregate report (legacy contract)', reportRes.status === 200 && report?.audience?.targeted > 0, `${reportRes.status} ${JSON.stringify(report)}`);

step('targeted agrees, no double count', report?.audience?.targeted === summary?.targetCount,
  `report=${report?.audience?.targeted} summary=${summary?.targetCount}`);
step('completed agrees', report?.participation?.completed === summary?.submittedCount,
  `report=${report?.participation?.completed} summary=${summary?.submittedCount}`);
step('participation rate agrees', Math.abs((report?.participation?.rate ?? -1) - (summary?.participationRate ?? -2)) < 0.01,
  `report=${report?.participation?.rate} summary=${summary?.participationRate}`);
step('average agrees, no false zero', (report?.scores?.average ?? null) === (summary?.averageScore ?? null),
  `report=${report?.scores?.average} summary=${summary?.averageScore}`);
step('started loaded and >= completed', typeof report?.participation?.started === 'number' && report.participation.started >= report.participation.completed,
  `started=${report?.participation?.started} completed=${report?.participation?.completed}`);
step('started_attempts no longer missing evidence', !(report?.coverage?.missingEvidence || []).includes('started_attempts'),
  JSON.stringify(report?.coverage));

const cross = await director.call('GET', `/api/school-access/director/schools/${school2}/academic/assessments/${exam}/report`);
step('director denied through other-school context', cross.status === 403 || cross.status === 404, cross.status);
const stu = await student.call('GET', `/api/school-access/director/schools/${school1}/academic/assessments/${exam}/report`);
step('other-school student denied report', stu.status === 403 || stu.status === 404, stu.status);

fs.writeFileSync('/home/hatch/workspace/tools/almeaa-stack/journey/director-report-unification-2026-12-14.json', JSON.stringify(out, null, 2));
const failed = out.steps.filter((s) => !s.ok).length;
console.log(`TOTAL ${out.steps.length - failed}/${out.steps.length}`);
process.exit(failed ? 1 : 0);
