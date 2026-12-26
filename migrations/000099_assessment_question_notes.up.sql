CREATE TABLE assessment_question_notes (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    attempt_id uuid NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    question_id uuid NOT NULL,
    question_version integer NOT NULL,
    note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (attempt_id, question_id),
    FOREIGN KEY (question_id, question_version)
        REFERENCES question_versions(question_id, version) ON DELETE CASCADE
);
CREATE INDEX assessment_question_notes_recent_idx
    ON assessment_question_notes (updated_at DESC, attempt_id DESC, question_id DESC);
CREATE INDEX assessment_question_notes_question_idx
    ON assessment_question_notes (question_id, question_version);
