BEGIN;
ALTER TABLE assessment_versions
 ADD COLUMN practice_feedback_mode text NOT NULL DEFAULT 'after_submission',
 ADD CONSTRAINT assessment_versions_practice_feedback_shape CHECK (
    practice_feedback_mode = 'after_submission'
    OR (practice_feedback_mode = 'after_answer' AND assessment_kind = 'normal' AND normal_mode IS NOT DISTINCT FROM 'practice')
 );

COMMIT;
