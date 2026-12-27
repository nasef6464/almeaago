BEGIN;

DO $goal_rollback$
BEGIN
  IF EXISTS (SELECT 1 FROM readiness_goal_versions) THEN
    RAISE EXCEPTION 'cannot discard stored goal revisions; preserve the schema and roll forward';
  END IF;
END;
$goal_rollback$;

DROP TABLE readiness_goal_question_families;
DROP TABLE readiness_goal_skills;
DROP TABLE readiness_goal_versions;
DROP FUNCTION readiness_guard_goal_question_family();
DROP FUNCTION readiness_guard_goal_skill();
DROP FUNCTION readiness_guard_goal_publication();
DROP VIEW readiness_question_version_skills;
COMMIT;
