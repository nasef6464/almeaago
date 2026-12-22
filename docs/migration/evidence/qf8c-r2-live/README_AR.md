# QF-8C — R2 الحقيقي واستكمال المحرر السباعي/مكتبة الرسومات

**التاريخ:** 21–22 ديسمبر 2026 — **الأساس:** `236ab23c` — **الفرع:** `feat/qf8c-editor-r2`.

## 1) R2 الحقيقي — PASS
- workflow يدوي: `.github/workflows/qf8c-r2-live-smoke.yml` (workflow_dispatch؛ لا يُشغّل على PR عادي ولا يطبع المفاتيح).
- يستخدم أسرار GitHub الموجودة `MEDIA_MIGRATION_R2_*` (اسم فقط في السجلات؛ القيم محجوبة بـ***).
- التشغيل الناجح: **run 50895933767** — `TestLiveR2Smoke` في 1.84s. تحقق: PresignPut → PUT 200 → Head موجود/الحجم/النوع/SHA صحيح → PresignGet 200 والبايتات مطابقة → Public URL 200 ومطابق.
- الكائن الاصطناعي: `questions/v2/QF8C-R2-SMOKE-50895933767-1.png` (66 بايت PNG) ثم **حُذف** في خطوة Cleanup (نجحت).
- الدليل الخام: [r2-live-smoke.json](r2-live-smoke.json).
- إعادة التشغيل (بعد الدمج على main): `gh workflow run qf8c-r2-live-smoke.yml -R nasef6464/almeaago` ثم تنزيل artifact `qf8c-r2-live-smoke`.
- **تحديث QF-8D:** غُطّيت لاحقًا دورة `POST /media/uploads/presign → PUT → complete → asset` عبر API + PostgreSQL + R2 الحقيقي في [../qf8d-r2-media-api/README_AR.md](../qf8d-r2-media-api/README_AR.md) (run 50962486710).

## 2) إكمال المحرر السباعي ومكتبة الرسومات
- فُصلت الأقسام إلى مكوّنات مستقلة: `QuestionEditorSectionNav`، `QuestionContentSection`، `QuestionDisplaySettingsSection`، `QuestionOptionsSection`، `QuestionExplanationSection`، `QuestionSourceAiSection`، `QuestionAuthoringMetadataFields`، و`QuestionFigureLibrary`.
- `QuestionAuthoringPanel` انخفض إلى ~354 سطرًا (<500) واجتاز architecture guard.
- المكتبة: 7 قوالب + **تحرير قيم القوالب** (أطوال/زوايا/جهد/إحداثيات) بمعاينة فورية، مع زر استعادة القيم الأصلية. القيم المُدخلة ترفض `<`/`>` وتُعاد أرقام `facts` تلقائيًا.
- الاختبار: axe **21 مسحًا / 0 مخالفات** (يشمل لوحة تحرير القالب)؛ QF-7 live **2/2 (57.3s)** بعد الفصل؛ E2E الإنشاء/التنقل **9/9**؛ وحدة **235/235**؛ tsc وarchitecture guard PASS.
- الدليل: [../qf8-acceptance-20261221/accessibility-audit-after.json](../qf8-acceptance-20261221/accessibility-audit-after.json).
