BEGIN;
-- One graded daily speed-drill attempt per student per Asia/Riyadh day.
-- The row is inserted before the answer key / speed trick is returned, so
-- re-grading with different answers cannot be used as a key oracle: the
-- primary key makes the first submission the only one that can reveal.
CREATE TABLE speed_drill_attempts (
    student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date_key date NOT NULL,
    answers integer[] NOT NULL,
    score integer NOT NULL CHECK (score >= 0),
    total_questions integer NOT NULL CHECK (total_questions > 0),
    result jsonb NOT NULL CHECK (
        jsonb_typeof(result) = 'object'
        AND octet_length(result::text) <= 32768
    ),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, date_key),
    CHECK (score <= total_questions),
    CHECK (cardinality(answers) = total_questions),
    CHECK (array_position(answers, NULL) IS NULL)
);
COMMIT;
