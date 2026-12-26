BEGIN;
-- New bank imports are distinguishable from historical inline snapshots.
-- A lesson checkpoint pin prevents deleting the immutable cited revision.
CREATE TABLE lesson_checkpoint_question_pins (
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  checkpoint_id text NOT NULL CHECK (btrim(checkpoint_id) <> ''),
  question_id uuid NOT NULL,
  question_version integer NOT NULL,
  PRIMARY KEY (lesson_id, checkpoint_id),
  FOREIGN KEY (question_id, question_version)
    REFERENCES question_versions(question_id, version) ON DELETE RESTRICT
);
CREATE INDEX lesson_checkpoint_question_pins_version_idx
  ON lesson_checkpoint_question_pins(question_id, question_version);
COMMIT;
