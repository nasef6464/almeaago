import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_LOGIN_RETRIES,
  fetchWithLoginRetry,
  parseRetryAfterMs,
  rateLimitMessage,
} from './login-retry.ts';

function fakeResponse(status: number, retryAfter?: string) {
  return {
    status,
    headers: {
      get(name: string) {
        return name.toLowerCase() === 'retry-after' ? (retryAfter ?? null) : null;
      },
    },
  };
}

test('parseRetryAfterMs handles seconds, HTTP-date and garbage', () => {
  assert.equal(parseRetryAfterMs('7'), 7000);
  assert.equal(parseRetryAfterMs('0'), 0);
  const now = Date.parse('2027-01-01T00:00:00Z');
  assert.equal(parseRetryAfterMs('Fri, 01 Jan 2027 00:00:10 GMT', now), 10_000);
  assert.equal(parseRetryAfterMs('not-a-date'), null);
  assert.equal(parseRetryAfterMs(null), null);
});

test('short 429 waits are retried honoring Retry-After, then succeed', async () => {
  const waits: number[] = [];
  let calls = 0;
  const { response } = await fetchWithLoginRetry(
    async () => {
      calls += 1;
      return calls < 3 ? fakeResponse(429, '2') : fakeResponse(200);
    },
    { sleep: async (ms) => { waits.push(ms); }, random: () => 0 },
  );
  assert.equal(response.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [2000, 2000]);
});

test('retry loop is bounded: persistent 429 stops after MAX_LOGIN_RETRIES', async () => {
  let calls = 0;
  const { response, retryAfterMs } = await fetchWithLoginRetry(
    async () => {
      calls += 1;
      return fakeResponse(429, '1');
    },
    { sleep: async () => {}, random: () => 0 },
  );
  assert.equal(response.status, 429);
  assert.equal(calls, MAX_LOGIN_RETRIES + 1);
  assert.equal(retryAfterMs, 1000);
});

test('long Retry-After is not slept through; honest Arabic wait is returned', async () => {
  let calls = 0;
  const waits: number[] = [];
  const { response, retryAfterMs } = await fetchWithLoginRetry(
    async () => {
      calls += 1;
      return fakeResponse(429, '600');
    },
    { sleep: async (ms) => { waits.push(ms); }, random: () => 0 },
  );
  assert.equal(response.status, 429);
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
  assert.equal(retryAfterMs, 600_000);
  assert.match(rateLimitMessage(retryAfterMs), /10 دقائق/);
});

test('non-429 responses are never retried', async () => {
  let calls = 0;
  const { response } = await fetchWithLoginRetry(async () => {
    calls += 1;
    return fakeResponse(401);
  }, { sleep: async () => {}, random: () => 0 });
  assert.equal(response.status, 401);
  assert.equal(calls, 1);
});

test('missing Retry-After falls back to bounded backoff', async () => {
  const waits: number[] = [];
  let calls = 0;
  await fetchWithLoginRetry(
    async () => {
      calls += 1;
      return calls < 2 ? fakeResponse(429) : fakeResponse(200);
    },
    { sleep: async (ms) => { waits.push(ms); }, random: () => 0 },
  );
  assert.deepEqual(waits, [2000]);
});
