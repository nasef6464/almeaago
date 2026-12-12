## Scope / نطاق الشريحة
- Slice / plan03 or gap reference:
- Owner / branch / overlapping PRs checked:
- Expected behavior and actual change:

## Evidence / التحقق
- Exact head SHA (update after last push):
- Commands and PASS / FAIL / SKIPPED / BLOCKED:
- Evidence type: STATIC / UNIT / MOCKED / LIVE LOCAL / STAGING / PRODUCTION VERIFIED:
- HTTP/Go/PostgreSQL round-trip, authorization/negative cases, RTL screenshots if applicable:
- Required CI checks and evidence links (explain filtered/unavailable checks):

## Review / ضوابط التسليم
- [ ] Existing implementation and ownership checked; no duplicate logic or unapproved redesign.
- [ ] Relevant security, scoring, tenant isolation, migrations and regression checks passed or limits recorded; no weakened gates/assertions.
- [ ] No secrets, student PII or production credentials in diff/logs/artifacts; no production changes without authorization.
- [ ] Checkpoint/gap/evidence updated if applicable; next command and blockers recorded.
- [ ] Scope reviewed; no production readiness claim from mocks or green build alone.

## Eight evidence checks / قائمة التحقق
Record PASS + evidence, FAIL/UNVERIFIED + blocker, or N/A + reason the reviewer can check. An applicable failure or missing required evidence blocks acceptance. Existing required checks still apply.

| Check | Status / evidence |
| --- | --- |
| Edge cases: empty, invalid, limits or retry as applicable | |
| Server validation: input, permission and scope as applicable | |
| User-facing errors: accurate, actionable and without internal details | |
| Important tests: positive, negative and exact reported repro as applicable | |
| Secrets: no real/shared credentials or sensitive data in code, fixtures, logs or evidence | |
| Performance: measure changed cost/latency/query/payload when affected | |
| Logging: traceable failure without secrets or sensitive data when affected | |
| Regression: existing affected behavior and downstream role | |

- If decision logic changed, explain it in plain Arabic: input → reason → output, including one boundary example.

## Independent review / المراجعة المستقلة
Read CONTRIBUTING.md at the PR head. The author supplies reproduction steps. The reviewer records their own result in the PR review.

- User goal, role and expected outcome (review from normal navigation first, following OWNER_BATCH_DELIVERY_CONTRACT_AR.md, section functional-review):
- Author — isolated setup and reproduction steps:
- Reviewer — action, expected vs observed, status, evidence link and type, untested steps:
- Reviewer — base/head SHAs, independently repeated checks and observed results:
- Findings by severity, location and impact / missing evidence / optional improvements:
- Decision, scope, review link and next owner (leave pending until reviewed):

## Remaining risks / follow-up
