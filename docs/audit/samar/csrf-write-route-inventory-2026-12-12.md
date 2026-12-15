# ALMEAA V2 — CSRF write-route inventory (2026-12-12)

Checked at local `main` = `c371dbaa9610876b98724bcf5ff8b2e508f5dfb9`, clean tree.
Method: parsed all 245 `Post/Put/Patch/Delete` route registrations under
`internal/**/transport/http` (plus `internal/learning/navigation`), resolved each
handler's auth helper (`authn/authenticate(..., csrf bool)` or direct
`VerifyCSRF`), following one level of handler delegation. Static analysis only —
not a runtime/browser proof.

## Why it matters

Production session cookie uses `SameSite=None`
(`internal/identity/transport/http/handler.go`, `sameSite(production)`), so the
browser will attach the session cookie to cross-site POSTs. Routes below that
authenticate by cookie but skip CSRF verification are therefore reachable
cross-site; several need no JSON body or accept a body regardless of
Content-Type, so a simple cross-site form/fetch can trigger them.

## Confirmed gaps (authenticated, state-changing, no CSRF check)

### Already known — parents (5 routes)
`internal/parents/transport/http/handler.go` — the package has no `VerifyCSRF`
at all; its `Authenticator` interface only declares `Authenticate`.

- `POST /api/v1/parents/weekly-report/send`
- `POST /api/v1/parents/approvals/{requestId}/approve`
- `POST /api/v1/parents/approvals/{requestId}/reject`
- `POST /api/v1/parents/linked-students` (fail-closed service, still a write route)
- `DELETE /api/v1/parents/linked-students/{studentId}`

Frontend already sends `X-CSRF-Token` for send/decide/unlink
(`apps/web/src/features/parents/api/parents-client.ts:17-20`), so enforcing
server-side should not break the current UI.

### New in this inventory — course enrollment (2 routes, 1 handler)
- `POST /api/v1/courses/{id}/enroll` and `POST /api/v1/courses/{id}/join`
  → `enrollCourse` calls `h.authenticate(w, r, false)`
  (`internal/content/transport/http/courses.go`), then `EnrollFreeCourse`
  mutates enrollment. No caller of these endpoints was found in
  `apps/web/src`. Follow-up check 2026-12-12 (repo-wide search at same
  `main`): the only in-repo caller is the real-stack e2e
  `apps/web/tests/e2e/course-pricing-real-stack.mjs:256`, and it already
  sends `X-CSRF-Token`. So flipping the flag breaks no in-repo caller;
  only a hypothetical out-of-repo client would need the token added.

### New in this inventory — AI question assistant (1 route)
- `POST /api/v1/ai/question-assistant` → `questionAssistant` calls
  `h.authn(w, r, false)` (`internal/ai/transport/http/handler.go`).
  Authenticated, consumes AI quota/cost and records interaction.
  Both frontend callers already send `X-CSRF-Token`
  (`apps/web/src/features/ai/api/ai-client.ts:117`,
  `apps/web/src/features/ai/components/InteractiveSmartTeacher.tsx:277`),
  so flipping to `true` should be UI-safe. Note the sibling
  `POST /api/v1/ai/generate-assessment` and admin AI writes already use `true`.

## Checked and not counted as gaps (need explicit exception list in a test)

- Pre-session auth writes (`/api/v1/auth/register|login*|whatsapp/*|forgot-password|reset-password|email/verify`): no session cookie yet; CSRF token cannot exist. Login CSRF is a separate, lower-severity discussion.
- Payment webhooks (`/api/v1/commerce/webhooks/tap`, `/webhooks/{provider}`): HMAC/signature-verified, no cookie auth.
- `POST /api/v1/ai/chat`: optional auth, guest-capable by design, rate-limited; when authenticated it does not verify CSRF — decide explicitly whether authenticated chat should require it (frontend sends the token when available).
- `POST /api/v1/commerce/discounts/preview`: authenticated but read-only calculation (`authn(..., false)`); still worth an explicit exception entry.
- `POST /api/v1/schools/inquiries`: public inquiry submission, no session.

## Recommended fix slice (fits existing architecture, no new system)

1. Parents: extend `Authenticator` with `VerifyCSRF`, change `authn` to
   `authn(w, r, csrf bool)` mirroring content/learning handlers; `true` for
   the 5 write routes, `false` for GETs. Add handler tests: missing token →
   403, valid token → reaches service.
2. Flip `enrollCourse` and `questionAssistant` to `true` (after confirming
   the enroll caller), with the same 403/valid-token tests.
3. Add a route-walking guard test that fails when a new authenticated write
   route lacks CSRF verification and is not on the explicit exception list
   above — this is what stops the per-handler pattern from regressing.
4. Per repo rules: focused branch, local tests first, real-stack parent
   journey check (approve/reject/unlink/send with token, and 403 without),
   no merge/deploy without explicit authorization.

## Limits

Static parse of route registrations and auth-helper flags; handlers that
verify CSRF through an unrecognized helper name would be false positives
(none of the three gaps above is of that kind — each was read manually).
Runtime exploitability was not exercised against a live stack.
