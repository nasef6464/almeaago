"""Backup, verify existing R2 assets, apply migrated R2 URLs to PostgreSQL, and rollback safely."""
import argparse
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed

import psycopg
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

_thread_local = threading.local()


def _get_session() -> requests.Session:
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        retry = Retry(total=3, backoff_factor=0.3, status_forcelist=[429, 500, 502, 503, 504], allowed_methods=["HEAD", "GET"])
        adapter = HTTPAdapter(max_retries=retry, pool_connections=32, pool_maxsize=32)
        session.mount("https://", adapter)
        _thread_local.session = session
    return session


def backup_cloudinary_assets(db_url: str, out_path: str) -> None:
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(
                """SELECT id::text, object_key, public_url, mime_type, size_bytes, sha256
                   FROM assets
                   WHERE status='active'
                     AND public_url LIKE 'https://res.cloudinary.com/oukkwaru/%%'
                     AND id IN (
                         SELECT image_asset_id FROM question_versions WHERE image_asset_id IS NOT NULL
                         UNION SELECT asset_id FROM question_options WHERE asset_id IS NOT NULL
                     )
                   ORDER BY id"""
            )
            rows = [
                {
                    "asset_id": r[0],
                    "object_key": r[1],
                    "public_url": r[2],
                    "mime_type": r[3],
                    "size_bytes": int(r[4]),
                    "sha256": r[5],
                }
                for r in cur.fetchall()
            ]
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"count": len(rows), "assets": rows}, f, indent=2)
    print(f"Backed up {len(rows)} assets to {out_path}")


def apply_report(db_url: str, report_path: str) -> None:
    with open(report_path, "r", encoding="utf-8") as f:
        report = json.load(f)
    if report.get("errors"):
        raise SystemExit("Refusing to apply: report contains errors")
    items = report.get("verified") or []
    if not items:
        raise SystemExit("Refusing to apply: no verified items")

    updated = 0
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            for item in items:
                cur.execute(
                    """UPDATE assets
                       SET object_key = %s,
                           public_url = %s,
                           size_bytes = %s,
                           sha256 = COALESCE(NULLIF(sha256, ''), %s)
                       WHERE id = %s::uuid AND public_url = %s""",
                    (item["object_key"], item["new_url"], item["size_bytes"], item["sha256"], item["asset_id"], item["old_url"]),
                )
                updated += cur.rowcount
        conn.commit()
    print(f"Applied R2 URLs to {updated}/{len(items)} assets")


def rollback_backup(db_url: str, backup_path: str) -> None:
    with open(backup_path, "r", encoding="utf-8") as f:
        backup = json.load(f)
    rows = backup.get("assets") or []
    restored = 0
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            for row in rows:
                cur.execute(
                    """UPDATE assets
                       SET object_key = %s,
                           public_url = %s,
                           sha256 = %s
                       WHERE id = %s::uuid""",
                    (row["object_key"], row["public_url"], row["sha256"], row["asset_id"]),
                )
                restored += cur.rowcount
        conn.commit()
    print(f"Rolled back {restored}/{len(rows)} assets")


def verify_existing_r2(db_url: str, r2_public_base: str) -> None:
    prefix = r2_public_base.rstrip("/") + "/%"
    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(
                """SELECT id::text, public_url, size_bytes
                   FROM assets
                   WHERE status='active' AND public_url LIKE %s
                   ORDER BY id""",
                (prefix,),
            )
            rows = cur.fetchall()

    def check_one(row):
        asset_id, url, expected_size = row
        resp = _get_session().head(url, timeout=(10, 20), allow_redirects=False)
        if resp.status_code != 200:
            raise ValueError(f"HTTP {resp.status_code}")
        ct = resp.headers.get("content-type", "")
        if "webp" not in ct.lower():
            raise ValueError(f"Unexpected content-type: {ct}")
        cl = resp.headers.get("content-length")
        if expected_size and cl and int(cl) != int(expected_size):
            raise ValueError(f"Size mismatch {cl} != {expected_size}")
        return asset_id

    ok = 0
    bad = []
    with ThreadPoolExecutor(max_workers=24) as pool:
        futures = {pool.submit(check_one, r): r[0] for r in rows}
        for fut in as_completed(futures):
            try:
                fut.result()
                ok += 1
            except Exception as exc:
                bad.append({"asset_id": futures[fut], "error": str(exc)})
    print(f"Existing R2 verified: {ok}/{len(rows)} errors: {len(bad)}")
    if bad:
        print("Sample errors:", bad[:10])
        raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--backup", help="Output path for backup JSON")
    parser.add_argument("--apply", help="Path to verified copy report JSON")
    parser.add_argument("--rollback", help="Path to backup JSON for rollback")
    parser.add_argument("--verify-existing", action="store_true", help="Verify all existing R2 assets via CDN")
    args = parser.parse_args()

    db_url = os.environ["MEDIA_DATABASE_URL"]
    if args.backup:
        backup_cloudinary_assets(db_url, args.backup)
    if args.apply:
        apply_report(db_url, args.apply)
    if args.rollback:
        rollback_backup(db_url, args.rollback)
    if args.verify_existing:
        verify_existing_r2(db_url, os.environ["R2_PUBLIC_BASE"])


if __name__ == "__main__":
    main()
