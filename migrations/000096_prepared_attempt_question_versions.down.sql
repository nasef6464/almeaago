BEGIN;

-- Do not allow a downgrade that would reinterpret an in-progress or completed
-- attempt against the authored question version.
LOCK TABLE assessment_attempt_question_overrides IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM assessment_attempt_question_overrides) THEN
        RAISE EXCEPTION 'cannot discard question revisions used by learner attempts';
    END IF;
END
$$;

DROP TRIGGER assessment_answer_require_attempt_question_version ON assessment_answers;
DROP FUNCTION assessment_answer_require_attempt_question_version();
ALTER TABLE assessment_answers
    DROP CONSTRAINT assessment_answer_definition_member_fk,
    DROP CONSTRAINT assessment_answer_question_version_fk,
    ADD CONSTRAINT assessment_answers_assessment_id_assessment_version_questi_fkey
      FOREIGN KEY (assessment_id, assessment_version, question_id, question_version)
      REFERENCES assessment_version_questions(assessment_id, assessment_version, question_id, question_version) ON DELETE RESTRICT NOT VALID;
DROP FUNCTION assessment_attempt_questions(uuid, uuid, integer);
DROP TABLE assessment_attempt_question_overrides;

COMMIT;
