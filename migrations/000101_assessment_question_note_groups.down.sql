-- Lock in the writer's order: note then group.
LOCK TABLE assessment_question_notes IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE assessment_question_note_groups IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM assessment_question_note_groups) THEN
        RAISE EXCEPTION 'Question note review history exists; retain the additive schema';
    END IF;
END $$;
DROP TRIGGER assessment_question_note_reopen_group ON assessment_question_notes;
DROP FUNCTION assessment_question_note_reopen_group();
DROP TABLE assessment_question_note_groups;
