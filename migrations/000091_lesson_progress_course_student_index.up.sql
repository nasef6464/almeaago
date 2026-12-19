-- Trainer completion aggregates count lesson_progress rows by course.
-- Existing 000024 indexes lead with student_id, so the course-first lookup
-- used by the trainer overview had no supporting index.
BEGIN;

CREATE INDEX IF NOT EXISTS lesson_progress_course_student_idx
  ON lesson_progress(course_id, student_id)
  WHERE context_type = 'course';

COMMIT;
