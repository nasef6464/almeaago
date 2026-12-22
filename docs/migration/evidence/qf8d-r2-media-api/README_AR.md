# QF-8D — دورة وسائط R2 كاملة عبر API وPostgreSQL

**التاريخ:** 22 ديسمبر 2026 — **الفرع:** `feat/qf8d-r2-media-api` من `main=e0f79e17` — **النوع:** CI REAL (R2 حقيقي + API/DB حقيقيان).

## النتيجة — PASS
- **التشغيل:** GitHub Actions run **50962486710** (1m37s) عبر `.github/workflows/qf8d-r2-media-api.yml` (workflow_dispatch؛ أُزيل trigger الدفع المؤقت قبل الدمج).
- **البيئة:** PostgreSQL 18 service + Redis 7 + Go API مبني من نفس الكود + migrations + seed اصطناعي؛ R2 الحقيقي من أسرار `MEDIA_MIGRATION_R2_*` الموجودة (لا قيم في السجلات).
- **المسار المُثبت:** أدمن login حقيقي → CSRF → `POST /media/uploads/presign` أعاد `pending_upload` → PUT إلى R2 **200** → `POST /media/uploads/{id}/complete` أعاد `active` و`verifiedAt` → `GET /media/assets/{id}` أعاد `active` → رابط R2 العام **200** والبايتات مطابقة → صف PostgreSQL: `active|image/png|66|<sha>|true`.
- **الكائن:** `questions/v2/QF8D-MEDIA-50962486710-1/<sha>.png` (asset `01a29bc7-159b-74fa-bd22-4f98127e4a71`، 66B PNG اصطناعي) ثم حُذف في خطوة Cleanup (نجحت) وأُوقف API.
- **الدليل:** [r2-media-api-smoke.json](r2-media-api-smoke.json).

## إعادة التشغيل
```powershell
gh workflow run qf8d-r2-media-api.yml -R nasef6464/almeaago --ref main
gh run watch <run-id> -R nasef6464/almeaago --exit-status
gh run download <run-id> -R nasef6464/almeaago -n qf8d-r2-media-api -D docs/migration/evidence/qf8d-r2-media-api
```

## حدود
- اختبار API/DB/CDN بلا متصفح؛ لا يُغني عن اختبار E2E للواجهة لكنه يثبت عقد الـmedia كاملًا مع R2 الحقيقي.
- قاعدة CI مؤقتة؛ لا إنتاج ولا بيانات حقيقية.
