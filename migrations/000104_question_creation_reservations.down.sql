BEGIN;
LOCK TABLE question_creation_reservations IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM question_creation_reservations) THEN
   RAISE EXCEPTION 'question creation reservations exist';
 END IF;
END $$;
DROP TABLE question_creation_reservations;
COMMIT;
