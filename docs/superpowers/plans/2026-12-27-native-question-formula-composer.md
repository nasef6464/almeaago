# Native Question Formula Composer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development task-by-task.
**Goal:** Make native visual editable formulas available for every authored question field, preserving the existing canonical data and learner renderer.
**Architecture:** Pure source-range/template helper; shared capture adapter in existing rich-field hook; one accessible dialog with structured slots, advanced LaTeX and canonical preview, mounted in creation/editing. All writes use existing authoring state and version contracts.
**Tech Stack:** React/TypeScript, existing KaTeX and RTL renderer, Go/PostgreSQL real fixture, Playwright.
**Spec:** docs/superpowers/specs/2026-12-27-native-question-formula-composer-design.md

## Global constraints
- Exact baseline 995598b2, isolated local worktree; no deployment, main write, fees, dependencies or external source.
- No backend/schema/sanitizer/comparator changes; no raw MathML storage.
- No changes to #681 or separate agents' admin/filter/comparator work.
- Preserve existing question versioning, option registry/answer identity, assets and role policy.
- Read Plan03, existing repo skills and acceptance rules; report real local and CI separately.

## Review focus
- Cursor inside prior formula, selection crossing markup, unknown/unsupported RTL command.
- Click field's formula button without first focusing it; source updates while dialog is open.
- Keyboard Escape/cancel, focus restoration; narrow mobile/stacked modal.
- Source roundtrip from canonical strings via existing create/edit/import with no answer index/asset mutation.
- Bilingual authoring and learner preview parity; no exposing result answer fields to active learner.

### Task 1 — source and templates
Files: create questionbank/utils/questionFormulaComposer.ts and .test.ts.
- [ ] RED captureFormulaRange(source,start,end) yields exact start/end, delimiter, initial formula; applyFormulaRange(snapshot,current,latex) rejects stale/unsupported; same plain/source text stays intact.
- [ ] Implement bounded createTemplateLatex(kind,slots,direction), validateFormulaLatex(latex,direction). Keep raw source; explicit formula delimiters only.
- [ ] Run node --experimental-strip-types --test corresponding tests; commit focused local change.

### Task 2 — exact authoring targeting and dialog
Files: useRichQuestionFields.ts; new QuestionFormulaComposer.tsx/QuestionFormulaButton.tsx; MathPhysicsToolbar.tsx and existing content/options/explanation/metadata sections, QuestionAuthoringPanel.tsx, QuestionContentEditor.tsx.
- [ ] RED actual browser opens focused or explicit field, composes 2/3 and Arabic indexed root, sees canonical preview, inserts into only target; cancellation/stale preserves original.
- [ ] Implement one modal (native dialog, focus trap, Escape, bounded height) and shared adapter openFormula(field?), registerField(field), confirmFormula, cancelFormula. Capture source/context before dialog, do not depend on mutable active focus.
- [ ] Integrate all fields including hint and independent option IDs; existing quick snippets/paste/JSON unchanged. Run browser at three viewports, TypeScript and unit suite.
- [ ] Commit local only and preserve patch evidence.

### Task 3 — real data and regression
- [ ] Existing real Go/PostgreSQL authoring fixture verifies actual persisted canonical formula text, reload, new version, approval and learner view; preserve original option index and private draft isolation. Add exact fixture if required.
- [ ] Run relevant Word/import, Arabic/English renderer and question authoring tests, architecture/contract checks. Record actual/partial/unverified. Review before release, no remote changes.
