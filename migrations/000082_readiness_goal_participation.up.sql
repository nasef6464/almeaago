BEGIN;

CREATE TABLE readiness_goal_participations (
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_id uuid NOT NULL,
  goal_version text NOT NULL,
  path_name text NOT NULL,
  notice_version text NOT NULL CHECK (btrim(notice_version) <> ''),
  enrolled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (student_id, goal_id, goal_version),
  FOREIGN KEY (goal_id, goal_version)
    REFERENCES readiness_goal_versions(goal_id, version) ON DELETE RESTRICT
);

CREATE INDEX readiness_goal_participations_revision_idx
  ON readiness_goal_participations(goal_id, goal_version, enrolled_at, student_id);

-- An opaque account-wide write precondition retains no withdrawn goal details.
CREATE TABLE readiness_goal_participation_revisions (
  student_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision uuid NOT NULL DEFAULT uuidv7()
);

COMMIT;
