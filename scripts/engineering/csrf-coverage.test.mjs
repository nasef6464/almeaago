import assert from 'node:assert/strict';
import test from 'node:test';

import { EXEMPT, functionBodies, handlerVerifiesCSRF, parseRoutes } from './csrf-coverage.mjs';

test('parseRoutes finds unsafe chi routes including With-wrapped ones', () => {
  const source = [
    'r.Get("/x", h.list)',
    'r.Post("/x", h.create)',
    'router.With(httpguard.UUIDParams("id")).Patch("/admin/users/{id}", handler.adminUpdateUser)',
    'router.Post("/login", passwordLimit.wrap(handler.login))',
  ].join('\n');
  assert.deepEqual(parseRoutes(source, 'f.go'), [
    { file: 'f.go', method: 'POST', path: '/x', handler: 'create' },
    { file: 'f.go', method: 'PATCH', path: '/admin/users/{id}', handler: 'adminUpdateUser' },
    { file: 'f.go', method: 'POST', path: '/login', handler: 'login' },
  ]);
});

test('handlerVerifiesCSRF follows same-package helper calls', () => {
  const bodies = functionBodies([
    'func (h *Handler) create(w http.ResponseWriter, r *http.Request) { h.authn(w, r, true) }',
    'func (h *Handler) authn(w http.ResponseWriter, r *http.Request, csrf bool) { h.auth.VerifyCSRF(a, t) }',
    'func (h *Handler) open(w http.ResponseWriter, r *http.Request) { h.service.Do() }',
  ].join('\n'));
  assert.equal(handlerVerifiesCSRF('create', bodies), true);
  assert.equal(handlerVerifiesCSRF('open', bodies), false);
  assert.equal(handlerVerifiesCSRF('missing', bodies), false);
});

test('every exemption carries a reason and a middleware path', () => {
  for (const entry of EXEMPT) {
    assert.ok(entry.reason.length > 10, `${entry.method} ${entry.path} needs a reason`);
    assert.ok(entry.middlewarePath ?? entry.middlewarePrefix, `${entry.method} ${entry.path} needs a middleware path`);
  }
});
