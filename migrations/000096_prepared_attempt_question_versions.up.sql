BEGIN;

-- An assessment revision still owns membership, points and order. A new
-- learner attempt stores only the question revisions that differ from that
-- definition. An absent row therefore preserves pre-migration attempts too.
CREATE TABLE assessment_attempt_question_overrides (
    attempt_id uuid NOT NULL,
    assessment_id uuid NOT NULL,
    assessment_version integer NOT NULL,
    question_id uuid NOT NULL,
    question_version integer NOT NULL,
    PRIMARY KEY (attempt_id, question_id),
    FOREIGN KEY (attempt_id, assessment_id, assessment_version)
        REFERENCES assessment_attempts(id, assessment_id, assessment_version) ON DELETE CASCADE,
    FOREIGN KEY (assessment_id, assessment_version, question_id)
        REFERENCES assessment_version_questions(assessment_id, assessment_version, question_id) ON DELETE RESTRICT,
    FOREIGN KEY (question_id, question_version)
        REFERENCES question_versions(question_id, version) ON DELETE RESTRICT
);

CREATE FUNCTION assessment_attempt_questions(p_attempt uuid, p_assessment uuid, p_version integer)
RETURNS TABLE (assessment_id uuid, assessment_version integer, question_id uuid,
               question_version integer, section_id uuid, sort_order integer, points numeric)
LANGUAGE sql STABLE AS $$
    SELECT aq.assessment_id, aq.assessment_version, aq.question_id,
           COALESCE(o.question_version, aq.question_version), aq.section_id, aq.sort_order, aq.points
    FROM assessment_version_questions aq
    LEFT JOIN assessment_attempt_question_overrides o
      ON o.attempt_id=p_attempt AND o.question_id=aq.question_id
      AND (o.assessment_id,o.assessment_version)=(aq.assessment_id,aq.assessment_version)
    WHERE aq.assessment_id=p_assessment AND aq.assessment_version=p_version
$$;

-- Replace the old answer-to-definition-version FK without rewriting historical
-- answers. Its existing guarantees imply both new FKs for every existing row
-- (self answers already reference self_quiz_questions). New writes are checked.
ALTER TABLE assessment_answers
    DROP CONSTRAINT assessment_answers_assessment_id_assessment_version_questi_fkey,
    ADD CONSTRAINT assessment_answer_definition_member_fk
      FOREIGN KEY (assessment_id, assessment_version, question_id)
      REFERENCES assessment_version_questions(assessment_id, assessment_version, question_id) ON DELETE RESTRICT NOT VALID,
    ADD CONSTRAINT assessment_answer_question_version_fk
      FOREIGN KEY (question_id, question_version)
      REFERENCES question_versions(question_id, version) ON DELETE RESTRICT NOT VALID;

-- The FK above keeps fixed membership and real versions. Additionally require
-- the exact version served in this attempt, even for time-only answer rows.
CREATE FUNCTION assessment_answer_require_attempt_question_version()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.assessment_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM assessment_attempt_questions(NEW.attempt_id, NEW.assessment_id, NEW.assessment_version) q
        WHERE q.question_id=NEW.question_id AND q.question_version=NEW.question_version
    ) THEN
        RAISE EXCEPTION 'answer does not match the attempt question revision' USING ERRCODE='23503';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER assessment_answer_require_attempt_question_version
BEFORE INSERT OR UPDATE OF attempt_id, assessment_id, assessment_version, question_id, question_version ON assessment_answers
FOR EACH ROW EXECUTE FUNCTION assessment_answer_require_attempt_question_version();

COMMIT;
