BEGIN;

-- Written question updates replace legacy full-question images with written
-- text plus an optional redrawn figure, but assessments created earlier pin
-- the old question version, so students still see the old clipped image.
-- Refresh those pins to the current written version. Assessment versions
-- that already have attempts (prepared or public) keep their pinned
-- contract so submitted answers, scoring, and review never change under a
-- student. Redrawn figures live on the current version and are preserved;
-- only the pin moves, no question or asset is deleted.
UPDATE assessment_version_questions aq
SET question_version = q.current_version
FROM questions q
JOIN question_versions cur
  ON cur.question_id = q.id AND cur.version = q.current_version
JOIN question_versions pinned
  ON pinned.question_id = q.id
WHERE aq.question_id = q.id
  AND pinned.version = aq.question_version
  AND aq.question_version <> q.current_version
  AND pinned.options_embedded_in_image
  AND cur.source_meta ? 'writtenUpdate'
  AND NOT cur.options_embedded_in_image
  AND NOT EXISTS (
    SELECT 1 FROM assessment_attempts a
    WHERE a.assessment_id = aq.assessment_id
      AND a.assessment_version = aq.assessment_version
  )
  AND NOT EXISTS (
    SELECT 1 FROM assessment_public_attempts pa
    WHERE pa.assessment_id = aq.assessment_id
      AND pa.assessment_version = aq.assessment_version
  );

COMMIT;
