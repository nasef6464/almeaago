"""Copy question images only; never mutate database or delete originals."""
import os, json, hashlib, io, re
from urllib.parse import urlsplit, quote
import boto3
import psycopg
import requests
from PIL import Image
from botocore.exceptions import ClientError

def main():
    bucket = os.environ["R2_BUCKET"]
    endpoint = os.environ["R2_ENDPOINT"]
    public = os.environ["R2_PUBLIC_BASE"].rstrip("/")
    assert urlsplit(public).scheme == "https"
    s3 = boto3.client("s3", endpoint_url=endpoint, region_name="auto",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"])
    with psycopg.connect(os.environ["MEDIA_DATABASE_URL"]) as conn:
        with conn.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute("""SELECT id::text, public_url, sha256, size_bytes FROM assets
                WHERE status='active' AND mime_type='image/webp'
                AND public_url LIKE 'https://res.cloudinary.com/oukkwaru/%'
                AND id IN (SELECT image_asset_id FROM question_versions
                           UNION SELECT asset_id FROM question_options)
                ORDER BY id""")
            rows = cur.fetchall()
    limit = int(os.environ.get("COPY_LIMIT","5"))
    if limit < 0: raise ValueError("Invalid limit")
    session = requests.Session()
    report = {"total":len(rows),"verified":[],"errors":[]}
    try:
        for asset, url, old_hash, old_size in rows[:limit or None]:
            try:
                with session.get(url, timeout=(10,45), stream=True, allow_redirects=False) as resp:
                    if resp.status_code != 200: raise ValueError("Source HTTP status "+str(resp.status_code))
                    data = bytearray()
                    for chunk in resp.iter_content(65536):
                        data.extend(chunk)
                        if len(data)>20*1024*1024: raise ValueError("Image exceeds 20 MiB")
                data = bytes(data)
                digest = hashlib.sha256(data).hexdigest()
                if not old_hash or digest != old_hash.lower() or len(data) != old_size:
                    raise ValueError("Source differs from registered hash or size")
                with Image.open(io.BytesIO(data)) as img:
                    if img.format != "WEBP": raise ValueError("Not WebP")
                    img.load()
                key = "questions/migrated/v1/"+digest+".webp"
                try:
                    existing = s3.get_object(Bucket=bucket, Key=key)["Body"]
                    try: actual = existing.read(len(data)+1)
                    finally: existing.close()
                    if actual != data: raise ValueError("Destination collision")
                except ClientError as e:
                    if e.response["Error"]["Code"] not in ("NoSuchKey","404","NotFound"): raise
                    s3.put_object(Bucket=bucket, Key=key, Body=data, ContentType="image/webp",
                                  CacheControl="public, max-age=31536000, immutable",
                                  Metadata={"sha256":digest}, IfNoneMatch="*")
                    body = s3.get_object(Bucket=bucket,Key=key)["Body"]
                    try: actual=body.read(len(data)+1)
                    finally: body.close()
                    if actual != data: raise ValueError("Destination readback mismatch")
                target = public+"/"+quote(key,safe="/")
                with session.get(target,timeout=(10,45),stream=True,allow_redirects=False) as resp:
                    if resp.status_code != 200: raise ValueError("Delivery HTTP status "+str(resp.status_code))
                    delivered=bytearray()
                    for chunk in resp.iter_content(65536):
                        delivered.extend(chunk)
                        if len(delivered)>len(data): raise ValueError("Delivery size mismatch")
                    if delivered != data: raise ValueError("Delivery bytes mismatch")
                report["verified"].append({"asset_id":asset,"old_url":url,"new_url":target,"object_key":key,"sha256":digest,"size_bytes":len(data)})
            except Exception as exc:
                report["errors"].append({"asset_id":asset,"error_type":type(exc).__name__})
    finally:
        with open("question-media-copy-report.json","w") as f: json.dump(report,f,indent=2)
        print("Selected:",len(rows),"verified:",len(report["verified"]),"errors:",len(report["errors"]))
    if report["errors"] or not report["verified"]: raise SystemExit(1)

if __name__ == "__main__":
    main()
