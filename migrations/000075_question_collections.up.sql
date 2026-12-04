ALTER TABLE subjects ADD CONSTRAINT subjects_collection_scope_key UNIQUE (path_id,id);
ALTER TABLE questions ADD CONSTRAINT questions_collection_scope_key UNIQUE (id,path_id,subject_id);
CREATE TABLE question_collections (
 id uuid PRIMARY KEY DEFAULT uuidv7(),
 path_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
 color text NOT NULL CHECK (color IN ('blue','red','green','gray','violet')),
 show_practice boolean NOT NULL DEFAULT false,
 show_skills boolean NOT NULL DEFAULT false,
 show_exams boolean NOT NULL DEFAULT false,
 show_mocks boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (id,path_id,subject_id),
 FOREIGN KEY (path_id,subject_id) REFERENCES subjects(path_id,id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX question_collections_scope_name_idx ON question_collections(path_id,subject_id,lower(name));
CREATE TABLE question_collection_members (
 collection_id uuid NOT NULL,
 question_id uuid NOT NULL,
 path_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 PRIMARY KEY (collection_id,question_id),
 FOREIGN KEY (collection_id,path_id,subject_id) REFERENCES question_collections(id,path_id,subject_id) ON DELETE CASCADE,
 FOREIGN KEY (question_id,path_id,subject_id) REFERENCES questions(id,path_id,subject_id) ON DELETE CASCADE
);
CREATE INDEX question_collection_members_question_idx ON question_collection_members(question_id,collection_id);
