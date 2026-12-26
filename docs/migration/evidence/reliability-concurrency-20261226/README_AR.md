# دليل قياس الأداء والموثوقية والتعافي تحت التزامن — 26 ديسمبر 2026

**الأساس (base):** `origin/main` = `97831e998855caae8449794e16d8128e36bb3334` (بعد دمج `#650`).  
**الفرع:** `fix/reliability-concurrency-recovery`.  
**البيئة المعزولة:** Windows المحلية، Go toolchain، PostgreSQL معزول على `127.0.0.1:5439` بعد تطبيق 92 ترحيلًا حتى `000096_prepared_attempt_question_versions` (الرقم `000093` متروك محجوزًا لـ PR `#640`). لا اتصال بالإنتاج ولا Redis/R2 حيّ ولا كتابة بيانات حقيقية.

> **ملاحظة ملكية وتعارض:** لم يُلمَس `CHECKPOINT_AR.md` ولا `.github/workflows/database.yml` ولا أي ملف من ملفات PRs المفتوحة (`#640`، `#651`، و`#653/#654/#655` الخاصة بإنستنكت). تُحدّث نقطة الاستئناف المركزية بعد دمج `#653`.

---

## 1) الأعطال المثبتة قبل الإصلاح (RED) والإصلاحات المنفّذة (GREEN)

| المجال | العطل المثبت | الإصلاح الهندسي | ملف التغيير |
| --- | --- | --- | --- |
| طابور الإشعارات (`communication`) | عند إلغاء `ctx` أو انتهاء مهلة الدفعة أثناء الإرسال، كان `CompleteAttempt` يُستدعى بنفس الـ `ctx` الملغي فتضيع حالة `sent` ويعاد إرسال الإشعار بعد 5 دقائق، وتبقى بقية العناصر المحجوزة محبوسة حتى انتهاء المهلة. | تنفيذ `CompleteAttempt` و`ReleaseClaims` عبر `context.WithoutCancel(ctx)` بمهلة حفظ محدودة (`5s`)، إيقاف الإرسال عند الإلغاء مع تحرير العناصر غير المبدوءة فورًا عبر واجهة اختيارية `ClaimReleaser`، وتحديد مهلة `15s` لكل عنصر إرسال. | `internal/communication/application/processor.go`، `internal/communication/repository/postgres/delivery_queue.go` |
| اتساق حالة التسليم (`communication` PG) | `CompleteAttempt` لم يتحقق من كون الحالة قد أصبحت `sent`، فكان أي رد فشل متأخر قادرًا على إرجاع `sent` إلى `retrying`/`failed` والتسبب بتكرار الإرسال. | جعل الانتقال رتيبًا (monotonic): إذا كانت الحالة `sent` يُعاد `nil` بعد الالتزام دون المساس بها. | `internal/communication/repository/postgres/repository.go` |
| مرونة العامل الخلفي (`cmd/worker`) | `cmd/worker` كان يستخدم `cache.Open` ويُسقِط العامل كله إذا تعذّر Redis لحظة الإقلاع، رغم أن الإرسال الدائم وتقارير ولي الأمر الأسبوعية تعتمد على PostgreSQL. | توحيد الإقلاع مع `cmd/api` باستخدام `cache.OpenOptional` مع تسجيل تحذير فقط عند تعذّر Redis. | `cmd/worker/main.go` |
| تعافي قاطع دائرة الذكاء الاصطناعي (`internal/ai`) | `RecordProviderSuccess` كان يُستدعى بـ `ctx` الطلب الأصلي (عكس `recordProviderFailure` الذي يستخدم `context.WithoutCancel`)؛ عند نجاح مزوّد قرب نهاية المهلة يضيع تصفير عدّاد الأخطاء. الدليل RED: `TestProviderChainRecordsSuccessWithNonCanceledContext` فشل بـ `[context canceled]`. | استخراج `recordProviderSuccess` بـ `context.WithoutCancel(ctx)` ومهلة `2s` مطابقةً لسلوك `recordProviderFailure`. | `internal/ai/application/service.go` |
| مهلة اتصال PostgreSQL (`internal/platform/database`) | `ConnectTimeout` لم يكن مضبوطًا صراحةً أثناء إعادة الاتصال الخلفية للمجمّع (`pgxpool`). | إضافة `configureConnectTimeout` بحد افتراضي `10s` وقابل للضبط عبر `DB_CONNECT_TIMEOUT_MS` (نطاق `100..60000ms`) مع احترام القيمة إن وُجدت في الرابط. | `internal/platform/database/postgres.go` |

---

## 2) نتائج قياس التزامن والتعافي الحقيقية (PostgreSQL معزول)

| الاختبار | السيناريو | النتيجة المقاسة |
| --- | --- | --- |
| `TestAccessCodeIdempotentRedemptionPostgres` | استرداد كود الوصول المتكرر | **PASS (1.04s)** |
| `TestConcurrentDiscountCheckout` | تنافس متزامن على آخر استخدام لخصم | **PASS (0.87s)** |
| `TestConcurrentWebhookAndAdminSettlementIdempotencyPostgres` | 8 webhooks متزامنة لنفس الحدث + سباق اعتماد إداري مع webhook | **PASS (0.79s)** — فائز واحد و7 مكرّرات، منحة واحدة، قيد إيراد واحد، `redeemed=1, reserved=0`؛ الزمن: **p50=217.67ms، p95=280.64ms، p99=280.64ms** |
| `TestBatchStartConcurrencyPostgres` | بدء محاولات متزامنة (`assigned/direct/live/placement`) | **PASS 4/4 (2.26s)** |
| `TestNotificationQueueConcurrencyAndMonotonicStatePostgres` | 4 عمّال متزامنون على 12 إشعارًا + فشل متأخر بعد `sent` + تحرير `ReleaseClaims` | **PASS (0.90s)** — 0 تكرار في الحجز، حالة `sent` لم ترتد، تحرير فوري لغير المبدوء |

---

## 3) خطط الاستعلام `EXPLAIN (ANALYZE, BUFFERS)` (5,000 صف اصطناعي لكل جدول)

- `notification_deliveries` (`ClaimPending`, 250 pending): **Index Scan** عبر `notification_deliveries_worker_idx` — **1.213 ms** (`shared hit=75`).
- `reward_event_outbox` (`ClaimDueOutboxEvents`, 100 pending): **Index Scan** عبر `reward_event_outbox_pending_idx` — **0.903 ms** (`shared hit=66`).
- `commerce_payment_requests` (idempotency lookup): **Index Scan** عبر `commerce_payment_requests_user_idempotency_idx` — **0.066 ms** (`shared hit=3`).

**القرار:** الفهارس الجزئية والفريدة الحالية سليمة وتعمل بـ Index Scan دون مسح تسلسلي؛ لا حاجة لترحيل فهارس جديد غير مبرر.

---

## 4) حدود التحقق والتوصيات التالية

- لم تُختبر بيئة الإنتاج أو Render/Neon/Redis المستضافة (القياس محلي معزول على loopback).
- خيار `-race` يتطلب `CGO_ENABLED=1` غير متاح على Windows المحلي؛ يُتحقق منه ضمن Linux CI عند فتح الـ PR.
- توصية لاحقة بعد دمج `#651` و`#653`: ربط `TestNotificationQueueConcurrencyAndMonotonicStatePostgres` و`TestConcurrentWebhookAndAdminSettlementIdempotencyPostgres` داخل `.github/workflows/database.yml`، وإضافة سطر مرجعي في `CHECKPOINT_AR.md`.
- الدفعة الحالية لا تغيّر عقود API ولا ترحيلات DB ولا تمس ملفات النطاقات الأخرى.
