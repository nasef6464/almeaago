BEGIN;

-- Intentional data-only no-op. After refresh a learner/public attempt may
-- already depend on the replacement. Restoring old pins would silently change
-- scoring and review; application rollback retains valid pins. Full database
-- restoration requires an independently verified backup.

COMMIT;
