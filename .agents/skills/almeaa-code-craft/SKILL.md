---
name: almeaa-code-craft
description: Apply to authored Go, TypeScript, React, SQL and tooling code; review naming, structure, maintainability and behavioral compatibility.
---

# ALMEAA code craft

- Write new technical identifiers, filenames, internal comments, developer documentation in source, test descriptions and developer-facing diagnostics in clear English. Preserve Arabic user-facing copy, RTL, Arabic normalization, educational content, test inputs, translations and established external contracts. Do not bulk translate or rename existing code.
- Follow existing repository conventions first. Go: gofmt, context cancellation, explicit errors, domain ownership, narrow interfaces at consumer boundaries, table-driven tests where useful. TypeScript: strict types, no unjustified any or suppression, typed API contracts, small focused React components and hooks, semantic HTML and explicit loading/error/empty states. SQL: parameterized queries, reviewed transactions, explicit constraints and justified indexes.
- Prefer simple cohesive code with clear ownership, meaningful names, minimal dependencies, small functions and composition. Reuse existing tested modules rather than duplicating scoring, authorization, entitlements or business logic. Avoid speculative abstractions, broad rewrites, premature optimization and arbitrary line-count targets. Comments explain why and invariants, not obvious syntax.
- Before editing, identify affected callers, contracts, tests and protected behaviors. Define a minimal file scope; expand only with evidence and record why. Do not delete or rewrite unrelated functioning features, weaken tests, change public behavior or redesign Legacy parity. Generated code changes through its source/generator, not manual edits.
- Run existing format/type/lint/test checks for affected code and required exact-head CI before merging. Review diff for unnecessary edits, duplication, contract drift, errors, security, accessibility and regressions. Do not claim a style checker proves correctness. Read almeaa-test-debug-refactor for behavior-preserving refactors and almeaa-system-design for major structural changes.
