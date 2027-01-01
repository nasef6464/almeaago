import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acknowledgeDownloadedCredentials,
  importDirectorRoster,
  newDirectorImportOperationIds,
} from './importDirectorRoster.ts';

// A generated password is only "delivered" once the director has downloaded
// the credentials file and explicitly confirmed saving it. Receiving the
// HTTP response must never acknowledge delivery on its own: if the tab
// closes before the file is saved, the password would be stranded.
test('import does not ack on response; ack waits for download confirmation', async () => {
  const calls: { url: string; body?: string }[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: typeof init?.body === 'string' ? init.body : undefined });
    const json = (value: unknown) => new Response(JSON.stringify(value), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    if (url.includes('/classes?')) {
      return json({
        classes: [{ id: 'class-1', name: 'فصل أ' }],
        pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
      });
    }
    if (url.endsWith('/generated-password/ack')) {
      return json({ credentialState: 'generated_delivered' });
    }
    if (url.endsWith('/students')) {
      return json({
        student: {
          studentId: 'student-1', name: 'طالب نور', email: 'noor@example.invalid',
          phone: '', isActive: true, classId: 'class-1', className: 'فصل أ',
        },
        created: true,
        replayed: false,
        credentialState: 'generated_issued',
        generatedPassword: 'Noor-TestPass123',
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
  try {
    const result = await importDirectorRoster(
      'school-1',
      [{ name: 'طالب نور', email: 'noor@example.invalid', className: 'فصل أ' }],
      'csrf-token',
      () => true,
      'director',
      newDirectorImportOperationIds(),
    );
    assert.equal(result.failures.length, 0);
    assert.equal(result.credentials.length, 1);
    assert.equal(result.credentials[0].password, 'Noor-TestPass123');
    // The credential carries its ack identity for the later confirmation.
    assert.equal(result.credentials[0].studentId, 'student-1');
    assert.ok(result.credentials[0].operationId);
    assert.equal(result.credentials[0].generated, true);
    // No ack yet: the file has not been downloaded or confirmed.
    assert.equal(calls.filter((call) => call.url.includes('/ack')).length, 0);

    const ack = await acknowledgeDownloadedCredentials(
      'school-1', result.credentials, 'csrf-token', 'director',
    );
    assert.equal(ack.acknowledged, 1);
    assert.equal(ack.failed.length, 0);
    const ackCalls = calls.filter((call) => call.url.includes('/ack'));
    assert.equal(ackCalls.length, 1);
    assert.ok(ackCalls[0].url.includes('/students/student-1/generated-password/ack'));
    assert.deepEqual(JSON.parse(ackCalls[0].body ?? '{}'), {
      operationId: result.credentials[0].operationId,
      credentialFileConfirmed: true,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
