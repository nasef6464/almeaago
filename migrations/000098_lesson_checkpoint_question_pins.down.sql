BEGIN;
-- Serialize the emptiness decision with concurrent imports and the destructive DDL.
LOCK TABLE lesson_checkpoint_question_pins IN ACCESS EXCLUSIVE MODE;
-- Downgrading must not silently discard the provenance of real checkpoint imports.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM lesson_checkpoint_question_pins) THEN
    RAISE EXCEPTION 'cannot roll back lesson checkpoint pins while imported references exist';
  END IF;
END $$;
DROP TABLE lesson_checkpoint_question_pins;
COMMIT;
