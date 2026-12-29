package postgres

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
)

// SchoolPathLicenseCTE supplies the canonical path lineage and accepted alias keys.
// The caller supplies trusted internal SQL expressions, not request values.
func SchoolPathLicenseCTE(pathExpr string) string {
	return fmt.Sprintf(`lineage AS (
  SELECT id,code,parent_path_id FROM paths WHERE id=%s AND status='active'
  UNION
  SELECT p.id,p.code,p.parent_path_id FROM paths p JOIN lineage child ON child.parent_path_id=p.id WHERE p.status='active'
 ), keys AS (
  SELECT lower(id::text) AS key FROM lineage
  UNION SELECT lower(code) FROM lineage
  UNION SELECT 'qudurat_general' FROM lineage WHERE lower(code) IN ('qudrat','qudurat_general')
  UNION SELECT 'tahsili_science' FROM lineage WHERE lower(code) IN ('tahsili','tahsili_science')
  UNION SELECT 'nafis_national' FROM lineage WHERE lower(code) IN ('nafes','nafis','nafis_national')
 )`, pathExpr)
}

// SchoolPathLicenseMetadataSQL tests an explicit school contract's permitted
// path IDs/codes/aliases, including legacy unbounded metadata. The caller owns
// contract lifecycle/module and current actor scope. Use with SchoolPathLicenseCTE.
func SchoolPathLicenseMetadataSQL(metadataExpr string) string {
	return fmt.Sprintf(`(
      NOT (COALESCE(%[1]s,'{}'::jsonb) ? 'allowedPaths')
      OR CASE WHEN jsonb_typeof(%[1]s->'allowedPaths')='array'
        THEN jsonb_array_length(%[1]s->'allowedPaths')=0 OR EXISTS(
          SELECT 1 FROM jsonb_array_elements_text(%[1]s->'allowedPaths') v(value)
          JOIN keys k ON k.key=lower(btrim(v.value))
        ) ELSE false END
    )`, metadataExpr)
}

// LockSchoolPathLicense checks and locks the current contract/module for a
// school authoring transaction. No-contract legacy read access does not grant
// rights to create or publish school content. The caller owns the transaction.
func LockSchoolPathLicense(ctx context.Context, tx pgx.Tx, schoolID, pathID, module string) (bool, error) {
	var id string
	err := tx.QueryRow(ctx, `
	  WITH RECURSIVE `+SchoolPathLicenseCTE("$2::uuid")+`
	  SELECT sc.id::text FROM school_contracts sc
	  JOIN schools s ON s.id=sc.school_id AND s.status='active'
	  JOIN school_contract_modules scm ON scm.contract_id=sc.id AND scm.module_code=$3 AND scm.enabled
	  WHERE sc.school_id=$1::uuid AND sc.status='active'
	    AND (sc.valid_from IS NULL OR sc.valid_from<=now())
	    AND (sc.valid_until IS NULL OR sc.valid_until>=now())
	    AND EXISTS(SELECT 1 FROM lineage)
	    AND `+SchoolPathLicenseMetadataSQL("sc.metadata")+`
	  FOR SHARE OF s,sc,scm
	`, schoolID, pathID, module).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}
