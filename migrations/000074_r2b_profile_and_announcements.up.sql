BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS academic_stage text NOT NULL DEFAULT '' CHECK (academic_stage IN ('', 'high_school', 'middle_school', 'university')),
  ADD COLUMN IF NOT EXISTS class_number text NOT NULL DEFAULT '' CHECK (class_number IN ('', 'grade_1', 'grade_2', 'grade_3')),
  ADD COLUMN IF NOT EXISTS school_name text NOT NULL DEFAULT '' CHECK (char_length(school_name) <= 200);

CREATE TABLE IF NOT EXISTS content_announcement_ads (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  image_url text NOT NULL DEFAULT '' CHECK (char_length(image_url) <= 1500000),
  cta_label text NOT NULL DEFAULT '' CHECK (char_length(cta_label) <= 120),
  cta_url text NOT NULL DEFAULT '' CHECK (char_length(cta_url) <= 500),
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'guest', 'student', 'parent', 'staff')),
  display_mode text NOT NULL DEFAULT 'modal' CHECK (display_mode IN ('modal', 'top-banner')),
  frequency text NOT NULL DEFAULT 'session' CHECK (frequency IN ('session', 'once', 'always')),
  image_fit text NOT NULL DEFAULT 'cover' CHECK (image_fit IN ('cover', 'contain')),
  delay_seconds integer NOT NULL DEFAULT 0 CHECK (delay_seconds BETWEEN 0 AND 30),
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 10,
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS content_announcement_ads_active_idx
  ON content_announcement_ads (is_active, priority, created_at DESC);

COMMIT;
