# ZenLink progress

Last updated: 2026-11-29

Environment: macOS (Homebrew CMake and libsodium), C++17, POSIX UDP sockets.
Linux `tc netem` is not executable here because it requires Linux and root;
the script is shipped but remains locally untested.

## Milestones

| Milestone | Status | Notes |
| --- | --- | --- |
| CMake project, constants, byte helpers, CRC32, SHA-256, logging, clocks | Done | Clean `RelWithDebInfo` build. |
| Explicit packet serialization, validation, wire-format tables | Done | 40-byte header; big-endian; CRC32 trailer. |
| Metadata, safe filenames, resume bitmap and atomic sidecar | Done | Transfer ID excludes MTU; sidecar checksummed. |
| UDP socket, sender/receiver session state machines | Done | macOS `disconnectx()` used for peer filter removal. |
| Reliability: selective ACK, loss thresholds, RTO/Karn, flow control, NewReno | Done | Time threshold also accounts for RTT variance. |
| Streaming I/O, checkpointing, SHA-256 verification | Done | Checkpoint every 2 s or 16 MiB. |
| Four CLIs + JSON/JSONL tracing + TCP baseline | Done | Receiver timing starts at `accept`/HELLO acceptance. |
| Unit/integration/CLI test suite | Done | 44 C++ tests + `zenlink_cli`; `ctest` passes 2/2. |
| Benchmark automation, real CSV, graphs | Done | 15 verified rows; 4 PNGs from CSV only. |
| Documentation | Done | README, protocol, architecture, decisions, benchmarking. |
| ASan/UBSan build and test run | Done | Found and fixed a test-macro use-after-scope; clean after fix. LeakSanitizer unsupported on macOS; address/UB checks enabled. |
| Initial git commit | Done | Full source, tests, real results, graphs, and documentation (3eb3dd7). |
| Static benchmark frontend | Done | `frontend/` HTML/CSS/vanilla JS + Chart.js, driven by CSV export; no build step or backend. |

## Verified test state

- `./build/tests/zenlink_tests`: **44 passed, 0 failed**
- `ctest --test-dir build --output-on-failure`: **2/2 passed**
  (`zenlink_tests`, `zenlink_cli`)
- `build-asan` with `-DZENLINK_SANITIZE=ON`: **44 passed, 0 failed** and
  `ctest --test-dir build-asan`: **2/2 passed**; no ASan/UBSan findings after
  fixing the comparison macros in `tests/test_framework.hpp`.
- Real CLI transfers were verified byte-for-byte at multiple sizes (3, 5, 20
  and 50 MiB) before the benchmark matrix was added.
- The lossy/reordered integration test uses a seeded userspace relay and
  asserts successful SHA-256 verification with retransmissions > 0.

## Real benchmark summary

File: `results/benchmark.csv` (10 MiB payload, 3 runs per scenario, SHA-256
verified on every row). Graphs: `graphs/*.png`.

| Protocol / scenario | Sender Mbit/s (mean) | Receiver Mbit/s (mean) | Retransmissions (mean) |
| --- | ---: | ---: | ---: |
| zenlink / loopback | 557.9 | 558.9 | 0.0 |
| tcp / loopback | 2093.0 | 2103.6 | n/a |
| zenlink / loss1 | 337.4 | 338.7 | 104.0 |
| zenlink / delay20 | 62.3 | 64.4 | 0.0 |
| zenlink / mixed | 1.1 | 1.1 | 763.0 |

No TCP impaired rows were fabricated. All numbers above were produced by
`scripts/benchmark.py` from real process-to-process transfers.

## Known limitations

- The mixed path (1% loss + 10 ms delay + 2 ms jitter + 0.5% duplication)
  collapses to about 1.1 Mbit/s. Delayed datagrams satisfy the packet-count
  loss threshold, causing repeated NewReno window reductions. This is real and
  is documented in `docs/benchmarking.md` rather than hidden.
- A connected UDP socket filters datagrams from other peers. BUSY is tested
  for a new session from the active peer; a second sender with a different
  source endpoint cannot be reached in that configuration on macOS.
- There is no encryption or cryptographic authentication. CRC32 detects
  corruption quickly; SHA-256 verifies the final file.
- macOS does not permit unprivileged `dnctl`/netem, so local impairment uses
  the userspace relay. `scripts/netem.sh` is Linux/root-only and untested
  locally.
