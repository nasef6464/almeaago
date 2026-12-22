BEGIN;

-- An old binary can run with the expanded schema. Serialize the refusal
-- check with revision writes, before any other DDL locks are taken. The
-- read-committed check sees writers that commit while this lock waits.
SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
LOCK TABLE questions IN ACCESS EXCLUSIVE MODE;

-- Do not discard the only record of a released revision while its
-- replacement is in review.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM questions WHERE workflow_status IN ('draft','pending_review','rejected')
             AND published_version < current_version) THEN
    RAISE EXCEPTION 'Cannot drop publication pointers while revisions await release';
  END IF;
END
$$;

DROP FUNCTION self_quiz_question_bank_labels(uuid, integer, uuid, uuid, text);
DROP VIEW published_question_collection_members;
DROP VIEW published_question_skills;
DROP VIEW published_question_revisions;
ALTER TABLE question_version_taxonomy_skills DROP COLUMN relation_type;
ALTER TABLE question_version_taxonomy DROP COLUMN section_id;
ALTER TABLE questions DROP COLUMN published_version;

COMMIT;
