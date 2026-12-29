DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM reward_school_nominations) THEN
  RAISE EXCEPTION 'school nomination rollback requires preserving existing review records';
 END IF;
END $$;
DROP TABLE reward_school_nominations;
