BEGIN;
DROP TABLE readiness_goal_skills;
DROP TABLE readiness_goal_versions;
DROP FUNCTION readiness_guard_goal_skill();
DROP FUNCTION readiness_guard_goal_publication();
COMMIT;
