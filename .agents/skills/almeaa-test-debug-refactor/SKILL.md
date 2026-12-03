---
name: almeaa-test-debug-refactor
description: Use for defects, regression tests, test-driven implementation and behavior-preserving refactoring.
---

# almeaa-test-debug-refactor

Reproduce the failure at the smallest reliable layer. Record expected and actual behavior, exact SHA, environment and input. Trace UI → HTTP → Go authorization/application → database as applicable. Form competing hypotheses and falsify them with evidence; do not guess patches. Add a failing regression test before the fix where feasible; record why not otherwise. Make the minimal safe correction, rerun affected tests and required gates. For refactoring characterize existing behavior, inspect dynamic imports, route registration, generated code and external consumers before removal. Preserve contracts and data. Never weaken assertions or suppress errors to obtain green CI. Independent review for material risk; record RED/GREEN and limitations.
