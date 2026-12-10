BEGIN;

DROP TABLE IF EXISTS reward_student_achievements;
DROP TABLE IF EXISTS reward_achievement_definitions;

DELETE FROM reward_rules
WHERE ((code = 'lesson_qualified' AND version = 1)
   OR (code = 'skill_mastered' AND version = 1)
   OR (code = 'attempt_finalized_90' AND version = 1))
  AND NOT EXISTS (
    SELECT 1 FROM reward_ledger_entries e WHERE e.rule_id = reward_rules.id
  );

COMMIT;
