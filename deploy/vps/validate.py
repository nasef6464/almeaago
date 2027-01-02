#!/usr/bin/env python3
"""Structural validation of the VPS bundle (no Docker required).

Checks the compose contract: services, healthchecks, resource limits,
loopback-only publishing, backup retention, and that no secret-looking
literal is committed. This does NOT prove the image builds or the stack
boots; that needs a host with Docker.
"""
import pathlib
import re
import sys

try:
    import yaml
except ImportError:
    sys.exit("PyYAML required: pip install pyyaml")

here = pathlib.Path(__file__).resolve().parent
compose = yaml.safe_load((here / "docker-compose.yml").read_text())
services = compose.get("services", {})
failures = []


def check(cond, msg):
    if not cond:
        failures.append(msg)


for name in ["postgres", "redis", "migrate", "api", "worker", "backup"]:
    check(name in services, f"missing service {name}")

for name in ["postgres", "redis", "api"]:
    svc = services.get(name, {})
    check("healthcheck" in svc, f"{name} has no healthcheck")
    check("mem_limit" in svc and "cpus" in svc, f"{name} has no resource limits")

for name in ["worker", "backup"]:
    svc = services.get(name, {})
    check("mem_limit" in svc and "cpus" in svc, f"{name} has no resource limits")
    check(svc.get("restart") == "unless-stopped", f"{name} restart policy")

# Nothing but loopback publishing: the API and Postgres must never bind 0.0.0.0.
for name, svc in services.items():
    for port in svc.get("ports", []) or []:
        check(str(port).startswith("127.0.0.1:"), f"{name} publishes non-loopback port {port}")

api = services.get("api", {})
check(api.get("depends_on", {}).get("migrate", {}).get("condition") == "service_completed_successfully",
      "api must wait for migrate")
worker = services.get("worker", {})
check(worker.get("entrypoint") == ["/app/almeaa-worker"], "worker entrypoint")

migrate = services.get("migrate", {})
check(migrate.get("network_mode") == "host",
      "migrate must use host network (cmd/migrate requires loopback Postgres)")

backup_cmd = " ".join(str(c) for c in services.get("backup", {}).get("command", []))
check("pg_dump" in backup_cmd, "backup must pg_dump")
check("-mtime +14" in backup_cmd, "backup retention must prune after 14 days")
check(".dump.tmp" in backup_cmd and "mv " in backup_cmd,
      "backup must publish atomically via .tmp + rename")
check("pg_restore -l" in backup_cmd,
      "backup must verify the dump archive before publishing it")
# Retention must sit inside the success branch: pruning after a failed
# dump would eventually delete the last good backup during an outage.
ok_at = backup_cmd.find('echo "backup ok')
prune_at = backup_cmd.find("-mtime +14")
else_at = backup_cmd.find("else", ok_at)
check(0 <= ok_at < prune_at < else_at,
      "backup retention prune must run only after a verified successful dump")

# Volume targets must match the image's data directory. PostgreSQL 18
# images keep PGDATA in a major-version subdirectory, so the named volume
# mounts /var/lib/postgresql (parent); the pre-18 target
# /var/lib/postgresql/data makes the entrypoint refuse to boot. Redis
# persists AOF under /data.
def volume_targets(svc):
    targets = {}
    for vol in svc.get("volumes", []) or []:
        if isinstance(vol, dict):
            targets[str(vol.get("source", ""))] = str(vol.get("target", ""))
        else:
            parts = str(vol).split(":")
            if len(parts) >= 2:
                targets[parts[0]] = parts[1]
    return targets


pg = services.get("postgres", {})
pg_image = str(pg.get("image", ""))
pg_major = re.search(r"postgres:(\d+)", pg_image)
check(pg_major is not None, f"postgres image must pin a major version, got {pg_image!r}")
if pg_major:
    want_pg_target = "/var/lib/postgresql" if int(pg_major.group(1)) >= 18 else "/var/lib/postgresql/data"
    got_pg_target = volume_targets(pg).get("postgres_data")
    check(got_pg_target == want_pg_target,
          f"postgres_data must mount {want_pg_target} for {pg_image}, got {got_pg_target!r}")
check(volume_targets(services.get("redis", {})).get("redis_data") == "/data",
      "redis_data must mount /data")

redis_cmd = " ".join(str(c) for c in services.get("redis", {}).get("command", []))
check("--maxmemory" in redis_cmd, "redis must bound memory")

# Memory profile (docs/deployment/VPS_MEMORY_BUDGET_AR.md) must stay wired:
# soft heap limit, Argon2 gate and bounded pools on the API, and the
# smaller worker heap/pool override.
api_env = api.get("environment", {}) or {}
for key in ["GOMEMLIMIT", "GOGC", "AUTH_ARGON2_MAX_CONCURRENCY",
            "AUTH_ARGON2_MAX_QUEUE", "AUTH_ARGON2_WAIT_TIMEOUT",
            "DB_MAX_CONNS", "REDIS_POOL_SIZE"]:
    check(key in api_env, f"api environment missing memory profile {key}")
worker_env = worker.get("environment", {}) or {}
check("64MiB" in str(worker_env.get("GOMEMLIMIT", "")),
      "worker must override GOMEMLIMIT to the 64MiB budget")
check(str(worker_env.get("DB_MAX_CONNS", "")).endswith(":-5}"),
      "worker must override DB_MAX_CONNS to the 5-connection budget")

dockerfile = (here / "Dockerfile").read_text()
for needle in ["./cmd/api", "./cmd/worker", "./cmd/migrate", "USER almeaa", "HEALTHCHECK", "/health/ready"]:
    check(needle in dockerfile, f"Dockerfile missing {needle}")

# No committed secrets: passwords/secrets must come from ${...} interpolation.
raw = (here / "docker-compose.yml").read_text()
for line in raw.splitlines():
    if re.search(r"(PASSWORD|SECRET|TOKEN|API_KEY)\s*:", line) and "${" not in line:
        failures.append(f"possible literal secret: {line.strip()}")

env_example = (here / ".env.example").read_text()
for key in ["POSTGRES_PASSWORD", "WEB_ORIGIN", "CLASSROOM_PIN_SECRET"]:
    check(key in env_example, f".env.example missing {key}")

if failures:
    print("VPS bundle structural validation FAILED:")
    for failure in failures:
        print(" -", failure)
    sys.exit(1)
print(f"VPS bundle structural validation OK ({len(services)} services)")
