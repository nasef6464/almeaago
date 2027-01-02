# الإغلاق المحلي النهائي وحزمة الرفع — 2027-01-01

محلي فقط، لا رفع/دمج/نشر/تكلفة/أسرار. الأساس `f0f3bc2`، والتركيب
الأخير فوقه ستة التزامات من أربعة متخصصين + محاكاة CI:

| الدفعة | الأصل | المركّب |
|---|---|---|
| VPS نسخ احتياطي ذري موثّق + بناء worker | `645b2b1` | `5cf47af` |
| عقد أسئلة: تصنيف seed-only + gitleaks | `98c3e1b` | `2a0ae41` |
| OpenAPI: اقتباس وصف + معاملات مسار | `e0e161d` | `c041d1c` |
| واجهة: React واحد في Vite + CSRF + WS proxy | `8bea71d` | `c1ba232` |
| محاكاة CI: إغلاق فشل محلي | `a5dfb24` | `388366f` |
| تقارير: محدد نتائج مقيدة | `f50e3c4` | `11b0cea` |

تعارضات التركيب: `.gitleaks.toml` اتحاد قوائم الطرفين (20 قائمة)،
وعقد الأسئلة بقيت صيغة الناقد الأقوى (§2.1 مربوطة ببوابات seed).

## ما ثبت في الإغلاق الأخير

- **استعادة**: pg_dump ‏938,792 بايت، pg_restore نظيف، هوية مطابقة
  (1053 مستخدمًا، 12 سؤالًا، 51 محاولة، 115 هجرة، md5 بريد مطابق).
  هجرة 000119: نزول يحفظ الصفوف، إعادة صعود، وPIN مكرر مسموم يفشل
  بصوت عالٍ مع تراجع كامل.
- **إقلاع مكافئ**: api/worker/migrate/seed مبنية، PostgreSQL 18.7 +
  Redis 8، 115 هجرة حتى 000119، صحة جاهزية 200 بملف ذاكرة الحزمة.
- **حمل**: 100 طالب متدرج 100/100 و2400/2400 طلب 200. حمل 600 على
  المركّب غير مثبت هذه الجولة لازدحام مضيف (حمل 36 على 4 أنوية،
  فيض 429 مهذب بلا انهيار)؛ أرقام 600/1000 السابقة على نسخ أقدم.
- **عقد الأسئلة**: حارس العقد أخضر بعد تصنيف seed-only؛ لم يعد
  الفشل السابق الوحيد في Go.
- **محاكاة CI**: خطوات workflows القابلة محليًا شُغّلت بسكريبتاتها؛
  إصلاحاتها في `388366f` و`11b0cea`. إعادة فحص مركّب: gofmt نظيف،
  حارس عقد أخضر، validate.py أخضر، parity المتأثرة 15/15 في بيئة
  نظيفة (فشل 11 في worktree التركيب سببه تلوث node_modules مشترك
  من worktree موازٍ، لا الكود).
- **متصفح/رسمة**: رحلة واجهة ورسمة بثلاثة عيوب مغلقة في `c1ba232`.

## ما لا يمكن محاكاته محليًا (يبقى للرفع/النشر)

Docker build وإقلاع compose (لا Docker على الجهاز)، CI مستضاف على
GitHub بالرأس الدقيق، Vercel preview، R2 حي، بريد استرداد واصل،
تدوير أسرار مكشوفة، حمل 600/1000 على مضيف هادئ أو VPS تجريبي،
نسخ احتياطي خارجي مؤتمت، مراجعة خارجية ChatGPT/Instinct على
النسخة الجديدة.

## حزمة الرفع (جاهزة، لم تُرفع)

- الفرع: `samar/compose-close-2027-01-01`، الرأس بعد هذه الوثيقة.
- ضد main `dbb2ca38`: نحو 2116 ملفًا و315+ التزامًا — مسودة واحدة
  كبيرة بقرار ناصف «رفع مرة واحدة»، أو تقسيم فقرات عند الدمج.
- عنوان مقترح: `feat(platform): unification, screening, classroom,
  load and school readiness close`
- وصف المسودة يذكر: أدلة محلية، فشل/غير مثبت أعلاه صراحة، هجرات
  حتى 000119 وفحص PIN مكرر قبل تطبيقها على بيانات حقيقية، وعدم
  ادعاء جاهزية إنتاج.
- بعد الرفع: CI كامل بالرأس الدقيق بلا تخطٍ صامت، مراجعة خارجية،
  ثم قرار دمج، ثم Docker/VPS واستعادة وحمل أخير قبل نشر.

## أحكام

- **رفع مسودة**: جاهز بقرار ناصف.
- **دمج**: لا قبل CI أخضر ومراجعة خارجية.
- **نشر**: لا قبل Docker/VPS واستعادة وحمل وأسرار وبريد.
- قرارات منتج باقية عند ناصف: وزن إتقان الحصة والضيف، حضور عن
  بعد، أسعار باقات وwhite-label، حجم VPS، نطاق إطلاق مغلق.

## Addendum after full local CI simulation (head 8b94614)

Local CI simulation of every PR-triggered workflow found and closed: gofmt, golangci-lint 4, contract guard seed classification, skip ratchet +3, gitleaks allowlists, 6 parity scripts, reporting locator, docs source-of-truth stale pin, architecture guard module-cycle + 2 oversized AI files, and 5 database.yml failures (evidence DISTINCT/ORDER BY, stale fixtures vs MEAS v2/PIN/goal-coverage, formula bundle regeneration, quarantine media test doubles, rewards mastery fixture). Re-verified at composed head: architecture guard PASS, docs-check 374/374 links, secret scan PASS, gofmt clean.

Still unverified locally: frontend-e2e 3 shards, database.yml tail steps after step ~44 beyond fixed failures, npm audit (registry 403), pr-overlap live API, GitHub-hosted runners/secrets/R2 smoke, Node 22 vs local 24. Upload head is 8b94614 on samar/compose-close-2027-01-01, not 610c52b.

## Addendum 2: database tail + QF #734 selective transfer (head d5d64f6)

database.yml steps 55, 58-63, 79 all PASS locally (archive-only spec, MEAS v2 report spec, draft figure gated preview fix, header-brand self-hosted Tajawal 6/6 pixel-exact). PR #734 compared: local is superset (130 commits, 822 files vs main); 23/29 PR commits already ancestors. Selective transfer only: Word/MathML nested script + mfenced separators, B2B year test, table-loss guard, preferEnglishLead, server OptionMaxBytes, AllowRepeatedImage guard, search tests, explicit direction over dir=auto, figure-source pre-000118 degradation, formula bundle regenerated. Excluded duplicate migration 000115, weaker verify_image, duplicate-choice rejection (book warning policy kept). #734 to close as superseded after upload, by owner decision. Upload head d5d64f6.
