# ZenLink

**Your files keep moving. Even when your network doesn't.**

[Repository](https://github.com/destined07/ZenLink) · [Live demo](https://zenlink-28go.onrender.com) · [Startup guide](STARTUP.md) · [Deployment guide](DEPLOYMENT.md) · [Final integration report](FINAL_REPORT.md)

ZenLink is a reliable file-transfer system built from the wire up: a from-scratch
C++17 UDP transport engine, a loopback-only FastAPI control plane that supervises
the real binaries, and a React/TypeScript web experience that visualises live
engine telemetry. It is a teaching and prototyping project, not a production
transport replacement. Every transfer and performance number shown in the UI comes
from a running process or a committed artifact — never from a mock.

<p align="center">
  <video src="web/public/zenlink-promo.mp4" poster="web/public/shots/workspace-live.png" controls muted loop playsinline width="100%"></video>
</p>

<p align="center"><sub><a href="web/public/zenlink-promo.mp4">Watch the 33-second ZenLink film (MP4)</a></sub></p>

## Engineering highlights

- **Protocol from scratch (C++17):** session handshake, framed packets with CRC,
  selective ACK ranges, RTT estimation, loss detection, New Reno congestion
  control, bounded chunk maps, resumable `.part` checkpoints, and SHA-256
  verification.
- **Real telemetry:** flushed NDJSON `listening`, `progress`, `chunkmap` and
  `result` events, bounded trace files, cooperative SIGINT/SIGTERM cancellation,
  and structured `--json` summaries for both UDP roles.
- **Control plane (FastAPI):** uploads/downloads, process supervision, Server-Sent
  Events, per-launch auth tokens, Host/Origin validation, and direct-child path
  confinement — all restricted to loopback.
- **Frontend (React + TypeScript + Tailwind):** a product site with two
  scroll-driven canvas effects, plus an engineering workspace that hides any
  metric the engine has not actually reported.
- **Verification culture:** 54 C++ unit tests, a CLI regression suite, an
  ASan/UBSan build, 8 API integration tests, and a Chrome script covering desktop
  and 390 px mobile layouts with real end-to-end transfers.

## Status snapshot

Legend: **Completed** = implemented and verified in the final pass · **Partial** =
implemented with a documented constraint · **Unverified** = not exercised in the
final pass; no claim is made.

| Area | Status | Evidence |
| --- | --- | --- |
| C++ engine, CLI, resume, trace, SHA-256 | Completed | 54 unit tests, CTest CLI suite, ASan/UBSan CTest |
| NDJSON telemetry and cooperative cancellation | Completed | CLI cancel/NDJSON regressions, API cancel test |
| FastAPI control plane, SSE, security | Completed | 8 API integration tests |
| Product website and engineering workspace | Completed | `npm run typecheck`, `npm run build`, Chrome verification |
| Local receiver and remote sender-only jobs | Completed | API tests and browser start/stop verification |
| Benchmark and trace explorers | Completed | Committed snapshot with source hash, real trace reads |
| Static `frontend/` dashboard | Completed (preserved) | Existing generated data and source untouched |
| Full default benchmark matrix rerun after UI work | Unverified | Fixed command preserved; only the bounded API benchmark exercised |
| Cross-device / non-loopback deployment | Unverified / out of scope | API and receiver bind only to `127.0.0.1` |

## Architecture

```text
 Browser (React + TypeScript)          FastAPI control plane             C++17 engine
 ───────────────────────────          ─────────────────────            ─────────────
 /                  public site       REST + SSE + token auth           zenlink-send
 /engineering/*     workspace         process / job supervision         zenlink-recv
        │                                     │                         TCP baselines
        └────── HTTP / SSE ────────────────────┘                              │
                                               └── subprocess ───────────────┘
                                                   NDJSON ─▶ api/runtime traces
```

The transport logic lives only in C++. Python orchestrates processes and serves
data; JavaScript renders it. The API refuses non-loopback bind addresses, and a
fresh token is printed on every launch.

## Web product

### Public website (`/#/`)

The default route keeps the ZenLink identity and tagline. It contains the hero,
a scroll-driven 3D frame reel, the problem section, a scroll-driven six-scene
how-it-works animation, features, technology, engineering transparency, setup
discoverability, a final call to action, and a footer. Navigation has the logo,
Product, How It Works, Technology, Documentation, Get ZenLink, a GitHub link, and
the primary **Engineering Lab** action.

Both scroll effects are labelled as protocol illustrations, not live packet
captures. They use real rendered frames and canvas drawing rather than invented
progress values, transfer counters, testimonials, dates, or performance claims.
Live numbers stay in the Engineering workspace and come only from the engine.

### Engineering workspace (`/#/engineering`)

| Route | Tool |
| --- | --- |
| `/engineering` | Live transfer workspace, job history, setup guide, truthfulness rules |
| `/engineering/benchmarks` | Fixed live benchmark configuration, committed CSV snapshot with source hash, real errors/timeouts |
| `/engineering/traces` | Real NDJSON trace files and bounded event reading |
| `/engineering/protocol` | Protocol-derived header fields, packet types, state machine, mechanisms, and limits |

The live workspace polls `/api/transfers` and `/api/receivers`, then replays each
job's real SSE event history. Progress, throughput, phase, bound port, packet and
ACK counters, loss/retransmission counters, chunk-map ranges, integrity state and
the event timeline are shown only when the underlying field is present in an
observed event. Missing fields hide their panels; zero is displayed only when the
engine reported zero. Stream state is labelled separately from engine state, and
a disconnected stream is never presented as live.

Default sends use a managed loopback receiver and report SHA-256 verification
only when source and received digests match. A remote destination is a sender-only
job whose integrity is explicitly not checked locally. Transfer history is
process-local and is lost when the API restarts. Receivers started through the API
bind only to `127.0.0.1`.

The Engineering workspace also has a **Send a file from this page** panel: it
uploads a chosen file through the API, starts a real ZenLink or TCP baseline job,
polls the engine result, offers the verified download, and links to the GitHub
source and local setup guide. It is a real transfer control, not a mock. The
setup section links to this repository and provides copyable prerequisites,
clone, build, test, API, frontend and start commands. The protocol explorer is a
reference model derived from the C++ protocol data; it does not claim to capture
packets. No workspace view contains simulated transfer telemetry or benchmark data.

Design: Tailwind CSS, Recharts, Host Grotesk (display), Instrument Sans (body) and
JetBrains Mono (data/code). The monochrome `#fcfcfd` / `#141314` palette uses
`#2563eb` only for active/primary accents. Controls have labels and visible focus,
state changes are announced through live regions, progress bars expose text
values, and the stylesheet honours `prefers-reduced-motion`. Desktop and 390 px
mobile layouts are checked for horizontal overflow.

## C++ transport engine

Transport is C++17 throughout; no transport logic was moved into Python or
JavaScript.

| Binary | Purpose |
| --- | --- |
| `build/zenlink-send` | UDP sender |
| `build/zenlink-recv` | UDP receiver |
| `build/zenlink-tcp-send` / `build/zenlink-tcp-recv` | TCP comparison baseline; receiver accepts `--bind ADDRESS`, API/benchmarks force `127.0.0.1` |

```sh
mkdir -p received
./build/zenlink-recv --port 19000 --output received
./build/zenlink-send --host 127.0.0.1 --port 19000 --file /path/to/file.bin
```

Resume is automatic when a valid `.part` plus checksummed sidecar matches the
transfer identity; `--overwrite` on the receiver discards stale files. `--json`
still emits one final object on stdout with the original key set. Senders report
`protocol, role, status, file_size, bytes, bytes_resumed, duration_ms,
throughput_mbps, packets_sent, packets_acked, retransmissions, loss_events,
timeouts, rtt_ms, cwnd_bytes, cpu_user_ms, cpu_sys_ms, error`; receivers add
`chunks_resumed, packets_received, duplicates, acks_sent, bound_port`.

### Live telemetry

```sh
./build/zenlink-recv --port 19000 --output received \
  --progress-ndjson --stats-interval-ms 250 --trace trace-recv.jsonl
./build/zenlink-send --host 127.0.0.1 --port 19000 --file file.bin \
  --progress-ndjson --stats-interval-ms 250 --trace trace-send.jsonl
```

- `--progress-ndjson` streams flushed one-line JSON events; `--stats-interval-ms`
  defaults to `250` (`0` disables periodic events, initial/terminal events remain).
- Without `--json`, events go to stdout and logs to stderr. With `--json`, machine
  events move to stderr so the final JSON stays stdout's last line.
- Event kinds: `listening` (receiver, with actual bound port), `progress`,
  `chunkmap`, and `result`. Values are JSON numbers; `progress_percent` includes
  resumed bytes.
- `chunkmap` emits bounded `complete` / `resumed` index ranges (at most 256) plus
  a `truncated` flag. Traces keep legacy string fields and numeric `*_num`
  mirrors, cap at 200,000 events, flush every 256 events, and flush on clean
  destruction.

### Cancellation

SIGINT and SIGTERM are handled cooperatively by both UDP roles and checked during
handshake, transfer and FIN. A cancelled process emits a terminal `result` event
with status `error`, a `cancelled by signal …` message, and exit code 1, while
durable `.part` files remain valid for resume. SIGKILL cannot flush traces or
checkpoints; the API uses it only after a 5-second SIGTERM grace period and
reports that path as a limitation.

## FastAPI control plane

`api/` is local-only by design.

| Endpoint group | Purpose |
| --- | --- |
| `GET /api/health` | Liveness (no token) |
| `GET /api/config`, `GET /api/protocol` | Live defaults and protocol data |
| `POST/GET /api/uploads`, `GET /api/uploads/{name}` | Upload/download with name confinement |
| `POST/GET /api/transfers`, `GET/DELETE /api/transfers/{id}` | Start, inspect, cancel send jobs |
| `GET /api/transfers/{id}/events`, `GET /api/transfers/{id}/download` | SSE and verified result download |
| `POST/GET /api/receivers`, `GET/DELETE /api/receivers/{id}` | Persistent local receiver lifecycle |
| `GET /api/receivers/{id}/events`, `GET /api/receivers/{id}/download` | Receiver SSE and completed-file download |
| `GET /api/traces`, `GET /api/traces/{name}` | Bounded trace listing/reading |
| `GET /api/benchmarks/data` | Committed benchmark snapshot |
| `POST/GET /api/benchmarks`, `GET/DELETE /api/benchmarks/{id}`, `GET /api/benchmarks/{id}/events` | Live benchmark jobs and SSE |

Security controls implemented and tested:

- `Host` must be `localhost`, `127.0.0.1`, or `[::1]`; foreign `Origin` is rejected.
- A cryptographically random token is generated per launch unless
  `ZENLINK_API_TOKEN` is supplied; comparison uses `secrets.compare_digest`.
- Uploads default to 64 MiB (`ZENLINK_MAX_UPLOAD_BYTES`) and are written only
  directly under the runtime upload directory. Unique upload IDs and separately
  submitted display filenames keep engine-derived names intact without weakening
  isolation; the per-job staging symlink is removed on finalization.
- Direct-child confinement rejects `..`, separators, traversal and symlinks for
  uploads, received files, traces and benchmark CSVs. Receiver downloads exclude
  `.part` / `.part.meta` artifacts.
- At most four concurrent transfers (`ZENLINK_MAX_CONCURRENT_TRANSFERS`); one
  benchmark at a time. Runtime output stays under `api/runtime/`
  (`ZENLINK_RUNTIME_DIR` overrides it). Canonical `results/benchmark.csv` is never
  overwritten by API jobs.
- `/api/config` reports `ZENLINK_HOST` from the supported launcher rather than a
  hardcoded label; a direct `uvicorn --host` override is outside the documented
  launcher and is not reflected there.

Managed loopback jobs verify SHA-256 on both source and received file before
reporting `verified: true`. ZenLink jobs use the real bound port from the receiver
`listening` event; TCP jobs use the baseline binaries. Remote send jobs are
explicitly unverified.

## Benchmarks and data honesty

Fixed comparison command and defaults (unchanged):

```sh
python3 scripts/benchmark.py
```

Defaults: 50 MiB payload, 3 runs, 120 s timeout, 65,536-byte chunks, 1,200-byte
MTU, seed 20261129, scenarios `loopback,loss1,delay20,mixed`, protocols
`zenlink,tcp`. Live UI benchmark jobs use exactly these values and launch both
receivers with `--bind 127.0.0.1`.

`results/benchmark.csv` is a committed 10 MiB diagnostic snapshot with metadata in
`frontend/data/benchmarks.json`; it is labelled as such, not as the fixed 50 MiB
comparison run. Do not run `scripts/export_web_data.py` with defaults unless
regenerating that data is intentional.

- Mixed-scenario 120 s timeouts stay visible as errors, never zero throughput.
- Impaired TCP rows unavailable on macOS are skipped/absent, never invented.
- An observed 86.4 → 40.5 Mbit/s delay20 drop is **not** attributed to Milestone 1:
  packet counts, retransmissions/loss/timeouts and RTT/cwnd were unchanged, with
  high cross-scenario variance. No causal claim is made.
- No performance claim is made from the bounded API smoke benchmark.

## Getting started

Verified on macOS with Apple clang 21, CMake 4.5.1, Python 3.15.2 (FastAPI,
Uvicorn, Pydantic, python-multipart, httpx, pytest), Node 26 / npm 11, and
libsodium 1.0.22. POSIX/macOS oriented; Windows is neither implemented nor tested.
See [STARTUP.md](STARTUP.md) for copy-paste commands.

```sh
# 0. Get the code from GitHub
git clone https://github.com/destined07/ZenLink.git && cd ZenLink

# 1. C++ engine (also runs ctest)
cmake -S . -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON
cmake --build build -j4
ctest --test-dir build --output-on-failure

# 2. API dependencies
python3 -m venv .venv
.venv/bin/pip install -r api/requirements.txt

# 3. Product frontend
cd web && npm install && npm run typecheck && npm run build && cd ..

# 4. Local-only API (prints a fresh launch token)
.venv/bin/python scripts/run_api.py
```

Open <http://127.0.0.1:8000/>. The built `web/dist/` frontend is served by the API
and the per-launch token is injected into the page; direct clients send
`X-ZenLink-Token` or `?token=`. The launcher refuses `0.0.0.0` and other
non-loopback values. Use **Engineering Lab** for live jobs, benchmarks, traces and
the protocol reference. Jobs are started from the API or CLI and selected in the
workspace. Transfer history is in memory and disappears on API restart.

The same copy-paste commands are available on GitHub in
[STARTUP.md](STARTUP.md), and inside the running site under **Engineering Lab →
Setup from source** (expand the panel). For hosting instead of local use, follow
[DEPLOYMENT.md](DEPLOYMENT.md).

## Verification

Final pass details are in [FINAL_REPORT.md](FINAL_REPORT.md). Summary:

| Check | Command | Result |
| --- | --- | --- |
| C++ unit tests | `./build/tests/zenlink_tests` | 54 passed, 0 failed |
| CTest (units + CLI) | `ctest --test-dir build --output-on-failure` | 2/2 passed |
| Sanitizers | ASan/UBSan CTest build | 2/2 passed |
| API integration | `.venv/bin/python -m pytest api/tests -q` | 8 passed |
| Frontend | `npm run typecheck && npm run build` | passed |
| Browser | `node web/scripts/verify_browser.mjs` | desktop + 390 px passed |

Protected artifact hashes were verified again after implementation; see
[FINAL_REPORT.md](FINAL_REPORT.md). When the GitHub repository was recreated, the
local history was reset to a single fresh commit; protected artifacts were left
untouched. Milestone markers remain `phase0-baseline` = `21d78d6` and Milestone 1 =
`d305561`.

## Repository map

```text
include/            C++ protocol, transport, reliability and utility headers
src/                C++ implementation and the four CLI entry points
tests/              C++ unit tests and Python CLI regression suite
api/                FastAPI app, requirements and integration tests
scripts/            API launcher, benchmark runner and web-data exporter
.env.example       Environment variable template
Dockerfile         Container build for Render/Fly/Railway
render.yaml        Render Blueprint for free-tier deployment
web/src/            React pages, components, labs and lib
web/public/         Hero image and 159 scroll-animation frames
web/scripts/        Chrome verification script
results/            Committed benchmark snapshot and protected artifacts
docs/, graphs/      Additional notes and generated graphs
```

## Documentation

- [STARTUP.md](STARTUP.md) — build, run, environment overrides, optional checks
- [DEPLOYMENT.md](DEPLOYMENT.md) — Render blueprint, env template and free-tier limits
- [FINAL_REPORT.md](FINAL_REPORT.md) — implementation scope, evidence and limits
- [PROGRESS.md](PROGRESS.md) — milestone notes
