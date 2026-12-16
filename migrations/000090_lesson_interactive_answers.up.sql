BEGIN;
CREATE TABLE IF NOT EXISTS lesson_interactive_answers (
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    question_id text NOT NULL CHECK (question_id <> ''),
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, course_id, lesson_id, question_id)
);
CREATE INDEX IF NOT EXISTS lesson_interactive_answers_course_idx ON lesson_interactive_answers(course_id);
CREATE INDEX IF NOT EXISTS lesson_interactive_answers_lesson_idx ON lesson_interactive_answers(lesson_id);
COMMIT;
