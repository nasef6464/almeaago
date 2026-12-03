"""Copy question images from Cloudinary to Cloudflare R2; never mutate database or delete originals."""
import hashlib
import io
import json
import os
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import quote, urlsplit

import boto3
import psycopg
import requests
from botocore.config import Config as BotoConfig
from botocore.exceptions import ClientError
from PIL import Image
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

_thread_local = threading.local()


def _get_session() -> requests.Session:
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        retry = Retry(
            total=3,
            backoff_factor=0.5,
            status_forcelist=[429, 500, 502, 503, 504],
            allowed_methods=["GET", "HEAD"],
        )
        adapter = HTTPAdapter(max_retries=retry, pool_connections=32, pool_maxsize=32)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        _thread_local.session = session
    return session


def _get_s3(endpoint: str, access_key: str, secret_key: str):
    s3 = getattr(_thread_local, "s3", None)
    if s3 is None:
        s3 = boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name="auto",
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            config=BotoConfig(max_pool_connections=32, retries={"max_attempts": 3, "mode": "standard"}),
        )
        _thread_local.s3 = s3
    return s3


def _process_row(row, bucket: str, endpoint: str, public: str, access_key: str, secret_key: str, local_index: dict):
    asset_id, url, old_hash, old_size = row
    session = _get_session()
    s3 = _get_s3(endpoint, access_key, secret_key)

    local_path = local_index.get(old_hash.strip().lower()) if old_hash else None
    if local_path and os.path.isfile(local_path):
        with open(local_path, "rb") as f:
            data_bytes = f.read()
        source_kind = "local_sha256"
    else:
        with session.get(url, timeout=(10, 45), stream=True, allow_redirects=False) as resp:
            if resp.status_code != 200:
                raise ValueError(f"Source HTTP status {resp.status_code}")
            data = bytearray()
            for chunk in resp.iter_content(65536):
                data.extend(chunk)
                if len(data) > 20 * 1024 * 1024:
                    raise ValueError("Image exceeds 20 MiB")
        data_bytes = bytes(data)
        source_kind = "cloudinary_http"

    digest = hashlib.sha256(data_bytes).hexdigest()

    if old_hash:
        if digest != old_hash.strip().lower():
            raise ValueError("Source differs from registered sha256")
        if old_size is not None and old_size > 0 and len(data_bytes) != old_size:
            raise ValueError("Source differs from registered size_bytes")
    elif not data_bytes:
        raise ValueError("Empty image bytes")

    with Image.open(io.BytesIO(data_bytes)) as img:
        if img.format != "WEBP":
            raise ValueError(f"Not WebP: {img.format}")
        img.load()

    key = f"questions/migrated/v1/{digest}.webp"
    reused_existing = False
    try:
        head = s3.head_object(Bucket=bucket, Key=key)
        remote_len = int(head.get("ContentLength", -1))
        remote_sha = (head.get("Metadata") or {}).get("sha256", "").lower()
        if remote_len == len(data_bytes) and (not remote_sha or remote_sha == digest):
            reused_existing = True
        else:
            existing = s3.get_object(Bucket=bucket, Key=key)["Body"]
            try:
                actual = existing.read(len(data_bytes) + 1)
            finally:
                existing.close()
            if actual != data_bytes:
                raise ValueError("Destination collision")
            reused_existing = True
    except ClientError as exc:
        if exc.response["Error"]["Code"] not in ("NoSuchKey", "404", "NotFound"):
            raise
        try:
            s3.put_object(
                Bucket=bucket,
                Key=key,
                Body=data_bytes,
                ContentType="image/webp",
                CacheControl="public, max-age=31536000, immutable",
                Metadata={"sha256": digest},
                IfNoneMatch="*",
            )
        except ClientError as put_exc:
            if put_exc.response["Error"]["Code"] not in ("PreconditionFailed", "412"):
                raise
            reused_existing = True
        else:
            body = s3.get_object(Bucket=bucket, Key=key)["Body"]
            try:
                actual = body.read(len(data_bytes) + 1)
            finally:
                body.close()
            if actual != data_bytes:
                raise ValueError("Destination readback mismatch")

    target = f"{public}/{quote(key, safe='/')}"
    with session.get(target, timeout=(10, 45), stream=True, allow_redirects=False) as resp:
        if resp.status_code != 200:
            raise ValueError(f"Delivery HTTP status {resp.status_code}")
        delivered = bytearray()
        for chunk in resp.iter_content(65536):
            delivered.extend(chunk)
            if len(delivered) > len(data_bytes):
                raise ValueError("Delivery size mismatch")
        if bytes(delivered) != data_bytes:
            raise ValueError("Delivery bytes mismatch")

    return {
        "asset_id": asset_id,
        "old_url": url,
        "new_url": target,
        "object_key": key,
        "sha256": digest,
        "size_bytes": len(data_bytes),
        "source_kind": source_kind,
        "reused_existing": reused_existing,
    }


def main():
    bucket = os.environ["R2_BUCKET"]
    endpoint = os.environ["R2_ENDPOINT"]
    public = os.environ["R2_PUBLIC_BASE"].rstrip("/")
    access_key = os.environ["R2_ACCESS_KEY_ID"]
    secret_key = os.environ["R2_SECRET_ACCESS_KEY"]
    assert urlsplit(public).scheme == "https"

    with psycopg.connect(os.environ["MEDIA_DATABASE_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute(
                """SELECT id::text, public_url, sha256, size_bytes FROM assets
                   WHERE status='active' AND mime_type='image/webp'
                   AND public_url LIKE 'https://res.cloudinary.com/oukkwaru/%%'
                   AND id IN (
                       SELECT image_asset_id FROM question_versions WHERE image_asset_id IS NOT NULL
                       UNION SELECT asset_id FROM question_options WHERE asset_id IS NOT NULL
                   )
                   ORDER BY id"""
            )
            rows = cur.fetchall()

    limit = int(os.environ.get("COPY_LIMIT", "5"))
    if limit < 0:
        raise ValueError("Invalid limit")
    workers = max(1, min(32, int(os.environ.get("COPY_WORKERS", "16"))))
    target_rows = rows[: limit or None]
    report_path = os.environ.get("COPY_REPORT_PATH", "question-media-copy-report.json")
    local_index_path = os.environ.get("LOCAL_SHA256_INDEX", "").strip()
    local_index = {}
    if local_index_path and os.path.isfile(local_index_path):
        with open(local_index_path, "r", encoding="utf-8") as f:
            local_index = json.load(f)

    verified = []
    errors = []
    try:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futures = {
                pool.submit(_process_row, row, bucket, endpoint, public, access_key, secret_key, local_index): row[0]
                for row in target_rows
            }
            for fut in as_completed(futures):
                asset_id = futures[fut]
                try:
                    verified.append(fut.result())
                except Exception as exc:
                    errors.append({"asset_id": asset_id, "error_type": type(exc).__name__, "error": str(exc)})
    finally:
        unique_shas = {item["sha256"] for item in verified}
        report = {
            "total": len(rows),
            "attempted": len(target_rows),
            "verified_count": len(verified),
            "unique_sha256_count": len(unique_shas),
            "deduplicated_count": len(verified) - len(unique_shas),
            "reused_existing_count": sum(1 for item in verified if item.get("reused_existing")),
            "total_bytes": sum(item["size_bytes"] for item in verified),
            "error_count": len(errors),
            "verified": verified,
            "errors": errors,
        }
        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)
        print(
            f"Selected: {len(rows)} attempted: {len(target_rows)} "
            f"verified: {len(verified)} unique: {len(unique_shas)} "
            f"reused: {report['reused_existing_count']} errors: {len(errors)}"
        )

    if errors or not verified:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
