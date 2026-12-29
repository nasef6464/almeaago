CREATE TABLE reward_school_nominations (
 id uuid PRIMARY KEY DEFAULT uuidv7(),
 school_id uuid NOT NULL REFERENCES schools(id) ON DELETE RESTRICT,
 class_id uuid NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
 subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
 student_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 teacher_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 request_id uuid NOT NULL,
 reason text NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 1 AND 500),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','reviewed','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz,
 finished_by uuid REFERENCES users(id) ON DELETE RESTRICT,
 UNIQUE(teacher_id, request_id),
 CHECK(student_id <> teacher_id),
 CHECK((status='submitted' AND finished_at IS NULL AND finished_by IS NULL)
   OR (status='reviewed' AND finished_by IS NOT NULL AND finished_at IS NOT NULL AND finished_by<>teacher_id)
   OR (status='withdrawn' AND finished_by IS NOT NULL AND finished_at IS NOT NULL AND finished_by=teacher_id))
);
CREATE UNIQUE INDEX reward_school_nominations_pending_scope_idx ON reward_school_nominations(teacher_id,school_id,class_id,subject_id,student_id) WHERE status='submitted';
CREATE INDEX reward_school_nominations_teacher_idx ON reward_school_nominations(teacher_id,school_id,id DESC);
CREATE INDEX reward_school_nominations_school_idx ON reward_school_nominations(school_id,class_id,id DESC);
