CREATE TABLE question_creation_reservations (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    question_code text NOT NULL UNIQUE CHECK (length(question_code) BETWEEN 1 AND 120),
    actor_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
