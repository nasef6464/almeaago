# حزمة VPS واحدة — ALMEAA API

تشغيل الخادم (API + عامل إشعارات + PostgreSQL + Redis) على VPS واحد بـ Docker Compose.
الواجهة تبقى على Vercel؛ وجّهها إلى نطاق الـ API خلف بروكسي TLS على المضيف (Caddy/nginx)
يحوّل إلى `127.0.0.1:8080`. لا تنشر الـ API أو PostgreSQL على الإنترنت مباشرة —
المنافذ مربوطة بـ loopback فقط في الـ compose.

## التشغيل

```bash
cd deploy/vps
cp .env.example .env   # املأ الأسرار كلها، ولا ترفع .env أبدًا
python3 validate.py    # تحقق بنيوي بلا Docker
docker compose up -d --build
docker compose ps      # api يجب أن يصبح healthy
curl -s http://127.0.0.1:8080/health/ready
```

- خدمة `migrate` تعمل مرة واحدة قبل الـ API والعامل، على شبكة المضيف لأن
  `cmd/migrate` يرفض أي PostgreSQL غير loopback بقصد الأمان.
- حدود الذاكرة/المعالج لكل خدمة مضبوطة في الـ compose (المجموع الأقصى ≈ 5.2GB،
  مناسب لـ VPS بـ 8GB مع ترك هامش للنظام والبروكسي). هذه الحدود سقف صارم
  خارجي لا هدف تشغيل: ملف الذاكرة الفعلي للـ API والعامل مضبوط في بيئة
  الـ compose من `docs/deployment/VPS_MEMORY_BUDGET_AR.md` (ملف 600 طالب:
  `GOMEMLIMIT=160MiB`، بوابة Argon2 بتزامن 2 وطابور 1024 ومهلة 20s،
  `DB_MAX_CONNS=20`، `REDIS_POOL_SIZE=16`؛ العامل `64MiB` و5 اتصالات).
  الرفع من `.env` فقط بمقايضات تلك الوثيقة وبقياس على المضيف.
- Redis محدود الذاكرة (512MB، إخلاء LRU) مع AOF.

## النسخ الاحتياطي والاستعادة

خدمة `backup` تأخذ `pg_dump -Fc` يوميًا (الساعة `BACKUP_HOUR_UTC`) في `./backups`
وتحذف ما عمره أكثر من 14 يومًا. انقل النسخ خارج الـ VPS دوريًا؛ نسخة على نفس
القرص لا تحمي من فقدانه.

تجربة استعادة (على قاعدة تجريبية، لا على الإنتاج):

```bash
docker compose exec postgres createdb -U almeaa almeaa_restore_test
docker compose exec -T postgres pg_restore -U almeaa -d almeaa_restore_test < backups/almeaa-<stamp>.dump
docker compose exec postgres psql -U almeaa -d almeaa_restore_test -c 'select count(*) from users;'
docker compose exec postgres dropdb -U almeaa almeaa_restore_test
```

## حدود هذا التحقق

`validate.py` يفحص البنية فقط (خدمات، healthchecks، حدود، منافذ loopback،
أهداف volumes — ومنها أن `postgres_data` يركّب `/var/lib/postgresql` كما
تتطلب صور PostgreSQL 18 لا `/var/lib/postgresql/data` قبل 18 — احتفاظ
بالنسخ، غياب أسرار مكتوبة). بناء الصورة وإقلاع الحزمة فعليًا يحتاج
مضيفًا فيه Docker ولم يُثبتا في بيئة التطوير الحالية.
