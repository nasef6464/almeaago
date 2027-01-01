package postgres

// The $2 parameter is Organizations' licensed active-school projection
// (DB uuids). Typed uuid[] comparisons keep the school_id indexes usable;
// school_id::text = ANY(text[]) would defeat them on every access check.
// A school-scoped code or explicit seat is still school-sponsored even when
// represented by a user entitlement. Generic codes and direct user purchases
// have no such ledger link and are not restricted by the school contract.
// Pausing a code prevents new redemptions, not consumption of prior active
// grants while the member and school license remain valid.
const schoolBoundUserAccessSQL = `
 AND NOT EXISTS(
  SELECT 1 FROM commerce_access_code_redemptions redemption
  JOIN commerce_access_codes code ON code.id=redemption.access_code_id
  WHERE redemption.entitlement_id=e.id AND code.school_id IS NOT NULL
    AND NOT(code.school_id=ANY(COALESCE($2::uuid[],ARRAY[]::uuid[])))
 )
 AND NOT EXISTS(
  SELECT 1 FROM commerce_school_seat_assignments seat
  JOIN commerce_entitlements school_grant ON school_grant.id=seat.school_entitlement_id
  WHERE seat.user_entitlement_id=e.id
    AND (seat.status<>'active' OR school_grant.status<>'active'
      OR school_grant.starts_at>now() OR (school_grant.expires_at IS NOT NULL AND school_grant.expires_at<=now())
      OR school_grant.school_id IS NULL OR NOT(school_grant.school_id=ANY(COALESCE($2::uuid[],ARRAY[]::uuid[]))))
 )`
