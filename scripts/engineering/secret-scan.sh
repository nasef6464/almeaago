#!/usr/bin/env bash
# Scan only an immutable, tracked Git snapshot. No runtime environment, history,
# production data or raw secret matches are ever printed or sent to a scanner.
set -euo pipefail
repo=$(git rev-parse --show-toplevel)
cd "$repo"
ref=${1:-HEAD}
if [[ "$ref" != HEAD && ! "$ref" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Expected HEAD or a local Git tree/commit SHA." >&2; exit 2
fi
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
mkdir "$scratch/source"
git archive "$ref" | tar -xf - -C "$scratch/source"
version=8.30.1
binary=${ALMEAA_GITLEAKS_BIN:-}
if [[ -z "$binary" ]]; then
  if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
    echo "Use an independently verified Gitleaks $version binary for this platform." >&2; exit 2
  fi
  archive="gitleaks_${version}_linux_x64.tar.gz"
  curl --fail --location --silent --show-error --retry 2 --max-time 90 \
    "https://github.com/gitleaks/gitleaks/releases/download/v${version}/$archive" -o "$scratch/$archive"
  (cd "$scratch"; printf '%s  %s\n' '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb' "$archive" | sha256sum -c -)
  tar -xzf "$scratch/$archive" -C "$scratch" gitleaks
  binary="$scratch/gitleaks"
fi
if [[ "$("$binary" version | tail -1)" != "$version" ]]; then
  echo "Gitleaks version mismatch; expected $version." >&2; exit 2
fi
if [[ ! -f "$scratch/source/.gitleaks.toml" ]]; then
  echo "Missing reviewed tracked-source scan configuration." >&2; exit 2
fi
if "$binary" dir "$scratch/source" --config "$scratch/source/.gitleaks.toml" --redact=100 --no-banner --log-level=error \
    --exit-code=23 --report-format=json --report-path="$scratch/findings.json" > "$scratch/scan.log" 2>&1; then
  echo "Tracked-source secret scan: PASS (no remaining candidates under reviewed rules; history not scanned)."
else
  rc=$?
  if [[ "$rc" == 23 && -f "$scratch/findings.json" ]]; then
    python3 - "$scratch/findings.json" "$scratch/source" <<'PY'
import json, pathlib, sys
findings=json.loads(pathlib.Path(sys.argv[1]).read_text())
root=pathlib.Path(sys.argv[2])
print(f"Tracked-source secret scan: {len(findings)} candidate(s).")
for finding in findings:
    path=pathlib.Path(finding.get("File",""))
    try: path=path.relative_to(root)
    except ValueError: pass
    # Emit metadata only. Never emit Match, Secret, line contents or URLs.
    # JSON escaping protects CI logs against unexpected control characters.
    print(json.dumps({"path":str(path),"line":finding.get("StartLine"),"rule":finding.get("RuleID")}))
PY
    exit 23
  fi
  echo "Tracked-source secret scan failed to execute; no scanner output exposed (exit $rc)." >&2
  exit 2
fi
