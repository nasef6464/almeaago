import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// No real network or k6 runtime: execute the script with minimal injected k6 APIs.
const script = readFileSync(new URL('./exam-flow.k6.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/gm, '')
  .replace(/export const options/, 'const options')
  .replace(/export function setup/, 'function setup')
  .replace(/export default function/, 'function journey')
  + '\n;({ options, setup, journey, utf8Bytes });';
const fixture = [{ email: 'learner@synthetic.invalid', password: 'synthetic' }];
function load(env = {}, rows = fixture) {
  const calls = [];
  const measurements = [];
  const bodies = [
    { status: 200, payload: { user: 'طالب' } },
    { status: 200, payload: { csrfToken: 'synthetic' } },
    { status: 201, payload: { attempt: { id: 'attempt-1', questions: [{id: 'q1', options: [{ index: 0 }]}, { id: 'q2', options: [{ index: 0 }] }] } } },
    { status: 200, payload: { saved: true } },
    { status: 200, payload: { saved: true } },
    { status: 200, payload: { result: 'ناجح 🎉' } },
  ];
  const program = vm.runInNewContext(script, {
    __ENV: { ALMEAA_SYNTHETIC_LOAD: '1', BASE_URL: 'http://127.0.0.1:8080',
      ASSIGNMENT_ID: 'a0000000-0000-0000-0000-000000000001', VUS: '1', USERS_FILE: '/tmp/fixture.json', ...env },
    open: () => JSON.stringify(rows),
    SharedArray: class { constructor(_, init) { return init(); } },
    Trend: class {
      constructor(name) { assert.equal(name, 'exam_response_body_utf8_bytes'); }
      add(value, tags) { measurements.push({ value, tags }); }
    },
    exec: { vu: { idInTest: 1 } }, sleep() {},
    check: (condition) => condition, fail: (message) => { throw Error(message); },
    http: { request(method, url, data, request) {
      const { status, payload } = bodies[calls.length];
      const body = JSON.stringify(payload);
      calls.push({ method, url, data, request, body });
      return { status, body, json: (key) => payload[key] };
    } },
  });
  return { ...program, calls, measurements };
}

test('all five exam phases are tagged, including repeated answers; UTF-8 body size is exact', () => {
  const run = load();
  run.journey({ startAt: Date.now() + 10000 });
  assert.deepEqual(run.calls.map(c => c.request.tags.phase), ['login', 'csrf', 'start', 'answer', 'answer', 'submit']);
  assert.equal(run.calls.length, run.measurements.length);
  run.calls.forEach((c, i) => {
    assert.equal(c.request.tags.name, 'exam:' + c.request.tags.phase);
    assert.equal(run.measurements[i].value, Buffer.byteLength(c.body));
    assert.equal(run.measurements[i].tags.phase, c.request.tags.phase);
    assert.equal(c.request.timeout, '15s');
  });
  assert.equal(run.utf8Bytes('aب€🎉'), 10);
  assert.equal(run.options.thresholds['http_req_duration{phase:start}'][0], 'p(95)<1500');
});

test('synthetic opt-in, loopback restriction and bounded VUs remain enforced', () => {
  assert.throws(() => load({ ALMEAA_SYNTHETIC_LOAD: '0' }), /Refusing/);
  assert.throws(() => load({ BASE_URL: 'https://example.invalid' }), /Refusing/);
  assert.throws(() => load({ VUS: '201' }), /1–200/);
  assert.throws(() => load({}, [{email:'learner@example.com',password:'synthetic'}]), /synthetic learner/);
});
