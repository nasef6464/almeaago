BEGIN;

DROP INDEX IF EXISTS content_announcement_ads_active_idx;
DROP TABLE IF EXISTS content_announcement_ads;

ALTER TABLE users
  DROP COLUMN IF EXISTS school_name,
  DROP COLUMN IF EXISTS class_number,
  DROP COLUMN IF EXISTS academic_stage;

COMMIT;
