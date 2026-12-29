-- Provision only by explicit owner decision. No application role implies membership.
CREATE TABLE reward_budget_reviewers (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  assigned_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CHECK (assigned_by <> user_id),
  CHECK (revoked_at IS NULL OR revoked_at >= assigned_at)
);

-- A recorded approval never changes the campaign status, grant switch or ledger.
CREATE TABLE reward_budget_approvals (
  budget_id uuid NOT NULL REFERENCES reward_budgets(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision > 0),
  ap_cap bigint NOT NULL CHECK (ap_cap >= 0),
  creator_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reviewer_id uuid NOT NULL REFERENCES reward_budget_reviewers(user_id) ON DELETE RESTRICT,
  approved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (budget_id, revision),
  CHECK (creator_id <> reviewer_id)
);
