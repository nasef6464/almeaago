-- Serialize installation/backfill with note writes; old application writers are
-- also covered by the trigger during a coordinated release.
LOCK TABLE assessment_question_notes IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE assessment_question_note_groups (
    question_id uuid NOT NULL,
    question_version integer NOT NULL,
    status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_review','resolved')),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    PRIMARY KEY (question_id, question_version),
    FOREIGN KEY (question_id, question_version)
        REFERENCES question_versions(question_id, version) ON DELETE CASCADE
);
INSERT INTO assessment_question_note_groups(question_id, question_version)
SELECT DISTINCT question_id, question_version FROM assessment_question_notes;

CREATE FUNCTION assessment_question_note_reopen_group() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.note IS NOT DISTINCT FROM OLD.note THEN
            RETURN NEW;
        END IF;
    END IF;
    INSERT INTO assessment_question_note_groups(question_id,question_version)
    VALUES (NEW.question_id,NEW.question_version)
    ON CONFLICT (question_id,question_version)
    DO UPDATE SET status='new',revision=assessment_question_note_groups.revision+1;
    RETURN NEW;
END $$;
CREATE TRIGGER assessment_question_note_reopen_group
AFTER INSERT OR UPDATE OF note ON assessment_question_notes
FOR EACH ROW EXECUTE FUNCTION assessment_question_note_reopen_group();
