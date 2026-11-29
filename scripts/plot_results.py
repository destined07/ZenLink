#!/usr/bin/env python3
"""Generate graphs from the real CSV produced by benchmark.py."""

import argparse
import csv
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(path):
    with open(path, newline="", encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    if not rows:
        raise ValueError("CSV has no data rows")
    return rows


def number(row, key):
    try:
        return float(row.get(key, ""))
    except (TypeError, ValueError):
        return None


def mean(values):
    values = [v for v in values if v is not None]
    return statistics.mean(values) if values else 0.0


def grouped(rows, keys=("protocol", "scenario")):
    result = defaultdict(list)
    for row in rows:
        result[tuple(row[k] for k in keys)].append(row)
    return result


def make_graphs(rows, outdir):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    outdir.mkdir(parents=True, exist_ok=True)
    groups = grouped(rows)
    labels = ["%s/%s" % key for key in groups]
    send = [mean([number(r, "sender_mbps") for r in g]) for g in groups.values()]
    recv = [mean([number(r, "receiver_mbps") for r in g]) for g in groups.values()]
    cpu = [mean([(number(r, "sender_cpu_user_ms") or 0) +
                 (number(r, "sender_cpu_sys_ms") or 0) for r in g])
           for g in groups.values()]
    retrans = [mean([number(r, "retransmissions") for r in g])
               for g in groups.values()]

    fig, ax = plt.subplots(figsize=(9, 5))
    x = range(len(labels))
    width = 0.38
    ax.bar([i - width / 2 for i in x], send, width, label="sender", color="#3b6ea8")
    ax.bar([i + width / 2 for i in x], recv, width, label="receiver", color="#8fb3d9")
    for i, value in enumerate(send):
        ax.text(i - width / 2, value, "%.0f" % value, ha="center", va="bottom", fontsize=8)
    ax.set_xticks(list(x))
    ax.set_xticklabels(labels, rotation=20, ha="right")
    ax.set_ylabel("throughput (Mbit/s)")
    ax.set_title("ZenLink / TCP throughput by scenario (real transfers)")
    ax.legend()
    ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    fig.savefig(outdir / "throughput.png", dpi=160)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(9, 5))
    ax.bar(range(len(labels)), cpu, color="#5b8c5a")
    ax.set_xticks(list(x))
    ax.set_xticklabels(labels, rotation=20, ha="right")
    ax.set_ylabel("sender CPU (ms, user + sys)")
    ax.set_title("Sender CPU time per transfer")
    ax.grid(axis="y", alpha=0.3)
    fig.tight_layout()
    fig.savefig(outdir / "cpu.png", dpi=160)
    plt.close(fig)

    zenlink_groups = {k: v for k, v in groups.items() if k[0] == "zenlink"}
    if zenlink_groups:
        names = ["%s" % k[1] for k in zenlink_groups]
        values = [mean([number(r, "retransmissions") for r in g])
                  for g in zenlink_groups.values()]
        timeouts = [mean([number(r, "timeouts") for r in g])
                    for g in zenlink_groups.values()]
        fig, ax = plt.subplots(figsize=(8, 5))
        xz = range(len(names))
        ax.bar([i - 0.19 for i in xz], values, 0.38, label="retransmissions", color="#c46b53")
        ax.bar([i + 0.19 for i in xz], timeouts, 0.38, label="RTOs", color="#e0b19f")
        ax.set_xticks(list(xz))
        ax.set_xticklabels(names, rotation=20, ha="right")
        ax.set_ylabel("count per transfer")
        ax.set_title("ZenLink loss recovery")
        ax.legend()
        ax.grid(axis="y", alpha=0.3)
        fig.tight_layout()
        fig.savefig(outdir / "retransmissions.png", dpi=160)
        plt.close(fig)

    verified = [r for r in rows if r.get("verified") == "yes"]
    if verified:
        data = [list(filter(lambda v: v is not None,
                            [number(r, "sender_duration_ms") for r in g]))
                for g in groups.values()]
        fig, ax = plt.subplots(figsize=(9, 5))
        try:
            ax.boxplot(data, tick_labels=labels, showfliers=False)
        except TypeError:  # matplotlib < 3.9
            ax.boxplot(data, labels=labels, showfliers=False)
        ax.set_xticklabels(labels, rotation=20, ha="right")
        ax.set_ylabel("sender duration (ms)")
        ax.set_title("Transfer time distribution (SHA-256 verified rows only)")
        ax.grid(axis="y", alpha=0.3)
        fig.tight_layout()
        fig.savefig(outdir / "duration.png", dpi=160)
        plt.close(fig)

    return outdir


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", default=str(ROOT / "results" / "benchmark.csv"))
    parser.add_argument("--out", default=str(ROOT / "graphs"))
    args = parser.parse_args(argv)

    try:
        rows = load(args.csv)
    except (OSError, ValueError) as exc:
        print("cannot plot %s: %s" % (args.csv, exc), file=sys.stderr)
        return 2
    outdir = make_graphs(rows, Path(args.out))
    for path in sorted(outdir.glob("*.png")):
        print(path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
