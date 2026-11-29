#!/usr/bin/env python3
"""Export real benchmark CSV data for the static ZenLink frontend.

Writes frontend/data/benchmarks.js (and an equivalent .json) from
results/benchmark.csv. The generated JS file assigns window.ZENLINK_DATA so
the dashboard also works when opened directly from disk, without a server.
"""

import argparse
import csv
import hashlib
import json
import statistics
import sys
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SCENARIOS = OrderedDict([
    ("loopback", {"loss_pct": 0, "delay_ms": 0, "jitter_ms": 0,
                  "duplicate_pct": 0, "description": "Direct loopback path"}),
    ("loss1", {"loss_pct": 1, "delay_ms": 0, "jitter_ms": 0,
               "duplicate_pct": 0, "description": "1% datagram loss"}),
    ("loss5", {"loss_pct": 5, "delay_ms": 0, "jitter_ms": 0,
               "duplicate_pct": 0, "description": "5% datagram loss"}),
    ("delay20", {"loss_pct": 0, "delay_ms": 20, "jitter_ms": 0,
                 "duplicate_pct": 0, "description": "20 ms one-way relay delay"}),
    ("mixed", {"loss_pct": 1, "delay_ms": 10, "jitter_ms": 2,
               "duplicate_pct": 0.5, "description": "Loss + delay + jitter + duplication"}),
])

NUMERIC_FIELDS = [
    "run", "file_size", "chunk_size", "mtu", "seed",
    "sender_duration_ms", "sender_mbps", "sender_cpu_user_ms",
    "sender_cpu_sys_ms", "sender_packets", "sender_acks",
    "retransmissions", "loss_events", "timeouts", "rtt_ms", "cwnd_bytes",
    "receiver_duration_ms", "receiver_mbps", "receiver_cpu_user_ms",
    "receiver_cpu_sys_ms", "receiver_packets", "duplicates", "acks_sent",
    "proxy_from_sender", "proxy_to_receiver", "proxy_dropped",
]


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def number(row, key):
    value = row.get(key, "")
    if value in ("", None):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def mean(values):
    values = [v for v in values if v is not None]
    return round(statistics.mean(values), 3) if values else None


def minimum(values):
    values = [v for v in values if v is not None]
    return round(min(values), 3) if values else None


def maximum(values):
    values = [v for v in values if v is not None]
    return round(max(values), 3) if values else None


def summarize(rows):
    groups = OrderedDict()
    for row in rows:
        key = (row["protocol"], row["scenario"])
        groups.setdefault(key, []).append(row)

    result = []
    for (protocol, scenario), group in groups.items():
        config = SCENARIOS.get(scenario, {})
        cpu = [(number(r, "sender_cpu_user_ms") or 0) +
               (number(r, "sender_cpu_sys_ms") or 0) for r in group]
        result.append({
            "protocol": protocol,
            "scenario": scenario,
            "runs": len(group),
            "verified": all(r.get("verified") == "yes" for r in group),
            "scenarioConfig": config,
            "senderMbps": {
                "mean": mean([number(r, "sender_mbps") for r in group]),
                "min": minimum([number(r, "sender_mbps") for r in group]),
                "max": maximum([number(r, "sender_mbps") for r in group]),
            },
            "receiverMbps": {
                "mean": mean([number(r, "receiver_mbps") for r in group]),
            },
            "durationMs": {
                "mean": mean([number(r, "sender_duration_ms") for r in group]),
                "min": minimum([number(r, "sender_duration_ms") for r in group]),
                "max": maximum([number(r, "sender_duration_ms") for r in group]),
            },
            "cpuMs": {"mean": mean(cpu)},
            "retransmissions": {
                "mean": mean([number(r, "retransmissions") for r in group]),
            },
            "lossEvents": {
                "mean": mean([number(r, "loss_events") for r in group]),
            },
            "timeouts": {"mean": mean([number(r, "timeouts") for r in group])},
            "rttMs": {"mean": mean([number(r, "rtt_ms") for r in group])},
            "cwndBytes": {"mean": mean([number(r, "cwnd_bytes") for r in group])},
            "proxyDropped": {
                "mean": mean([number(r, "proxy_dropped") for r in group]),
            },
        })
    return result


def export(csv_path, out_dir):
    if not csv_path.exists():
        print("missing CSV: " + str(csv_path), file=sys.stderr)
        return 2
    with open(csv_path, newline="", encoding="utf-8") as handle:
        raw_rows = list(csv.DictReader(handle))
    if not raw_rows:
        print("CSV has no rows: " + str(csv_path), file=sys.stderr)
        return 2

    rows = []
    for raw in raw_rows:
        row = dict(raw)
        for key in NUMERIC_FIELDS:
            row[key] = number(raw, key)
        rows.append(row)

    data = {
        "meta": {
            "generatedAt": "2026-11-29",
            "sourceCsv": str(csv_path.relative_to(ROOT)),
            "sourceSha256": sha256_file(csv_path),
            "rows": len(rows),
            "fileSize": rows[0]["file_size"],
            "chunkSize": rows[0]["chunk_size"],
            "mtu": rows[0]["mtu"],
            "verifiedRows": sum(1 for r in rows if r.get("verified") == "yes"),
            "scenarios": SCENARIOS,
            "notes": [
                "All values come from real process-to-process transfers.",
                "TCP impaired scenarios were skipped locally (macOS, no unprivileged netem).",
                "RTT is the final integer-millisecond estimate from each sender run.",
                "The mixed-path throughput collapse is a real known limitation.",
            ],
        },
        "rows": rows,
        "summary": summarize(rows),
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "benchmarks.json"
    js_path = out_dir / "benchmarks.js"
    payload = json.dumps(data, indent=2, sort_keys=False)
    json_path.write_text(payload + "\n", encoding="utf-8")
    js_path.write_text(
        "/* Generated by scripts/export_web_data.py from results/benchmark.csv. "
        "Do not edit by hand. */\nwindow.ZENLINK_DATA = " + payload + ";\n",
        encoding="utf-8",
    )
    print("wrote %s (%d rows)" % (js_path, len(rows)))
    print("wrote %s" % json_path)
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", default=str(ROOT / "results" / "benchmark.csv"))
    parser.add_argument("--out", default=str(ROOT / "frontend" / "data"))
    args = parser.parse_args(argv)
    return export(Path(args.csv), Path(args.out))


if __name__ == "__main__":
    sys.exit(main())
