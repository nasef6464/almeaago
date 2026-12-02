BEGIN;

CREATE TABLE classroom_whiteboards (
  session_id uuid PRIMARY KEY REFERENCES classroom_sessions(id) ON DELETE CASCADE,
  theme text NOT NULL DEFAULT 'math_grid'
    CHECK (theme IN ('white','math_grid','lined','dark_chalkboard')),
  elements jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(elements) = 'array'),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE classroom_polls (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  session_id uuid NOT NULL REFERENCES classroom_sessions(id) ON DELETE CASCADE,
  poll_type text NOT NULL
    CHECK (poll_type IN ('options_4','options_2','true_false','open_vote')),
  prompt text NOT NULL CHECK (char_length(trim(prompt)) BETWEEN 1 AND 500),
  options jsonb NOT NULL
    CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 8),
  correct_option_index integer,
  time_limit_seconds integer NOT NULL DEFAULT 45
    CHECK (time_limit_seconds BETWEEN 10 AND 600),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active','closed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (correct_option_index IS NULL OR (correct_option_index >= 0 AND correct_option_index < jsonb_array_length(options))),
  CHECK ((status = 'closed' AND closed_at IS NOT NULL) OR (status = 'active' AND closed_at IS NULL))
);

CREATE UNIQUE INDEX classroom_polls_one_active_per_session_idx
  ON classroom_polls(session_id)
  WHERE status = 'active';

CREATE INDEX classroom_polls_session_created_idx
  ON classroom_polls(session_id, created_at DESC, id DESC);

CREATE TABLE classroom_poll_votes (
  poll_id uuid NOT NULL REFERENCES classroom_polls(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES classroom_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_index integer NOT NULL CHECK (option_index >= 0),
  voted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, student_id)
);

CREATE INDEX classroom_poll_votes_poll_option_idx
  ON classroom_poll_votes(poll_id, option_index);

CREATE TABLE classroom_hand_raises (
  session_id uuid NOT NULL REFERENCES classroom_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raised_at timestamptz NOT NULL DEFAULT now(),
  lowered_at timestamptz,
  lowered_by uuid REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (session_id, student_id)
);

CREATE INDEX classroom_hand_raises_active_idx
  ON classroom_hand_raises(session_id, raised_at ASC)
  WHERE lowered_at IS NULL;

CREATE TABLE classroom_remedial_schedules (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  source_session_id uuid REFERENCES classroom_sessions(id) ON DELETE SET NULL,
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id uuid REFERENCES skills(id) ON DELETE SET NULL,
  skill_name text NOT NULL DEFAULT '' CHECK (char_length(skill_name) <= 240),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 240),
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 45 CHECK (duration_minutes BETWEEN 15 AND 180),
  provider text NOT NULL DEFAULT 'internal'
    CHECK (provider IN ('internal','teams','zoom','google_meet')),
  meeting_url text NOT NULL DEFAULT '' CHECK (char_length(meeting_url) <= 500),
  target_student_ids jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(target_student_ids) = 'array'),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX classroom_remedial_schedules_teacher_idx
  ON classroom_remedial_schedules(teacher_id, scheduled_at DESC);

CREATE INDEX classroom_remedial_schedules_school_class_idx
  ON classroom_remedial_schedules(school_id, class_id, scheduled_at DESC);

COMMIT;
