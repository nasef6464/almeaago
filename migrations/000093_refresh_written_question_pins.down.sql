BEGIN;

-- Data-only refresh: the previous pins were legacy clipped-image versions
-- superseded by written versions. Rolling back must not resurrect old
-- full-question images for students, so this is intentionally a no-op.

COMMIT;
