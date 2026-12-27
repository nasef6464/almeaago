BEGIN;

CREATE TABLE readiness_goal_versions (
  goal_id uuid NOT NULL,
  version text NOT NULL CHECK (btrim(version) <> ''),
  path_id uuid NOT NULL REFERENCES paths(id) ON DELETE RESTRICT,
  policy_version text NOT NULL CHECK (btrim(policy_version) <> ''),
  minimum_evidence integer NOT NULL CHECK (minimum_evidence > 0),
  max_evidence_age_days integer NOT NULL CHECK (max_evidence_age_days > 0),
  require_reviewed_families boolean NOT NULL DEFAULT false,
  published_at timestamptz,
  published_by uuid REFERENCES users(id) ON DELETE RESTRICT,
  PRIMARY KEY (goal_id, version),
  CHECK ((published_at IS NULL) = (published_by IS NULL))
);

CREATE TABLE readiness_goal_skills (
  goal_id uuid NOT NULL,
  version text NOT NULL,
  skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  parent_skill_id uuid REFERENCES skills(id) ON DELETE RESTRICT,
  weight integer NOT NULL CHECK (weight > 0),
  PRIMARY KEY (goal_id, version, skill_id),
  FOREIGN KEY (goal_id, version) REFERENCES readiness_goal_versions(goal_id, version) ON DELETE RESTRICT
);

-- Active question versions are classified on the question. The same tags
-- move to the version archive atomically when a successor is saved.
CREATE VIEW readiness_question_version_skills AS
  SELECT archived.question_id, archived.question_version, archived.path_id,
         archived.subject_id, links.skill_id
  FROM question_version_taxonomy archived
  LEFT JOIN question_version_taxonomy_skills links USING (question_id, question_version)
  UNION ALL
  SELECT q.id, q.current_version, q.path_id, q.subject_id, links.skill_id
  FROM questions q
  LEFT JOIN question_skill_links links ON links.question_id = q.id
  WHERE NOT EXISTS (
    SELECT 1 FROM question_version_taxonomy archived
    WHERE (archived.question_id, archived.question_version) = (q.id, q.current_version)
  );

CREATE TABLE readiness_goal_question_families (
  goal_id uuid NOT NULL,
  version text NOT NULL,
  question_id uuid NOT NULL,
  question_version integer NOT NULL,
  family_id uuid NOT NULL,
  PRIMARY KEY (goal_id, version, question_id, question_version),
  FOREIGN KEY (goal_id, version) REFERENCES readiness_goal_versions(goal_id, version) ON DELETE RESTRICT,
  FOREIGN KEY (question_id, question_version)
    REFERENCES question_versions(question_id, version) ON DELETE RESTRICT
);

CREATE FUNCTION readiness_guard_goal_question_family() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  goal_path uuid;
  publication timestamptz;
  question_path uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND
     (NEW.goal_id, NEW.version, NEW.question_id, NEW.question_version) IS DISTINCT FROM
     (OLD.goal_id, OLD.version, OLD.question_id, OLD.question_version) THEN
    RAISE EXCEPTION 'goal question family identity cannot change';
  END IF;

  -- Serialize changes to curated mappings with publication.
  IF TG_OP = 'DELETE' THEN
    SELECT published_at INTO publication FROM readiness_goal_versions
      WHERE (goal_id, version) = (OLD.goal_id, OLD.version) FOR UPDATE;
    IF publication IS NOT NULL THEN RAISE EXCEPTION 'published goal question families are immutable'; END IF;
    RETURN OLD;
  END IF;

  SELECT path_id, published_at INTO goal_path, publication FROM readiness_goal_versions
    WHERE (goal_id, version) = (NEW.goal_id, NEW.version) FOR UPDATE;
  IF publication IS NOT NULL THEN RAISE EXCEPTION 'published goal question families are immutable'; END IF;
  SELECT path_id INTO question_path FROM readiness_question_version_skills
    WHERE (question_id, question_version) = (NEW.question_id, NEW.question_version);
  IF question_path IS NULL OR goal_path IS DISTINCT FROM question_path THEN
    RAISE EXCEPTION 'question version is outside the goal path';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER readiness_goal_question_family_guard
BEFORE INSERT OR UPDATE OR DELETE ON readiness_goal_question_families
FOR EACH ROW EXECUTE FUNCTION readiness_guard_goal_question_family();

CREATE FUNCTION readiness_guard_goal_skill() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  goal_path uuid;
  publication timestamptz;
  skill_path uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND
     (NEW.goal_id, NEW.version, NEW.skill_id) IS DISTINCT FROM (OLD.goal_id, OLD.version, OLD.skill_id) THEN
    RAISE EXCEPTION 'goal skill identity cannot change';
  END IF;

  -- Serialize draft skill changes with publication of the parent revision.
  IF TG_OP = 'DELETE' THEN
    SELECT published_at INTO publication FROM readiness_goal_versions
      WHERE (goal_id, version) = (OLD.goal_id, OLD.version) FOR UPDATE;
    IF publication IS NOT NULL THEN RAISE EXCEPTION 'published goal skills are immutable'; END IF;
    RETURN OLD;
  END IF;

  SELECT path_id, published_at INTO goal_path, publication FROM readiness_goal_versions
    WHERE (goal_id, version) = (NEW.goal_id, NEW.version) FOR UPDATE;
  IF publication IS NOT NULL THEN RAISE EXCEPTION 'published goal skills are immutable'; END IF;
  SELECT s.subject_id, s.parent_skill_id, sub.path_id
    INTO NEW.subject_id, NEW.parent_skill_id, skill_path
    FROM skills s JOIN subjects sub ON sub.id = s.subject_id WHERE s.id = NEW.skill_id;
  IF skill_path IS NULL OR goal_path IS DISTINCT FROM skill_path THEN
    RAISE EXCEPTION 'goal skill is outside the goal path';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION readiness_guard_goal_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.published_at IS NOT NULL THEN RAISE EXCEPTION 'create the draft before publishing'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.published_at IS NOT NULL THEN RAISE EXCEPTION 'published goal versions are immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF (NEW.goal_id, NEW.version, NEW.path_id) IS DISTINCT FROM (OLD.goal_id, OLD.version, OLD.path_id) THEN
    RAISE EXCEPTION 'goal version identity and path cannot change';
  END IF;
  IF NEW.published_at IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id
    WHERE u.id=NEW.published_by AND u.status='active' AND ur.role='admin'
  ) THEN
    RAISE EXCEPTION 'publishing requires an active platform admin';
  END IF;
  IF NEW.require_reviewed_families AND NOT EXISTS (
    SELECT 1 FROM readiness_goal_question_families WHERE (goal_id, version) = (NEW.goal_id, NEW.version)
  ) THEN
    RAISE EXCEPTION 'goal must contain reviewed question families before publication';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM readiness_goal_skills WHERE (goal_id, version) = (NEW.goal_id, NEW.version)) THEN
    RAISE EXCEPTION 'goal must contain skills before publication';
  END IF;
  IF NEW.require_reviewed_families AND EXISTS (
    SELECT 1
    FROM readiness_goal_question_families family
    WHERE (family.goal_id, family.version) = (NEW.goal_id, NEW.version)
      AND NOT EXISTS (
        SELECT 1
        FROM readiness_goal_skills target
        JOIN readiness_question_version_skills link
          ON (link.question_id, link.question_version, link.skill_id) =
             (family.question_id, family.question_version, target.skill_id)
        WHERE (target.goal_id, target.version, target.subject_id) =
              (family.goal_id, family.version, link.subject_id)
          AND NOT EXISTS (
            SELECT 1 FROM readiness_question_version_skills other
            WHERE (other.question_id, other.question_version) = (link.question_id, link.question_version)
              AND other.skill_id <> target.skill_id
              AND other.skill_id IS DISTINCT FROM target.parent_skill_id
          )
      )
  ) THEN
    RAISE EXCEPTION 'reviewed question must measure one goal skill';
  END IF;
  IF EXISTS (
    SELECT 1 FROM readiness_goal_skills g
    JOIN skills s ON s.id = g.skill_id
    JOIN subjects sub ON sub.id = s.subject_id
    WHERE (g.goal_id, g.version) = (NEW.goal_id, NEW.version)
      AND (sub.path_id IS DISTINCT FROM NEW.path_id OR s.subject_id IS DISTINCT FROM g.subject_id
           OR s.parent_skill_id IS DISTINCT FROM g.parent_skill_id)
  ) THEN
    RAISE EXCEPTION 'goal taxonomy changed since the draft was prepared';
  END IF;
  IF EXISTS (
    SELECT 1 FROM readiness_goal_skills child
    JOIN readiness_goal_skills parent ON (parent.goal_id, parent.version) = (child.goal_id, child.version)
      AND parent.skill_id = child.parent_skill_id
    WHERE (child.goal_id, child.version) = (NEW.goal_id, NEW.version)
  ) THEN
    RAISE EXCEPTION 'goal cannot contain both a skill and its parent';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER readiness_goal_skill_guard BEFORE INSERT OR UPDATE OR DELETE ON readiness_goal_skills
FOR EACH ROW EXECUTE FUNCTION readiness_guard_goal_skill();

CREATE TRIGGER readiness_goal_publication_guard BEFORE INSERT OR UPDATE OR DELETE ON readiness_goal_versions
FOR EACH ROW EXECUTE FUNCTION readiness_guard_goal_publication();

COMMIT;
