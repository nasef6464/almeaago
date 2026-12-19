import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as nodeModule from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The client uses extensionless runtime imports, which Node's type stripping
// does not resolve on its own; teach this test process to resolve them to .ts.
type ResolveContext = { parentURL?: string };
type RegisterHooks = (hooks: {
  resolve: (specifier: string, context: ResolveContext, nextResolve: (specifier: string, context: ResolveContext) => unknown) => unknown;
}) => void;
const registerHooks = (nodeModule as { registerHooks?: RegisterHooks }).registerHooks;
let assessmentClient: typeof import('./assessment-client.ts').assessmentClient | undefined;
let AssessmentHttpError: typeof import('./assessment-client.ts').AssessmentHttpError | undefined;
if (registerHooks) {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context);
      } catch (error) {
        if (!specifier.startsWith('.') || !context.parentURL) throw error;
        const candidate = new URL(specifier + '.ts', context.parentURL);
        if (!existsSync(fileURLToPath(candidate))) throw error;
        return nextResolve(candidate.href, context);
      }
    },
  });
  const loaded = await import('./assessment-client.ts');
  assessmentClient = loaded.assessmentClient;
  AssessmentHttpError = loaded.AssessmentHttpError;
}
const skip = registerHooks ? false : 'node:module registerHooks is unavailable';

function stubJson(t: test.TestContext, body: unknown, status = 200) {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; signal: AbortSignal | null | undefined }> = [];
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), signal: init?.signal });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('list normalizes camelCase and legacy PascalCase rows', { skip }, async (t) => {
  const placement = { id: 'pl1', accessType: 'free', isVisible: true, sortOrder: 1, updatedAt: 'u', baseAccessType: 'free' };
  stubJson(t, {
    ownedByMe: true,
    items: [
      { id: 'a1', schoolDraftSchoolId: 'sch1', code: 'C1', title: 'Title 1', pathId: 'p1', subjectId: 's1', kind: 'mock', normalMode: 'exam', subjectPlacement: placement, workflowStatus: 'approved', ownerType: 'teacher', revision: 3, currentVersion: 2, isPublished: true, isVisible: false, placementCount: 4, updatedAt: '2026-01-01' },
      { ID: 'a2', Code: 'C2', Title: 'Title 2', PathID: 'p2', SubjectID: 's2', Kind: 'normal', NormalMode: 'practice', WorkflowStatus: 'draft', OwnerType: 'platform', Revision: '7', CurrentVersion: '8', IsPublished: 1, IsVisible: true, PlacementCount: '5', UpdatedAt: '2026-01-02' },
    ],
    page: 2,
    limit: 25,
    hasMore: true,
  });

  const page = await assessmentClient!.list({ ownedByMe: true, page: 2 }, new AbortController().signal);

  assert.deepEqual(page, {
    items: [
      { id: 'a1', schoolDraftSchoolId: 'sch1', code: 'C1', title: 'Title 1', pathId: 'p1', subjectId: 's1', kind: 'mock', normalMode: 'exam', subjectPlacement: placement, workflowStatus: 'approved', ownerType: 'teacher', revision: 3, currentVersion: 2, isPublished: true, isVisible: false, placementCount: 4, updatedAt: '2026-01-01' },
      { id: 'a2', schoolDraftSchoolId: undefined, code: 'C2', title: 'Title 2', pathId: 'p2', subjectId: 's2', kind: 'normal', normalMode: 'practice', subjectPlacement: undefined, workflowStatus: 'draft', ownerType: 'platform', revision: 7, currentVersion: 8, isPublished: true, isVisible: true, placementCount: undefined, updatedAt: '2026-01-02' },
    ],
    page: 2,
    limit: 25,
    hasMore: true,
  });
});

test('list reads the legacy PascalCase envelope and default fallbacks', { skip }, async (t) => {
  const calls = stubJson(t, { Items: [{}], Page: '3', Limit: '10', HasMore: 1 });

  const page = await assessmentClient!.list({ page: 3, limit: 10 });

  assert.match(calls[0].url, /^\/api\/v1\/assessments\?page=3&limit=10$/);
  assert.deepEqual(page, {
    items: [{ id: '', schoolDraftSchoolId: undefined, code: '', title: '', pathId: '', subjectId: '', kind: 'normal', normalMode: '', subjectPlacement: undefined, workflowStatus: 'draft', ownerType: 'platform', revision: 0, currentVersion: 1, isPublished: false, isVisible: undefined, placementCount: undefined, updatedAt: '' }],
    page: 3,
    limit: 10,
    hasMore: true,
  });
});

test('list rejects a personal list the server could not scope', { skip }, async (t) => {
  stubJson(t, { items: [] });
  await assert.rejects(() => assessmentClient!.list({ ownedByMe: true }), /تعذر تأكيد نطاق الاختبارات الشخصية/);
  stubJson(t, { ownedByMe: 'true', items: [] });
  await assert.rejects(() => assessmentClient!.list({ ownedByMe: true }), /تعذر تأكيد نطاق الاختبارات الشخصية/);
});

test('get normalizes a wrapped PascalCase detail with its version, sections and questions', { skip }, async (t) => {
  const version = { version: 3, kind: 'mock', title: 'v', pathId: 'vpath', subjectId: 'vsub', accessType: 'free' };
  const calls = stubJson(t, {
    assessment: {
      ID: 'a1', Code: 'C1', Title: 'Title', PathID: 'p1', SubjectID: 's1', Kind: 'mock', WorkflowStatus: 'approved', OwnerType: 'school',
      OwnerUserID: 'u1', OwnerSchoolID: 'sch1', AssignedTeacherID: 't1', ReviewerNotes: 'notes',
      IsVisible: true, IsPublished: false, Revision: '4', CurrentVersion: '3', UpdatedAt: '2026-02-02',
      Version: version,
      Sections: [{ ID: 'sec1', Title: 'Section', SubjectID: 's1', SortOrder: '2', TimeLimitSeconds: 75, Domain: 'domain', StrictLock: true }],
      Questions: [{ QuestionID: 'q1', QuestionVersion: '2', SectionID: 'sec1', SortOrder: '5', Points: '10' }],
    },
  });

  const result = await assessmentClient!.get('a/1', new AbortController().signal);

  assert.match(calls[0].url, /\/api\/v1\/assessments\/a%2F1$/);
  assert.deepEqual(result, {
    assessment: {
      id: 'a1', code: 'C1', title: 'Title', pathId: 'p1', subjectId: 's1', kind: 'mock', workflowStatus: 'approved', ownerType: 'school',
      ownerUserId: 'u1', ownerSchoolId: 'sch1', assignedTeacherId: 't1', reviewerNotes: 'notes',
      isVisible: true, isPublished: false, revision: 4, currentVersion: 3, updatedAt: '2026-02-02',
      version,
      sections: [{ id: 'sec1', title: 'Section', subjectId: 's1', sortOrder: 2, timeLimitSeconds: 75, domain: 'domain', strictLock: true }],
      questions: [{ questionId: 'q1', questionVersion: 2, sectionId: 'sec1', sortOrder: 5, points: 10 }],
    },
  });
});

test('get falls back to version fields and defaults for an unwrapped detail', { skip }, async (t) => {
  const version = { version: 1, title: 'Version title', pathId: 'vpath', subjectId: 'vsub', kind: 'mock' };
  stubJson(t, { ID: 'a2', Version: version });

  const result = await assessmentClient!.get('a2');

  assert.deepEqual(result, {
    assessment: {
      id: 'a2', code: '', title: 'Version title', pathId: 'vpath', subjectId: 'vsub', kind: 'mock', workflowStatus: 'draft', ownerType: 'platform',
      ownerUserId: '', ownerSchoolId: '', assignedTeacherId: '', reviewerNotes: '',
      isVisible: false, isPublished: false, revision: 0, currentVersion: 1, updatedAt: '',
      version,
      sections: [],
      questions: [],
    },
  });
});

test('get surfaces AssessmentHttpError with the server message and body', { skip }, async (t) => {
  stubJson(t, { error: { message: 'assessment locked' } }, 502);
  await assert.rejects(
    () => assessmentClient!.get('a1'),
    (error: unknown) => {
      assert.ok(error instanceof AssessmentHttpError);
      assert.equal(error.status, 502);
      assert.equal(error.message, 'assessment locked');
      assert.deepEqual(error.body, { error: { message: 'assessment locked' } });
      return true;
    },
  );
});
