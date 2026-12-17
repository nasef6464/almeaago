# SOLID Baseline — Assessment assignment scope (2026-12-17)

## Scope
- Batch 13A: one behavior-preserving architecture slice for `internal/assessment` assignment authorization.
- No question-bank changes; #490 was left untouched.

## Baseline (before)
- `repository/postgres/assignment_repository.go`: 496 lines; 5 references to supervisor-scope SQL, 4 to membership permissions, 3 to teaching assignments.
- Authorization predicates for staff access, class scope, and target scope lived beside CRUD functions.
- `application/assignment_service.go` exposed one 8-method `AssignmentRepository`; readers, writers, and the learner gateway were coupled in one port.
- No domain value object for “what classes may this actor manage?”.

## Refactor
1. `domain.AssignmentScope` — immutable value object (`NewAssignmentScope`, `AllowsClass`, `AllowsClasses`) with pure unit tests.
2. `repository/postgres/assignment_scope.go` — owns the assignment staff-scope SQL: `canManageAssignment`, `assignmentScopeAllows`, `assignmentTargetIDsFrom`; assignment CRUD no longer contains policy logic.
3. `application/assignment_service.go` — split into `AssignmentWriteRepository`, `AssignmentReadRepository`, `AssignmentLearnerRepository`, composed by the existing `AssignmentRepository`; the service depends on each role only where used.
4. Protection — existing PG RBAC integration test (class-scoped supervisor, teacher list leak, whole-school target) re-run after the extraction, plus new pure domain scope tests.

## Result (after)
- `assignment_repository.go`: 341 lines; `assignment_scope.go`: 161 lines; service: 146 lines.
- The remaining `school_supervisor_scopes` reference in `assignment_repository.go` is the pre-filter SQL in `ListAssignments`; row-level authorization still goes through `assignmentScopeAllows`.
- Behavior unchanged: RBAC integration test PASS, Go domain/application tests PASS, full `go test ./...` PASS.

## Next SOLID candidates (not in this slice)
- `placement_repository.go` / `repository.go`: repeat scope lookups; extract shared membership/scope reader next.
- `application/service.go` (22.8 KB): split authoring, review, and publication responsibilities around existing tests.
- Frontend: extract fetch/state hooks from `CourseOwnerPreviewPage` and large editor panels after a separate baseline.
