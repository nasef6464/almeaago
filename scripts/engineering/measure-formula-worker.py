#!/usr/bin/env python3
"""Measure an already-built local approval worker; no network or real content.

Example: python3 scripts/engineering/measure-formula-worker.py /tmp/formula-worker
CPU seconds are measured, not a claim of Render's effective throughput. The
0.1-CPU estimate is a simple CPU-time projection, not a quota/stress test.
"""
import argparse
import json
import signal
import threading
import resource
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIGEST = json.loads((ROOT / "internal/questionbank/validation/formula/provenance.json").read_text())["bundleSha256"]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("worker")
parser.add_argument("--duty-cycle-10pct", action="store_true",
                    help="SIGSTOP/SIGCONT local 10ms/90ms approximation, NOT cgroup or Render")
parser.add_argument("--repeats", type=int, choices=range(1, 21), default=4)
parser.add_argument("--case", action="append", help="Run only the named synthetic case(s)")
args = parser.parse_args()
WORKER = Path(args.worker).resolve()
if not WORKER.is_file():
    raise SystemExit("build the local formula-worker binary first")
ENV = {"GOMAXPROCS": "1", "GOMEMLIMIT": "32MiB", "GOTRACEBACK": "none"}

def repeat(expr):
    return (expr + " ") * 30

def distinct(start):
    return " ".join(r"$\almeaaLTR{\frac{x^2+" + str(i) + r"}{\sqrt{x+3}}}$" for i in range(start, start+30))

def matrix(i):
    rows = ["&".join(str(i+r*8+c) for c in range(8)) for r in range(8)]
    return r"$\begin{pmatrix}" + r"\\".join(rows) + r"\end{pmatrix}$"

CASES = {
    "single_bounded_matrix": {"text": matrix(1)},
    "single_native_rtl": {"text": r"$\sqrt{١٧}+\frac{٢}{٣}$"},
    "120_native_rtl": dict(text=repeat(r"$\frac{١}{٣}+\sqrt{١٧}$"), passage=repeat(r"$\frac{١}{٣}+\sqrt{١٧}$"),
                           explanation=repeat(r"$\vec{س}+\ddot{ص}$"), hint=repeat(r"$\frac{١}{٣}+\sqrt{١٧}$")),
    "mixed_science": {"text": r"$\almeaaLTR{\ce{2 H2 + O2 -> 2 H2O}}$ و $\almeaaLTR{\int_0^1 x^2 dx}$ و $\frac{١}{٣}$"},
    "120_repeated_ltr": dict(text=repeat(r"$\almeaaLTR{\frac{x^2+1}{\sqrt{x+3}}}$"),
                             passage=repeat(r"$\almeaaLTR{\int_0^1 x^2 dx}$"),
                             explanation=repeat(r"$\almeaaLTR{\ce{2 H2 + O2 -> 2 H2O}}$"),
                             hint=repeat(r"$\almeaaLTR{\begin{pmatrix}1&2\\3&4\end{pmatrix}}$")),
    "120_distinct_ltr": dict(text=distinct(1), passage=distinct(31), explanation=distinct(61), hint=distinct(91)),
}
def invoke(payload):
    data = json.dumps(payload, ensure_ascii=False).encode()
    if not args.duty_cycle_10pct:
        done = subprocess.run([str(WORKER)], input=data,
                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=ENV,
                              timeout=5, check=True)
        return done.stdout
    # Only a synthetic local child is controlled. Communicate in a thread to
    # avoid pipe-capacity deadlocks. The wall stop/start approximation includes
    # startup; it is not a scheduler/cgroup replica or proof of hosting SLA.
    proc = subprocess.Popen([str(WORKER)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, env=ENV)
    result = {}
    def collect():
        try:
            result["out"], _ = proc.communicate(data, timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.communicate()
            result["timeout"] = True
    thread = threading.Thread(target=collect)
    thread.start()
    try:
        while thread.is_alive():
            thread.join(0.01)
            if thread.is_alive() and proc.poll() is None:
                proc.send_signal(signal.SIGSTOP)
                thread.join(0.09)
                if proc.poll() is None:
                    proc.send_signal(signal.SIGCONT)
    finally:
        if proc.poll() is None:
            proc.kill()
        thread.join()
    if result.get("timeout"):
        raise subprocess.TimeoutExpired(str(WORKER), 5)
    if proc.returncode != 0:
        raise subprocess.CalledProcessError(proc.returncode, str(WORKER))
    return result["out"]

unknown = set(args.case or []) - CASES.keys()
if unknown:
    parser.error("unknown cases: " + ", ".join(sorted(unknown)))
had_timeout = False
print("mode:", "local duty-cycle approximation (not cgroup)" if args.duty_cycle_10pct else "CPU-time projection")
for name, data in CASES.items():
    if args.case and name not in args.case:
        continue
    measurements = []
    for _ in range(args.repeats):
        question = dict(pathCode="QDR", learnerPresentation={"mathDirection":"rtl"}, text="", passage="",
                        explanation="", hint="", solvingStrategy="", options=[], **{}) | data
        payload = dict(protocol=1, sourceDigest=DIGEST, revision=1, question=question)
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        started = time.monotonic()
        try:
            out = invoke(payload)
        except subprocess.TimeoutExpired:
            had_timeout = True
            measurements.append({"timeout": True, "wall_ms": round((time.monotonic()-started)*1000)})
            continue
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        decoded = json.loads(out)
        assert decoded == {"protocol":1,"sourceDigest":DIGEST,"revision":1,"warnings":[]}, name
        cpu = after.ru_utime + after.ru_stime - before.ru_utime - before.ru_stime
        measurements.append(dict(cpu_ms=round(cpu*1000), wall_ms=round((time.monotonic()-started)*1000),
                                 cumulative_peak_child_rss_KiB=after.ru_maxrss,
                                 projected_0_1cpu_ms=round(cpu*10000)))
    print(name, json.dumps(measurements))

if had_timeout:
    raise SystemExit(1)
