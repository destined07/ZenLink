#!/usr/bin/env python3
"""Real, reproducible benchmarks for ZenLink and the TCP baseline.

Every row in the CSV comes from an actual transfer of the same generated file
between real processes. The receiver verifies SHA-256 before a row is written.
On macOS, lossy/delayed ZenLink runs go through scripts/impair_proxy.py; the
TCP baseline is loopback-only here because packet-level impairment of TCP
requires root (use scripts/netem.sh in a Linux VM for the full matrix).

Example:
    python3 scripts/benchmark.py --size 52428800 --runs 5
"""

import argparse
import csv
import hashlib
import json
import os
import random
import shutil
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SCENARIOS = {
    "loopback": {},
    "loss1": {"loss": 0.01},
    "loss5": {"loss": 0.05},
    "delay20": {"delay_ms": 20.0},
    "mixed": {
        "loss": 0.01,
        "delay_ms": 10.0,
        "jitter_ms": 2.0,
        "duplicate": 0.005,
        "seed": 7,
    },
}

FIELDS = [
    "timestamp", "protocol", "scenario", "run", "file_size", "chunk_size",
    "mtu", "seed", "sender_ok", "sender_duration_ms", "sender_mbps",
    "sender_cpu_user_ms", "sender_cpu_sys_ms", "sender_packets",
    "sender_acks", "retransmissions", "loss_events", "timeouts", "rtt_ms",
    "cwnd_bytes", "receiver_ok", "receiver_duration_ms", "receiver_mbps",
    "receiver_cpu_user_ms", "receiver_cpu_sys_ms", "receiver_packets",
    "duplicates", "acks_sent", "verified", "error", "proxy_from_sender",
    "proxy_to_receiver", "proxy_dropped",
]


def free_port():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def ensure_payload(size, seed):
    data_dir = ROOT / "benchmarks" / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    path = data_dir / ("payload_%d.bin" % size)
    if path.exists() and path.stat().st_size == size:
        return path
    rng = random.Random(seed)
    remaining = size
    with open(path, "wb") as handle:
        block = bytearray(1 << 20)
        while remaining:
            for i in range(len(block)):
                block[i] = rng.getrandbits(8)
            take = min(len(block), remaining)
            handle.write(block[:take])
            remaining -= take
    return path


def last_json(text, label):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError("no JSON output from " + label)
    return json.loads(lines[-1])


def read_json_file(path):
    if not path or not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def terminate(proc, timeout=5):
    if proc is None or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=timeout)


def common_row(args, scenario, run, seed, size):
    return {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "protocol": "",
        "scenario": scenario,
        "run": run,
        "file_size": size,
        "chunk_size": args.chunk_size,
        "mtu": args.mtu,
        "seed": seed,
        "verified": "",
    }


def verify(payload, received, row):
    if not os.path.exists(received):
        row["verified"] = "no"
        row["error"] = (row.get("error", "") + " missing output").strip()
        return
    match = (os.path.getsize(received) == os.path.getsize(payload) and
             sha256_file(payload) == sha256_file(received))
    row["verified"] = "yes" if match else "no"
    if not match:
        row["error"] = (row.get("error", "") + " hash mismatch").strip()


def zenlink_run(args, payload, size, scenario, run, binaries):
    seed = SCENARIOS[scenario].get("seed", args.seed + run)
    row = common_row(args, scenario, run, seed, size)
    row["protocol"] = "zenlink"

    output = Path(tempfile.mkdtemp(prefix="zl_bench_", dir=str(ROOT / "results")))
    port = free_port()
    recv_cmd = [
        binaries["recv"], "--port", str(port), "--bind", "127.0.0.1",
        "--output", str(output), "--json", "--quiet", "--overwrite",
        "--mtu", str(args.mtu),
    ]
    receiver = subprocess.Popen(
        recv_cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True
    )
    proxy = None
    proxy_stats_path = output / "proxy_stats.json"
    target_port = port
    try:
        time.sleep(0.3)
        if scenario != "loopback":
            proxy_port = free_port()
            proxy_cmd = [
                sys.executable, str(ROOT / "scripts" / "impair_proxy.py"),
                "--listen-port", str(proxy_port), "--target-port", str(port),
                "--stats", str(proxy_stats_path), "--seed", str(seed),
            ]
            for key, flag in (
                ("loss", "--loss"), ("duplicate", "--duplicate"),
                ("reorder", "--reorder"), ("delay_ms", "--delay-ms"),
                ("jitter_ms", "--jitter-ms"),
            ):
                if key in SCENARIOS[scenario]:
                    proxy_cmd += [flag, str(SCENARIOS[scenario][key])]
            proxy = subprocess.Popen(
                proxy_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                text=True,
            )
            target_port = proxy_port
            time.sleep(0.3)

        send_cmd = [
            binaries["send"], "--host", "127.0.0.1", "--port", str(target_port),
            "--file", str(payload), "--chunk-size", str(args.chunk_size),
            "--mtu", str(args.mtu), "--json", "--quiet",
        ]
        send_proc = subprocess.run(
            send_cmd, capture_output=True, text=True, timeout=args.timeout
        )
        recv_out, recv_err = receiver.communicate(timeout=args.timeout)
        sender = last_json(send_proc.stdout, "sender")
        receiver_json = last_json(recv_out, "receiver")
    except Exception as exc:  # keep the experiment honest: record the failure
        row["error"] = str(exc)
        sender = {}
        receiver_json = {}
    finally:
        terminate(proxy)
        terminate(receiver)

    row["sender_ok"] = "yes" if sender.get("status") == "ok" else "no"
    row["receiver_ok"] = "yes" if receiver_json.get("status") == "ok" else "no"
    row["error"] = (sender.get("error") or receiver_json.get("error") or row.get("error") or "")
    for json_key, csv_key in (
        ("duration_ms", "sender_duration_ms"),
        ("throughput_mbps", "sender_mbps"),
        ("cpu_user_ms", "sender_cpu_user_ms"),
        ("cpu_sys_ms", "sender_cpu_sys_ms"),
        ("packets_sent", "sender_packets"),
        ("packets_acked", "sender_acks"),
        ("retransmissions", "retransmissions"),
        ("loss_events", "loss_events"),
        ("timeouts", "timeouts"),
        ("rtt_ms", "rtt_ms"),
        ("cwnd_bytes", "cwnd_bytes"),
    ):
        row[csv_key] = sender.get(json_key, "")
    for json_key, csv_key in (
        ("duration_ms", "receiver_duration_ms"),
        ("throughput_mbps", "receiver_mbps"),
        ("cpu_user_ms", "receiver_cpu_user_ms"),
        ("cpu_sys_ms", "receiver_cpu_sys_ms"),
        ("packets_received", "receiver_packets"),
        ("duplicates", "duplicates"),
        ("acks_sent", "acks_sent"),
    ):
        row[csv_key] = receiver_json.get(json_key, "")

    proxy_stats = read_json_file(proxy_stats_path)
    row["proxy_from_sender"] = proxy_stats.get("from_sender", "")
    row["proxy_to_receiver"] = proxy_stats.get("to_receiver", "")
    row["proxy_dropped"] = proxy_stats.get("dropped", "")

    received = output / Path(payload).name
    verify(payload, received, row)
    shutil.rmtree(output, ignore_errors=True)
    return row


def tcp_run(args, payload, size, run, binaries):
    row = common_row(args, "loopback", run, args.seed + run, size)
    row["protocol"] = "tcp"
    output = Path(tempfile.mkdtemp(prefix="zl_tcp_bench_", dir=str(ROOT / "results")))
    port = free_port()
    receiver = subprocess.Popen(
        [binaries["tcp_recv"], "--port", str(port), "--bind", "127.0.0.1",
         "--output", str(output), "--json", "--quiet"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    try:
        time.sleep(0.3)
        send_proc = subprocess.run(
            [binaries["tcp_send"], "--host", "127.0.0.1", "--port", str(port),
             "--file", str(payload), "--json", "--quiet"],
            capture_output=True, text=True, timeout=args.timeout,
        )
        recv_out, recv_err = receiver.communicate(timeout=args.timeout)
        sender = last_json(send_proc.stdout, "tcp sender")
        receiver_json = last_json(recv_out, "tcp receiver")
    finally:
        terminate(receiver)

    row["sender_ok"] = "yes" if sender.get("status") == "ok" else "no"
    row["receiver_ok"] = "yes" if receiver_json.get("status") == "ok" else "no"
    row["error"] = sender.get("error") or receiver_json.get("error") or ""
    for json_key, csv_key in (
        ("duration_ms", "sender_duration_ms"),
        ("throughput_mbps", "sender_mbps"),
        ("cpu_user_ms", "sender_cpu_user_ms"),
        ("cpu_sys_ms", "sender_cpu_sys_ms"),
    ):
        row[csv_key] = sender.get(json_key, "")
    for json_key, csv_key in (
        ("duration_ms", "receiver_duration_ms"),
        ("throughput_mbps", "receiver_mbps"),
        ("cpu_user_ms", "receiver_cpu_user_ms"),
        ("cpu_sys_ms", "receiver_cpu_sys_ms"),
    ):
        row[csv_key] = receiver_json.get(json_key, "")
    received = output / Path(payload).name
    verify(payload, received, row)
    shutil.rmtree(output, ignore_errors=True)
    return row


def parse_args(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dir", default=str(ROOT / "build"))
    parser.add_argument("--size", type=int, default=50 * 1024 * 1024)
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--chunk-size", type=int, default=64 * 1024)
    parser.add_argument("--mtu", type=int, default=1200)
    parser.add_argument("--seed", type=int, default=20261129)
    parser.add_argument("--timeout", type=int, default=120)
    parser.add_argument("--scenarios", default="loopback,loss1,delay20,mixed")
    parser.add_argument("--protocols", default="zenlink,tcp")
    parser.add_argument("--results", default=str(ROOT / "results" / "benchmark.csv"))
    parser.add_argument("--summary-only", action="store_true",
                        help="print the summary table from an existing CSV and exit")
    return parser.parse_args(argv)


def print_summary(rows):
    groups = {}
    for row in rows:
        groups.setdefault((row["protocol"], row["scenario"]), []).append(row)
    print("\n%-10s %-10s %10s %10s %8s %8s" % (
        "protocol", "scenario", "send Mbps", "recv Mbps", "retrans", "verified"))
    for key, group in groups.items():
        values = [float(r["sender_mbps"]) for r in group if r.get("sender_mbps") not in ("", None)]
        recv = [float(r["receiver_mbps"]) for r in group if r.get("receiver_mbps") not in ("", None)]
        retrans = [int(float(r["retransmissions"])) for r in group
                   if r.get("retransmissions") not in ("", None)]
        print("%-10s %-10s %10.1f %10.1f %8.1f %8s" % (
            key[0], key[1],
            statistics.mean(values) if values else 0,
            statistics.mean(recv) if recv else 0,
            statistics.mean(retrans) if retrans else 0,
            "yes" if all(r["verified"] == "yes" for r in group) else "NO"))
    return rows


def main(argv=None):
    args = parse_args(argv)
    if args.summary_only:
        with open(args.results, newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
        if not rows:
            print("no rows in " + args.results, file=sys.stderr)
            return 2
        print_summary(rows)
        return 0 if all(r["verified"] == "yes" and r["sender_ok"] == "yes"
                        for r in rows) else 1

    build = Path(args.build_dir)
    binaries = {
        "send": str(build / "zenlink-send"),
        "recv": str(build / "zenlink-recv"),
        "tcp_send": str(build / "zenlink-tcp-send"),
        "tcp_recv": str(build / "zenlink-tcp-recv"),
    }
    for name, path in binaries.items():
        if not os.path.exists(path):
            print("missing binary %s: %s" % (name, path), file=sys.stderr)
            return 2

    scenarios = [s.strip() for s in args.scenarios.split(",") if s.strip()]
    protocols = [p.strip() for p in args.protocols.split(",") if p.strip()]
    for scenario in scenarios:
        if scenario not in SCENARIOS:
            print("unknown scenario: " + scenario, file=sys.stderr)
            return 2

    payload = ensure_payload(args.size, args.seed)
    print("payload: %s (%d bytes, sha256 %s)" % (
        payload, payload.stat().st_size, sha256_file(payload)))

    results_path = Path(args.results)
    results_path.parent.mkdir(parents=True, exist_ok=True)
    new_file = not results_path.exists()
    rows = []
    with open(results_path, "a", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS)
        if new_file:
            writer.writeheader()
        for scenario in scenarios:
            for protocol in protocols:
                if protocol == "tcp" and scenario != "loopback":
                    print("skipping TCP/%s: no unprivileged packet impairment on macOS" % scenario)
                    continue
                for run in range(1, args.runs + 1):
                    print("running %s/%s %d/%s ... " % (protocol, scenario, run, args.runs), end="", flush=True)
                    if protocol == "zenlink":
                        row = zenlink_run(args, payload, payload.stat().st_size,
                                          scenario, run, binaries)
                    elif protocol == "tcp":
                        row = tcp_run(args, payload, payload.stat().st_size,
                                      run, binaries)
                    else:
                        print("unknown protocol: " + protocol, file=sys.stderr)
                        return 2
                    writer.writerow(row)
                    handle.flush()
                    rows.append(row)
                    print("%s sender=%s Mbps verified=%s" % (
                        "ok" if row["sender_ok"] == "yes" else "FAIL",
                        row["sender_mbps"], row["verified"]))

    print_summary(rows)
    print("\nCSV: %s" % results_path)
    return 0 if all(r["verified"] == "yes" and r["sender_ok"] == "yes" for r in rows) else 1


if __name__ == "__main__":
    sys.exit(main())
