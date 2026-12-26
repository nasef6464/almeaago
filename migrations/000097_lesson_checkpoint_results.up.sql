BEGIN;
CREATE TABLE lesson_checkpoint_results (
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    course_id uuid REFERENCES courses(id) ON DELETE CASCADE,
    topic_id uuid REFERENCES foundation_topics(id) ON DELETE CASCADE,
    question_id text NOT NULL CHECK (question_id <> ''),
    definition_fingerprint text NOT NULL CHECK (definition_fingerprint ~ '^[a-f0-9]{64}$'),
    passed boolean NOT NULL,
    resolved_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((course_id IS NOT NULL) <> (topic_id IS NOT NULL)),
    UNIQUE NULLS NOT DISTINCT (student_id,lesson_id,course_id,topic_id,question_id,definition_fingerprint)
);
CREATE INDEX lesson_checkpoint_results_lesson_idx ON lesson_checkpoint_results(lesson_id);
COMMIT;
