# Interactive checkpoint release recovery

Migrations 97 and 98 add learner checkpoint results and question-bank pins.
Treat these tables as durable learner evidence and authored provenance.
Migration 97's down path refuses any nonempty result table (including a
dismissal); migration 98's down path refuses existing pins. A refusal stops
the migration; it does not authorize deleting rows. The local migrator
commits each migration separately, so a full downgrade can already have
reverted later, empty migrations before a guard refuses another one.

For application recovery retain the additive schema and its existing migration
ledger. Roll back application artifacts independently only to a version that
enforces the same mandatory checkpoint grading and learner-safe projections.
An older backend without these checks can expose answer keys and accept
unverified completion; it is not a safe learner-serving rollback. If no
compatible artifact exists, suspend affected lesson progress/authoring traffic
while restoring a compatible version or rolling forward. Do not use the
legacy ID-only table to manufacture a successful grade. An older UI may not
display the new persisted results, but retaining the schema preserves them for
the compatible application.

There is currently no learner-facing progress-reset operation that deletes
checkpoint result rows. Definition changes invalidate old results by fingerprint;
historic completed lessons remain completed. Account/content deletion policies
continue to follow foreign-key ownership, not the rollback mechanism. Neither
a content reset nor a deployment rollback should be used as a reason to erase
verified learner evidence.

Only a confirmed empty disposable database may use migration down/up for
validation. For a nonempty environment, retain data and take a separately
authorized backup/restore or forward-fix decision; never truncate these tables
merely to bypass the guard.
