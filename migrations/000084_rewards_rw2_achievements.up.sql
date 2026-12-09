BEGIN;

CREATE TABLE reward_achievement_definitions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  badge_icon text NOT NULL DEFAULT '🏅',
  rule_code text,
  min_xp bigint NOT NULL DEFAULT 0 CHECK (min_xp >= 0),
  sort_order integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reward_student_achievements (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id uuid NOT NULL REFERENCES reward_accounts(id) ON DELETE CASCADE,
  achievement_id uuid NOT NULL REFERENCES reward_achievement_definitions(id) ON DELETE RESTRICT,
  source_event_id text NOT NULL DEFAULT '',
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(account_id, achievement_id)
);

CREATE INDEX reward_student_achievements_account_idx
  ON reward_student_achievements(account_id, unlocked_at DESC);

INSERT INTO reward_rules (code, version, event_type, xp_amount, ap_amount, status, conditions)
VALUES
  ('lesson_qualified', 1, 'LessonQualified', 20, 0, 'active', '{"source":"learning"}'::jsonb),
  ('skill_mastered', 1, 'SkillMasteryChanged', 100, 0, 'active', '{"minEvidence":true}'::jsonb),
  ('attempt_finalized_90', 1, 'AttemptFinalized', 50, 0, 'active', '{"minAccuracyPct":90}'::jsonb)
ON CONFLICT (code, version) DO NOTHING;

INSERT INTO reward_achievement_definitions (code, title, description, badge_icon, rule_code, min_xp, sort_order, status)
VALUES
  ('first_milestone', 'بداية التميز', 'إكمال أول نشاط تعليمي مؤهل في نظام المكافآت.', '🚀', 'lesson_qualified', 20, 1, 'active'),
  ('skill_mastery_badge', 'متقن المهارات', 'إتقان مهارة جديدة بأدلة تعليمية معتمدة.', '🎯', 'skill_mastered', 0, 2, 'active'),
  ('xp_silver', 'الرتبة الفضية', 'الوصول إلى 1000 نقطة خبرة (XP) من الجهد التعليمي.', '🥈', NULL, 1000, 3, 'active'),
  ('xp_gold', 'الرتبة الذهبية', 'الوصول إلى 3000 نقطة خبرة (XP) من الجهد التعليمي.', '🥇', NULL, 3000, 4, 'active')
ON CONFLICT (code) DO NOTHING;

COMMIT;
