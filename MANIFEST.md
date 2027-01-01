# قائمة الملفات والاختبارات وطريقة الرجوع (MANIFEST)

- **فرع التركيب (SHA الكامل — للمراجعة فقط):** `d4e9d4588f393afa20cfbddc1c9baa8af8be5ce4` (`review/qf-combo-726-728-731-d4e9d458`)
- **أساس `origin/main`:** `dbb2ca38666ecdf82cf0fd626b7d66048e6354e7`
- **رأس `#726`:** `62ceef3be25af9c0d2d3efc8c08ea9bfb648777f` (32 ملفًا)
- **رأس `#728`:** `9cbffcd2d1d9d4a8cddda1d1fb304fb75c6c40ad` (53 ملفًا)
- **رأس `#731`:** `30c146c726850910019ea83e733f576ce8f43ed6` (27 ملفًا)
- **التداخل الملفاتي:** `#726 ∩ #728` = 3 ملفات (`factoryContract.ts`, `writtenQuestionUpdates.ts`, `writtenQuestionUpdates.test.ts`)؛ صفر تداخل مع `#731`.
- **الحالة:** مراجعة فقط — **لا دمج، ولا نشر، ولا إنتاج، ولا تعديل فروع الآخرين**.

## 1) العيوب الخمسة المفتوحة المؤكدة وحالتها

| # | العيب | الموقع | الحالة | الأثر |
| --- | --- | --- | --- | --- |
| 1 | تجاهل `allowRepeatedImages: true` عند تكرار `imageHash` داخل الدفعة الواحدة | `internal/questionbank/application/import_service.go:255` | **مفتوح — مؤكد حيًا** (`400 DUPLICATE_IMAGE_HASH`) | يمنع استيراد دفعة بها صورتان مكررتان رغم تفعيل الخيار |
| 2 | إخفاء سبب تكرار الاختيارات المشذّبة خلف رسالة عامة | `internal/questionbank/application/import_service.go:420-430` | **مفتوح — مؤكد حيًا** (`400 INVALID_QUESTION`) | يرفض السؤال فعليًا لكنه لا يسمّي تكرار الاختيار للمدخل |
| 3 | إسقاط الجدول والتنسيق الغني بالكامل عند لصق معادلة OMML غير مدعومة (مثل `<m:d>`) | `apps/web/src/features/questionbank/utils/wordPasteNormalize.ts:132-135` | **مفتوح — مؤكد بالمتصفح** (`lostTable: true`) | يفقد المؤلف الجدول والتمييز والشطب عند لصق مستند Word فيه معادلة غير مدعومة |
| 4 | غياب فحص `magic bytes` في رفع `presign` + `complete` المباشر إلى R2 (#30) | `internal/media/application/service.go:147-194` | **مفتوح — مؤكد حيًا** (`200/200` لبايتات ASCII كـJPEG) | يختلف عن مسار `UploadDraftFigure` الذي يرفض WebP المزوّر بـ`400` |
| 5 | انقلاب موضع `— (3, 5)` بصريًا في سؤال `mathDirection: 'ltr'` المختلط بعربي داخل حاوية RTL | لقطات `ref-en-ltr-math-1440.png` و`ref-en-ltr-math-390.png` | **مفتوح — مؤكد بصريًا** | يحتاج ضبط `dir` الفقرة وفق `mathDirection` عند خلط الإنجليزي بالعربي |

*(إضافة بيئية/تشغيلية خارج العيوب الخمسة: `render.yaml:16-18` لا يضبط `FORMULA_APPROVAL_WORKER_PATH` لتفعيل عامل فحص الرياضيات على Linux، و`cmd/formula-worker` يتطلب `setrlimit` الخاص بـLinux فلا يعمل على Windows؛ و`EN_invalid_tex` (`\frac{1}{}`) يعيد `warn=[]` صامتًا في KaTeX LTR؛ وزر `تراجع عن التنسيق` في `useRichQuestionFields.ts:62-64` لا يغطي الكتابة المباشرة.)*

## 2) ملخص الاختبارات المنفذة على `d4e9d458`
- **وحدات الويب (49 ملفًا):** `293/293 PASS` (`0 fail, 0 skipped`).
- **وحدات Go:** `questionbank/application`, `questionbank/domain`, `media/application`, `ai/application`, `learning/application` — **PASS**؛ `questionbank/validation/formula` (`TestAdapterFailClosed` + `TestExplanationFieldMatchesQuestionBank30KBAllowance`) — **PASS منفردًا** (`2.063s`).
- **Playwright محاكاة (5 ملفات):** `123/123 PASS` (`ai-question-assistant: 2/2`, `drawing-labels: 3/3`, `learning-review-media: 18/18`, `rtl-arabic-math: 7/7`, `question-bank-admin: 93/93` بعد إضافة `server.fs.allow` لوصلة `node_modules`).
- **الحزمة الفعلية (PG 18.6 + Redis + R2 stub + Go + Vite + Chromium):**
  - `db_fresh_migrate_000115`: PASS (`111` ترحيلًا، جدول `question_figure_sources` موجود).
  - `db_upgrade_000114_to_000115_and_rollback`: PASS (`110` حتى 114 ← `0 → 1 → 0 → 1`).
  - `teacher_out_of_scope_blocked` (`403`), `draft_figure_rejects_fake_webp_bytes` (`400`), `figure_source_000115_and_4mb_limit` (`200/200/400/400`), `fresh_browser_context_figure_source_restore` (`200`), `workflow_self_approve_stale_and_independent_approve` (`201/200/409/409/200`), `append_version_preserves_history` (`2`), `double_click_concurrent_create_deduped` (`[201,409]`), `archive_one_way_policy` (`200/409`), `bulk_import_happy_pending_review_reopen_and_rerun_conflict` (`200/201/200/409`), `import_invalid_skill_rejected` (`400`), `import_duplicate_code_rejected` (`400`), `import_mixed_batch_atomic_reject` (`400, insertedInDb=0`), `p0_published_question_no_videourl_with_passage`, `p1_public_search_hides_invisible_path` (`VISIBLE:true, HIDDEN:false` عبر ASCII في `scripts/qf-search-verify.mjs`), `p0_review_practice_no_leak`, `p0_review_library_due_withholds_all`, `p0_ai_tutor_due_card_all_5_levels` (`v3, leaks:[], blockedStoryboardDropped:true`), `real_browser_review_library_due_no_leak`, `real_browser_due_flashcard_server_grading`, `word_paste_rich_html_and_mathml`, `network_drop_preserves_authoring_draft`, `ref_math_bank_browser_previews` — كلها **PASS**.
  - `math_approval_windows_env_check`: **SKIPPED_ENV_LIMIT** (`503` على Windows لأن `limitWorker()` خاص بـLinux).
- **مصفوفة محركات المعادلات (Node 24):** `scripts/math-matrix-check.mjs` (36 حالة RTL/LTR).

## 3) طريقة التحقق والرجوع (بلا دمج أو نشر)
```bash
# 1) جلب فرع التركيب للمقارنة فقط:
git fetch origin review/qf-combo-726-728-731-d4e9d458
git checkout --detach d4e9d4588f393afa20cfbddc1c9baa8af8be5ce4

# 2) أو تطبيق الباتش الكامل فوق origin/main (dbb2ca38):
git checkout --detach dbb2ca38666ecdf82cf0fd626b7d66048e6354e7
git apply --check combo-dbb2ca38-to-d4e9d458.patch

# 3) الرجوع الكامل (لا يوجد أي تعديل على main أو فروع PRs):
# حذف الفرعين عن بُعد بعد انتهاء مراجعة سمر فقط (بقرار ناصف):
# git push origin --delete review/qf-combo-726-728-731-d4e9d458 review/qf-combo-evidence-2026-12-31
# وإزالة شجرة الاختبار المحلية:
# git -C c:\almeaago\almeaago worktree remove c:\almeaago\almeaa-qf-combo-1231
```

## 4) قائمة ملفات الشفرة المتغيرة (`dbb2ca38..d4e9d458` — 109 ملفًا)
```text
M	.github/workflows/database.yml
M	api/openapi/openapi.yaml
M	apps/web/src/features/assessment/pages/AssessmentResultsPage.tsx
M	apps/web/src/features/learning/pages/ReviewLibraryPage.tsx
M	apps/web/src/features/learning/pages/dashboard/FlashcardsTab.tsx
A	apps/web/src/features/questionbank/README.md
M	apps/web/src/features/questionbank/api/questionbank-client.ts
M	apps/web/src/features/questionbank/components/DrawingLabelLayer.tsx
A	apps/web/src/features/questionbank/components/DrawingToolbar.tsx
M	apps/web/src/features/questionbank/components/LazyQuestionDrawingPad.tsx
M	apps/web/src/features/questionbank/components/QuestionAuthoringPanel.tsx
M	apps/web/src/features/questionbank/components/QuestionAuthoringRequestPanel.tsx
M	apps/web/src/features/questionbank/components/QuestionBankTable.tsx
M	apps/web/src/features/questionbank/components/QuestionContentEditor.tsx
M	apps/web/src/features/questionbank/components/QuestionContentSection.tsx
M	apps/web/src/features/questionbank/components/QuestionDisplaySettingsSection.tsx
M	apps/web/src/features/questionbank/components/QuestionDrawingPad.tsx
M	apps/web/src/features/questionbank/components/QuestionExplanationSection.tsx
M	apps/web/src/features/questionbank/components/QuestionFiltersPanel.tsx
M	apps/web/src/features/questionbank/components/QuestionFormulaComposer.tsx
M	apps/web/src/features/questionbank/components/QuestionImportReport.tsx
M	apps/web/src/features/questionbank/components/QuestionMediaUploadBox.tsx
M	apps/web/src/features/questionbank/components/QuestionOptionsSection.tsx
M	apps/web/src/features/questionbank/components/QuestionPresentationEditor.tsx
M	apps/web/src/features/questionbank/components/QuestionQuickClassificationDialog.tsx
A	apps/web/src/features/questionbank/components/QuestionTextTools.tsx
M	apps/web/src/features/questionbank/components/WrittenQuestionUpdatePanel.tsx
M	apps/web/src/features/questionbank/components/questionCanvas.ts
M	apps/web/src/features/questionbank/hooks/useQuestionBankMutations.ts
M	apps/web/src/features/questionbank/hooks/useQuestionMediaUpload.ts
M	apps/web/src/features/questionbank/hooks/useRichQuestionFields.ts
M	apps/web/src/features/questionbank/pages/QuestionBankAdminPage.tsx
A	apps/web/src/features/questionbank/utils/factoryAuthoringGuide.ts
M	apps/web/src/features/questionbank/utils/factoryAuthoringRequest.test.ts
M	apps/web/src/features/questionbank/utils/factoryContract.test.ts
M	apps/web/src/features/questionbank/utils/factoryContract.ts
M	apps/web/src/features/questionbank/utils/factoryPackageDocuments.ts
A	apps/web/src/features/questionbank/utils/figureAuthoring/figureFiles.ts
A	apps/web/src/features/questionbank/utils/figureAuthoring/figureGeometry.ts
M	apps/web/src/features/questionbank/utils/figureAuthoring/figureRaster.ts
M	apps/web/src/features/questionbank/utils/figureAuthoring/figureScene.test.ts
M	apps/web/src/features/questionbank/utils/figureAuthoring/figureScene.ts
A	apps/web/src/features/questionbank/utils/figureAuthoring/figureSourceStore.test.ts
A	apps/web/src/features/questionbank/utils/figureAuthoring/figureSourceStore.ts
M	apps/web/src/features/questionbank/utils/questionAuthoringSaveCheck.test.ts
M	apps/web/src/features/questionbank/utils/questionAuthoringSaveCheck.ts
M	apps/web/src/features/questionbank/utils/questionClassificationRevision.ts
A	apps/web/src/features/questionbank/utils/questionDigitInput.test.ts
A	apps/web/src/features/questionbank/utils/questionDigitInput.ts
M	apps/web/src/features/questionbank/utils/questionFormulaComposer.test.ts
M	apps/web/src/features/questionbank/utils/questionFormulaComposer.ts
A	apps/web/src/features/questionbank/utils/questionTextEditing.test.ts
A	apps/web/src/features/questionbank/utils/questionTextEditing.ts
M	apps/web/src/features/questionbank/utils/wordPasteNormalize.ts
M	apps/web/src/features/questionbank/utils/writtenQuestionUpdates.test.ts
M	apps/web/src/features/questionbank/utils/writtenQuestionUpdates.ts
M	apps/web/src/lib/questionHtml.ts
M	apps/web/src/lib/questionMath.test.ts
M	apps/web/src/lib/questionMath.ts
M	apps/web/src/lib/questionMathAuthoring.ts
M	apps/web/src/lib/rtlMath/arabicRtlMath.test.ts
M	apps/web/src/lib/rtlMath/arabicRtlMath.ts
M	apps/web/src/shared/components/QuestionDisplayContent.tsx
A	apps/web/src/shared/questionModel.test.ts
A	apps/web/src/shared/questionModel.ts
M	apps/web/tests/e2e/drawing-labels.spec.ts
M	apps/web/tests/e2e/fixtures/drawing-labels.tsx
M	apps/web/tests/e2e/learning-review-media.spec.ts
M	apps/web/tests/e2e/question-bank-admin.spec.ts
M	apps/web/tests/e2e/question-classification-live.spec.ts
M	apps/web/tests/e2e/question-rich-authoring-live.spec.ts
M	cmd/api/main.go
M	cmd/api/routes_test.go
M	internal/ai/application/question_ai_context.go
M	internal/ai/application/question_ai_context_test.go
M	internal/ai/application/question_tutor.go
M	internal/ai/application/service.go
M	internal/ai/repository/postgres/question_tutor_budget_integration_test.go
M	internal/assessment/repository/postgres/prepared_quiz_live_browser_test.go
A	internal/learning/application/review_library_withhold_test.go
M	internal/learning/application/review_practice.go
M	internal/learning/application/service.go
M	internal/media/application/draft_figure.go
M	internal/media/application/service_test.go
M	internal/media/repository/postgres/repository.go
M	internal/media/transport/http/handler.go
M	internal/operations/application/service.go
M	internal/operations/application/service_test.go
A	internal/questionbank/application/duplicate_choice_test.go
M	internal/questionbank/application/import_service.go
A	internal/questionbank/application/revision_note_test.go
M	internal/questionbank/application/version_input.go
M	internal/questionbank/application/workflow.go
M	internal/questionbank/repository/postgres/public_search.go
M	internal/questionbank/repository/postgres/publication_integration_test.go
M	internal/questionbank/repository/postgres/published.go
M	internal/questionbank/repository/postgres/store.go
A	internal/questionbank/repository/postgres/workflow_skill_links.go
M	internal/questionbank/transport/http/handler.go
M	internal/questionbank/transport/http/handler_test.go
M	internal/questionbank/validation/formula/approval.go
M	internal/questionbank/validation/formula/bundle.js
M	internal/questionbank/validation/formula/protocol.go
A	internal/questionbank/validation/formula/protocol_explanation_test.go
M	internal/questionbank/validation/formula/provenance.json
A	internal/questionbank/validation/formula/startup.go
A	internal/questionbank/validation/formula/startup_test.go
A	migrations/000115_question_figure_sources.down.sql
A	migrations/000115_question_figure_sources.up.sql
```

## 5) بصمات ملفات حزمة الأدلة (SHA-256)
| الملف | الحجم (بايت) | SHA-256 |
| --- | ---: | --- |
| `combo-commits.txt` | 21224 | `6d7bc1c602c14b24477137f759672ef9c1d8fd5d1030bac11201a6344c14cbfe` |
| `combo-dbb2ca38-to-d4e9d458.patch` | 383313 | `e1db16bfa9c3fd05cf774a5aaf09e80c85502287749cf9d7d08f877fa879034b` |
| `combo-real-stack-report.json` | 10470 | `d98bad7a4d602bd98f855b2a68b8e7c0fdec717187c09b5dcceb711e3b131bf6` |
| `REPORT-712-AR.md` | 22639 | `e755b9005e5727a7a67d79c7ccb15ccd8c7450f5b4a24e094b39c914bb082866` |
| `screenshots/flashcard-due-after-1440.png` | 106867 | `e67f580e3efb47bb8a35b7b5e80b4b9c80ac8b7c91ba68677e32facefeb4d7b6` |
| `screenshots/flashcard-due-after-390.png` | 45510 | `2ffdb9514975b7136949a691f0d3e6451eb838424268f3f1165cda6e147b5f2d` |
| `screenshots/flashcard-due-before-1440.png` | 121189 | `de92585d0efe3380c556731d8adf6d32a0b48ea605ebb5675c5092fe4fe3f60a` |
| `screenshots/flashcard-due-before-390.png` | 61777 | `af21e7320148b683c6cd8560ffa1e0094f87260e0f660fb80f29e23dabe904aa` |
| `screenshots/ref-ar-fig-math-1440.png` | 101852 | `8bb0996f4671f278b1567ad3e50dd9e59ca8253c11f4ed35d1422da20ea4c693` |
| `screenshots/ref-ar-fig-math-390.png` | 40841 | `824d04da4f10c542c3fc3a03bc06de1eca26dba965e0a0cb81367218047786f9` |
| `screenshots/ref-ar-formula-only-1440.png` | 120215 | `b65cfc1baec7f6c1a855be3408dbdbcf63e65be017ccbb5003d040ee65e6d228` |
| `screenshots/ref-ar-formula-only-390.png` | 48909 | `76dcdeb62fa2ae02519ec27841993e85ffcd6248648b068f88013dfa32e64a1f` |
| `screenshots/ref-ar-unsup-rtl-1440.png` | 132462 | `df91a501385eac3cb6939aff64714087fca183752d1e7d22e44d3247034220dc` |
| `screenshots/ref-ar-unsup-rtl-390.png` | 59038 | `b1f10a7e1192f110441c01a2e83a22386641443f3517a2077f2cdc0a84a62537` |
| `screenshots/ref-en-ltr-math-1440.png` | 131690 | `641b6c5649c643605242e676861c5a0a43bc4bd44ac765e076f47b8794658114` |
| `screenshots/ref-en-ltr-math-390.png` | 57654 | `e1a79e510af63750a4d5f08b0bf87c77ab6f6cc85997c03d2176b30b63664ad0` |
| `screenshots/review-library-due-1440.png` | 160678 | `d75c55454f8c2c441e47a07195049336fe1146fe89ace8bcb6f43395842aa5bb` |
| `screenshots/review-library-due-390.png` | 59890 | `f2588ab06e3e369354dec66f5da8f22e058140845290fcee4b6d9130b22cfb07` |
| `scripts/math-matrix-check.mjs` | 2210 | `2d97fcbc9fb4b0587ebad4da55cbfc6e7be45e3254e252c59c3386eb2b8b2dbe` |
| `scripts/pw-combo.config.mjs` | 1055 | `b724b25802aae38b7fc14077833ddd9d6c4ee8f04b228c88206970f77c1ce739` |
| `scripts/qf-combo-e2e.mjs` | 60528 | `9542d7dc750b1cd9dcbdb5ca88645a6b28809f0d058aab2360c39ab06f485f73` |
| `scripts/qf-search-verify.mjs` | 3049 | `3faaa6b1220292d92055ff154ad8662abab02114fd57bfb81e914995a6273440` |
| `scripts/vite-case-shim-combo.config.mjs` | 1200 | `8d9e3d79148f8cc2323b1c589487d2a9962e4ba57dfd4d98d71f9a9721bfab23` |
