# ZenLink startup

These commands were verified on macOS with Apple clang 21, CMake 4.5.1, Python
3.15.2, and Node 26. Run them from the repository root.

## 0. Get the code from GitHub

The source lives at <https://github.com/destined07/ZenLink>. This guide is the
file `STARTUP.md` in that repository, so the instructions below are exactly the
ones published on GitHub.

```sh
git clone https://github.com/destined07/ZenLink.git && cd ZenLink
```

The same steps are available in the running product at **Engineering Lab →
Setup from source**, with copy buttons for each command. For a hosted demo
instead of a local build, see [DEPLOYMENT.md](DEPLOYMENT.md).

## 1. Build the C++ engine

```sh
cmake -S . -B build -DCMAKE_BUILD_TYPE=RelWithDebInfo -DZENLINK_BUILD_TESTS=ON
cmake --build build -j4
ctest --test-dir build --output-on-failure
```

Binaries: `build/zenlink-send`, `build/zenlink-recv`, `build/zenlink-tcp-send`,
`build/zenlink-tcp-recv`. Both receivers accept `--bind ADDRESS`; the API and
benchmarks force `127.0.0.1`.

## 2. Install API dependencies

```sh
python3 -m venv .venv
.venv/bin/pip install -r api/requirements.txt
```

## 3. Build the product frontend

```sh
cd web
npm install
npm run typecheck
npm run build
cd ..
```

The build writes `web/dist/`. The API serves it; `dist/` and `node_modules/` are
gitignored. If it is missing, the API still starts but `/` returns a stub page.
The served page title and description identify the ZenLink product, not the
engineering labs.

## 4. Start the API

```sh
.venv/bin/python scripts/run_api.py
```

Expected startup output includes:

```text
ZenLink API: http://127.0.0.1:8000  token=<fresh-token>
ZenLink API token: <fresh-token>
Uvicorn running on http://127.0.0.1:8000
```

Open <http://127.0.0.1:8000/>. The public product website is the default route.
Use **Engineering Lab** to inspect live transfer telemetry, benchmarks, traces
and the protocol reference under `/#/engineering`. The **Send a file from this
page** panel there uploads a file and starts a real engine job; you can also
start jobs through the API or CLI and then select them in the live workspace.
The panel links back to this GitHub guide for a local install. The launch token
is injected into the served page. The same token is required for direct API
calls:

```sh
curl -H "X-ZenLink-Token: <fresh-token>" http://127.0.0.1:8000/api/protocol
```

Stop with `Ctrl-C`. Runtime uploads, received files, traces, and benchmark
results are written under `api/runtime/` and are gitignored. Transfer history is
in memory and disappears when the API process restarts.

### Optional environment overrides

```sh
export ZENLINK_PORT=8000                 # loopback port
export ZENLINK_API_TOKEN=<token>         # reuse a token instead of generating one
export ZENLINK_RUNTIME_DIR=/path/to/dir  # relocate runtime output
export ZENLINK_MAX_UPLOAD_BYTES=67108864
export ZENLINK_MAX_CONCURRENT_TRANSFERS=4
export ZENLINK_STATS_INTERVAL_MS=250
export ZENLINK_HOST=127.0.0.1            # must remain loopback
```

`scripts/run_api.py` refuses non-loopback values of `ZENLINK_HOST`. The Receive
Files standalone receiver also binds only to `127.0.0.1`; cross-device receiving
is not enabled.

## 5. Optional verification with a browser

Keep the API running, then in another terminal:

```sh
cd web
node scripts/verify_browser.mjs
```

It uses the installed Google Chrome via `playwright-core`. The script checks the
public nav/tagline, all app and engineering routes, token injection, Host/Instrument/
JetBrains fonts, accessible button names, a real file upload/transfer with
SHA-256 verification and download, a real receiver start/stop, a remote
sender-only transfer with explicit unavailable verification and no local download,
transfer history, fixed benchmark configuration and committed snapshot hash,
protocol interaction,
reduced motion, and 1280 px / 390 px layouts with no horizontal overflow. It
writes screenshots to `ZENLINK_SCREENSHOT_DIR`, defaulting to a temporary
directory. Set `ZENLINK_WEB_URL` if the API is on another loopback port, and
`CHROME_PATH` if Chrome is installed elsewhere.

## 6. Optional sanitizer and API checks

```sh
cmake -S . -B build-asan -DCMAKE_BUILD_TYPE=Debug \
  -DZENLINK_SANITIZE=ON -DZENLINK_BUILD_TESTS=ON
cmake --build build-asan -j4
ASAN_OPTIONS=detect_leaks=0 UBSAN_OPTIONS=print_stacktrace=1 \
  ctest --test-dir build-asan --output-on-failure

.venv/bin/python -m pytest api/tests -q
```

The API suite covers Host/Origin/token/path rules, config defaults, managed
ZenLink transfer with SSE/download/trace, TCP transfer and cancellation, a real
standalone receiver plus remote sender and download, receiver stop, and a
bounded benchmark job.

## Direct CLI example

```sh
mkdir -p received
./build/zenlink-recv --port 19000 --output received \
  --progress-ndjson --stats-interval-ms 250 --trace trace-recv.jsonl
# in another terminal:
./build/zenlink-send --host 127.0.0.1 --port 19000 --file /path/to/file.bin \
  --progress-ndjson --stats-interval-ms 250 --trace trace-send.jsonl
```

Send SIGINT or SIGTERM to either UDP process for a cooperative stop. SIGKILL
cannot flush traces or resume checkpoints.

## Benchmarks

The engineering benchmark view intentionally uses the unchanged fixed defaults:

```sh
python3 scripts/benchmark.py
```

That is `50 MiB`, `3` runs, `120 s` timeout, `65,536` byte chunks, `1,200` byte
MTU, seed `20261129`, scenarios `loopback,loss1,delay20,mixed`, protocols
`zenlink,tcp`. Both benchmark receivers bind only to `127.0.0.1`. The API writes
live results to `api/runtime/benchmarks/`, never to `results/benchmark.csv`.

The committed `results/benchmark.csv` and `frontend/data/benchmarks.json` are a
10 MiB diagnostic snapshot and must not be relabeled as the fixed comparison
matrix. Mixed-scenario timeouts and missing macOS TCP-impaired rows stay visible
as errors or absences; they are never converted to zeros. Do not run
`scripts/export_web_data.py` with default arguments unless regenerating that
snapshot is intentional.
