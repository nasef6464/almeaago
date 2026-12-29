// Use dedicated synthetic learners in a disposable loopback stack only.
// k6 run --summary-trend-stats med,'p(95)','p(99)',max --out json=/tmp/exam-phase-evidence.jsonl \
//   -e ALMEAA_SYNTHETIC_LOAD=1 -e BASE_URL=http://127.0.0.1:8080 \
//   -e ASSIGNMENT_ID=<uuid> -e USERS_FILE=/tmp/users.json -e VUS=2 scripts/loadtest/exam-flow.k6.js
import http from 'k6/http';
import { check, fail, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';
import { Trend } from 'k6/metrics';

// Decoded response bodies, not HTTP wire bytes. The JSON output tags these by phase.
const bodyBytes = new Trend('exam_response_body_utf8_bytes');
function utf8Bytes(value) {
  let bytes = 0;
  for (const char of value) {
    const cp = char.codePointAt(0);
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
  }
  return bytes;
}
function phaseRequest(phase, method, url, data, request) {
  const tags = { phase, name: `exam:${phase}` };
  const response = http.request(method, url, data, { ...request, tags });
  if (typeof response.body === 'string') bodyBytes.add(utf8Bytes(response.body), tags);
  return response;
}

const BASE = __ENV.BASE_URL;
const assignment = __ENV.ASSIGNMENT_ID;
const vus = Number(__ENV.VUS || 2);
if (__ENV.ALMEAA_SYNTHETIC_LOAD !== '1' || !/^http:\/\/(127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}$/.test(BASE || '')) {
  throw new Error('Refusing non-loopback or non-opt-in load test');
}
if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(assignment || '')
    || !Number.isInteger(vus) || vus < 1 || vus > 200 || !__ENV.USERS_FILE) {
  throw new Error('Provide a synthetic assignment, fixture file, and 1–200 VUs');
}
const users = new SharedArray('synthetic users', () => {
  const rows = JSON.parse(open(__ENV.USERS_FILE));
  if (!Array.isArray(rows) || rows.length < vus ||
      !rows.every((u) => typeof u.email === 'string' && /@[^@]+\.(invalid|local)$/i.test(u.email) && typeof u.password === 'string' && u.password.length) ||
      new Set(rows.map((u) => u.email.toLowerCase())).size !== rows.length) {
    throw new Error('Provide one distinct synthetic learner per VU');
  }
  return rows;
});

export const options = {
  maxRedirects: 0,
  scenarios: { class_starts_at_once: { executor: 'per-vu-iterations', vus, iterations: 1, maxDuration: '10m' } },
  thresholds: { checks: ['rate==1'], http_req_failed: ['rate<0.01'], 'http_req_duration{phase:start}': ['p(95)<1500'] },
};

export function setup() {
  return { startAt: Date.now() + 10000 };
}

function expect(label, condition, status) {
  if (!check(Boolean(condition), { [label]: (ok) => ok })) fail(`${label} (HTTP ${status})`);
}

export default function ({ startAt }) {
  const user = users[exec.vu.idInTest - 1];
  const headers = { 'Content-Type': 'application/json', Origin: BASE };
  const request = { headers, timeout: '15s' };
  const login = phaseRequest('login', 'POST', `${BASE}/api/v1/auth/login`, JSON.stringify(user), request);
  expect('login succeeds', login.status === 200, login.status);
  const csrf = phaseRequest('csrf', 'GET', `${BASE}/api/v1/auth/csrf`, null, request);
  expect('CSRF token available', csrf.status === 200 && csrf.json('csrfToken'), csrf.status);
  headers['X-CSRF-Token'] = csrf.json('csrfToken');
  expect('login completes within start window', Date.now() <= startAt, login.status);
  sleep(Math.max(0, startAt - Date.now()) / 1000);
  const key = `batch1-${startAt}-${exec.vu.idInTest}`;
  const start = phaseRequest('start', 'POST', `${BASE}/api/v1/assessment-assignments/${assignment}/start`,
    JSON.stringify({ startKey: key }), request);
  expect('start returns 201', start.status === 201, start.status);
  const attempt = start.json('attempt');
  expect('start has a populated attempt', attempt?.id && attempt.questions?.length, start.status);
  for (const q of attempt.questions) {
    const optionIndex = q.options?.[0]?.index;
    expect('fixture contains answerable multiple-choice questions', Number.isInteger(optionIndex), start.status);
    const save = phaseRequest('answer', 'PUT', `${BASE}/api/v1/assessment-attempts/${attempt.id}/answers/${q.id}`,
      JSON.stringify({ selectedOptionIndex: optionIndex, timeSpentSeconds: 1 }), request);
    expect('answer saved', save.status === 200, save.status);
  }
  const submit = phaseRequest('submit', 'POST', `${BASE}/api/v1/assessment-attempts/${attempt.id}/submit`, JSON.stringify({ submissionKey: key }), request);
  expect('submit returns a result', submit.status === 200 && submit.json('result'), submit.status);
}
