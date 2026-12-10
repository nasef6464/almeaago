-- Course pricing reconciliation: observational only, not a pricing authority or migration.
-- Run with psql -X -v ON_ERROR_STOP=1 -f scripts/parity/course-pricing-readonly-audit.sql
-- against an explicitly selected, authorized database. No credentials in the script.
-- Aggregate approved/published/visible course rows; this is NOT the public catalog filter.
-- Missing editor price is NOT explicit free access. Unknown currencies/precision need review.
-- Commerce alone enforces real access; matching amounts do not prove an entitlement.
-- Existing unique course_id index guarantees at most one linked product per course.
-- No repair, product creation, entitlement writes, or personal data output.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';
WITH source_rows AS (
SELECT c.presentation, p.id IS NOT NULL AS has_offer,
       p.status, p.is_visible AS offer_visible, p.access_mode, p.price_minor, p.currency
FROM courses c
LEFT JOIN commerce_products p ON p.course_id = c.id AND p.product_type = 'course'
WHERE c.workflow_status = 'approved' AND c.is_published AND c.is_visible
),
normalized AS (
  SELECT *,
    CASE WHEN jsonb_typeof(presentation->'price') IN ('number','string')
          AND (presentation->>'price') ~ '^[0-9]{1,16}([.][0-9]{1,2})?$'
         THEN (presentation->>'price')::numeric * 100 END AS editor_minor,
    CASE WHEN btrim(presentation->>'currency') IN ('SAR','ر.س')
         THEN 'SAR' END AS editor_currency
  FROM source_rows
),
classified AS (
  SELECT
    CASE WHEN presentation->'price' IS NULL OR presentation->'price' = 'null'::jsonb THEN 'unspecified'
         WHEN editor_minor IS NULL THEN 'invalid_or_unsupported'
         WHEN editor_minor = 0 THEN 'explicit_zero'
         ELSE 'positive' END AS editor_state,
    CASE WHEN NOT has_offer THEN 'missing_offer'
         WHEN status <> 'active' OR NOT offer_visible THEN 'inactive_or_hidden'
         WHEN access_mode = 'free' AND price_minor = 0 THEN 'active_free'
         WHEN access_mode = 'paid' AND price_minor > 0 THEN 'active_paid'
         ELSE 'invalid_offer' END AS offer_state,
    CASE WHEN NOT has_offer OR editor_minor IS NULL THEN 'not_comparable'
         WHEN editor_currency IS NULL OR currency <> editor_currency THEN 'currency_unconfirmed_or_different'
         WHEN price_minor = editor_minor THEN 'equal_amount'
         ELSE 'different_amount' END AS amount_state
  FROM normalized
)
SELECT editor_state, offer_state, amount_state, count(*) AS course_rows
FROM classified
GROUP BY editor_state, offer_state, amount_state
ORDER BY editor_state, offer_state, amount_state;
ROLLBACK;
