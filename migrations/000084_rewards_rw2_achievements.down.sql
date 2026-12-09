BEGIN;

DROP TABLE IF EXISTS reward_student_achievements;
DROP TABLE IF EXISTS reward_achievement_definitions;

DELETE FROM reward_rules
WHERE (code = 'lesson_qualified' AND version = 1)
   OR (code = 'skill_mastered' AND version = 1)
   OR (code = 'attempt_finalized_90' AND version = 1);

COMMIT;
