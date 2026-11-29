# Benchmarking

All numbers in this document and in `results/benchmark.csv` were produced by
real transfers between the compiled binaries. No values are simulated,
estimated, or copied from prior runs.

## Environment

- macOS, Homebrew CMake and libsodium
- C++17 `RelWithDebInfo` build
- Loopback (`127.0.0.1`) for every local trial
- Python 3 userspace UDP relay for ZenLink impairment
- Linux/root `tc netem` script provided for kernel-level impairment; **not
  executed locally**

The relay is a real network path: datagrams are received on one socket,
delayed/dropped/duplicated/reordered, and sent from another. It is not a
mathematical model inside the transport.

## Payload and method

- Deterministic 10 MiB payload, seeded and stored at
  `benchmarks/data/payload_10485760.bin` (ignored by Git).
- SHA-256: `d31ccc31a45649e5df03096a6ac8a5e26eb3790fefb9d574176c14d05da04f25`.
- Three runs per protocol/scenario.
- Each side is a real process invoked with `--json --quiet`.
- The runner verifies output size and SHA-256 before calling a row verified.
- Sender and receiver durations, CPU times, packet counters, ACK counters,
  retransmissions, loss events, RTOs, final RTT, and final cwnd are read from
  the binaries' JSON output. Relay counters are read from its JSON file.

Command used for the committed CSV:

```sh
python3 scripts/benchmark.py --size 10485760 --runs 3 --timeout 300 \
    --results results/benchmark.csv
```

## Scenarios

| Name | Impairment |
| --- | --- |
| `loopback` | none |
| `loss1` | 1% datagram loss |
| `loss5` | 5% datagram loss |
| `delay20` | fixed 20 ms relay delay (about 40 ms RTT) |
| `mixed` | 1% loss + 10 ms delay + 2 ms jitter + 0.5% duplication, seed 7 |

The full scenario command matrix also includes `loss5`; the committed CSV
contains 15 data rows (12 ZenLink + 3 TCP). TCP impaired rows are skipped on
macOS because packet-level TCP impairment requires root/Linux. The C++ test
suite separately exercises seeded reorder on a 2 MiB transfer.

## Results

Means over three runs; "send" and "recv" are the binaries' reported
throughputs.

| Protocol / scenario | Send Mbit/s | Recv Mbit/s | Sender duration ms | Retrans | Loss events | RTOs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| zenlink / loopback | 557.9 | 558.9 | 150.3 | 0.0 | 0.0 | 0.0 |
| tcp / loopback | 2093.0 | 2103.6 | 39.7 | n/a | n/a | n/a |
| zenlink / loss1 | 337.4 | 338.7 | 283.7 | 104.0 | 103.0 | 0.3 |
| zenlink / delay20 | 62.3 | 64.4 | 1380.0 | 0.0 | 0.0 | 0.0 |
| zenlink / mixed | 1.1 | 1.1 | 74109.0 | 763.0 | 597.0 | 2.0 |

The `loss5` smoke trials were written only to `/tmp` and are **not** part of
the committed CSV, so they are excluded from all means and graphs.

CPU means from the committed CSV:

| Protocol / scenario | Sender CPU user ms | Sender CPU sys ms |
| --- | ---: | ---: |
| zenlink / loopback | 92.0 | 62.0 |
| tcp / loopback | 46.3 | 4.7 |
| zenlink / loss1 | 103.0 | 73.3 |
| zenlink / delay20 | 121.0 | 92.0 |
| zenlink / mixed | 265.7 | 295.3 |

## Graphs

Generated from `results/benchmark.csv` only:

- `graphs/throughput.png` — sender and receiver throughput by scenario
- `graphs/cpu.png` — sender CPU time per transfer
- `graphs/retransmissions.png` — ZenLink retransmissions and RTOs
- `graphs/duration.png` — sender duration distribution (verified rows only)

Regenerate:

```sh
python3 -m venv .venv
.venv/bin/pip install matplotlib
.venv/bin/python scripts/plot_results.py
```

The static dashboard in `frontend/` uses the same CSV. Run
`python3 scripts/export_web_data.py` to regenerate its `benchmarks.js` and
`benchmarks.json`; the page never contains hand-entered results.

## Interpretation

- On loopback, TCP is about 3.8x faster than ZenLink for this payload. ZenLink
  runs entirely in userspace and performs explicit serialization, CRC32,
  SHA-256, ACK-range bookkeeping, and JSON logging; the kernel TCP path is
  heavily optimized.
- 1% loss reduces ZenLink throughput to roughly 337 Mbit/s with about 104
  retransmissions. Loss is recovered without RTO in almost all runs.
- 20 ms fixed delay without loss produces no retransmissions but lowers
  throughput to about 62 Mbit/s. The cwnd ends at the 1 GiB cap, so the limit
  is delay/cwnd growth over a short transfer rather than disk I/O.
- The mixed path is a real weakness. Delayed datagrams satisfy the 3-packet
  loss threshold, NewReno halves cwnd repeatedly, and throughput settles near
  1.1 Mbit/s with about 763 retransmissions. Its duration is ~74 s for 10 MiB.
  A stricter time-threshold confirmation was tested but caused a long stall;
  it was reverted. Future work should add RACK-style reordering detection or
  a more conservative congestion response.
- All rows in the committed CSV have `verified=yes` and `sender_ok=yes`.

## CSV schema

Fields in `results/benchmark.csv`: timestamp, protocol, scenario, run,
file_size, chunk_size, mtu, seed, sender_ok, sender_duration_ms, sender_mbps,
sender_cpu_user_ms, sender_cpu_sys_ms, sender_packets, sender_acks,
retransmissions, loss_events, timeouts, rtt_ms, cwnd_bytes, receiver_ok,
receiver_duration_ms, receiver_mbps, receiver_cpu_user_ms,
receiver_cpu_sys_ms, receiver_packets, duplicates, acks_sent, verified, error,
proxy_from_sender, proxy_to_receiver, proxy_dropped.

Use `python3 scripts/benchmark.py --summary-only` to reprint the grouped table
without rerunning transfers.

## Linux netem

```sh
sudo ./scripts/netem.sh apply lo --loss 1%
sudo ./scripts/netem.sh apply lo --delay 20ms --jitter 3ms --reorder 2%
sudo ./scripts/netem.sh clear lo
```

The script requires Linux, root, and `iproute2`. It was not executed in this
macOS workspace. Results produced with it must be stored in a separate CSV and
labelled with the host, interface, kernel, and netem parameters.
