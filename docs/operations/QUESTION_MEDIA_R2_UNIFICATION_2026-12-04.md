# Question Media Unification on Cloudflare R2 (2026-12-04)

## Summary
All question bank media assets in Neon PostgreSQL (`assets`) are now unified on **Cloudflare R2** (`almeaa-media`) with WebP format, SHA-256 deduplication, and immutable Cloudflare CDN caching (`Cache-Control: public, max-age=31536000, immutable`).

## Migration & Integrity Results
- **Pre-migration state:** `13,820` distinct question-linked assets (`9,654` on Cloudinary `oukkwaru`, `4,166` on Cloudflare R2).
  - `6,592` Tahsili science assets (`BIO26`: `2,820`, `PHYS26`: `2,064`, `CHEM26`: `1,708`) had versionless Cloudinary URLs returning HTTP 400/404 and were recovered 100% byte-for-byte via exact SHA-256 match against local canonical WebP packages.
  - `3,062` versioned Cloudinary assets (`qudrat/quant` + `TAH-MATH`) had missing `sha256` / placeholder `size_bytes=1024`; downloaded from Cloudinary, verified as valid WebP, hashed with SHA-256, and backfilled in PostgreSQL.
- **Migrated & verified on R2:** `9,654 / 9,654` (`0` errors, `234,363,346` bytes total, `10` reused from pilot).
- **Post-migration PostgreSQL `assets` state:** `0` Cloudinary question assets remaining, `13,820` active R2 assets, `0` missing `sha256`/`size_bytes`.
- **Originals:** Preserved untouched on Cloudinary (no deletions performed).

## Unified Upload Architecture (New Question Images)
1. **Backend (`cmd/api/main.go`, `internal/media`):**
   - `mediaService` (used for `question_image`, `question_import_image`, `explanation_audio`) is wired exclusively to `r2Client` (`Cloudflare R2`), preventing Cloudinary usage for new question uploads while leaving `internal/media/provider/cloudinary` and config validation intact.
   - `internal/media/application/service.go` enforces SHA-256 deduplication (`FindLiveBySHA`), short-lived presigned PUTs, and `HEAD` verification before activation.
   - `internal/media/provider/r2/client.go` sets `Cache-Control: public, max-age=31536000, immutable` and `x-amz-meta-sha256`.
2. **Frontend (`apps/web/src/features/questionbank/api/questionbank-client.ts`):**
   - `uploadAsset` converts any non-WebP question image (`question_image` / `question_import_image`) to high-quality WebP (`canvas.toBlob(..., 'image/webp', 1.0)`) before computing SHA-256 and calling `/api/v1/media/uploads/presign`.
   - `QuestionAssetImage.tsx` renders with `loading="lazy"` and `decoding="async"`.

## Rollback Plan
A full pre-migration snapshot of all `9,654` Cloudinary rows (`id`, `object_key`, `public_url`, `mime_type`, `size_bytes`, `sha256`) was saved before applying the database update (`question-media-backup-20261204.json`).
To revert PostgreSQL references in a single transaction:
```bash
python scripts/question_media_r2_apply.py --rollback <path-to-backup.json>
```
